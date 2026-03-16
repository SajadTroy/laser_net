// Arduino Audio PWM Driver
int laserPin = 3;

// 1 second (1,000,000 us) / 8000 Hz = 125 microseconds per sample
const unsigned long sampleInterval = 125;
unsigned long lastSampleTime = 0;

// --- CALIBRATION ---
// Adjust this number until the audio sounds clear.
// This stops the laser from completely shutting off during low points in the audio wave.
int laserMinimumBrightness = 80;

void setup()
{
  Serial.begin(115200);
  pinMode(laserPin, OUTPUT);

  // Increase PWM frequency to 31.3 kHz to prevent carrier whine
  TCCR2B = (TCCR2B & 0xF8) | 0x01;
}

void loop()
{
  unsigned long currentMicros = micros();

  // Check if 125 microseconds have passed
  if (currentMicros - lastSampleTime >= sampleInterval)
  {
    // Add the interval rather than resetting to micros() to prevent time-drift!
    lastSampleTime += sampleInterval;

    if (Serial.available() > 0)
    {
      int volume = Serial.read();

      // Map the 0-255 audio wave into the laser's active light-emitting range
      int laserPWM = map(volume, 0, 255, laserMinimumBrightness, 255);

      analogWrite(laserPin, laserPWM);
    }
  }
}