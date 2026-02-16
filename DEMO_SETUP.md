# YC Demo Setup Guide

## The Simple Truth

**MQTT broker is not "extra infrastructure" - it's the core of your system.**

Your Lab-OS dashboard expects devices to publish data via MQTT. This is the same architecture used in production. Running a local MQTT broker is like running a local database or web server - it's normal infrastructure.

## One-Command Startup

```bash
./start_demo.sh
```

This script:
1. Creates MQTT config (allows network connections from ESP32)
2. Starts MQTT broker (`mosquitto -c /tmp/mosq_demo.conf -v`)
3. Starts Lab-OS server (`uvicorn hub.api:app --port 8002`)
4. Handles cleanup when you press Ctrl+C

**That's it.** One command. One terminal. Close it when done.

**MQTT Config:** The script creates a temporary config that:
- Listens on all interfaces (`0.0.0.0:1883`) so ESP32 can connect
- Allows anonymous connections (no auth for demo)
- Automatically cleaned up on exit

## Manual Startup (if you prefer)

**Terminal 1:**
```bash
mosquitto -v -p 1883
```

**Terminal 2:**
```bash
uvicorn hub.api:app --reload --port 8002
```

## Why This Isn't "Sketchy"

- You're not modifying system files
- You're not installing services
- You're running a single process that forwards messages
- This is the same as `npm run dev` or starting a database
- It's infrastructure glue, and it's normal

## Demo Flow

1. **Start Lab-OS:** `./start_demo.sh`
2. **Connect ESP32:** Upload sketch, it connects to WiFi and publishes to MQTT
3. **View Dashboard:** Open http://localhost:8002
4. **Create Experiment:** Click "Start Experiment" button
5. **View Results:** Go to Experiments page

## If MQTT Feels Like Too Much

**Option:** Use the Python sensor script instead - it can run on the same laptop and doesn't require WiFi setup. But for YC, the ESP32 + MQTT story is cleaner and more impressive.

