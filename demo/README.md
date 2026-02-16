# Lab-OS Demo Setup Guide

Quick setup guide for YC demo with real hardware data.

## Option 1: ESP32 (Recommended - $5-10)

**Hardware needed:**
- ESP32 development board (any variant)
- USB cable
- **No potentiometer needed!** Data is simulated

**Setup:**
1. Install Arduino IDE
2. Add ESP32 board support:
   - File → Preferences → Additional Board Manager URLs
   - Add: `https://raw.githubusercontent.com/espressif/arduino-esp32/gh-pages/package_esp32_index.json`
   - Tools → Board → Boards Manager → Search "ESP32" → Install
3. Install libraries:
   - Tools → Manage Libraries → Search "PubSubClient" → Install
   - WiFi library is built-in
4. Open `demo/esp32_sensor.ino`
5. Update:
   - `ssid` and `password` (your WiFi)
   - `mqtt_server` (your laptop's IP address)
6. Upload to ESP32
7. Open Serial Monitor (115200 baud) to verify

**Find your laptop's IP:**
- Mac/Linux: `ifconfig | grep "inet "`
- Windows: `ipconfig`

## Option 2: Python Script (Backup - No Hardware)

**Setup:**
1. Install dependencies:
   ```bash
   pip install paho-mqtt
   ```
2. Run:
   ```bash
   python demo/python_sensor.py
   ```

**For Raspberry Pi with real sensors:**
1. Install GPIO library:
   ```bash
   pip install RPi.GPIO
   ```
2. Modify `read_sensor_data()` in `python_sensor.py` to read real sensors
3. Set `USE_REAL_GPIO = True`

## Adding the Device to Lab-OS

Once your sensor is publishing to MQTT:

1. **Option A: Auto-discovery (if MQTT broker is on same machine)**
   - The system should automatically pick up the device
   - Check Dashboard to see if data appears

2. **Option B: Manual add via Devices page**
   - Go to `/devices` page
   - The device should appear in discovery or you can add it manually
   - Device name should match what you set in the code (`esp32_sensor` or `python_sensor`)

## Testing

1. Start your sensor (ESP32 or Python script)
2. Check MQTT messages are being published:
   ```bash
   # If you have mosquitto-clients installed
   mosquitto_sub -h localhost -t "lab/device/+/telemetry" -v
   ```
3. Open Lab-OS Dashboard (`http://localhost:8002`)
4. You should see real-time voltage/current data!

## Troubleshooting

**ESP32 can't connect to WiFi:**
- Check SSID and password are correct
- Ensure 2.4GHz WiFi (ESP32 doesn't support 5GHz)

**MQTT connection failed:**
- Check your laptop's IP address is correct
- **Start MQTT broker first:** Run `mosquitto -v -p 1883` in a terminal (or use `./start_demo.sh`)
- Check firewall isn't blocking port 1883

**No data on dashboard:**
- Verify MQTT messages are being published (use mosquitto_sub)
- Check device name matches
- Restart lab-os server

## Demo Tips

1. **For YC demo:**
   - Use ESP32 with potentiometer - you can physically turn the knob and show real-time changes
   - Have Python script as backup in case WiFi issues
   - Practice the demo flow: show dashboard → create experiment → view in Experiments page

2. **Make it visual:**
   - Watch simulated voltage ramp up and down (0-3.3V) in real-time
   - Show the system tracking data automatically
   - Create an experiment run to show data capture

3. **Backup plan:**
   - If hardware fails, Python script generates realistic-looking data
   - Can run on same laptop as lab-os server

## Quick Start (5 minutes)

**Step 1: Start Lab-OS (one-time setup)**
```bash
# Option A: Use the startup script (recommended)
./start_demo.sh

# Option B: Manual (two terminals)
# Terminal 1: Start MQTT broker
mosquitto -v -p 1883

# Terminal 2: Start Lab-OS server
uvicorn hub.api:app --reload --port 8002
```

**Step 2: Connect your sensor**

**ESP32:**
1. Update WiFi and MQTT IP in `esp32_sensor_config.ino` (if needed)
2. Upload to ESP32
3. Done! Simulated data should appear on dashboard (voltage ramps 0-3.3V)

**Python (backup):**
1. `pip install paho-mqtt`
2. `python demo/python_sensor.py`
3. Done!

