#include <Arduino.h>
#include <Wire.h>
#include <hd44780.h>
#include <hd44780ioClass/hd44780_I2Cexp.h>

// ============================================
//      SMART WATER TANK MANAGEMENT SYSTEM
//                TEAM ARKK
// ============================================


// ============================================
//       CHANGE THESE FOR YOUR CONTAINER
// ============================================

// Distance from sensor to empty water level
const float EMPTY_DISTANCE_CM = 30.0;

// Distance from sensor to full water level
const float FULL_DISTANCE_CM = 5.0;


// ============================================
//              ALERT SETTINGS
// ============================================

// Low water warning below 20%
const int LOW_PERCENT = 20;

// Near-full warning at 90% and above
const int HIGH_PERCENT = 90;

// True for LOW-trigger active buzzer
// False for HIGH-trigger active buzzer
const bool BUZZER_ACTIVE_LOW = true;


// ============================================
//              PIN CONNECTIONS
// ============================================

const int TRIG_PIN = 7;
const int ECHO_PIN = 8;
const int BUZZER_PIN = 6;


// ============================================
//                LCD SETTINGS
// ============================================

// Automatically detects I2C address

hd44780_I2Cexp lcd;

bool lcdReady = false;


// ============================================
//              TIMING SETTINGS
// ============================================

// Sensor measurement interval
const unsigned long SAMPLE_MS = 300;

// Duration of each beep
const unsigned long BEEP_DURATION = 150;

// Low water beep interval
const unsigned long LOW_BEEP_INTERVAL = 2000;

// Near-full beep interval
const unsigned long HIGH_BEEP_INTERVAL = 500;

unsigned long lastSample = 0;
unsigned long beepStart = 0;
unsigned long beepPeriod = 0;


// ============================================
//          ACTIVE BUZZER CONTROL
// ============================================

void buzzer(bool on) {

  if (BUZZER_ACTIVE_LOW) {

    digitalWrite(BUZZER_PIN, on ? LOW : HIGH);

  } else {

    digitalWrite(BUZZER_PIN, on ? HIGH : LOW);
  }
}


// ============================================
//          NON-BLOCKING BEEP TIMER
// ============================================

void updateBuzzer() {

  // Keep buzzer silent when no alert exists

  if (beepPeriod == 0) {

    buzzer(false);
    return;
  }

  unsigned long now = millis();

  // Start the next beep

  if (now - beepStart >= beepPeriod) {

    beepStart = now;
  }

  // Turn buzzer on for 150 milliseconds

  if (now - beepStart < BEEP_DURATION) {

    buzzer(true);

  } else {

    buzzer(false);
  }
}


// ============================================
//          WATER LEVEL ALERT LOGIC
// ============================================

void setAlert(int percent) {

  unsigned long period = 0;

  if (percent >= HIGH_PERCENT) {

    // Fast beeping at 90% and above

    period = HIGH_BEEP_INTERVAL;

  } else if (percent >= 0 &&
             percent < LOW_PERCENT) {

    // Slow beeping below 20%

    period = LOW_BEEP_INTERVAL;

  } else {

    // Normal water level or sensor error

    period = 0;
  }

  // Immediately start a new alert pattern

  if (period != beepPeriod) {

    beepPeriod = period;
    beepStart = millis();
  }

  updateBuzzer();
}


// ============================================
//             LCD DISPLAY FUNCTION
// ============================================

void lcdLine(int row, const char *text) {

  if (!lcdReady) {

    return;
  }

  lcd.setCursor(0, row);

  // Fill the entire row to remove old text

  for (int i = 0; i < 16; i++) {

    if (*text) {

      lcd.write(*text++);

    } else {

      lcd.write(' ');
    }
  }
}


// ============================================
//               ERROR HANDLING
// ============================================

void errorReading(const char *message,
                  const char *hint) {

  // Stop buzzer during sensor errors

  setAlert(-1);

  lcdLine(0, message);
  lcdLine(1, hint);

  Serial.println(message);
}


// ============================================
//          WATER LEVEL MEASUREMENT
// ============================================

void measureTank() {

  // Check calibration values

  if (!(EMPTY_DISTANCE_CM > FULL_DISTANCE_CM &&
        FULL_DISTANCE_CM >= 2.0 &&
        EMPTY_DISTANCE_CM <= 400.0)) {

    errorReading("Invalid calibration",
                 "Check distances");

    return;
  }


  // ==========================================
  //         TRIGGER ULTRASONIC SENSOR
  // ==========================================

  digitalWrite(TRIG_PIN, LOW);

  delayMicroseconds(2);

  digitalWrite(TRIG_PIN, HIGH);

  delayMicroseconds(10);

  digitalWrite(TRIG_PIN, LOW);


  // ==========================================
  //              RECEIVE ECHO
  // ==========================================

  unsigned long duration =
    pulseIn(ECHO_PIN, HIGH, 30000UL);


  // ==========================================
  //          DISTANCE CALCULATION
  // ==========================================

  float distance = duration * 0.0343f / 2.0f;


  // Check for invalid sensor readings

  if (duration == 0 ||
      distance < 2.0 ||
      distance > 400.0) {

    errorReading("Sensor error",
                 "Check HC-SR04");

    return;
  }


  // ==========================================
  //       WATER PERCENTAGE CALCULATION
  // ==========================================

  float level =
    100.0f * (EMPTY_DISTANCE_CM - distance) /
    (EMPTY_DISTANCE_CM - FULL_DISTANCE_CM);

  // Limit percentage between 0 and 100

  level = constrain(level, 0.0f, 100.0f);

  // Round to nearest whole percentage

  int percent = (int)(level + 0.5f);


  // ==========================================
  //              BUZZER UPDATE
  // ==========================================

  setAlert(percent);


  // ==========================================
  //           DETERMINE TANK STATUS
  // ==========================================

  const char *status;

  if (percent < LOW_PERCENT) {

    status = "LOW";

  } else if (percent >= HIGH_PERCENT) {

    status = "NEAR FULL";

  } else {

    status = "NORMAL";
  }


  // ==========================================
  //                LCD OUTPUT
  // ==========================================

  char line[17];

  snprintf(line, sizeof(line),
           "Water: %3d%%", percent);

  lcdLine(0, line);
  lcdLine(1, status);


  // ==========================================
  //       SERIAL OUTPUT FOR WEBSITE
  // ==========================================

  Serial.print("Distance: ");

  Serial.print(distance, 1);

  Serial.print(" cm | Water: ");

  Serial.print(percent);

  Serial.print("% | Status: ");

  Serial.println(status);
}


// ============================================
//                   SETUP
// ============================================

void setup() {

  // Initialise buzzer in OFF state

  digitalWrite(BUZZER_PIN,
               BUZZER_ACTIVE_LOW ? HIGH : LOW);

  pinMode(BUZZER_PIN, OUTPUT);

  buzzer(false);


  // Initialise ultrasonic sensor

  pinMode(TRIG_PIN, OUTPUT);

  pinMode(ECHO_PIN, INPUT);

  digitalWrite(TRIG_PIN, LOW);


  // Start serial communication

  Serial.begin(115200);


  // Initialise LCD

  lcdReady = (lcd.begin(16, 2) == 0);

  if (!lcdReady) {

    Serial.println("LCD not detected");
  }


  // Startup screen

  lcdLine(0, "SMART WATER TANK");
  lcdLine(1, "SYSTEM READY");

  delay(1500);

  lastSample = millis() - SAMPLE_MS;
}


// ============================================
//                 MAIN LOOP
// ============================================

void loop() {

  // Continuously update buzzer timing

  updateBuzzer();

  unsigned long now = millis();


  // Measure water level every 300 milliseconds

  if (now - lastSample >= SAMPLE_MS) {

    lastSample = now;

    measureTank();
  }
}
