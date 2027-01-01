# Smart Water Tank Management System

**Team ARKK** · Aashish, Rahul, Kaushal and Kavin · Artificial Intelligence and Data Science

An overhead tank can be hard to see from the pump switch. This prototype shows the water level on a 16×2 LCD and sends readings to AquaWatch, a dashboard that runs on a laptop. The operator decides when to start or stop the pump.

[Arduino sketch](Arduino/SmartWaterTank/SmartWaterTank.ino) · [Wiring](Hardware/Circuit-Diagram.png) · [Dashboard](Website/) · [Project presentation](Documentation/Project-Presentation.pdf) · [Research paper](Documentation/Research-Paper.pdf)

![AquaWatch showing a simulated near-full reading of 95%](Screenshots/Near-Full-Demo.jpg)

*Dashboard demo with a simulated reading. The [disconnected view](Screenshots/Dashboard.jpg) leaves the percentage blank until a reading arrives.*

## What the operator sees

| Displayed level | LCD | Programmed buzzer pattern | Operator action |
|---|---|---|---|
| 0–19% | LOW | 150 ms every 2 seconds | Plan a refill |
| 20–89% | NORMAL | Silent | Check the level as needed |
| 90–100% | NEAR FULL | 150 ms every half second | Check the pump and stop filling in time |
| Missing or out-of-range echo | Sensor error | Silent | Inspect the sensor and wiring |

**Prototype status.** The team observed distance readings and LCD percentages. The connected buzzer produced clicks during testing, and the LCD briefly flickered and went dark before recovering after a restart. Verify the buzzer type, power connections and alert audibility before relying on the alarm. The system has no automatic pump cutoff.

## Build the monitor

Use the [parts list](Hardware/Components-List.md) and [illustrated circuit](Hardware/Circuit-Diagram.png). Disconnect USB power before changing the wiring.

| Module | Arduino UNO R4 Minima connection |
|---|---|
| HC-SR04 | TRIG to D7, ECHO to D8 |
| 16×2 LCD with I2C backpack | SDA to A4, SCL to A5 |
| 5 V buzzer module with onboard driver | Signal to D6 |
| All three modules | VCC to shared 5 V, GND to common ground |

1. Mount the HC-SR04 above the container, facing straight down. Keep the sensor dry and clear of the walls and inlet stream.
2. In Arduino IDE install the **Arduino UNO R4 Boards** package and **hd44780 by Bill Perry**. Open [SmartWaterTank.ino](Arduino/SmartWaterTank/SmartWaterTank.ino) and select **Arduino UNO R4 Minima** and its USB port.
3. Measure the gap from the sensor face to each water limit. Replace the example values of 30 cm empty and 5 cm full in the sketch. The empty gap must be larger than the full gap. Keep both within 2–400 cm.
4. Upload and open Serial Monitor at **115200 baud**. An example record is `Distance: 15.0 cm | Water: 60% | Status: NORMAL`. Close Serial Monitor before connecting AquaWatch.

## How the reading works

The Arduino triggers a pulse every 300 ms. Sound travels to the water and back, so the sketch divides the travel distance by two.

```text
gap_cm = echo_microseconds × 0.0343 / 2
level_percent = 100 × (empty_gap_cm − gap_cm) / (empty_gap_cm − full_gap_cm)
```

The sketch limits valid readings to 0–100% and rounds them to the nearest integer. With a 30 cm empty gap and a 5 cm full gap, a 15 cm gap gives 60%. This is a percentage of usable water height. For tanks that change width with height, volume needs a separate calibration.

![Data flow from the sensor through the Arduino to the LCD, buzzer and local dashboard](Hardware/Block-Diagram.png)

[View the processing flowchart](Hardware/Flowchart.png)

## Run AquaWatch

Install **Node.js 24 or later**. The compiled interface is included. From the repository root run

```sh
cd Website
node server.mjs
```

Open [localhost:8765](http://localhost:8765/) in Chrome or Edge. Select **Try demo** without hardware, or choose **Connect Arduino** and select the USB port. On Windows you can also use the Start and Stop AquaWatch command files in the Website folder.

- Keep the laptop awake and dashboard open while collecting readings. The server listens only on this computer.
- **Activity** shows 15-minute averages across 1, 6 or 24 hours and exports CSV. Missing readings remain distinct from a valid 0%.
- Enable browser notifications for local alerts. The [alert team screen](Screenshots/Notification-Settings.jpg) supports optional email. Delivery needs internet and a configured sender. See the [website guide](Website/README.md).
- Changing dashboard alert levels does not change the Arduino firmware. Edit both sets of thresholds if they need to match.

See the [low-water screen](Screenshots/Low-Water-Demo.jpg) and the [history chart](Screenshots/History-Demo.jpg) for examples with simulated data.

## Evidence and limitations

The dashboard passed **all 14 automated software tests** covering parsing, alert thresholds, invalid readings, local storage, configuration and server behaviour. Run the tests from the Website folder with `node --test tests/tank.test.mjs tests/server.test.mjs`. These checks do not measure physical accuracy or verify email delivery.

The [measurement worksheet](Dataset/Experimental-Readings.csv) is blank pending ruler measurements. Follow the [test procedure](Dataset/README.md) to record repeatability, level error and alarm behaviour. Measured water savings and long-term outdoor performance remain open questions.

The project supports **SDG 6, Clean Water and Sanitation**, by giving operators an earlier opportunity to stop overflow. Future work includes a moisture-resistant sensor, repeatable calibration trials and verification of the audible alert.

The [research paper](Documentation/Research-Paper.pdf) includes the repository link on page 10, test results on page 11 and a photograph of the prototype on page 12. The LCD shows 50% and NORMAL during the demonstration.
