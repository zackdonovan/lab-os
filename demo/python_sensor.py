#!/usr/bin/env python3
"""
Python Lab-OS Sensor Demo
Simple script that publishes sensor data to MQTT

This can run on:
- Raspberry Pi (with GPIO sensors)
- Any Linux/Mac/Windows computer
- Laptop during demo

Usage:
    python demo/python_sensor.py

Requirements:
    pip install paho-mqtt

For Raspberry Pi with real sensors:
    pip install RPi.GPIO
"""

import time
import json
import random
import paho.mqtt.client as mqtt
from datetime import datetime

# Configuration
MQTT_BROKER = "localhost"  # Change to your lab-os server IP if running remotely
MQTT_PORT = 1883
DEVICE_NAME = "python_sensor"
PUBLISH_INTERVAL = 1.0  # seconds

# For Raspberry Pi: uncomment to use real GPIO
# try:
#     import RPi.GPIO as GPIO
#     USE_REAL_GPIO = True
#     GPIO.setmode(GPIO.BCM)
#     # Setup ADC or sensor pins here
# except ImportError:
#     USE_REAL_GPIO = False

USE_REAL_GPIO = False  # Set to True if using Raspberry Pi

def read_sensor_data():
    """Read voltage and current from sensor or generate demo data"""
    if USE_REAL_GPIO:
        # TODO: Add real sensor reading code here
        # Example for ADC:
        # voltage = read_adc(0) * 3.3 / 1024
        # current = read_current_sensor(1)
        voltage = 3.3
        current = 0.12
    else:
        # Generate realistic demo data (sine wave with noise)
        t = time.time()
        base_voltage = 3.3
        voltage = base_voltage + 0.5 * (1 + 0.3 * random.uniform(-1, 1)) * (1 + 0.1 * (t % 10))
        current = voltage * 0.04 + random.uniform(-0.01, 0.01)  # ~40mA per volt
    
    return {
        "idn": "PYTHON,SENSOR,DEMO,1.0",
        "voltage": round(voltage, 4),
        "current": round(current, 4),
        "ts": time.time(),
        "device": DEVICE_NAME,
        "units": {
            "voltage": "V",
            "current": "A"
        }
    }

def on_connect(client, userdata, flags, rc):
    if rc == 0:
        print(f"✅ Connected to MQTT broker at {MQTT_BROKER}:{MQTT_PORT}")
    else:
        print(f"❌ Failed to connect, return code {rc}")

def on_publish(client, userdata, mid):
    print(f"📤 Published message (mid: {mid})")

def main():
    print("🚀 Starting Python Lab-OS Sensor Demo")
    print(f"📡 Connecting to MQTT broker: {MQTT_BROKER}:{MQTT_PORT}")
    print(f"📊 Device name: {DEVICE_NAME}")
    print(f"⏱️  Publish interval: {PUBLISH_INTERVAL}s")
    print("-" * 50)
    
    # Create MQTT client
    client = mqtt.Client("PythonSensor")
    client.on_connect = on_connect
    client.on_publish = on_publish
    
    try:
        # Connect to broker
        client.connect(MQTT_BROKER, MQTT_PORT, 60)
        client.loop_start()
        
        # Wait for connection
        time.sleep(1)
        
        # Main loop
        topic = f"lab/device/{DEVICE_NAME}/telemetry"
        print(f"📤 Publishing to topic: {topic}")
        print("Press Ctrl+C to stop\n")
        
        while True:
            data = read_sensor_data()
            payload = json.dumps(data)
            
            result = client.publish(topic, payload)
            if result.rc == mqtt.MQTT_ERR_SUCCESS:
                print(f"✅ {datetime.now().strftime('%H:%M:%S')} | "
                      f"V={data['voltage']:.3f}V, I={data['current']:.3f}A")
            else:
                print(f"❌ Publish failed: {result.rc}")
            
            time.sleep(PUBLISH_INTERVAL)
            
    except KeyboardInterrupt:
        print("\n\n🛑 Stopping sensor...")
    except Exception as e:
        print(f"\n❌ Error: {e}")
    finally:
        client.loop_stop()
        client.disconnect()
        print("👋 Disconnected from MQTT broker")

if __name__ == "__main__":
    main()


