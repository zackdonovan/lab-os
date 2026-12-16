# Realistic testing without hardware

Labframe's unit tests use simulated instruments (`labframe.sim`, `ophyd.sim`). Those check
Labframe's logic, but not that it works against the things it will actually face: EPICS
IOCs over Channel Access, and bench instruments with their own command sets, error queues,
limits, and quirks. Two stand-ins close most of that gap. Both run in CI with no hardware.
Each test talks to them over a real wire (CA over TCP/UDP, SCPI over a socket or a
pseudo-terminal) and checks what reached the "device" in the stand-in's own log.

| Stand-in | Module | Tests |
|---|---|---|
| EPICS IOCs (motor record, detector, temperature controller) served over Channel Access | `labframe/testing/epics_iocs.py` | `tests/test_epics.py` |
| Manual-faithful SCPI emulators (Keithley 2400, Siglent SPD3303X, Rigol DP832, Keysight 34461A) | `labframe/testing/scpi_emulators.py` | `tests/test_emulated_instruments.py` |

## How to run

```bash
pip install -e ".[dev,epics]"            # epics = caproto + pyepics (see pyproject)
pytest tests/test_epics.py tests/test_emulated_instruments.py -q
```

`test_epics.py` takes about 40 s (most of it is waiting out deliberate move timeouts in the
fault tests). `test_emulated_instruments.py` takes about 20 s (10 s of that is one
`labframe connect` against a Keithley with its output off, which waits out the profile's
query timeouts, as it would on the real instrument). It's skipped if caproto, bluesky, or
ophyd is missing. Both files install a `faulthandler` watchdog, so a hang dumps stacks and
fails instead of stalling CI.

To poke at the IOCs by hand:

```python
from labframe.testing.epics_iocs import start_iocs, select_ca_client
iocs = start_iocs(motors=("m1", "m2"))      # also sets the loopback-only CA environment
select_ca_client()                          # "pyepics" (libca) or "caproto"
from ophyd import EpicsMotor
m1 = EpicsMotor("LF:m1", name="m1", timeout=5); m1.wait_for_connection()
m1.set(1.0).wait()
iocs.write_log.entries()                    # every CA write the IOCs received
iocs.kill("motors"); iocs.restart("motors") # fault injection
```

## EPICS: IOCs over real Channel Access

`start_iocs()` starts three caproto IOCs, each its own server on its own port, so you can
kill one while the others keep running:

| IOC | PVs | Models |
|---|---|---|
| motors | `LF:m1.VAL .RBV .DMOV .MOVN .HLM .LLM .HLS .LLS .LVIO .TDIR .STOP .SPMG .VELO .ACCL .EGU .DESC .PREC .OFF .DIR .FOFF .SET .HOMF .HOMR` (one record per motor) | An EPICS motor record |
| detector | `LF:det:counts`, `LF:det:gain` | A counter that sees a Gaussian beam as a function of a motor's physical position |
| tc | `LF:tc:SP`, `LF:tc:RBV` | A temperature controller: the setpoint is clamped to its drive limits (like an `ao` record), and the readback follows with first-order lag |

Unmodified ophyd devices drive them: `EpicsMotor("LF:m1", name="m1")` connects, reports
`limits` and `egu`, and moves, with `set()` completing on `.DMOV`. `EpicsSignal("LF:tc:SP",
limits=True)` sets and reads back.

**Motor record fidelity.** These behaviours follow the motor record:

- A put to `.VAL` starts a move at `.VELO`. `.RBV` updates during the move. `.DMOV` goes 0
  and then back to 1, `.MOVN` is 1 while moving, and `.TDIR` shows the direction. A new
  `.VAL` while moving retargets the move. A move to the current position still toggles
  `.DMOV`.
- A put outside `.LLM`..`.HLM` is accepted at the CA level, as with the real record (no put
  error), but the record refuses the move: `.LVIO` = 1, `.VAL` is restored, and nothing
  moves. `.HLM == .LLM` means no soft limits.
- The soft limits are also `.VAL`'s control limits, which is where ophyd's
  `EpicsMotor.limits` comes from. They are re-posted when `.HLM`/`.LLM` change, so a limit
  changed live reaches ophyd, and from there Labframe's envelope.
- At the axis's hard travel ends the move stops, `.HLS`/`.LLS` = 1, `.RBV` goes into MAJOR
  alarm, and `.VAL` is synced to `.RBV`. ophyd fails the move.
- `.STOP` = 1 stops at once and resets to 0. `.SPMG` = Stop/Pause stops and inhibits motion.

Not modelled: acceleration (`.ACCL` is stored only), backlash, retries and deadband
(`.RDBD`/`.RTRY`), encoders, dial/user offsets (`.OFF`/`.DIR`/`.SET` are stored, user equals
dial), homing (`.HOMF`/`.HOMR` are logged only), `.MSTA`, and the bare record name (`LF:m1`
with no field). Velocity is ideal: there's no ramp, and the move position advances every
20 ms.

**Fault injection** (on the handle):

| Fault | What clients see |
|---|---|
| `kill(ioc)` | The IOC dies: listening sockets and every client circuit close at once, and all its PVs disconnect |
| `restart(ioc)` | A reboot: fresh PVs, settings restored as if from autosave, and axes where they physically are |
| `pause(ioc)` / `resume(ioc)` | A hung IOC (like SIGSTOP): its event loop blocks, TCP stays up, nothing answers |
| `set_stuck(motor)` | The controller accepts moves, but the axis never moves and `.DMOV` never returns to 1 (until `.STOP`) |
| `trip_limit_switch(motor, side, at)` | The axis's travel ends at `at`, so a move that way hits the switch |

Every CA client write is recorded in `write_log` with the PV, value, time, and outcome
(`accepted`, `rejected: LVIO ...`, `clamped ...`). Writes made on the IOC itself
(`iocs.put(...)`, like `dbpf`) are not recorded.

**CA client choice: pyepics (libca), with caproto as the fallback.** ophyd's default
control layer, pyepics, uses EPICS base's C client `libca`, which pyepics ships in its
wheel. That is what beamlines run, so the tests exercise the same client: its search,
circuit, monitor, and disconnect handling. `select_ca_client()` uses it when libca loads
and otherwise switches ophyd to caproto's pure-Python client (`ophyd.set_cl("caproto")`),
which speaks the same protocol (verified against these IOCs). The IOCs themselves are
caproto servers, not EPICS base `softIoc`. The wire protocol is real, but the record
processing is a Python model.

**Isolation.** `configure_ca_environment()` (called by `start_iocs`) sets the following
before any channel exists:

- `EPICS_CA_AUTO_ADDR_LIST=NO`
- `EPICS_CA_ADDR_LIST` set to `127.0.0.1:<port>`, one entry per IOC
- private repeater and beacon ports, with caproto's repeater running on its port so libca
  hears beacons and reconnects quickly after a restart
- servers bound to 127.0.0.1 only

Nothing is broadcast, and no real IOC can be reached. libca reads this environment when it
creates its first channel. If something in the same process created a CA channel first,
the EPICS tests skip instead of risking the real network.

**What the tests cover** (`tests/test_epics.py`): Labframe's `ophyd_bench` +
`install(RE, bench)` under a real RunEngine running `bp.scan`/`bp.rel_scan`:

- An in-envelope scan: the IOC receives exactly the setpoints, the ledger has each set
  under its actor, and the detector counts match the beam model.
- An out-of-envelope scan is refused before motion, and the IOC never sees a `.VAL`.
- Narrower IOC soft limits win over the envelope. A limit narrowed live from another CA
  client is followed. The IOC's own LVIO backstop works.
- An IOC killed between points or mid-move: the plan fails, an `instrument.fault` is
  recorded, and the temperature controller is driven to its safe default over CA. The
  motor IOC reboots and a person reconnects.
- An e-stop mid-move: the plan stops, the safe default is commanded over CA (or `.STOP`,
  when there's no default), and the bench refuses moves until reset.
- A stuck motor fails at the device's move timeout, under a RunEngine and on a plain Bench.
- A limit switch hit fails the move.
- A hung IOC is an instrument fault, not a hang.

## SCPI: protocol-level instrument emulators

Each emulator follows its instrument's programming manual: the command tree (short and
long forms, optional nodes, `;` compound commands), reply formats, the error queue with
the instrument's codes and messages, settable ranges, and the physics that matters for
safety. Each one has a `profile_id` matching `labframe/profiles`. It logs every line it
receives and whether it was a query, so a test can prove that `labframe connect` only
queried, or that a refusal never reached the instrument. `EmulatorServer` serves an
emulator over TCP, or over a pty for instruments with RS-232. It is built on
`FakeScpiServer`, so its cable-pull, delay, partial-reply, and garbage faults apply too.

**Keithley 2400** (`keithley-2400`; 2400 Series SourceMeter User's Manual, Sec. 18 SCPI
reference, Appendix B errors):

- Source V or I.
- `:SENS:CURR:PROT` compliance with real compliance into a resistive load: current held at
  the limit, terminal voltage dropping, status-word bit 3 set, and `:SENS:CURR:PROT:TRIP?`
  returning 1.
- `:FORM:ELEM`: `:READ?` returns the selected elements, always in the order VOLT, CURR,
  RES, TIME, STAT, as `+d.ddddddE+dd`, with 9.91e37 for an element that isn't measured.
- `:OUTP`.
- `:READ?`/`:FETC?`/`:INIT` with the output off push `+803,"Not permitted with OUTPUT off"`
  and send nothing back.
- Errors -113 `Undefined header`, -222 `Parameter data out of range` (out-of-range values
  are refused and the setting is unchanged), -224, and -350 on overflow, in a queue of 10.
- *RST defaults: 105 µA compliance and all five elements.
- Over a pty: a 9600-baud RS-232 port with a selectable line terminator. The CR default is
  our reading of the manual's RS-232 menu.

**Siglent SPD3303X** (`siglent-spd3303`; SPD3303X/X-E Programming Guide):

- `CH1:VOLT`/`CURR` and their queries (three decimals), `MEAS:VOLT|CURR|POWE? CH1`,
  `OUTP CH1,ON|OFF`, `INST`, `SYST:STAT?` (hex CV/CC and on bits), and `SYST:ERR?`.
- CV/CC into a resistive load.
- The pacing quirk: a line arriving less than 20 ms after the previous one is lost. A
  write does nothing, and a query gets no reply.
- Assumption: out-of-range setpoints are ignored by default (`out_of_range="clamp"` or
  `"error"` are available), and `SYST:ERR?` uses the standard SCPI format.

**Rigol DP832** (`rigol-dp800`; DP800 Programming Guide ch. 2):

- `:SOUR<n>:VOLT|CURR[:LEV][:IMM][:AMPL]` and their queries, and `:MEAS[:VOLT][:DC]?`,
  `:MEAS:CURR?`, `:MEAS:POWE?`, `:MEAS:ALL? CHn`.
- `:OUTP [CHn,]ON|OFF` and `:OUTP? CHn` (`ON`/`OFF`).
- `:APPL CHn,v,i` and `:APPL? CHn` (`CH1:30V/3A,5.000,1.000`), `:INST`, and `:INST:NSEL`.
- Table 2-1 ranges and power-on values: a 3 A current limit, which `connect` flags as
  outside the 0.5 A envelope. A value out of range gives -222 `Data out of range`, and the
  setting is unchanged.
- CV/CC into a load, and an RS-232 port at 9600 baud.

**Keysight 34461A** (`keysight-344xx`; Truevolt Operating and Service Guide SCPI
reference):

- `MEAS:VOLT:DC? [range[,res]]`, `CONF[:VOLT:DC]`, `CONF?`, `READ?`, `INIT`, `FETC?`
  (-230 `Data stale` before any reading), `VOLT:RANG[:AUTO]`, and `VOLT:NPLC` (only the
  documented values).
- Overload is +9.9E+37 above 120% of a fixed range. `+0,"No error"`.
- The input is any callable. In the tests it's the Siglent's output, so the DMM measures
  the supply.

**What the tests cover** (`tests/test_emulated_instruments.py`):

- For each instrument, the real `labframe.hardware.connect` selects the matching profile,
  probes with queries only, and writes a disarmed config. Then arm, set, and read through
  the Bench, including CV to CC transitions and Keithley compliance clamping.
- Envelope refusals never reach the emulator.
- Read-back verification catches a setpoint the device ignored, clamped, or refused.
- The Siglent pacing quirk is handled by the profile's `min_interval_s`. Without it, a
  lost setpoint is caught by read-back, and a lost `OUTP CH1,ON` goes unnoticed.
- Serial bring-up over a pty: baud rate and terminator.
- The DMM reads what the supply outputs.

## What none of this captures

- **Vendor firmware**: bugs, undocumented behaviour, version differences, and the parts of
  each command tree we didn't implement. Each emulator is our reading of a manual, checked
  against nothing but that manual. Where the manual is silent we say so (assumptions
  above). Run the profile on the real instrument, and report it in `docs/hardware.md`.
- **Timing**: real settling, integration, and processing times, and command latency under
  load. Only the Siglent pacing gap and a nominal DMM integration time are modelled. The
  CA IOCs move ideally and update every 20 ms. Scan and CA monitor rates on a real IOC
  differ.
- **Electrical reality**: EMI, noise, ground loops, thermal drift, warm-up, load
  non-linearity, and output transients when switching or changing range.
- **Transport layers**: GPIB and USB-TMC framing (EOI, SRQ, device clear), VXI-11/HiSLIP,
  serial line noise and flow control (a pty has no baud rate on the wire; the emulator
  only checks that the host asked for the right one), and concurrent sessions on one
  instrument (`FakeScpiServer` serves one connection at a time).
- **EPICS infrastructure**: real IOC record processing (EPICS base `softIoc`, asyn,
  StreamDevice, motor drivers), CA gateways, Access Security, name servers, PV Access,
  network partitions and latency, beacon anomalies on busy networks, and archiver or
  alarm-handler interactions.
- **Facility safety systems**: EPS/PSS, hardware interlocks, and motor controller limit
  logic. Labframe sits above these and does not replace them.

## Labframe gaps these stand-ins expose

The strict `xfail` tests are gaps Labframe still has. Once a gap is fixed, its test will
XPASS and fail CI, so flip it to a normal test.

- **A stuck motor with no device-level timeout hangs a plan** (`test_stuck_motor_without_a_device_timeout_is_bounded_by_labframe`).
  `OphydInstrument.timeout` only bounds `bench.set`. Under a RunEngine, the device's status
  goes back to the RE unbounded. Give every `EpicsMotor` a `timeout=` until Labframe
  bounds it.
- **A safe state that stopped short is recorded as applied** (`test_safe_state_stopped_short_is_not_recorded_as_applied`).
  `EpicsMotor`'s move status succeeds on `.DMOV` = 1 wherever the axis stopped, and
  `OphydInstrument.apply` doesn't compare the final position with the target. On an e-stop
  mid-move, ophyd's own `DeviceStatus._handle_failure` for the superseded scan move calls
  `stop()` on a callback thread, and that can land just after the safe setpoint. The
  ledger then says the default was applied while the axis sits short of it.
- **A query the instrument refuses looks like a dead link** (`test_keithley_read_with_output_off_should_be_a_clean_refusal`).
  The 2400 answers `:READ?` with its output off by queuing +803 and sending nothing back.
  `ScpiInstrument` doesn't read `SYST:ERR?` after a timeout, so the bench faults a healthy
  instrument, and `connect`'s probe spends about 10 s retrying.
