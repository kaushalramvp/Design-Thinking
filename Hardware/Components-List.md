# Prototype hardware

![Illustrated component identification guide](Components.png)

| Quantity | Part | Purpose |
|---|---|---|
| 1 | Arduino UNO R4 Minima | Measures echo time, calculates level and sends serial records |
| 1 | HC-SR04, 5 V | Measures the air gap above the water |
| 1 | HD44780 16×2 LCD with I2C backpack | Displays percentage and status |
| 1 | Three-pin buzzer module | Receives the warning signal on D6 |
| 1 set | Solderless breadboard and jumper wires | Distributes power and connects signals |
| 1 each | USB-C data cable and laptop | Supplies power and runs AquaWatch |

![Wiring with labelled pins](Circuit-Diagram.png)

One breadboard layout uses A30 for buzzer VCC, B30 for the existing 5 V feed to the other modules and C30 for Arduino 5 V. These three holes must share one connected strip. Buzzer ground goes to Arduino GND and I/O to D6. Follow the module labels even if the physical pin order differs from the illustration.

The sketch assumes an active-low module with a separate power input and driver. Verify the driver and input current before connecting a replacement. The [UNO R4 Minima datasheet, section 9.3](https://docs.arduino.cc/resources/datasheets/ABX00080-datasheet.pdf) specifies an 8 mA limit per GPIO. Do not power a bare buzzer from D6. If the LCD flickers, disconnect USB and check the shared 5 V and ground connections before testing again.
