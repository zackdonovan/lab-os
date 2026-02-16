# Quick Start - Step by Step

## What You Still Need to Do

### Step 1: Start Lab-OS (Terminal - Required Every Time)

**Option A: Use the startup script (easiest)**
```bash
./start_demo.sh
```

This does TWO things:
1. Starts MQTT broker (in background)
2. Starts Lab-OS server (foreground - you'll see logs)

**Option B: Manual (two terminals)**
```bash
# Terminal 1: Start MQTT broker
mosquitto -c /tmp/mosq_demo.conf -v

# Terminal 2: Start Lab-OS server  
uvicorn hub.api:app --reload --port 8002
```

**You still need a terminal running!** The script just combines two commands into one.

### Step 2: Upload Arduino Sketch (One-Time Setup)

1. Open `demo/esp32_sensor_config.ino` in Arduino IDE
2. Verify it has:
   - WiFi SSID: `ZackHotspot`
   - WiFi Password: `zackspassword` (you already updated this ✅)
   - MQTT Server: `172.20.10.11`
3. Upload to ESP32
4. Open Serial Monitor (115200 baud) to verify it connects

**This is a one-time setup** - once uploaded, the ESP32 remembers the code and will connect automatically when powered on.

### Step 3: Verify Everything Works

1. **Check ESP32 Serial Monitor:**
   - Should show: "WiFi connected! IP: 172.20.10.12"
   - Should show: "Connecting to MQTT broker... connected!"
   - Should show: "Published: {...}" every second

2. **Check Dashboard:**
   - Open http://localhost:8002
   - Should see voltage/current charts updating in real-time

3. **Optional - Verify MQTT messages:**
   ```bash
   # In a separate terminal
   mosquitto_sub -h localhost -t "lab/device/+/telemetry" -v
   ```
   Should see JSON messages every second

## Daily Workflow (After Initial Setup)

**Every time you want to demo:**

1. **Start Lab-OS:** Run `./start_demo.sh` in terminal
2. **Power on ESP32:** Plug in USB (or if battery-powered, just turn on)
3. **Open Dashboard:** http://localhost:8002
4. **Demo:** Turn potentiometer, create experiments, etc.

**That's it!** The ESP32 sketch is already uploaded, so you don't need Arduino IDE again unless you want to change something.

## What Changed vs Before?

**Before:**
- You had to manually start MQTT broker
- You had to manually start Lab-OS server
- Two separate commands/terminals

**Now:**
- `./start_demo.sh` does both automatically
- Still need one terminal running (but only one command)
- ESP32 sketch is pre-configured with your IPs

## Troubleshooting

**"ESP32 not connecting":**
- Check Serial Monitor - what error does it show?
- Verify laptop IP is still `172.20.10.11` (run `ifconfig` on Mac/Linux or `ipconfig` on Windows)
- Verify MQTT broker is running (check terminal where you ran `./start_demo.sh`)

**"Dashboard not showing data":**
- Verify ESP32 Serial Monitor shows "Published: ..." messages
- Check MQTT broker is running (should see logs in terminal)
- Try: `mosquitto_sub -h localhost -t "lab/device/+/telemetry" -v` to see if messages are arriving

**"I don't see the startup script working":**
- Make sure it's executable: `chmod +x start_demo.sh`
- Make sure you're in the lab-os directory: `cd /path/to/lab-os`
- Check if mosquitto is installed: `which mosquitto`


