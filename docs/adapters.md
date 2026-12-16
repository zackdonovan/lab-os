# Driver adapters: PyMeasure and QCoDeS

Most labs already have working drivers for their instruments, usually in
[PyMeasure](https://pymeasure.readthedocs.io) or [QCoDeS](https://qcodes.github.io).
Labframe's adapters put those drivers behind the Bench as they are, so you keep the
driver code you trust and add envelopes, approvals, interlocks, the ledger, and
rehearsals on top. You write config, not code.

| Adapter | Install | Wraps | Channels read with | Settings written with |
|---|---|---|---|---|
| `labframe.adapters.pymeasure:PyMeasureInstrument` | `pip install "labframe[pymeasure]"` | any PyMeasure `Instrument` | `getattr(driver, attr)` | `setattr(driver, attr, value)` |
| `labframe.adapters.qcodes:QcodesInstrument` | `pip install "labframe[qcodes]"` | any QCoDeS instrument | `param.get()` | `param.set(value)` |

Neither library is imported until the adapter needs it, and drivers are constructed
on first use. Runnable simulated configs: [examples/pymeasure_bench.yaml](https://github.com/zackdonovan/lab-os/blob/main/examples/pymeasure_bench.yaml)
and [examples/qcodes_bench.yaml](https://github.com/zackdonovan/lab-os/blob/main/examples/qcodes_bench.yaml).

## PyMeasure

```yaml
instruments:
  smu:
    driver: labframe.adapters.pymeasure:PyMeasureInstrument
    options:
      driver: "pymeasure.instruments.keithley:Keithley2400"   # or "module.Class"
      resource: "GPIB0::24::INSTR"        # or `adapter:`; the driver's first argument
      driver_kwargs: {}                   # e.g. {visa_library: "sim.yaml@sim", read_termination: "\n"}
      kind: source_meter
      channels:
        current_ma: {attr: current, unit: mA, scale: 1000}    # Labframe value = driver value * scale
        voltage_v:  {attr: voltage, unit: V}
      settings:
        voltage_v:
          attr: source_voltage
          unit: V
          minimum: -5
          maximum: 5
          max_step: 0.5
          approval_above: 4
          min_interval_s: 0.1
          default: 0
    twin: {driver: labframe.sim:SourceMeter}
```

- Attributes of channel interfaces use dotted names: `attr: ch_A.voltage`.
- From Python you can pass an already-constructed driver: `PyMeasureInstrument("smu", instrument=k2400, ...)`.
  The adapter does not close a driver it didn't construct (override with `close_instrument: true`).
- `Bench.close()` closes the driver's adapter. Set `shutdown_on_close: true` to call the
  driver's `shutdown()` instead (many drivers switch the output off there, which writes to the device).
- The model comes from the driver's default `name` ("Keithley 2400 SourceMeter"); override with `model:`.

## QCoDeS

```yaml
instruments:
  dac:
    driver: labframe.adapters.qcodes:QcodesInstrument
    options:
      driver: "qcodes.instrument_drivers.mock_instruments:DummyInstrument"
      driver_kwargs: {gates: [ch1, ch2]}  # address, pyvisa_sim_file, ...
      kind: dac
      channels:
        gate1_v: {parameter: ch1}         # unit defaults to the parameter's unit
        temp_k:  {parameter: "A.temperature"}         # submodules and channels: dotted paths
        temp2_k: {parameter: "channels.1.temperature"} # a number indexes a channel list
      settings:
        gate1_v: {parameter: ch1, minimum: -1, maximum: 1, max_step: 0.25, default: 0}
```

- QCoDeS refuses two live instruments with the same name, so the adapter constructs the
  driver as `labframe_<name>` (or `labframe_<name>_2`, ...). A `name` in `driver_kwargs`
  is used as is, and must be free. `close()` calls the driver's `close()`, which removes
  it from QCoDeS's registry.
- Current values come from `param.get_latest()`, so a change made outside Labframe through
  the same driver is seen by `max_step`.
- Labframe values are floats: parameters validated by `Ints` receive an `int`, and `Bool`
  ones a `bool`.
- The model comes from `get_idn()` (vendor and model); override with `model:`.

## The envelope-intersection rule

**The effective envelope never exceeds the driver's own validated range.** The Bench
enforces the envelope; the adapter makes sure the envelope doesn't claim more than the
driver allows:

- PyMeasure: properties made by `Instrument.control` carry `values` and a validator.
  For `strict_range`, `truncated_range`, and `strict_discrete_range` the range is
  `min(values)..max(values)`; for `strict_discrete_set` and `truncated_discrete_set` it is
  the smallest and largest allowed value (booleans count as 0/1). Dynamic properties
  (`dynamic=True`) are read from the instance, since model variants often narrow `values`
  in `__init__`.
- QCoDeS: every validator on the parameter must pass, so their ranges are intersected.
  `Numbers`, `Ints`, `PermissiveInts`, and `Multiples` give `min_value..max_value`
  (infinite and qcodes' default integer bounds count as unbounded); numeric `Enum`s give
  their smallest and largest value; `MultiTypeAnd` intersects, `MultiType`/`MultiTypeOr` take the union.

Then:

```
effective minimum = max(config minimum, driver minimum)   # either may be missing
effective maximum = min(config maximum, driver maximum)
```

A missing config bound is taken from the driver; a config range that doesn't overlap the
driver's at all, or a `default` outside the effective range, is a config error. The
driver range is shown under `describe()["driver"]["driver_ranges"]`. Example: Keithley2400's
`source_voltage` validates −210..210 V, so `{attr: source_voltage, maximum: 500}` becomes
−210..210, and `{attr: source_voltage, minimum: -5, maximum: 5}` stays −5..5.

The driver's validator still runs when the Bench applies a value, so a value inside the
range but not allowed by the driver (a discrete set, an `Enum`, a step) is refused by the
driver, before anything is written, with a `ValueError`.

When neither the config nor the driver bounds a setting (e.g. Keithley2260B's
`voltage_setpoint`, GS200's `voltage`), the adapter logs a warning. **Give
`minimum`/`maximum` for those.**

## Finding attribute and parameter names: `discover()`

```python
from labframe.adapters.pymeasure import discover
info = discover("pymeasure.instruments.keithley:Keithley2400")   # class, path, or instance; no connection
info["controls"]       # settable: name, doc, get/set command, validator, minimum, maximum, choices
info["measurements"]   # read-only: name, doc, get command

from labframe.adapters.qcodes import QcodesInstrument, discover
info = discover(QcodesInstrument("dac", driver="qcodes.instrument_drivers.mock_instruments:DummyInstrument"))
info["settable"]       # name (dotted), label, unit, gettable, validator, minimum, maximum, numeric
info["gettable"]       # read-only parameters
```

QCoDeS parameters exist only on a constructed instrument, so the QCoDeS `discover()`
takes an instance (or a `QcodesInstrument`, which it constructs).

## Limitations

- Only scalar numeric values map onto Labframe channels and settings. String, array,
  multi-valued, and complex parameters are skipped by `discover()` and refused by `read()`.
  Map an enum-like control as a number (e.g. PyMeasure's `source_enabled` as 0/1) or
  leave it to the driver.
- Methods (`ramp_to_voltage()`, `apply_voltage()`, sweeps) aren't exposed; use them in
  protocols written in Python against the driver, or as settings when there's a property.
- QCoDeS drivers connect when Labframe first needs their parameters (describing the bench
  included), since validators live on the instance. If the instrument is off, the bench
  describes it from config only until it connects.
- The driver range is the driver's static validator. Range-dependent limits a driver checks
  in code (GS200's voltage vs. its active range) aren't seen by the intersection; the
  driver still enforces them when setting.
- `Bench.from_config` deep-copies its config, so pass a constructed `instrument` or adapter
  object by building the adapter in Python (`Bench({"smu": PyMeasureInstrument(...)})`)
  rather than through a config dict.
- A `twin:` must have the same setting names as the real instrument: `Bench.twin()` copies
  every current setting into simulated twins. Twins that aren't Labframe simulations (a
  QCoDeS mock as its own twin) start from their defaults rather than the bench's state.
