# Connecting real hardware

Labframe talks to real instruments over USB serial, raw LAN sockets, and VISA (USB-TMC, GPIB, VXI-11/HiSLIP). This guide takes a device from "plugged in" to "an agent can drive it safely". For a $15–30 first bench you can build yourself, see [hardware-rig.md](hardware-rig.md).

## 1. Install

```bash
pip install -e ".[server,serial,visa]"   # pyserial, pyvisa + pyvisa-py (pure Python VISA backend)
```

- **USB-TMC and GPIB.** pyvisa-py handles USB-TMC on Linux/macOS (it needs `pyusb` and libusb). For GPIB, or if your instrument vendor recommends it, install NI-VISA or Keysight IO Libraries; PyVISA uses them automatically.
- **Linux serial permissions.** Run `sudo usermod -aG dialout $USER`, then log out and back in. For USB-TMC, add a udev rule for the device, or run once with sudo to confirm the device is found.

## 2. Find it

```bash
labframe scan                                # USB serial ports + VISA resources, each asked *IDN?
labframe scan --lan 192.168.1.0/24           # also look for SCPI sockets (port 5025) on your network
labframe scan /dev/ttyACM0 tcp://10.0.0.7:5025   # identify specific addresses
```

```
/dev/ttyACM0                 LABFRAME,PICO-RIG,E6614C30,0.1.0  -> profile labframe-pico-rig [MicroPython Board]
tcp://192.168.1.50:5025      Siglent Technologies,SPD3303X-E,SPD3X...,1.01  -> profile siglent-spd3303
```

Scanning only *queries*: nothing is written to any instrument.

## 3. Bring it up

```bash
labframe connect /dev/ttyACM0 -o rig.yaml
labframe connect tcp://192.168.1.50:5025 -o psu.yaml --name psu --set voltage_v.maximum=12
```

Review the profile **before connecting**. A probe can send initialization writes even on a disarmed bench. The Keithley 2400 profile selects source and measurement modes and the Pico profile sets firmware limits and a watchdog. Isolate the load before setup.

1. **Identify.** It sends `*IDN?`, then times the reply.
2. **Match a profile.** The profile supplies the instrument's commands, transport settings (baud rate, terminations, pacing), start-up commands, a conservative starting envelope, and a simulated twin. Pass `--profile` to choose one yourself, or a YAML file of your own.
3. **Initialize and probe.** It takes three readings of every channel and reads back every setting. It warns you if the device is *already* outside the envelope, for example a supply sitting at 12 V when the envelope allows 5 V.
4. **Write a disarmed config** (`armed: false`). The bench can read, record, and stream, but refuses every setting change.
5. **Dry run on the simulated twin.** It checks that in-envelope changes are accepted and out-of-envelope ones refused, without touching the device.

## 4. Review, then arm

Open the config and check each setting's envelope against **your** device under test: `minimum`, `maximum`, `max_step`, `approval_above`, and the safe `default` the bench returns to on a fault or emergency stop. Then:

```bash
labframe arm rig.yaml          # shows the envelopes and asks you to confirm; records who armed it
```

Use a dedicated store for each physical setup. `--config` honors its `store` unless an explicit `--store` overrides it. Switching stores changes the stop and approval history.

For SCPI profiles with an `output` switch, enabling it checks fresh readbacks of all other setpoints against ranges, interlocks and required leases. A 3 A factory current limit on a supply capped at 0.5 A will block enable until corrected. This assumes exclusive control and doesn't constrain the electrical transient at turn-on.

## 5. Use it

```bash
labframe serve --config rig.yaml    # dashboard + HTTP API (works read-only before arming)
labframe mcp --config rig.yaml      # give Claude or any MCP client the bench
labframe run <protocol> --config rig.yaml
```

## What happens when hardware misbehaves

| Situation | What Labframe does |
|---|---|
| Slow reply | Waits up to the timeout, accumulating partial replies until the terminator arrives |
| Lost reply, or a link that drops and comes back | Reconnects and retries queries (they're idempotent). Retries a write only if no byte was sent, so a setting is never applied twice |
| Device sends commands faster than it can take them | Paces commands with `min_interval_s` (set per profile) |
| Write silently dropped or clamped by the device | Reads the value back after every write that has a query; a mismatch is a fault |
| Cable pulled or device powered off mid-run | After retries: records `instrument.fault` in the run ledger, drives every other instrument to its safe default, flags the run, and refuses the dead instrument until a person reconnects it. Agents get a structured `instrument_fault` error |
| Agent idle for a long time | A background heartbeat keeps reading the instrument, so alerts keep firing, device watchdogs stay fed, and a dead link is noticed within seconds |
| Reconnecting | A person calls `POST /api/instruments/<name>/reconnect` with the operator token, or uses the dashboard's operator link (or calls `Bench.reconnect` in-process). Start-up commands are re-sent and settings re-read before the instrument is trusted again |

Labframe is a software layer. Keep the instrument's own limits (current limit, OVP/OCP), device-side watchdogs (the Pico rig has one), and your lab's interlocks.

## Supported paths

| Path | Resource example | Status |
|---|---|---|
| Raw SCPI socket | `tcp://192.168.1.50:5025`, `TCPIP0::host::5025::SOCKET` | Tested against a socket-level fake instrument, including cable pulls, delays, partial and lost replies |
| USB serial / RS-232 | `/dev/ttyACM0`, `COM3`, `serial:///dev/ttyUSB0?baud=9600` | Tested through pyserial on a pseudo-terminal, including a silent device |
| VISA (USB-TMC, GPIB, VXI-11) | `USB0::...::INSTR`, `GPIB0::24::INSTR` | Tested through PyVISA with pyvisa-sim; the real backends are PyVISA's own |
| PyMeasure / QCoDeS drivers | see [adapters.md](adapters.md) | Tested against those libraries' simulated instruments |

| Profile | Instrument | Verified |
|---|---|---|
| `labframe-pico-rig` | Labframe reference rig (Pico/Arduino) | Against the virtual rig; not yet on a physical board |
| `siglent-spd3303` | Siglent SPD3303X/X-E, CH1 | Against a protocol-level emulator written from the manual, including its command-pacing quirk; not yet on hardware |
| `rigol-dp800` | Rigol DP800 series, CH1 | Against a protocol-level emulator written from the manual; not yet on hardware |
| `keithley-2400` | Keithley 2400 SourceMeter | Against a protocol-level emulator (compliance, FORM:ELEM, error queue, +803); not yet on hardware |
| `keysight-344xx` | Keysight/Agilent 344xx DMMs | Against a protocol-level emulator written from the manual; not yet on hardware |
| `generic-scpi` | anything that answers `*IDN?` | Identify only; add channels and settings yourself |

EPICS motor records, detectors and temperature controllers run as real IOCs over Channel Access in CI. See [realistic-testing.md](realistic-testing.md) for what each stand-in models, and what it doesn't.

## Writing a profile

Copy one from `labframe/profiles/` and change `match` (a regex on the `*IDN?` reply), `channels` (queries), `settings` (write templates such as `"VOLT {value:.3f}"`, or a value-to-command map like `{0: "OUTP OFF", 1: "OUTP ON"}`, plus `query` for read-back and the envelope), `init` commands, and `transport` options. Use it with `labframe connect <resource> --profile my-instrument.yaml`. If a profile works on your instrument, say so in a pull request: the "verified" column above is the most useful thing to grow.
