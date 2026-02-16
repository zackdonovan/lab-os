/*
 * ESP32 Lab-OS Sensor Demo - CONFIGURED FOR YC DEMO
 * 
 * Network Configuration:
 * - WiFi: ZackHotspot (phone hotspot, 2.4 GHz)
 * - ESP32 IP: 172.20.10.12 (auto-assigned by DHCP)
 * - Laptop IP: 172.20.10.11
 * - MQTT Broker: 172.20.10.11:1883
 * 
 * Simulates voltage and current data (no hardware needed!)
 * Publishes to MQTT broker every second
 * 
 * Setup:
 * 1. Install ESP32 board support in Arduino IDE
 * 2. Install libraries: WiFi, PubSubClient, ArduinoJson
 * 3. Update WiFi credentials below (if needed)
 * 4. Upload to ESP32
 */

#include <WiFi.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>
#include <time.h>

const char* WIFI_SSID = "ZackHotspot";
const char* WIFI_PASS = "zackspassword";

const char* MQTT_BROKER = "172.20.10.11";
const int   MQTT_PORT   = 1883;

const char* MQTT_TOPIC  = "lab/device/esp32_sensor/telemetry";
const char* DEVICE_NAME = "esp32_sensor";

WiFiClient espClient;
PubSubClient mqtt(espClient);

void scanNetworks() {
  Serial.println("Scanning for WiFi networks...");
  int n = WiFi.scanNetworks();
  if (n == 0) {
    Serial.println("No networks found");
  } else {
    Serial.print(n);
    Serial.println(" networks found:");
    for (int i = 0; i < n; ++i) {
      Serial.print("  ");
      Serial.print(i + 1);
      Serial.print(": ");
      Serial.print(WiFi.SSID(i));
      Serial.print(" (");
      Serial.print(WiFi.RSSI(i));
      Serial.println(" dBm)");
    }
  }
  Serial.println();
}

void connectWiFi() {
  if (WiFi.status() == WL_CONNECTED) {
    return; // Already connected
  }
  
  Serial.print("Connecting to WiFi: ");
  Serial.println(WIFI_SSID);
  
  WiFi.mode(WIFI_STA);
  WiFi.disconnect();
  delay(100);
  
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  
  int attempts = 0;
  while (WiFi.status() != WL_CONNECTED && attempts < 30) {
    delay(500);
    Serial.print(".");
    attempts++;
  }
  
  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("\n WiFi connected!");
    Serial.print("IP: ");
    Serial.println(WiFi.localIP());
  } else {
    Serial.println("\n WiFi connection failed!");
    Serial.print("Status: ");
    Serial.println(WiFi.status());
  }
}

void connectMQTT() {
  while (!mqtt.connected()) {
    Serial.print("Connecting to MQTT broker at ");
    Serial.print(MQTT_BROKER);
    Serial.print(":");
    Serial.print(MQTT_PORT);
    Serial.print("...");
    if (mqtt.connect(DEVICE_NAME)) {
      Serial.println("  connected!");
    } else { 
      Serial.print(" failed! Error code: "); 
      Serial.println(mqtt.state()); 
      Serial.println("Check:");
      Serial.println("  1. MQTT broker IP is correct");
      Serial.println("  2. Laptop and ESP32 on same WiFi");
      Serial.println("  3. MQTT broker is running");
      delay(5000); // Wait longer before retry
    }
  }
}

double ts_unix() {
  struct timeval tv; 
  gettimeofday(&tv, nullptr);
  return (double)tv.tv_sec + (double)tv.tv_usec / 1e6;
}

float simulated_voltage() {
  static float v = 0.0f, dv = 0.07f;
  v += dv;
  if (v >= 3.3f) { v = 3.3f; dv = -dv; }
  if (v <= 0.0f) { v = 0.0f; dv = -dv; }
  v += random(-20, 21) / 1000.0f; // ±0.020V noise
  if (v < 0.0f) v = 0.0f;
  if (v > 3.3f) v = 3.3f;
  return v;
}

float simulated_current(float voltage) {
  return voltage * 0.04f + random(-5, 6) / 1000.0f; // ±0.005A noise
}

void setup() {
  Serial.begin(115200);
  delay(200);
  randomSeed(esp_random());

  scanNetworks();
  connectWiFi();
  configTime(0, 0, "pool.ntp.org", "time.nist.gov");

  mqtt.setServer(MQTT_BROKER, MQTT_PORT);
  
  Serial.println("ESP32 Lab-OS sensor ready!");
  Serial.print("Publishing to: ");
  Serial.println(MQTT_TOPIC);
}

void loop() {
  // Only try to connect if not already connected
  if (WiFi.status() != WL_CONNECTED) {
    connectWiFi();
    delay(100); // Small delay to avoid rapid retries
    return; // Don't proceed until WiFi is connected
  }
  
  if (!mqtt.connected()) {
    connectMQTT();
    return; // Don't proceed until MQTT is connected
  }
  
  mqtt.loop();

  float voltage = simulated_voltage();
  float current = simulated_current(voltage);

  StaticJsonDocument<256> doc;
  doc["idn"] = "ESP32,SENSOR,DEMO,1.0";
  doc["voltage"] = voltage;
  doc["current"] = current;
  doc["ts"] = ts_unix();
  doc["device"] = DEVICE_NAME;

  JsonObject units = doc.createNestedObject("units");
  units["voltage"] = "V";
  units["current"] = "A";

  char payload[256];
  serializeJson(doc, payload);

  mqtt.publish(MQTT_TOPIC, payload);
  Serial.println(payload);

  delay(1000);
}
