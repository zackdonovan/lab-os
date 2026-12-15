// Labframe rig firmware for Arduino Uno / Nano (ATmega328P), same protocol as the Pico rig.
//
// Upload with the Arduino IDE (open this folder) or arduino-cli:
//   arduino-cli compile --fqbn arduino:avr:uno firmware/arduino/labframe_rig
//   arduino-cli upload  --fqbn arduino:avr:uno -p /dev/ttyACM0 firmware/arduino/labframe_rig
// Then talk to it at 115200 8N1, one command per line: "*IDN?" -> "LABFRAME,UNO-RIG,0,0.1.0".
// Full protocol: firmware/pico/labframe_rig.py (the Python reference) and docs/hardware-rig.md.
//
// NOTE: opening the serial port resets an Uno/Nano (DTR auto-reset); the host must wait
// about 2 s after opening before the first command.
//
// Wiring:
//   Heater: 5V --- 22 ohm 5 W --- MOSFET drain; source --- GND;
//           D9 --- 220 ohm --- gate; gate --- 10 kohm --- GND (logic-level N-MOSFET, e.g. IRLZ44N)
//   Optional LED: D9 --- 330 ohm --- LED --- GND
//   TMP36 (flat face towards you, legs down: +Vs, Vout, GND): +Vs --- 5V, Vout --- A0, GND --- GND
//   Spare analog inputs: A1, A2 (0..5 V).
//
// The ADC reference is AVcc (the 5 V rail), which on USB power is often 4.6-5.2 V. To keep
// temperatures accurate, the sketch measures the real rail against the internal 1.1 V bandgap
// once a second. Calibrate BANDGAP_V (typically 1.0-1.2 V) with a multimeter for best accuracy.
//
// Untested on a physical board so far: written against the protocol tests of the Pico rig.

#include <Arduino.h>
#include <stdlib.h>
#include <string.h>
#include <ctype.h>
#include <math.h>

#define FIRMWARE_VERSION "0.1.0"

const uint8_t PWM_PIN = 9;
const uint8_t ADC_PINS[3] = {A0, A1, A2};
const float BANDGAP_V = 1.1;
const float DEFAULT_PWM_LIMIT = 0.6;
const float DEFAULT_WATCHDOG_S = 5.0;
const float DEFAULT_TEMP_LIMIT_C = 60.0;
const float REARM_MARGIN_C = 5.0;
const float SENSOR_MIN_C = -45.0;
const float SENSOR_MAX_C = 150.0;
const uint8_t TEMP_SAMPLES = 8;
const uint8_t ERROR_QUEUE_MAX = 10;
const uint8_t MAX_LINE = 128;

float pwmDuty = 0.0;
float pwmLimit = DEFAULT_PWM_LIMIT;
float watchdogS = DEFAULT_WATCHDOG_S;
float tempLimit = DEFAULT_TEMP_LIMIT_C;
int trip = 0;  // 0, or the error code (-301/-302) that latched the heater off
unsigned long lastContactMs = 0;
float vccV = 5.0;
unsigned long lastVccMs = 0;

int errCodes[ERROR_QUEUE_MAX];
uint8_t errCount = 0;

char line[MAX_LINE + 1];
uint8_t lineLen = 0;
bool discarding = false;

// --- error queue ------------------------------------------------------------------
const char *errorMessage(int code) {
  switch (code) {
    case -100: return "Command error";
    case -113: return "Undefined header";
    case -222: return "Data out of range";
    case -223: return "Too much data";
    case -224: return "Illegal parameter value";
    case -300: return "Watchdog: no host contact";
    case -301: return "Over temperature";
    case -302: return "Sensor fault";
    case -350: return "Queue overflow";
    default: return "No error";
  }
}

void pushError(int code) {
  if (errCount < ERROR_QUEUE_MAX) {
    errCodes[errCount++] = code;
  } else {
    errCodes[ERROR_QUEUE_MAX - 1] = -350;
  }
}

int popError() {
  if (errCount == 0) return 0;
  int code = errCodes[0];
  for (uint8_t i = 1; i < errCount; i++) errCodes[i - 1] = errCodes[i];
  errCount--;
  return code;
}

// --- hardware ---------------------------------------------------------------------
float readVcc() {
#if defined(__AVR_ATmega328P__) || defined(__AVR_ATmega168__)
  // Measure the internal 1.1 V bandgap against AVcc, then solve for AVcc.
  ADMUX = _BV(REFS0) | _BV(MUX3) | _BV(MUX2) | _BV(MUX1);
  delay(2);
  ADCSRA |= _BV(ADSC);
  while (bit_is_set(ADCSRA, ADSC)) {
  }
  uint16_t raw = ADC;
  if (raw == 0) return 5.0;
  return BANDGAP_V * 1023.0 / raw;
#else
  return 5.0;
#endif
}

float readAdcVolts(uint8_t ch) {
  return analogRead(ADC_PINS[ch]) * vccV / 1023.0;
}

float readTemperature() {
  float total = 0.0;
  for (uint8_t i = 0; i < TEMP_SAMPLES; i++) total += readAdcVolts(0);
  return (total / TEMP_SAMPLES - 0.5) * 100.0;
}

float rounded2(float x) {
  return floor(x * 100.0 + 0.5) / 100.0;
}

void applyPwm(float duty) {
  pwmDuty = duty;
  analogWrite(PWM_PIN, (int)(duty * 255.0 + 0.5));
}

// --- replies ----------------------------------------------------------------------
void replyFloat(float x, uint8_t decimals) {
  Serial.println(x, decimals);  // println ends in "\r\n"; hosts strip the "\r"
}

// --- parsing ----------------------------------------------------------------------
bool parseNumber(const char *arg, float *out) {
  if (arg == NULL || *arg == '\0') return false;
  char *end;
  double v = strtod(arg, &end);
  while (*end == ' ' || *end == '\t') end++;
  if (end == arg || *end != '\0' || isnan(v) || isinf(v)) return false;
  *out = (float)v;
  return true;
}

bool numberArg(const char *arg, float *out) {
  if (!parseNumber(arg, out)) {
    pushError(-224);
    return false;
  }
  return true;
}

// Uppercase, drop a leading ':', map long-form mnemonics to short ones, drop SYST:ERR:NEXT's NEXT.
void normalizeHeader(const char *in, char *out, size_t outSize) {
  static const char *const longForms[][2] = {
      {"MEASURE", "MEAS"}, {"TEMPERATURE", "TEMP"}, {"INTERNAL", "INT"}, {"VOLTAGE", "VOLT"},
      {"SOURCE", "SOUR"},  {"LIMIT", "LIM"},        {"SYSTEM", "SYST"},  {"WATCHDOG", "WDOG"},
      {"WATC", "WDOG"},    {"ERROR", "ERR"},
  };
  char buf[MAX_LINE + 1];
  size_t n = 0;
  if (*in == ':') in++;
  while (*in && n < MAX_LINE) buf[n++] = toupper((unsigned char)*in++);
  buf[n] = '\0';
  out[0] = '\0';
  if (buf[0] == '*') {
    strncpy(out, buf, outSize - 1);
    out[outSize - 1] = '\0';
    return;
  }
  bool query = n > 0 && buf[n - 1] == '?';
  if (query) buf[--n] = '\0';
  size_t used = 0;
  char *save = buf;
  char *node;
  while ((node = strsep(&save, ":")) != NULL) {
    const char *name = node;
    for (uint8_t i = 0; i < sizeof(longForms) / sizeof(longForms[0]); i++) {
      if (strcmp(node, longForms[i][0]) == 0) name = longForms[i][1];
    }
    size_t len = strlen(name);
    if (used + len + 2 >= outSize) break;
    if (used > 0) out[used++] = ':';
    memcpy(out + used, name, len);
    used += len;
    out[used] = '\0';
  }
  if (strcmp(out, "SYST:ERR:NEXT") == 0) {
    used = 8;
    out[used] = '\0';
  }
  if (query && used + 1 < outSize) {
    out[used++] = '?';
    out[used] = '\0';
  }
}

// --- commands ---------------------------------------------------------------------
void setPwm(const char *arg) {
  float v;
  if (!numberArg(arg, &v)) return;
  if (trip) {
    float t = rounded2(readTemperature());
    if (t >= SENSOR_MIN_C && t <= SENSOR_MAX_C && t <= tempLimit - REARM_MARGIN_C) {
      trip = 0;
    } else {
      if (v > 0) pushError(trip);
      applyPwm(0.0);
      return;
    }
  }
  if (v < 0.0) {
    pushError(-222);
    v = 0.0;
  }
  if (v > pwmLimit) {
    pushError(-222);
    v = pwmLimit;
  }
  applyPwm(v);
}

void handleLine(char *text) {
  while (*text == ' ' || *text == '\t' || *text == '\r') text++;
  size_t len = strlen(text);
  while (len > 0 && (text[len - 1] == ' ' || text[len - 1] == '\t' || text[len - 1] == '\r')) text[--len] = '\0';
  if (len == 0) return;
  lastContactMs = millis();

  char *arg = text;
  while (*arg && *arg != ' ' && *arg != '\t') arg++;
  if (*arg) {
    *arg++ = '\0';
    while (*arg == ' ' || *arg == '\t') arg++;
  }
  char h[40];
  normalizeHeader(text, h, sizeof(h));
  float v;

  if (strcmp(h, "*IDN?") == 0) {
    Serial.println(F("LABFRAME,UNO-RIG,0," FIRMWARE_VERSION));
  } else if (strcmp(h, "*RST") == 0) {
    applyPwm(0.0);
    watchdogS = DEFAULT_WATCHDOG_S;
    errCount = 0;
  } else if (strcmp(h, "*CLS") == 0) {
    errCount = 0;
  } else if (strcmp(h, "*OPC?") == 0) {
    Serial.println(1);
  } else if (strcmp(h, "MEAS:TEMP?") == 0) {
    replyFloat(readTemperature(), 2);
  } else if (strcmp(h, "MEAS:TEMP:INT?") == 0) {
    replyFloat(-999.0, 2);  // no usable on-chip sensor
  } else if (strcmp(h, "MEAS:VOLT?") == 0) {
    long ch = 0;
    bool ok = true;
    if (*arg) {
      char *end;
      ch = strtol(arg, &end, 10);
      ok = end != arg && *end == '\0';
    }
    if (!ok || ch < 0 || ch > 2) {
      pushError(-224);
    } else {
      replyFloat(readAdcVolts((uint8_t)ch), 3);
    }
  } else if (strcmp(h, "SOUR:PWM") == 0) {
    setPwm(arg);
  } else if (strcmp(h, "SOUR:PWM?") == 0) {
    replyFloat(pwmDuty, 4);
  } else if (strcmp(h, "SOUR:PWM:LIM") == 0) {
    if (numberArg(arg, &v)) {
      if (v >= 0.0 && v <= 1.0) {
        pwmLimit = v;
        if (pwmDuty > v) applyPwm(v);
      } else {
        pushError(-222);
      }
    }
  } else if (strcmp(h, "SOUR:PWM:LIM?") == 0) {
    replyFloat(pwmLimit, 4);
  } else if (strcmp(h, "SYST:WDOG") == 0) {
    if (numberArg(arg, &v)) {
      if (v >= 1.0 && v <= 60.0) {
        watchdogS = v;
      } else {
        pushError(-222);
      }
    }
  } else if (strcmp(h, "SYST:WDOG?") == 0) {
    replyFloat(watchdogS, 1);
  } else if (strcmp(h, "TEMP:LIM") == 0) {
    if (numberArg(arg, &v)) {
      if (v >= 0.0 && v <= 100.0) {
        tempLimit = v;
      } else {
        pushError(-222);
      }
    }
  } else if (strcmp(h, "TEMP:LIM?") == 0) {
    replyFloat(tempLimit, 2);
  } else if (strcmp(h, "SYST:ERR?") == 0) {
    int code = popError();
    Serial.print(code);
    Serial.print(F(",\""));
    Serial.print(errorMessage(code));
    Serial.println('"');
  } else {
    pushError(-113);
  }
}

// --- safety -----------------------------------------------------------------------
void tick() {
  unsigned long now = millis();
  if (now - lastVccMs >= 1000) {
    lastVccMs = now;
    vccV = readVcc();
  }
  if (pwmDuty > 0 && (float)(now - lastContactMs) >= watchdogS * 1000.0) {
    applyPwm(0.0);
    pushError(-300);
  }
  float t = rounded2(readTemperature());
  int fault = 0;
  if (t < SENSOR_MIN_C || t > SENSOR_MAX_C) {
    fault = -302;
  } else if (t > tempLimit) {
    fault = -301;
  }
  if (fault) {
    if (pwmDuty > 0) applyPwm(0.0);
    if (trip != fault) {
      trip = fault;
      pushError(fault);
    }
  }
}

// --- Arduino entry points -----------------------------------------------------------
void setup() {
  pinMode(PWM_PIN, OUTPUT);
  applyPwm(0.0);
  Serial.begin(115200);
  vccV = readVcc();
  lastVccMs = millis();
  lastContactMs = millis();
}

void loop() {
  while (Serial.available() > 0) {
    char c = (char)Serial.read();
    if (c == '\n') {
      if (!discarding) {
        line[lineLen] = '\0';
        handleLine(line);
      }
      lineLen = 0;
      discarding = false;
    } else if (!discarding) {
      if (lineLen < MAX_LINE) {
        line[lineLen++] = c;
      } else {
        lineLen = 0;
        discarding = true;
        pushError(-223);
      }
    }
  }
  tick();
}
