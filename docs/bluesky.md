# Add Labframe under an existing Bluesky setup

[Bluesky](https://blueskyproject.io) and [ophyd](https://blueskyproject.io/ophyd/) are the
standard way to orchestrate instruments at synchrotrons and in many labs. Labframe doesn't
replace them. It sits **underneath** the RunEngine as a safety, permission, and audit layer:
your plans and devices keep working, and every move a plan makes goes through Labframe's
limits, approvals, and emergency stop, and is recorded under the name of whoever is
driving, a person or an agent.

```bash
pip install "labframe[bluesky]"
python examples/bluesky_quickstart.py        # simulated ophyd devices, no hardware
python examples/bluesky_async_quickstart.py  # the same with ophyd-async devices
```

Classic ophyd and [ophyd-async](https://blueskyproject.io/ophyd-async/) devices are both
supported, in the same bench and the same plan; see [ophyd-async devices](#ophyd-async-devices).

## What it adds

| | |
|---|---|
| **Limits on every `set`** | Each settable device gets an envelope: minimum/maximum, maximum step per move, rate limit. The effective range is the config's intersected with the device's own `limits` / `low_limit_travel` / `high_limit_travel`, re-read on every check, so it is never looser than the device. Interlocks across instruments apply too. |
| **Refused before anything moves** | Each plan is dry-run before its first message: if any step would leave the envelope (range, or a jump bigger than the max step from where the previous step left it), the plan is refused at its first motion message. The refusal is thrown into the plan, so its own cleanup runs and the RunEngine records `exit_status='fail'`. |
| **Approvals with leases** | Values above a setting's `approval_above` wait for a person when an agent drives. The plan stops with `ApprovalRequired` and the request id; a person approves (`labframe approve <id>`, the dashboard, or `bench.approve(id, by="human:...")`), which grants a time-limited lease, and the rerun goes through. |
| **Emergency stop wired to the RunEngine** | `bench.emergency_stop()` from anywhere (another thread, the dashboard, an agent's `emergency_stop` tool, or another process sharing the store) calls `RE.abort()` while every device is driven to its safe default. The bench refuses all moves until a person resets it. |
| **Hash-chained audit of every set, by who** | One Labframe run per `RE(...)` call: the plan and its arguments, the dry-run result, every `action.set` / `action.refused` / `approval.*`, the start/descriptor/event/stop documents, attributed to the actor (`human:zack`, `agent:claude`). `labframe verify` proves the ledger wasn't edited; runs can be signed. The start document carries `labframe_run_id` and `labframe_actor`, so your databroker record links to it. |
| **Agents submit plans, checked first** | `list_bluesky_plans`, `check_bluesky_plan` (dry run: every position, number of points, violations, approvals needed), and `run_bluesky_plan` join Labframe's tool surface, served over MCP, HTTP, or Python. |

## Quickstart

```python
from bluesky import RunEngine
import bluesky.plans as bp
from labframe.bluesky import install, ophyd_bench

bench = ophyd_bench({"m1": m1, "det": det}, store=".labframe",          # your ophyd devices
                    envelopes={"m1": {"minimum": -5, "maximum": 5, "max_step": 1,
                                      "approval_above": 4, "default": 0}})
RE = RunEngine({})                                                       # your RunEngine
install(RE, bench, actor="human:zack")                                   # Labframe under it
RE(bp.scan([det], m1, -1, 1, 11))                                        # plans as usual
```

Then `labframe runs --store .labframe`, `labframe ledger <run> --type action.`, and
`labframe verify all` work as for any Labframe run, and `labframe approve <id> --store .labframe`
grants a pending request. Approvals and emergency stops live in the store, so a dashboard
(`labframe serve --store .labframe`, ideally with `--config` describing the same devices)
reaches this RunEngine too: its emergency stop is noticed within `poll_s` (0.5 s by default)
during a plan, aborts it, and drives this process's devices to their defaults.

Details:

- **Devices on the bench.** `ophyd_bench` wraps each device as an `OphydInstrument`:
  channels are the numeric keys of `describe()` (what `read()` returns), and the device
  itself is the setting (`position` for a positioner, `value` for a signal). For more
  settings per device, or devices built from config, use the driver directly:

  ```yaml
  instruments:
    m1:
      driver: labframe.bluesky:OphydInstrument
      options:
        device_class: "ophyd:EpicsMotor"
        device_kwargs: {prefix: "XF:31ID-ES{Mtr:1}", name: m1}
        settings:
          position: {minimum: -5, maximum: 5, max_step: 1, approval_above: 4, default: 0}
          velocity: {component: velocity, minimum: 0.1, maximum: 2}
  ```

  `device: "mymodule:m1"` uses an existing object instead. On a plain Bench, `apply`
  waits for the move (`set(value).wait(bound)`); an exception or timeout becomes an
  instrument fault, which drives the rest of the bench to its safe state. A move that
  times out is also told to `stop()`.
- **Every move is bounded.** Under a RunEngine too, the status a guarded `set` hands back
  has a deadline. The bound is, first that applies: `guard(..., move_timeout=)`; the
  instrument's `move_timeout` (or its `timeout`, which also bounds reads);
  `install(RE, bench, move_timeout=)`; `2 × (distance / velocity + 2 × acceleration) + 10 s`
  when the device has `velocity`/`acceleration` signals (EPICS motors do: `.VELO`,
  `.ACCL`); else `default_move_timeout` (60 s). `ophyd_bench(..., timeout=, move_timeout=,
  default_move_timeout=)` passes them to every device. When a move is still running at its
  bound, Labframe commands the device's `stop()`, fails the status with `TimeoutError` (the
  plan ends with `FailedStatus`), and records an instrument fault, as for any move that
  fails after it starts. A stalled axis with no device-level timeout no longer hangs a plan.
- **Arrival is checked, not assumed.** A motor's move status says "done" wherever the
  axis stopped (EPICS `.DMOV` = 1 after a `.STOP`, a stall, a retry limit). After a move
  it waits for (`bench.set`, the safe state after an emergency stop or a fault), `apply`
  compares the readback with the target. Off by more than the tolerance, `bench.set`
  faults the instrument, and the safe state's `action.safe_state` entry for it carries an
  `error` ("stopped short ...") instead of counting as applied; an entry without `error`
  means the readback was confirmed. Positioners are checked by default, signals when you
  give a tolerance; `verify=False` turns it off. The tolerance is the setting's
  `tolerance` (also accepted in `ophyd_bench` envelopes), else the instrument's
  `tolerance`, else the device's retry deadband if it exposes one (ophyd-async's EPICS
  `Motor.deadband`), else the largest of its resolution, `10**-precision`, and 1/1000 of the
  envelope's range. Classic `EpicsMotor` has no `.RDBD` component, so set `tolerance` to
  the record's `.RDBD` on a real beamline.
- **Raw or guarded devices.** Plans can use your devices as they are: a `set` aimed at a
  device the bench wraps is rerouted through it. `guard(m1, bench)` gives an explicit
  ophyd-compatible proxy (`set`, `move`, and `put` checked; reads pass through) for use
  outside a RunEngine too. A `set` to a device the bench doesn't know is refused
  (`install(..., unguarded="allow")` lets it through and logs it). Flyer motion
  (`kickoff`, `prepare`) is refused, since it can't be checked step by step.
- **Who is driving.** `install(..., actor=...)` names who drives the RunEngine. To attribute
  one plan to someone else (an agent):

  ```python
  safety = install(RE, bench, actor="human:zack")
  with safety.acting_as("agent:claude"):
      RE(bp.scan([det], m1, 0, 4.5, 10))   # ApprovalRequired: needs a person (request apr-...)
  ```

  Bench approval policy applies by actor: by default `agent:*` actors are gated by
  `approval_above`, people are not.
- **Dry runs without a RunEngine.** `check_plan(bench, bp.scan([det], m1, -1, 1, 11), actor="agent:claude")`
  returns the positions, points, violations, and approvals needed, and moves nothing. The
  plan you pass is re-created from its generator function and arguments, not consumed.

## ophyd-async devices

ophyd-async devices (signals such as `soft_signal_rw`, `StandardReadable` devices,
`ophyd_async.sim.SimMotor` / `SimPointDetector`, EPICS and Tango devices) go on the bench
exactly like classic ones. Their methods are coroutines that must run in the event loop they
were connected in, which should be the RunEngine's, so create the RunEngine **first**:

```python
from bluesky import RunEngine
import bluesky.plans as bp
from ophyd_async.core import init_devices
from ophyd_async.epics.motor import Motor
from labframe.bluesky import install, ophyd_bench

RE = RunEngine({})                       # first: its event loop is the one devices live in
with init_devices():                     # connects in the RunEngine's loop
    m1 = Motor("XF:31ID-ES{Mtr:1}")
    det = MyDetector("XF:31ID-ES{Det:1}")

bench = ophyd_bench({"m1": m1, "det": det}, store=".labframe",
                    envelopes={"m1": {"minimum": -5, "maximum": 5, "max_step": 1, "default": 0}})
install(RE, bench, actor="human:zack")
RE(bp.scan([det], m1, -1, 1, 11))        # checked, applied through the device's AsyncStatus, audited
```

You can mix classic ophyd and ophyd-async devices on one bench and in one plan.

- **Settings and channels.** A movable device (a motor) gets a `position` setting and a
  signal gets a `value` setting. Channels are the numeric keys of its `describe()`, with
  units from the datakeys. A device that isn't connected yet is connected in the
  RunEngine's loop when the bench is built (one already connected, real or mock, is left
  alone).
- **Device limits.** The envelope is intersected with `low_limit_travel` /
  `high_limit_travel` signals (`ophyd_async.epics.motor.Motor` has them; equal limits mean
  none) and with a signal's own control limits from `describe()`, and they're re-read
  live, as for classic ophyd.
- **How Labframe reaches the event loop.** The Bench is synchronous, and Labframe never
  starts a second event loop:
  - *Inside a plan*, the RunEngine calls `set` on its loop's thread. Labframe runs the
    bench's checks there and hands back the device's `AsyncStatus` for the RunEngine to
    await, so pause, abort, and emergency stop can land mid-move.
  - *Outside a plan* (a script's `bench.set` or `guard(m1, bench).move(...)`, an agent's
    tool, the emergency stop's safe defaults), Labframe submits the coroutine to the
    RunEngine's loop with `asyncio.run_coroutine_threadsafe` and waits on the calling
    thread.
  - *Values the loop's own thread can't wait for.* The current position (for max-step
    checks) and the device's limits come from a cache. Each plan refreshes it inside the
    RunEngine (a `wait_for` message) before its dry run and again before every `set`. A
    move made behind Labframe's back is still seen at the next step.
- **Emergency stop.** `bench.emergency_stop()` aborts the RunEngine and drives the
  devices to their defaults through the same loop. The RunEngine's cleanup `stop()` is
  held back so it can't cut the safe move short. If the loop's thread has to wait for the
  bench while the stop is still driving devices, the stop doesn't hold the bench against
  it. Instead it starts the safe move and records it as `bluesky.move_unconfirmed`, and
  the move completes once the loop is free. A plan whose move was superseded by the safe
  move raises `SafetyError(rule="emergency_stop")` rather than a bare `FailedStatus`.
- **Calling async devices yourself.** Use the RunEngine's loop, not `asyncio.run` (that
  would be a second loop): `bluesky.run_engine.call_in_bluesky_event_loop(m1.locate())`,
  or `asyncio.run_coroutine_threadsafe(coro, RE.loop)`. `bench.read(...)` on an async
  device works from any thread except the loop's own (a RunEngine callback); there it
  raises `RuntimeError` rather than deadlocking.

## How agents use it

Add the plan tools to the same dispatcher that serves the bench's other tools, and serve it
over MCP:

```python
# beamline_mcp.py; register with: claude mcp add beamline -- python beamline_mcp.py
from labframe.agent.mcp_server import McpServer
from labframe.agent.tools import ToolDispatcher
from labframe.bluesky import bluesky_tools, install

install(RE, bench, actor="human:zack")              # RE, bench, m1, det as above
dispatcher = ToolDispatcher(bench)
bluesky_tools(dispatcher, RE, {"m1": m1, "det": det})   # plans: default count/scan/rel_scan/list_scan/grid_scan/rel_grid_scan
McpServer(dispatcher, actor="agent:claude").serve()
```

The agent then calls, for example:

```
list_bluesky_plans()                               -> plans, devices, envelopes, current positions
check_bluesky_plan(plan="scan", detectors=["det"], args=["m1", -1, 6], kwargs={"num": 8})
   -> ok: false, points: 8, positions: {m1: [-1, 0, 1, ...]}, violations: [m1.position=6 exceeds the maximum 5]
run_bluesky_plan(plan="scan", detectors=["det"], args=["m1", -1, 4.5], kwargs={"num": 12}, reason="map the peak")
   -> approval_required (request apr-3f1a2c): a person approves, the agent retries
```

`run_bluesky_plan` checks the plan first and refuses it before anything moves if any step
would be refused or the plan can't be checked in full; a plan an agent submits must be
re-creatable for the dry run (the tools always are). The run, every move, and every
refusal are recorded under the agent's name. The agent keeps Labframe's other tools
(`describe_instrument`, `emergency_stop`, `get_alerts`, `verify_run`, ...). Bluesky's
console output is sent to stderr while the tool runs, so it can't corrupt the MCP stdio
channel.

## How it hooks into the RunEngine

All through public bluesky 1.16 extension points:

| Hook | Used for |
|---|---|
| `RE.preprocessors[0]` (innermost) | sees the raw plan before it starts: opens the Labframe run, dry-runs a re-created copy, refuses or requests approval at the first motion message, reroutes sets on raw bench devices, stamps the start document |
| `Msg("wait_for", ...)` (ophyd-async only) | refreshes the cached positions and limits of ophyd-async bench devices inside the RunEngine's loop, before the dry run and before each `set` |
| `RE.msg_hook` (chained) | backstop: refuses a `set` on an unguarded device that didn't pass through Labframe (e.g. one added by a preprocessor outside it) |
| `RE.subscribe` | start/descriptor/event/stop documents into the run ledger (events also into the run's telemetry) |
| `RE.state_hook` (chained) | ends the Labframe run when the RunEngine returns to idle: success -> completed (or flagged if alerts fired), fail -> failed, abort -> aborted |
| `RE.abort()` | on an emergency stop, from a helper thread (never inline, so it can't deadlock with the bench or the RunEngine's loop) |

Accepted moves don't block the RunEngine: `GuardedDevice.set` runs the bench's checks,
starts the move, and hands the device's status back for the RunEngine to wait on, so a
pause, abort, or emergency stop can land mid-move.

**Moves that fail after they start.** A status that fails after the move started (a
tripped amplifier, a limit switch, the device's own timeout, or Labframe's move bound) is
recorded as an instrument fault. Labframe
writes `instrument.fault` to the run and raises a critical alert, the bench drives the
other instruments to their defaults, and it refuses that instrument until a person
reconnects it (`bench.reconnect`). The run's record gets a note with the fault
(`safety.last_run["fault"]`). The plan itself still fails through the RunEngine
(`FailedStatus`). A status that fails because something stopped or superseded the move
(the RunEngine's cleanup, a newer `set`, an abort, or an emergency stop) is not a fault.

**The safe move after an emergency stop isn't cut short.** Commanding a safe default
supersedes the plan's in-flight move, and ophyd fails that move's status. ophyd's
`DeviceStatus._handle_failure` then calls the device's own `stop()`, not the guard's.
When the status has a timeout (as `EpicsMotor(timeout=...)` statuses do), it makes that
call from the status's callback thread, so the `.STOP` can reach the IOC just after the
safe setpoint and halt the axis short of it. To prevent that, three things happen:

- Before any new `set`, Labframe tells a still-running move status of that device
  (Labframe's own, or one ophyd is still tracking for a raw move) not to stop the device
  when it fails.
- The RunEngine's cleanup `stop()` is held back during the safe state.
- The safe move's readback is checked against the default (see "Arrival is checked"
  above).

**Refusals outside a run.** A refusal made when no Labframe run is active, such as
`guard(m1, bench).set(9)` in a script, is written to the bench's own ledger
(`<store>/bench/ledger.ndjson`) as `bluesky.refused`. Inside a run it goes to the run's
ledger, as before.

## What this does not cover

Labframe is an **additional software layer**, not a safety system of record. EPICS-level
limits and interlocks, motor controller limit switches, the equipment and personnel
protection systems (EPS/PSS), and hardware interlocks remain authoritative and must stay in
place. Labframe adds limits tighter than or equal to the device's, a person in the loop for
risky regions, a software emergency stop, and an audit trail, for operators (especially AI
agents) you don't want to trust with raw device access. Labframe's actor names are
attribution, not authentication: put the agent behind the tool surface (MCP/HTTP), not in a
Python session that holds the raw devices.

## Limitations

- **Python can't sandbox Python.** A guard can't stop code that holds the raw ophyd object,
  its sub-components (`m1.user_setpoint.put(...)`), or an EPICS client from writing directly.
  Give untrusted operators the tools, not the objects.
- **The dry run executes the plan's Python with fake responses** (reads and triggers return
  zeros; statuses are done at once). Plans that adapt to their readings are checked along that
  nominal path only; every live step is still checked. A plan that acts outside messages
  (direct device calls, file writes) would do so during the dry run as well; turn it off with
  `install(..., lookahead=False)` (then agents' plans are refused unless
  `require_lookahead=False`). Plans using `input`, `wait_for`, or flyer messages can't be
  checked in full.
- **Only `set` messages are checked.** `stage()` writing a device's `stage_sigs`, `configure`,
  and other writes don't go through the bench; keep risky values out of `stage_sigs` or model
  them as bench settings.
- **Numeric settings only.** Envelopes compare numbers; a `set` with a string or enum value is
  refused by the bench.
- **Interlocks and rate limits** depend on live readings and timing, so they are checked at
  each step as it runs, not in the dry run.
- **Arrival checks cover the moves Labframe waits for** (`bench.set`, safe states). A plan's
  own moves are judged by the device's status, which the RunEngine waits on. A plan step
  that stops short (an operator's `.STOP`) isn't flagged by Labframe, as in plain Bluesky.
  The default tolerance comes from what the device exposes. Set `tolerance` per setting
  when the readback legitimately settles further away (a motor record's `.RDBD`, a
  temperature controller's band).
- **Move bounds are wall-clock and per move.** The bound derived from velocity assumes the
  move starts from the position Labframe last read. With no velocity signal, the bound is
  the 60 s default, so set `move_timeout` for slow devices. On a timeout, an ophyd-async
  device's `stop()` is started in the RunEngine's loop but not awaited. Disabling a
  superseded move's stop-on-failure uses ophyd's `DeviceStatus._call_stop_on_failure`
  attribute (ophyd 1.11).
- **Twins.** A bench built from config can name a `twin:` for an `OphydInstrument` (e.g.
  `ophyd.sim:SynAxis`), but the twin starts from the twin device's state rather than a copy
  of the real one. The plan dry run is the rehearsal for Bluesky plans.
- **One RunEngine per bench, one Labframe run at a time.** If a Labframe run is already active
  (an agent's `start_run`), plans log into it instead of opening their own.
- **ophyd-async specifics.** The checks made on the RunEngine's thread use positions and
  limits read just before (at the plan's start and before each `set`), not at the exact
  instant of the move. A Labframe-driven move on the loop's own thread that isn't inside a
  plan, such as a safe state triggered from a RunEngine callback, is started but not
  awaited. Build the bench after the RunEngine: `install` rebinds devices to its
  RunEngine's loop and warns if they were set up in another one. `stage()`, `prepare()`,
  and flyer/`StandardDetector` acquisition aren't checked by the bench, as for classic
  ophyd. Mock-connected devices (`init_devices(mock=True)`) work, which is handy for
  rehearsals.
- `RE(...)` from a thread other than the main thread needs `RunEngine(context_managers=[])`
  (bluesky's Ctrl-C handler only installs on the main thread).
- Tested with bluesky 1.16, ophyd 1.11 (`ophyd.sim` devices) and ophyd-async 0.23
  (`ophyd_async.sim` devices and soft signals).
