#!/bin/bash
# Simple demo startup script for Lab-OS
# Starts MQTT broker and Lab-OS server

echo "🚀 Starting Lab-OS Demo..."
echo ""

# Check if mosquitto is installed
if ! command -v mosquitto &> /dev/null; then
    echo "❌ Mosquitto not found. Installing..."
    if [[ "$OSTYPE" == "darwin"* ]]; then
        # macOS
        if command -v brew &> /dev/null; then
            brew install mosquitto
        else
            echo "Please install Homebrew first: https://brew.sh"
            echo "Then run: brew install mosquitto"
            exit 1
        fi
    elif [[ "$OSTYPE" == "linux-gnu"* ]]; then
        # Linux
        sudo apt-get update && sudo apt-get install -y mosquitto mosquitto-clients
    else
        echo "Please install Mosquitto manually: https://mosquitto.org/download/"
        exit 1
    fi
fi

# Create temporary MQTT config (allows network connections)
MQTT_CONFIG="/tmp/mosq_demo.conf"
cat > "$MQTT_CONFIG" << EOF
listener 1883 0.0.0.0
allow_anonymous true
EOF

# Start MQTT broker in background
echo "📡 Starting MQTT broker..."
echo "   Config: $MQTT_CONFIG"
echo "   Listening on: 0.0.0.0:1883 (all interfaces)"
mosquitto -c "$MQTT_CONFIG" -v &
MQTT_PID=$!
echo "   MQTT broker started (PID: $MQTT_PID)"
sleep 1

# Function to cleanup on exit
cleanup() {
    echo ""
    echo "🛑 Shutting down..."
    kill $MQTT_PID 2>/dev/null
    kill $SAVER_PID 2>/dev/null
    rm -f "$MQTT_CONFIG" 2>/dev/null
    echo "   MQTT broker stopped"
    echo "   Data saver stopped"
    exit
}

trap cleanup SIGINT SIGTERM

# Start data saver (saves MQTT messages to files)
echo "💾 Starting data saver..."
PYTHONPATH=. python hub/saver.py > /tmp/saver.log 2>&1 &
SAVER_PID=$!
echo "   Data saver started (PID: $SAVER_PID)"
sleep 1

# Start Lab-OS server
echo "🌐 Starting Lab-OS server..."
echo "   Dashboard: http://localhost:8002"
echo ""
echo "Press Ctrl+C to stop everything"
echo ""

uvicorn hub.api:app --reload --port 8002

