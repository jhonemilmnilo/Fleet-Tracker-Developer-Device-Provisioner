// Waveshare ESP32-S3-A7670E-4G onboard CH343 (0x1a86:0x55d3) + native Espressif USB-Serial (0x303a)
// Excludes SIMCom A7670E modem ports (0x1e0e:0x9011)
export const ESP32_SERIAL_FILTERS = [
  { usbVendorId: 0x1a86, usbProductId: 0x55d3 },
  { usbVendorId: 0x303a },
];

export const SERIAL_BAUD_RATE = 115_200;
export const MAX_SERIAL_LOG_LINES = 80;
