# Daily Demo Workflow

## Starting Everything

### Step 1: Start Lab-OS Server
```bash
cd /path/to/lab-os
./start_demo.sh
```

**What this does:**
- Starts MQTT broker (listens for ESP32 messages)
- Starts data saver (saves ESP32 data to files)
- Starts Lab-OS web server (dashboard)

**Keep this terminal open!** Press `Ctrl+C` to stop everything.

### Step 2: Power On ESP32

**Option A: USB Power (from laptop)**
- Plug ESP32 into laptop USB port
- ESP32 will automatically:
  - Connect to WiFi (ZackHotspot)
  - Connect to MQTT broker
  - Start publishing data

**Option B: External Power (portable)**
- Use USB power bank or wall adapter
- ESP32 will work the same way
- **You can unplug from laptop and it will keep working!**

### Step 3: Open Dashboard
- Browser: http://localhost:8002
- Should see real-time data updating

## Stopping Everything

1. **Stop ESP32:** Unplug USB (or turn off power)
2. **Stop Lab-OS:** Press `Ctrl+C` in terminal running `./start_demo.sh`

## Quick Reference

**Start:**
```bash
./start_demo.sh
# Then power on ESP32
```

**Stop:**
```bash
# Ctrl+C in terminal
# Unplug ESP32
```

**Check if everything is running:**
```bash
# Check MQTT broker
lsof -i :1883

# Check Lab-OS server
lsof -i :8002

# Check data saver
ps aux | grep saver.py | grep -v grep

# Check ESP32 data
curl http://localhost:8002/latest?device=esp32_sensor
```


