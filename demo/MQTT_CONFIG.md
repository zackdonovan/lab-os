# MQTT Configuration - YC Demo Setup

## Network Configuration

- **WiFi Network:** ZackHotspot (phone hotspot, 2.4 GHz)
- **ESP32 IP:** 172.20.10.12 (auto-assigned by DHCP)
- **Laptop IP:** 172.20.10.11
- **Subnet:** 172.20.10.0/24

## MQTT Broker (Running on Laptop)

**Broker Software:** Mosquitto

**Configuration:**
- **Host:** 172.20.10.11
- **Port:** 1883
- **Protocol:** MQTT (unencrypted, no auth for demo)

**Temporary Config File (`/tmp/mosq.conf`):**
```
listener 1883 0.0.0.0
allow_anonymous true
```

**Start Command:**
```bash
mosquitto -c /tmp/mosq.conf -v
```

**Verify Listening:**
```bash
# Should show: TCP *:1883 (LISTEN)
netstat -an | grep 1883
# or
lsof -i :1883
```

## ESP32 Configuration

**Device Name:** `esp32_sensor`

**Connection:**
- WiFi → MQTT broker at `172.20.10.11:1883`
- Publishes to topic: `lab/device/esp32_sensor/telemetry`
- Data rate: 1 Hz (once per second)

**Firmware:** See `esp32_sensor_config.ino` (pre-configured with these IPs)

## MQTT Topics

### Test Topic (for connectivity verification)
- **Topic:** `lab/test`
- **Payload:** `hello from esp32`

### Telemetry Topic (for dashboard)
- **Topic:** `lab/device/esp32_sensor/telemetry`
- **Format:** JSON (see below)

## Telemetry Message Format

Published once per second by ESP32:

```json
{
  "idn": "ESP32,SENSOR,DEMO,1.0",
  "voltage": 2.47,
  "current": 0.099,
  "ts": 1700000123.456,
  "device": "esp32_sensor",
  "units": {
    "voltage": "V",
    "current": "A"
  }
}
```

**Field Details:**
- `voltage`: 0–3.3V (from potentiometer, with noise)
- `current`: Simulated (voltage * 0.04 + noise)
- `ts`: Unix timestamp in seconds (float)
- `device`: Must be `esp32_sensor` to match dashboard subscription

## Dashboard Configuration

**MQTT Subscription Filter:**
```
lab/device/+/telemetry
```

This wildcard pattern matches:
- `lab/device/esp32_sensor/telemetry` ✅
- `lab/device/scope1/telemetry` ✅
- Any device telemetry topic ✅

**Dashboard Code Location:**
- `hub/saver.py` - Subscribes and saves data
- `hub/analyzer.py` - Subscribes for AI analysis
- `hub/ai_dashboard.py` - Subscribes for real-time updates

All use the same subscription pattern: `lab/device/+/telemetry`

## Verification Commands

### Test MQTT Connectivity
```bash
# Subscribe to all lab topics (see everything)
mosquitto_sub -h localhost -t "lab/#" -v

# Subscribe to telemetry only
mosquitto_sub -h localhost -t "lab/device/+/telemetry" -v
```

### Expected Output
```
lab/test hello from esp32
lab/device/esp32_sensor/telemetry {"idn":"ESP32,SENSOR,DEMO,1.0","voltage":2.47,"current":0.099,"ts":1700000123.456,"device":"esp32_sensor","units":{"voltage":"V","current":"A"}}
```

## Architecture Notes

**Key Point:**
- ESP32 **publishes only** - doesn't know about dashboard
- Dashboard **subscribes only** - doesn't know about ESP32
- Mosquitto **routes messages** between them

**In Production:**
- Broker would be cloud-hosted (AWS IoT, HiveMQ Cloud, etc.)
- Or edge appliance
- Or embedded in Workbench backend
- Not manually started from terminal

## Troubleshooting

**ESP32 can't connect to MQTT:**
1. Verify laptop IP is still `172.20.10.11` (run `ifconfig` or `ipconfig`)
2. Verify Mosquitto is running: `lsof -i :1883`
3. Check firewall isn't blocking port 1883
4. Verify ESP32 is on same WiFi network

**Dashboard not receiving data:**
1. Verify ESP32 is publishing: `mosquitto_sub -h localhost -t "lab/device/+/telemetry" -v`
2. Check device name matches: must be `esp32_sensor`
3. Verify dashboard subscription pattern matches
4. Restart Lab-OS server

**IP Address Changed:**
- If laptop gets new IP, update `mqtt_server` in ESP32 sketch
- Or use hostname if available (requires mDNS/Bonjour)

