/*
 * ESP32 Lab-OS Sensor Demo
 * 
 * Reads voltage from potentiometer on GPIO34 (ADC1_CH6)
 * Publishes voltage/current data to MQTT broker
 * 
 * Hardware:
 * - ESP32 board
 * - 10k potentiometer (center pin to GPIO34, outer pins to 3.3V and GND)
 * - Optional: Current sensor or just simulate current based on voltage
 * 
 * Setup:
 * 1. Install ESP32 board support in Arduino IDE
 * 2. Install libraries: WiFi, PubSubClient
 * 3. Update WiFi credentials and MQTT broker IP below
 * 4. Upload to ESP32
 */

#include <WiFi.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>

// WiFi credentials
const char* ssid = "YOUR_WIFI_SSID";
const char* password = "YOUR_WIFI_PASSWORD";

// MQTT broker (your laptop running lab-os)
const char* mqtt_server = "192.168.1.XXX";  // Change to your laptop's IP
const int mqtt_port = 1883;

// Device name
const char* device_name = "esp32_sensor";

// Pin assignments
const int voltage_pin = 34;  // ADC1_CH6 (GPIO34)
const int led_pin = 2;       // Built-in LED

WiFiClient espClient;
PubSubClient client(espClient);

void setup() {
  Serial.begin(115200);
  pinMode(led_pin, OUTPUT);
  pinMode(voltage_pin, INPUT);
  
  // Connect to WiFi
  WiFi.begin(ssid, password);
  Serial.print("Connecting to WiFi");
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.println();
  Serial.print("WiFi connected! IP: ");
  Serial.println(WiFi.localIP());
  
  // Connect to MQTT
  client.setServer(mqtt_server, mqtt_port);
  connectMQTT();
  
  Serial.println("ESP32 Lab-OS sensor ready!");
}

void loop() {
  if (!client.connected()) {
    connectMQTT();
  }
  client.loop();
  
  // Read voltage from potentiometer (0-3.3V mapped to 0-4095)
  int adc_value = analogRead(voltage_pin);
  float voltage = (adc_value / 4095.0) * 3.3;
  
  // Simulate current (roughly proportional to voltage, with some noise)
  float current = voltage * 0.04 + random(0, 20) / 1000.0;  // ~40mA per volt + noise
  
  // Create JSON payload
  StaticJsonDocument<200> doc;
  doc["idn"] = "ESP32,SENSOR,DEMO,1.0";
  doc["voltage"] = voltage;
  doc["current"] = current;
  doc["ts"] = millis() / 1000.0;  // Seconds since boot (approximate)
  doc["device"] = device_name;
  
  JsonObject units = doc.createNestedObject("units");
  units["voltage"] = "V";
  units["current"] = "A";
  
  // Publish to MQTT
  char topic[100];
  sprintf(topic, "lab/device/%s/telemetry", device_name);
  
  char payload[200];
  serializeJson(doc, payload);
  
  if (client.publish(topic, payload)) {
    Serial.print("Published: ");
    Serial.println(payload);
    digitalWrite(led_pin, HIGH);
    delay(50);
    digitalWrite(led_pin, LOW);
  } else {
    Serial.println("Publish failed!");
  }
  
  delay(1000);  // Publish every second
}

void connectMQTT() {
  while (!client.connected()) {
    Serial.print("Connecting to MQTT broker...");
    if (client.connect("ESP32Sensor")) {
      Serial.println("connected!");
    } else {
      Serial.print("failed, rc=");
      Serial.print(client.state());
      Serial.println(" retrying in 5 seconds");
      delay(5000);
    }
  }
}


