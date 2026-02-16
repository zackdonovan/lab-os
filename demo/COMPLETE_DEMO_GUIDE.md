# Complete Demo Guide - Step by Step

## Prerequisites (One-Time Setup)

### 1. Install Mosquitto MQTT Broker

**Mac:**
```bash
brew install mosquitto
```

**Linux:**
```bash
sudo apt-get install mosquitto mosquitto-clients
```

**Windows:**
Download from: https://mosquitto.org/download/

### 2. Install Python Dependencies

```bash
cd /path/to/lab-os
pip install -r requirements.txt
```

### 3. Set Up ESP32 in Arduino IDE

1. Install Arduino IDE
2. Add ESP32 board support:
   - File → Preferences → Additional Board Manager URLs
   - Add: `https://raw.githubusercontent.com/espressif/arduino-esp32/gh-pages/package_esp32_index.json`
   - Tools → Board → Boards Manager → Search "ESP32" → Install
3. Install libraries:
   - Tools → Manage Libraries → Search "PubSubClient" → Install
   - Tools → Manage Libraries → Search "ArduinoJson" → Install
   - WiFi library is built-in

### 4. Hardware Setup

**No hardware needed!** The ESP32 generates simulated voltage/current data.
- Voltage ramps between 0-3.3V with noise
- Current is proportional to voltage
- Perfect for demo - no wiring required

---

## Daily Demo Process

### Step 1: Set Up Network (Phone Hotspot)

1. Turn on phone hotspot: **ZackHotspot**
2. Password: **zackspassword**
3. Connect your laptop to the hotspot
4. Note your laptop's IP address:
   ```bash
   # Mac/Linux
   ifconfig | grep "inet " | grep -v 127.0.0.1
   
   # Windows
   ipconfig
   ```
   - Should be something like `172.20.10.11` (may vary)

### Step 2: Update ESP32 Sketch (If IP Changed)

1. Open `demo/esp32_sensor_config.ino` in Arduino IDE
2. Check/update these lines:
   ```cpp
   const char* ssid = "ZackHotspot";
   const char* password = "zackspassword";
   const char* mqtt_server = "172.20.10.11";  // Your laptop's IP
   ```
3. **If IP changed**, update `mqtt_server` to your laptop's current IP
4. Upload to ESP32:
   - Tools → Board → Select your ESP32 board
   - Tools → Port → Select COM port (or /dev/ttyUSB0 on Linux)
   - Click Upload button
5. Open Serial Monitor (Tools → Serial Monitor, 115200 baud)
   - Should see: "WiFi connected! IP: 172.20.10.12"
   - Should see: "Connecting to MQTT broker... connected!"
   - Should see: "Published: {...}" messages every second

**Note:** Only do this step if:
- First time setting up ESP32
- Laptop IP address changed
- You modified the sketch

### Step 3: Start Lab-OS Server

1. Open terminal
2. Navigate to lab-os directory:
   ```bash
   cd /path/to/lab-os
   ```
3. Run startup script:
   ```bash
   ./start_demo.sh
   ```
   
   **What you'll see:**
   ```
   🚀 Starting Lab-OS Demo...
   📡 Starting MQTT broker...
      Config: /tmp/mosq_demo.conf
      Listening on: 0.0.0.0:1883 (all interfaces)
      MQTT broker started (PID: 12345)
   🌐 Starting Lab-OS server...
      Dashboard: http://localhost:8002
   
   Press Ctrl+C to stop everything
   
   INFO:     Uvicorn running on http://127.0.0.1:8002
   ```
4. **Keep this terminal open!** The server is running.

### Step 4: Power On ESP32

1. Connect ESP32 via USB to laptop (or use battery if portable)
2. ESP32 will automatically:
   - Connect to WiFi (ZackHotspot)
   - Connect to MQTT broker
   - Start publishing data every second
3. Check Serial Monitor to verify:
   - "WiFi connected!"
   - "MQTT connected!"
   - "Published: ..." messages appearing

### Step 5: Open Dashboard

1. Open web browser
2. Go to: **http://localhost:8002**
3. You should see:
   - Real-time voltage chart updating
   - Real-time current chart updating
   - AI Dashboard section
   - "Start Experiment" button

### Step 6: Demo the System

**Basic Demo:**
1. Watch voltage/current change in real-time on dashboard (simulated data ramps up and down)
3. Click "Start Experiment" button
4. Fill out experiment form:
   - Select or create experiment type
   - Add notes
   - Add parameters (natural language)
5. Click "Create Experiment Run"
6. Go to "Experiments" page (top navigation)
7. View your experiment run with captured data

**Advanced Demo:**
- Show AI Assistant page
- Show Devices page
- Show experiment context export
- Show AI analysis of experiment

### Step 7: Stop Everything

1. **Stop Lab-OS:** Press `Ctrl+C` in the terminal running `./start_demo.sh`
   - This stops both MQTT broker and Lab-OS server
2. **Stop ESP32:** Unplug USB (or turn off if battery-powered)

---

## Troubleshooting

### ESP32 Won't Connect to WiFi

**Check:**
- Phone hotspot is on and named "ZackHotspot"
- Password is correct: "zackspassword"
- ESP32 is within range
- Serial Monitor shows what error?

**Fix:**
- Verify SSID and password in sketch
- Try re-uploading sketch

### ESP32 Won't Connect to MQTT

**Check:**
- Laptop IP address (run `ifconfig` or `ipconfig`)
- MQTT broker is running (check terminal with `./start_demo.sh`)
- ESP32 Serial Monitor shows connection attempts

**Fix:**
- Update `mqtt_server` IP in sketch to match laptop's current IP
- Re-upload sketch
- Verify MQTT broker is running: `lsof -i :1883` (Mac/Linux) or check Task Manager (Windows)

### Dashboard Shows No Data

**Check:**
1. ESP32 Serial Monitor shows "Published: ..." messages?
2. MQTT broker is running?
3. Test MQTT messages:
   ```bash
   # In separate terminal
   mosquitto_sub -h localhost -t "lab/device/+/telemetry" -v
   ```
   Should see JSON messages every second

**Fix:**
- If no MQTT messages: Check ESP32 connection
- If MQTT messages but no dashboard: Restart Lab-OS server
- Check browser console (F12) for errors

### "Command not found: mosquitto"

**Fix:**
- Install Mosquitto (see Prerequisites Step 1)
- Or use manual startup (see below)

### Startup Script Doesn't Work

**Manual Startup (two terminals):**

**Terminal 1:**
```bash
# Create MQTT config
cat > /tmp/mosq_demo.conf << EOF
listener 1883 0.0.0.0
allow_anonymous true
EOF

# Start MQTT broker
mosquitto -c /tmp/mosq_demo.conf -v
```

**Terminal 2:**
```bash
cd /path/to/lab-os
uvicorn hub.api:app --reload --port 8002
```

---

## Quick Reference

**Start Demo:**
```bash
./start_demo.sh
```

**Stop Demo:**
- Press `Ctrl+C` in terminal

**Check MQTT Messages:**
```bash
mosquitto_sub -h localhost -t "lab/device/+/telemetry" -v
```

**Check Laptop IP:**
```bash
# Mac/Linux
ifconfig | grep "inet " | grep -v 127.0.0.1

# Windows
ipconfig
```

**Dashboard URL:**
http://localhost:8002

---

## Complete Checklist

Before Demo:
- [ ] Mosquitto installed
- [ ] Python dependencies installed (`pip install -r requirements.txt`)
- [ ] ESP32 sketch uploaded with correct IPs
- [ ] No hardware needed - data is simulated!

During Demo:
- [ ] Phone hotspot on (ZackHotspot)
- [ ] Laptop connected to hotspot
- [ ] Lab-OS server running (`./start_demo.sh`)
- [ ] ESP32 powered on and connected
- [ ] Dashboard open (http://localhost:8002)
- [ ] Data appearing in charts

After Demo:
- [ ] Stop Lab-OS server (`Ctrl+C`)
- [ ] Unplug ESP32

