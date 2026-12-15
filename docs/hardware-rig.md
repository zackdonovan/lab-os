# Your first real bench: a $15–30 heater rig

This guide builds a small real instrument that Labframe (and Claude, through Labframe) can
drive: a **Raspberry Pi Pico** running MicroPython heats a power resistor with PWM and
measures its temperature with a **TMP36** sensor taped to it. It talks a tiny SCPI dialect
over USB serial, so it looks to Labframe like any other bench instrument, with a real
thermal response, real noise and a real cable you can pull out.

> **Status:** the firmware has been tested against Labframe's virtual rig
> (`labframe.rigs.pico_sim`, which runs the same protocol code on simulated hardware) and
> with fake hardware in the test suite. **It has not yet been run on a physical Pico or
> Arduino.** If you build one, please report what you see.

An Arduino Uno/Nano version of the firmware (same protocol) is in
`firmware/arduino/labframe_rig/`; see [Arduino instead of a Pico](#arduino-instead-of-a-pico).

## Bill of materials

| Part | Approx. price | Notes |
|---|---|---|
| Raspberry Pi Pico, Pico W, or Pico 2 (with headers) | $4–7 | Any of them; Wi-Fi is not used |
| USB cable (micro-USB, or USB-C for some clones) | $0–3 | Must be a *data* cable, not charge-only |
| TMP36 temperature sensor (TO-92) | ~$1.50 | Analog, 10 mV/°C, 0.5 V at 0 °C |
| IRLZ44N or IRL540N logic-level N-MOSFET | ~$1 | Must be *logic-level* ("IRL…"): it is driven from 3.3 V |
| 22 Ω 5 W cement/wirewound resistor | ~$1 | The heater. 5 V / 22 Ω ≈ 0.23 A, ≈ 1.1 W at full duty: safe on USB power |
| 10 kΩ resistor | — | Gate pulldown: keeps the heater off while the Pico boots |
| 220 Ω resistor | — | Gate resistor |
| LED + 330 Ω resistor (optional) | — | Glows with the heater duty, for visible feedback |
| Half-size breadboard + jumper wires | $3–6 | |
| Kapton (polyimide) tape | $2–5 | Holds the TMP36 against the resistor; withstands the heat |

Total: about $15 if you have a breadboard and jumpers, about $30 buying everything new.

## Wiring

Physical pin numbers of the Pico in parentheses (pin 1 is top left with the USB connector
at the top; GP15 is pin 20, bottom left).

| From | To | Why |
|---|---|---|
| VBUS (40) | 22 Ω 5 W resistor, one end | 5 V from USB |
| 22 Ω resistor, other end | MOSFET drain (middle leg) | |
| MOSFET source (right leg) | GND (38) | |
| GP15 (20) | 220 Ω → MOSFET gate (left leg) | PWM, 1 kHz |
| MOSFET gate | 10 kΩ → GND | Heater off unless the Pico drives it |
| GP15 (20) | 330 Ω → LED anode (long leg); cathode → GND (18) | Optional |
| TMP36 +Vs (left leg) | 3V3(OUT) (36) | Flat face towards you, legs down |
| TMP36 Vout (middle leg) | GP26 / ADC0 (31) | |
| TMP36 GND (right leg) | AGND (33) | |
| (spare) GP27 / ADC1 (32), GP28 / ADC2 (34) | anything 0–3.3 V | `MEAS:VOLT? 1`, `MEAS:VOLT? 2` |

IRLZ44N/IRL540N legs, looking at the printed side with legs down: **gate, drain, source**
(the metal tab is also the drain).

```
            USB 5 V
          VBUS (pin 40)
               |
            [22 Ω 5 W]  <-- heater; TMP36 taped to it
               |
               +---------- D
                          |
 GP15 (pin 20) --[220 Ω]--+-- G   IRLZ44N
                |         |
             [10 kΩ]      S
                |         |
               GND       GND (pin 38)

 GP15 --[330 Ω]--|>|-- GND        optional LED

 3V3(OUT) (pin 36) ---- TMP36 +Vs
 GP26/ADC0 (pin 31) --- TMP36 Vout
 AGND (pin 33) -------- TMP36 GND
```

Tape the TMP36's flat face to the resistor body with Kapton tape. Keep the resistor off the
breadboard plastic: stand it on its leads or on a ceramic tile. At the default duty cap
(0.6) it settles roughly 25–30 °C above room temperature; at full duty it can exceed 60 °C.

## Flash MicroPython

1. Download the MicroPython UF2 for your board from micropython.org: Pico
   (<https://micropython.org/download/RPI_PICO/>), Pico W (`RPI_PICO_W`) or Pico 2
   (`RPI_PICO2`). Use version 1.22 or newer.
2. Hold the **BOOTSEL** button while plugging the Pico into USB. It mounts as a drive
   called `RPI-RP2` (or `RP2350`).
3. Drag the `.uf2` file onto that drive. The Pico reboots into MicroPython.

## Install the rig firmware

```bash
pip install mpremote
mpremote cp firmware/pico/labframe_rig.py firmware/pico/main.py :
mpremote reset
```

`main.py` starts at every power-up. `labframe_rig.py` is the protocol and safety logic, the
same file Labframe's virtual rig runs. To update, run the same `mpremote cp` again
(mpremote interrupts the running firmware with Ctrl-C, which also switches the heater off).

## Check it by hand

```bash
python -m serial.tools.miniterm /dev/ttyACM0 115200
```

On macOS the port is `/dev/cu.usbmodem…` (`ls /dev/cu.usbmodem*`); on Windows it is `COM3` or
similar (Device Manager → Ports). The firmware does not echo, so type blind (or start
miniterm with `--echo`) and press Enter after each command:

```
*IDN?            -> LABFRAME,PICO-RIG,E6614C311B4A5B2F,0.1.0
MEAS:TEMP?       -> 22.84
SOUR:PWM 0.3     (no reply: writes are silent)
SOUR:PWM?        -> 0.3000
SYST:ERR?        -> 0,"No error"
```

Stop typing for 5 s and the watchdog turns the heater off (`SYST:ERR?` then reports
`-300,"Watchdog: no host contact"`). Exit miniterm with Ctrl-].

## Protocol reference

USB CDC serial, 115200 8N1. One command per line (`\n` or `\r\n`); every reply ends in `\n`
(the Arduino sends `\r\n`). Commands are case-insensitive, and long SCPI forms such as
`MEASure:TEMPerature?` work too.

| Command | Reply / effect |
|---|---|
| `*IDN?` | `LABFRAME,PICO-RIG,<unique id hex>,<version>` (Arduino: `LABFRAME,UNO-RIG,0,<version>`) |
| `*RST` | PWM 0, watchdog back to 5 s, error queue cleared (limits unchanged) |
| `*CLS` | Clear the error queue |
| `MEAS:TEMP?` | Heater temperature, °C, 2 decimals (TMP36: T = (V − 0.5) × 100) |
| `MEAS:TEMP:INT?` | Pico on-chip sensor, °C, 2 decimals (Arduino: `-999.00`) |
| `MEAS:VOLT? <n>` | ADC n (0–2) in V, 3 decimals |
| `SOUR:PWM <duty>` / `SOUR:PWM?` | Heater duty 0–1, clamped to the cap; query has 4 decimals |
| `SOUR:PWM:LIM <duty>` / `SOUR:PWM:LIM?` | Firmware duty cap, default 0.6 |
| `SYST:WDOG <s>` / `SYST:WDOG?` | Host watchdog, 1–60 s, default 5 |
| `TEMP:LIM <C>` / `TEMP:LIM?` | Over-temperature cutoff, 0–100 °C, default 60 |
| `SYST:ERR?` | Oldest error, `<code>,"<message>"`, or `0,"No error"` |

Errors (queue of 10; when full, the newest becomes `-350,"Queue overflow"`):
`-113 Undefined header`, `-222 Data out of range` (duty clamped, or a limit outside its
range), `-223 Too much data` (line over 128 characters), `-224 Illegal parameter value`,
`-300 Watchdog: no host contact`, `-301 Over temperature`, `-302 Sensor fault`.
A query with an error sends no reply (standard SCPI), so the host times out; ask
`SYST:ERR?` why.

## Drive it with Labframe

```bash
pip install -e ".[server,serial]"
labframe scan                                  # finds the rig on its serial port
labframe connect /dev/ttyACM0 -o rig.yaml --name rig   # identify, probe read-only, write a disarmed config, dry-run
```

(macOS: `/dev/cu.usbmodem…`; Windows: `COM3`. For an Arduino Uno/Nano, which resets when the port
opens, set `open_delay_s: 2.0` under `options` in the generated config.)

Open `rig.yaml` and review it: the channels (heater temperature, chip temperature, a spare
analog input), the `heater_duty` setting's envelope (0 to 0.5, at most 0.25 per change,
approval above 0.35, safe default 0), the 55 °C alert, and the 5 s heartbeat that keeps the
firmware watchdog fed. On connect, Labframe also sets the firmware's own limits (duty cap 0.6,
cutoff 60 °C, watchdog 30 s).
Tighten anything you are unsure of; the firmware limits stay in force underneath. Then:

```bash
labframe arm rig.yaml                # confirm this config may drive real hardware
labframe serve --config rig.yaml     # dashboard at http://127.0.0.1:8000: watch, approve, stop
claude mcp add heater-rig -- labframe mcp --config "$PWD/rig.yaml"   # give Claude the bench
```

Then ask Claude to characterize the heater: its time constant and steady-state rise per
unit duty, through Labframe's envelope, approvals and run ledger.

## Safety

- **The rig protects itself, independent of Labframe.** The firmware caps the duty
  (`SOUR:PWM:LIM`, default 0.6), turns the heater off if the host goes quiet for the
  watchdog period (firmware default 5 s; Labframe sets 30 s and sends a heartbeat every 5 s: a crashed host or pulled cable makes the rig safe on its
  own), cuts the heater above `TEMP:LIM` (default 60 °C) until it has cooled 5 °C and is
  told again, and cuts it if the sensor reads implausibly (unplugged or shorted TMP36).
  If the firmware exits (an error, or Ctrl-C from mpremote), it switches the heater off first.
- **Labframe's envelope is a second layer, not the only one.** Keep the firmware limits
  conservative; Labframe enforces its own on top.
- **The resistor gets hot.** At full duty its surface can pass 60 °C. Mount it on
  something non-flammable (a ceramic tile, a metal bracket), not on the breadboard
  plastic, and don't touch it while running.
- **Never leave it running unattended.** It is a heater.
- Power it only from USB 5 V with the parts listed. A different supply or a smaller
  resistor means more power and more heat than this guide covers.

## Troubleshooting

- **Permission denied on `/dev/ttyACM0` (Linux):** add yourself to the `dialout` group
  (`sudo usermod -aG dialout $USER`), then log out and back in.
- **No reply at all:** make sure nothing else has the port open (an `mpremote` session,
  Thonny, or another miniterm). If you see `>>>` or your typing echoed back, the firmware
  is not running: check both files are on the board (`mpremote ls`) and `mpremote reset`.
  Don't send Ctrl-C (byte 0x03): it stops the firmware.
- **Values stuck, or the heater won't come on:** ask `SYST:ERR?` until it says
  `0,"No error"`. A `-300` means the host stopped talking for longer than the watchdog;
  `-301`/`-302` latch the heater off until it is 5 °C below `TEMP:LIM` and a new
  `SOUR:PWM` arrives.
- **Temperature reads about −50 °C, or wildly high:** the TMP36 output isn't reaching GP26
  (check the middle leg) or the sensor is miswired; if the sensor gets hot to the touch,
  unplug at once, it is in backwards. Readings outside −45…150 °C trip `-302`.
- **Heater never warms:** check the MOSFET is logic-level (IRL…, not IRF…) and its legs
  (gate, drain, source); the optional LED shows whether PWM is reaching the gate.

## No hardware yet?

Run the virtual rig. It is the same protocol and safety code on a simulated board (TMP36 on
a resistor with a 40 s thermal time constant), served on a pseudo-terminal that pyserial
and Labframe open exactly like `/dev/ttyACM0`:

```bash
python -m labframe.rigs.pico_sim --pty             # prints e.g. "Virtual Pico rig on /dev/pts/5"
python -m labframe.rigs.pico_sim --pty --speed 20  # heating curves 20x faster
python -m labframe.rigs.pico_sim --tcp 5025        # or a TCP port (works on Windows): socket://127.0.0.1:5025
```

Then use the printed path wherever this guide says `/dev/ttyACM0`. In Python tests,
`PicoSim` also injects faults: `disconnect()` (pulled cable), `set_delay(s)` (slow
replies) and `set_partial(True)` (replies split across reads).

## Arduino instead of a Pico

`firmware/arduino/labframe_rig/labframe_rig.ino` implements the same protocol for an Uno or
Nano. Wire the heater gate to **D9** (instead of GP15), the TMP36 to **5V / A0 / GND**,
and use the board's 5V pin for the resistor. Open the folder in the Arduino IDE and upload.
Differences: `*IDN?` reports `UNO-RIG`, `MEAS:TEMP:INT?` returns `-999.00`, replies end in
`\r\n`, PWM is about 490 Hz, and opening the port resets the board, so wait about 2 s after
connecting before the first command. The sketch measures the real 5 V rail against the
chip's internal reference, so temperatures stay right on a sagging USB supply.
