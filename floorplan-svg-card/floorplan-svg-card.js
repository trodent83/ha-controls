import { HAControlBase, html } from "../ha-control-base.js?v=0.8.1";

const VERSION = new URL(import.meta.url).searchParams.get('v') || '1.1.9';

const TIMELINE_HISTORY_CACHE = new WeakMap();
const TIMELINE_CACHE_TTL_MS = 45000;
const TIMELINE_MIN_THROTTLE_MS = 20000;

/**
 * Pure single-path SVG icon definitions (24x24 viewBox, stroke-only) so room icons render
 * cleanly inside the SVG namespace without nested html() calls or raw HTML interpolation.
 */
const ROOM_ICON_PATHS = {
  sofa:      "M4 11V7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v4M2 11a2 2 0 0 1 2 2v4h16v-4a2 2 0 0 1 4 0v5a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1v-5a2 2 0 0 1 0-2z",
  terrace:   "M12 3L3 10h18L12 3zM12 10v11M4 21h16",
  desk:      "M4.5 4h15A1.5 1.5 0 0 1 21 5.5v7A1.5 1.5 0 0 1 19.5 14h-15A1.5 1.5 0 0 1 3 12.5v-7A1.5 1.5 0 0 1 4.5 4zM8 18h8M12 14v4",
  bed:       "M2 4v16M2 14h20M22 10v10M6 14v-3a2 2 0 0 1 2-2h10a4 4 0 0 1 4 4v1M5.5 10a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0 -3 0",
  dining:    "M4 9h16a1 1 0 0 1 1 1v1a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-1a1 1 0 0 1 1-1zM6 12v7M18 12v7M9 5v4M15 5v4",
  hall:      "M4 21V5l8-2 8 2v16M9 21V9h6v12",
  utensils:  "M4 3v7a3 3 0 0 0 3 3v8M7 3v7M10 3v7a3 3 0 0 1-3 3M17 3v18M17 3c2 0 3 2.5 3 6s-1 5-3 5",
  bath:      "M4 12h16v4a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4v-4zM6 12V6a2 2 0 0 1 4 0",
  toilet:    "M7 3h6v8H7zM5 11h14v2a6 6 0 0 1-6 6h-2a6 6 0 0 1-6-6v-2zM9 19v2h6v-2",
  stairs:    "M3 20h4v-4h4v-4h4V8h4V4h2",
  kids:      "M9 8a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M6 20v-2a6 6 0 0 1 12 0v2",
  tank:      "M7 6h10a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3zM4 12h16M12 6V3",
  flame:     "M12 2c.5 4-4 6-4 10a4 4 0 0 0 8 0c0-2-1-3.5-2-5 0 2-1.5 3-2 3 1-2.5 1.5-5 0-8z",
  wrench:    "M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z",
  bolt:      "M13 2L3 14h8l-1 8 10-12h-8l1-8z",
  shirt:     "M20.38 3.46L16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z",
  washer:    "M6 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM4 7.5h16M8 14a4 4 0 1 0 8 0a4 4 0 1 0 -8 0M10 14c1-1.2 3-1.2 4 0",
  box:       "M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16zM3.27 6.96L12 12.01l8.73-5.05M12 22.08V12",
  waterPipe: "M3 10h10a4 4 0 0 1 4 4v7M3 14h10M15.5 14a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0 -3 0"
};

/**
 * Normalized architectural dark-slate floorplan geometry (420x320, 12.235 m x 10.235 m, English, NO Garage).
 * Exact coordinates match studio_slate_demo_renders.html while keeping semantic room IDs intact.
 */
const FLOOR_PLANS = {
  EG: {
    label: "EG",
    dock: { roomId: "office", room: "Office", x: 175, y: 59, future: false },
    rooms: [
      { id: "living",  name: "Living",  icon: "sofa",     x: 10,  y: 10,  w: 146, h: 122 },
      { id: "terrace", name: "Terrace", icon: "terrace",  x: 161, y: 10,  w: 249, h: 30,  ext: true },
      { id: "office",  name: "Office",  icon: "desk",     x: 161, y: 45,  w: 116, h: 87 },
      { id: "bedroom", name: "Bedroom", icon: "bed",      x: 282, y: 45,  w: 128, h: 87 },
      { id: "dining",  name: "Dining",  icon: "dining",   x: 10,  y: 138, w: 101, h: 172 },
      { id: "hall",    name: "Hall",    icon: "hall",     x: 116, y: 138, w: 191, h: 50 },
      { id: "kitchen", name: "Kitchen", icon: "utensils", x: 116, y: 193, w: 82,  h: 117 },
      { id: "bath",    name: "Bath",    icon: "bath",     x: 203, y: 193, w: 60,  h: 117 },
      { id: "alcove",  name: "",        icon: "",         x: 268, y: 187, w: 39,  h: 60,  linkedTo: "hall" },
      { id: "toilet",  name: "Toilet",  icon: "toilet",   x: 268, y: 252, w: 39,  h: 58 },
      { id: "stairs",  name: "Stairs",  icon: "stairs",   x: 312, y: 138, w: 98,  h: 172, stairs: true }
    ],
    markers: [
      { id: "eg-smoke-liv", kind: "smoke",   label: "EG Living Smoke",  x: 144, y: 22,  entity: "binary_sensor.smoke_alarm_sbs5015498072_00000002_smoke_status" },
      { id: "eg-smoke-off", kind: "smoke",   label: "EG Office Smoke",  x: 265, y: 57,  entity: "binary_sensor.smoke_alarm_sbs5015498072_00000003_smoke_status" },
      { id: "eg-smoke-bed", kind: "smoke",   label: "EG Bedroom Smoke", x: 398, y: 57,  entity: "binary_sensor.smoke_alarm_sbs5015498072_00000004_smoke_status" },
      { id: "eg-smoke-din", kind: "smoke",   label: "EG Dining Smoke",  x: 99,  y: 150, entity: "binary_sensor.smoke_alarm_sbs5015498072_00000005_smoke_status" },
      { id: "eg-smoke-hal", kind: "smoke",   label: "EG Hall Smoke",    x: 295, y: 150, entity: "binary_sensor.smoke_alarm_sbs5015498072_00000001_smoke_status" },
      { id: "eg-smoke-str", kind: "smoke",   label: "Stairs Smoke",     x: 398, y: 150, entity: "binary_sensor.smoke_alarm_sbs5015498072_00000006_smoke_status" },
      { id: "eg-printer",   kind: "info",    glyph: "P", label: "Printer · EG Office", x: 263, y: 89 },
      { id: "eg-tablet",    kind: "info",    glyph: "T", label: "Tab 20 WiFi (Corridor)", x: 159, y: 152 },
      { id: "eg-router",    kind: "info",    glyph: "N", label: "Router (EG Hall Alcove)", x: 296, y: 235 },
      { id: "eg-door",      kind: "opening", label: "Main Door",        x: 398, y: 170, entity: "binary_sensor.main_door" },
      { id: "eg-clim",      kind: "climate", label: "EG Living T/H", zone: "eg",     x: 82,  y: 112, tempEntity: "sensor.eg_temparature_sensor_temperature", humEntity: "sensor.eg_temparature_sensor_humidity" },
      { id: "eg-clim-st",   kind: "climate", label: "EG Stairs T/H", zone: "stairs", x: 361, y: 270, tempEntity: "sensor.stairwell_temperature_sensor_temperature", humEntity: "sensor.stairwell_temperature_sensor_humidity" }
    ]
  },
  OG1: {
    label: "OG1",
    dock: { roomId: "cleaning", room: "Cleaning Room", x: 263, y: 118, future: false },
    rooms: [
      { id: "living",   name: "Living",     icon: "sofa",     x: 10,  y: 10,  w: 146, h: 122 },
      { id: "balcony",  name: "Balcony",    icon: "terrace",  x: 161, y: 10,  w: 249, h: 30,  ext: true },
      { id: "cleaning", name: "Cleaning",   icon: "kids",     x: 161, y: 45,  w: 116, h: 87 },
      { id: "guest",    name: "Guest Room", icon: "bed",      x: 282, y: 45,  w: 128, h: 87 },
      { id: "bedroom",  name: "Bedroom",    icon: "bed",      x: 10,  y: 138, w: 101, h: 172 },
      { id: "hall",     name: "Hall",       icon: "hall",     x: 116, y: 138, w: 191, h: 50 },
      { id: "kitchen",  name: "Kitchen",    icon: "utensils", x: 116, y: 193, w: 82,  h: 117 },
      { id: "bath",     name: "Bath",       icon: "bath",     x: 203, y: 193, w: 60,  h: 117 },
      { id: "alcove",   name: "",           icon: "",         x: 268, y: 187, w: 39,  h: 60,  linkedTo: "hall" },
      { id: "toilet",   name: "Toilet",     icon: "toilet",   x: 268, y: 252, w: 39,  h: 58 },
      { id: "stairs",   name: "Stairs",     icon: "stairs",   x: 312, y: 138, w: 98,  h: 172, stairs: true }
    ],
    markers: [
      { id: "o1-smoke-liv", kind: "smoke",   label: "OG1 Living Smoke",        x: 144, y: 22,  entity: "binary_sensor.smoke_alarm_sbs5015498072_00000007_smoke_status" },
      { id: "o1-smoke-cln", kind: "smoke",   label: "OG1 Cleaning Room Smoke", x: 265, y: 57,  entity: "binary_sensor.smoke_alarm_sbs5015498072_0000000b_smoke_status" },
      { id: "o1-smoke-gst", kind: "smoke",   label: "OG1 Guest Room Smoke",    x: 398, y: 57,  entity: "binary_sensor.smoke_alarm_sbs5015498072_0000000a_smoke_status" },
      { id: "o1-smoke-bed", kind: "smoke",   label: "OG1 Bedroom Smoke",       x: 99,  y: 150, entity: "binary_sensor.smoke_alarm_sbs5015498072_00000008_smoke_status" },
      { id: "o1-smoke-hal", kind: "smoke",   label: "OG1 Hall Smoke",          x: 295, y: 150, entity: "binary_sensor.smoke_alarm_sbs5015498072_00000009_smoke_status" },
      { id: "o1-smoke-str", kind: "smoke",   label: "OG1 Stairs Smoke",        x: 398, y: 150, entity: "binary_sensor.smoke_alarm_sbs5015498072_0000000c_smoke_status" },
      { id: "o1-tablet",    kind: "info",    glyph: "T", future: true, label: "OG1 Tablet (Future)", x: 159, y: 152 },
      { id: "o1-gateway",   kind: "info",    glyph: "N", label: "UniFi Gateway (OG1)", x: 212, y: 163 },
      { id: "o1-clim",      kind: "climate", label: "OG1 Living T/H", zone: "og1", x: 82,  y: 112, tempEntity: "sensor.og_1_temperature_sensor_temperature", humEntity: "sensor.og_1_temperature_sensor_humidity" }
    ]
  },
  OG2: {
    label: "OG2",
    dock: { roomId: "kids", room: "Kids", x: 254, y: 112, future: true },
    rooms: [
      { id: "living",  name: "Living",  icon: "sofa",     x: 10,  y: 10,  w: 146, h: 122 },
      { id: "kids",    name: "Kids",    icon: "kids",     x: 161, y: 10,  w: 116, h: 122 },
      { id: "bedroom", name: "Bedroom", icon: "bed",      x: 282, y: 10,  w: 128, h: 122 },
      { id: "dining",  name: "Dining",  icon: "dining",   x: 10,  y: 138, w: 101, h: 172 },
      { id: "hall",    name: "Hall",    icon: "hall",     x: 116, y: 138, w: 191, h: 50 },
      { id: "kitchen", name: "Kitchen", icon: "utensils", x: 116, y: 193, w: 82,  h: 117 },
      { id: "bath",    name: "Bath",    icon: "bath",     x: 203, y: 193, w: 60,  h: 117 },
      { id: "toilet",  name: "Toilet",  icon: "toilet",   x: 268, y: 193, w: 39,  h: 117 },
      { id: "stairs",  name: "Stairs",  icon: "stairs",   x: 312, y: 138, w: 98,  h: 172, stairs: true }
    ],
    markers: [
      { id: "o2-smoke-liv", kind: "smoke",   label: "OG2 Living Smoke",   x: 144, y: 22 },
      { id: "o2-smoke-kid", kind: "smoke",   label: "OG2 Kids Smoke",     x: 265, y: 22 },
      { id: "o2-smoke-bed", kind: "smoke",   label: "OG2 Bedroom Smoke",  x: 398, y: 22 },
      { id: "o2-smoke-din", kind: "smoke",   label: "OG2 Dining Smoke",   x: 99,  y: 150 },
      { id: "o2-smoke-hal", kind: "smoke",   label: "OG2 Hall Smoke",     x: 295, y: 150 },
      { id: "o2-smoke-str", kind: "smoke",   label: "OG2 Stairs Smoke",   x: 398, y: 150, entity: "binary_sensor.smoke_alarm_sbs5015498072_0000000f_smoke_status" },
      { id: "o2-win-kids",  kind: "opening", label: "Kids Roof Window",    x: 219, y: 24,  roof: true, entity: "binary_sensor.second_floor_livingroom" },
      { id: "o2-win-kitch", kind: "opening", label: "Kitchen Roof Window", x: 157, y: 294, roof: true, entity: "binary_sensor.second_floor_kitchen" },
      { id: "o2-win-bath",  kind: "opening", label: "Bath Roof Window",    x: 233, y: 294, roof: true, entity: "binary_sensor.second_floor_bathroom" },
      { id: "o2-win-toil",  kind: "opening", label: "Toilet Roof Window",  x: 288, y: 294, roof: true, entity: "binary_sensor.second_floor_toilet" },
      { id: "o2-tablet",    kind: "info",    glyph: "T", future: true, label: "OG2 Tablet (Future)", x: 159, y: 152 }
    ]
  },
  UG: {
    label: "UG",
    dock: { roomId: "workshop", room: "Workshop", x: 240, y: 132, future: true, vacuumOnly: true },
    rooms: [
      { id: "tank",     name: "Tank",       icon: "tank",      x: 10,  y: 10,  w: 170, h: 60 },
      { id: "heating",  name: "Heating",    icon: "flame",     x: 10,  y: 75,  w: 170, h: 79 },
      { id: "workshop", name: "Workshop",   icon: "wrench",    x: 185, y: 10,  w: 109, h: 144 },
      { id: "utility",  name: "Electric",   icon: "bolt",      x: 299, y: 10,  w: 111, h: 144 },
      { id: "drying",   name: "Drying",     icon: "shirt",     x: 10,  y: 159, w: 101, h: 151 },
      { id: "hall",     name: "Hall",       icon: "hall",      x: 116, y: 159, w: 191, h: 40 },
      { id: "washroom", name: "Washroom",   icon: "washer",    x: 116, y: 204, w: 64,  h: 106 },
      { id: "storage",  name: "Storage",    icon: "box",       x: 185, y: 204, w: 68,  h: 106 },
      { id: "water",    name: "Water Main", icon: "waterPipe", x: 258, y: 204, w: 49,  h: 106 },
      { id: "stairs",   name: "Stairs",     icon: "stairs",    x: 312, y: 159, w: 98,  h: 151, stairs: true }
    ],
    markers: [
      { id: "ug-smoke-utl", kind: "smoke",   label: "UG Electric Room Smoke", x: 398, y: 22,  entity: "binary_sensor.smoke_alarm_sbs5015498072_00000010_smoke_status" },
      { id: "ug-battery",   kind: "info",    glyph: "B", future: true, label: "Battery & Inverter (Electric Room)", x: 398, y: 82 },
      { id: "ug-smoke-hal", kind: "smoke",   label: "UG Hall Smoke",          x: 295, y: 171, entity: "binary_sensor.smoke_alarm_sbs5015498072_00000011_smoke_status" },
      { id: "ug-smoke-dry", kind: "smoke",   label: "UG Drying Room Smoke",   x: 99,  y: 171, entity: "binary_sensor.smoke_alarm_sbs5015498072_00000012_smoke_status" },
      { id: "ug-co-hall",   kind: "co",      label: "UG Hall CO Sensor",      x: 212, y: 179, entity: "binary_sensor.carbon_monoxide_alarm_sbs5015498072_0000000d_co_status" },
      { id: "ug-leak",      kind: "leak",    label: "Washroom Water Leak",    x: 148, y: 218 },
      { id: "ug-tablet",    kind: "info",    glyph: "T", label: "Redmi 9 (Washroom)", x: 128, y: 257 },
      { id: "ug-door",      kind: "opening", label: "Side Entrance",          x: 24,  y: 173, entity: "binary_sensor.washroom_side_door_sensor" },
      { id: "ug-clim",      kind: "climate", label: "UG Drying T/H", zone: "washroom", x: 60,  y: 292, tempEntity: "sensor.sonoff_snzb_02d_temperature", humEntity: "sensor.sonoff_snzb_02d_humidity" }
    ]
  }
};

const RAIN_CONDITIONS = new Set(["rainy", "pouring", "lightning-rainy", "snowy-rainy", "hail"]);

const APPLIANCE_ACTIVE_STATES = new Set([
  "detecting", "running", "rinsing", "spinning", "drying", "cooling",
  "wrinkle_care", "steam_softening", "refreshing", "cool_down", "pause", "paused", "rinse_hold"
]);
const APPLIANCE_FINISH_STATES = new Set(["end", "finished"]);
const APPLIANCE_ERROR_STATES = new Set(["error", "fault"]);

/**
 * Canonical per-zone Temperature & Humidity limit helper bindings + fallback defaults
 * matching ha-scripts/helpers/climate_limits.yaml and climate_limits_seed_defaults.yaml 1:1.
 */
const CLIMATE_ZONE_LIMITS = {
  eg: {
    label: "EG Living Room",
    tempEntity: "sensor.eg_temparature_sensor_temperature",
    humEntity: "sensor.eg_temparature_sensor_humidity",
    temp: {
      helpers: [
        "input_number.eg_temp_alert_low",
        "input_number.eg_temp_warn_low",
        "input_number.eg_temp_warn_high",
        "input_number.eg_temp_alert_high"
      ],
      defaults: [19.0, 20.0, 22.5, 24.0],
      mins: [5, 5, 10, 10],
      maxs: [30, 30, 35, 38],
      scale: [12, 30],
      step: 0.5,
      decimals: 1,
      unit: "°C"
    },
    hum: {
      helpers: [
        "input_number.eg_hum_alert_low",
        "input_number.eg_hum_warn_low",
        "input_number.eg_hum_warn_high",
        "input_number.eg_hum_alert_high"
      ],
      defaults: [30, 35, 45, 50],
      mins: [10, 15, 20, 25],
      maxs: [80, 80, 85, 95],
      scale: [15, 75],
      step: 1,
      decimals: 0,
      unit: "%"
    }
  },
  og1: {
    label: "OG1 Living Room",
    tempEntity: "sensor.og_1_temperature_sensor_temperature",
    humEntity: "sensor.og_1_temperature_sensor_humidity",
    temp: {
      helpers: [
        "input_number.og1_temp_alert_low",
        "input_number.og1_temp_warn_low",
        "input_number.og1_temp_warn_high",
        "input_number.og1_temp_alert_high"
      ],
      defaults: [19.0, 20.0, 22.5, 24.0],
      mins: [5, 5, 10, 10],
      maxs: [30, 30, 35, 38],
      scale: [12, 30],
      step: 0.5,
      decimals: 1,
      unit: "°C"
    },
    hum: {
      helpers: [
        "input_number.og1_hum_alert_low",
        "input_number.og1_hum_warn_low",
        "input_number.og1_hum_warn_high",
        "input_number.og1_hum_alert_high"
      ],
      defaults: [30, 35, 45, 50],
      mins: [10, 15, 20, 25],
      maxs: [80, 80, 85, 95],
      scale: [15, 75],
      step: 1,
      decimals: 0,
      unit: "%"
    }
  },
  stairs: {
    label: "Stairwell",
    tempEntity: "sensor.stairwell_temperature_sensor_temperature",
    humEntity: "sensor.stairwell_temperature_sensor_humidity",
    temp: {
      helpers: [
        "input_number.stairs_temp_alert_low",
        "input_number.stairs_temp_warn_low",
        "input_number.stairs_temp_warn_high",
        "input_number.stairs_temp_alert_high"
      ],
      defaults: [10.0, 14.0, 22.0, 26.0],
      mins: [2, 4, 10, 12],
      maxs: [28, 30, 35, 38],
      scale: [4, 32],
      step: 0.5,
      decimals: 1,
      unit: "°C"
    },
    hum: {
      helpers: [
        "input_number.stairs_hum_alert_low",
        "input_number.stairs_hum_warn_low",
        "input_number.stairs_hum_warn_high",
        "input_number.stairs_hum_alert_high"
      ],
      defaults: [30, 35, 60, 70],
      mins: [10, 15, 20, 25],
      maxs: [80, 80, 85, 95],
      scale: [15, 85],
      step: 1,
      decimals: 0,
      unit: "%"
    }
  },
  washroom: {
    label: "UG Washroom & Drying",
    tempEntity: "sensor.sonoff_snzb_02d_temperature",
    humEntity: "sensor.sonoff_snzb_02d_humidity",
    temp: {
      helpers: [
        "input_number.washroom_temp_alert_low",
        "input_number.washroom_temp_warn_low",
        "input_number.washroom_temp_warn_high",
        "input_number.washroom_temp_alert_high"
      ],
      defaults: [10.0, 15.0, 22.5, 25.0],
      mins: [2, 4, 10, 12],
      maxs: [28, 30, 35, 38],
      scale: [4, 30],
      step: 0.5,
      decimals: 1,
      unit: "°C"
    },
    hum: {
      helpers: [
        "input_number.washroom_hum_alert_low",
        "input_number.washroom_hum_warn_low",
        "input_number.washroom_hum_warn_high",
        "input_number.washroom_hum_alert_high"
      ],
      defaults: [30, 35, 58, 65],
      mins: [10, 15, 25, 30],
      maxs: [80, 80, 88, 95],
      scale: [15, 85],
      step: 1,
      decimals: 0,
      unit: "%"
    }
  }
};

/**
 * Canonical registry of all 17 registered X-Sense detectors (16 Smoke + 1 CO)
 * matching xsense_overview.yaml and xsense_safety_health.yaml 1:1.
 */
const XSENSE_DEVICES = [
  { id: "01", floor: "EG",  markerId: "eg-smoke-hal", name: "EG Hall",        kind: "smoke", entity: "binary_sensor.smoke_alarm_sbs5015498072_00000001_smoke_status" },
  { id: "02", floor: "EG",  markerId: "eg-smoke-liv", name: "EG Living",      kind: "smoke", entity: "binary_sensor.smoke_alarm_sbs5015498072_00000002_smoke_status" },
  { id: "03", floor: "EG",  markerId: "eg-smoke-off", name: "EG Office",      kind: "smoke", entity: "binary_sensor.smoke_alarm_sbs5015498072_00000003_smoke_status" },
  { id: "04", floor: "EG",  markerId: "eg-smoke-bed", name: "EG Bedroom",     kind: "smoke", entity: "binary_sensor.smoke_alarm_sbs5015498072_00000004_smoke_status" },
  { id: "05", floor: "EG",  markerId: "eg-smoke-din", name: "EG Dining",      kind: "smoke", entity: "binary_sensor.smoke_alarm_sbs5015498072_00000005_smoke_status" },
  { id: "06", floor: "EG",  markerId: "eg-smoke-str", name: "EG Stairs",      kind: "smoke", entity: "binary_sensor.smoke_alarm_sbs5015498072_00000006_smoke_status" },
  { id: "07", floor: "OG1", markerId: "o1-smoke-liv", name: "OG1 Living",     kind: "smoke", entity: "binary_sensor.smoke_alarm_sbs5015498072_00000007_smoke_status" },
  { id: "08", floor: "OG1", markerId: "o1-smoke-bed", name: "OG1 Bedroom",    kind: "smoke", entity: "binary_sensor.smoke_alarm_sbs5015498072_00000008_smoke_status" },
  { id: "09", floor: "OG1", markerId: "o1-smoke-hal", name: "OG1 Hall",       kind: "smoke", entity: "binary_sensor.smoke_alarm_sbs5015498072_00000009_smoke_status" },
  { id: "0a", floor: "OG1", markerId: "o1-smoke-gst", name: "OG1 Guest Room", kind: "smoke", entity: "binary_sensor.smoke_alarm_sbs5015498072_0000000a_smoke_status" },
  { id: "0b", floor: "OG1", markerId: "o1-smoke-cln", name: "OG1 Cleaning",   kind: "smoke", entity: "binary_sensor.smoke_alarm_sbs5015498072_0000000b_smoke_status" },
  { id: "0c", floor: "OG1", markerId: "o1-smoke-str", name: "OG1 Stairs",     kind: "smoke", entity: "binary_sensor.smoke_alarm_sbs5015498072_0000000c_smoke_status" },
  { id: "0f", floor: "OG2", markerId: "o2-smoke-str", name: "OG2 Stairs",     kind: "smoke", entity: "binary_sensor.smoke_alarm_sbs5015498072_0000000f_smoke_status" },
  { id: "0d", floor: "UG",  markerId: "ug-co-hall",   name: "UG Hall CO",     kind: "co",    entity: "binary_sensor.carbon_monoxide_alarm_sbs5015498072_0000000d_co_status" },
  { id: "10", floor: "UG",  markerId: "ug-smoke-utl", name: "UG Electric",    kind: "smoke", entity: "binary_sensor.smoke_alarm_sbs5015498072_00000010_smoke_status" },
  { id: "11", floor: "UG",  markerId: "ug-smoke-hal", name: "UG Hall",        kind: "smoke", entity: "binary_sensor.smoke_alarm_sbs5015498072_00000011_smoke_status" },
  { id: "12", floor: "UG",  markerId: "ug-smoke-dry", name: "UG Drying",      kind: "smoke", entity: "binary_sensor.smoke_alarm_sbs5015498072_00000012_smoke_status" }
];

class FloorplanSvgCard extends HAControlBase {
  static get properties() {
    return {
      ...super.properties,
      config: {},
      _floor: { state: true },
      _layer: { state: true },
      _selectedMarkerId: { state: true },
      _xsenseModalOpen: { state: true },
      _xsenseFilter: { state: true },
      _climateFocus: { state: true },
      _climateModalZone: { state: true },
      _unlatchConfirmArmed: { state: true },
      _tabletQuietFloor: { state: true },
      _tabletQuietModalOpen: { state: true },
      _historySeries: { state: true },
      _optimisticNumbers: { state: true }
    };
  }

  constructor() {
    super();
    this._floor = "EG";
    this._layer = "all";
    this._selectedMarkerId = "";
    this._xsenseModalOpen = false;
    this._xsenseFilter = "all";
    this._climateFocus = "temp";
    this._climateModalZone = "";
    this._unlatchConfirmArmed = false;
    this._unlatchConfirmTimer = null;
    this._tabletQuietFloor = "EG";
    this._tabletQuietModalOpen = false;
    this._historySeries = null;
    this._historyFetchedAt = 0;
    this._historyInFlight = false;
    this._lastTimelineSig = "";
    this._optimisticNumbers = {};
    this._optimisticTimers = new Map();
  }

  get translationPath() {
    return "/local/ha-controls/floorplan-svg-card/translations";
  }

  connectedCallback() {
    super.connectedCallback();
    this._hasConnected = true;
  }

  disconnectedCallback() {
    this._clearUnlatchConfirm();
    if (this._optimisticTimers) {
      for (const timer of this._optimisticTimers.values()) {
        clearTimeout(timer);
      }
      this._optimisticTimers.clear();
    }
    super.disconnectedCallback();
  }

  _clearUnlatchConfirm() {
    if (this._unlatchConfirmTimer) {
      clearTimeout(this._unlatchConfirmTimer);
      this._unlatchConfirmTimer = null;
    }
    if (this._unlatchConfirmArmed) {
      this._unlatchConfirmArmed = false;
    }
  }

  _handleOpenDoorLatch() {
    const states = this.hass?.states || {};
    const doorId = this.config?.door_entity || "sensor.main_door_combined_state";
    const doorNorm = String(states[doorId]?.state || "Unavailable").toLowerCase();
    const canOpen = doorNorm === "locked" || doorNorm === "closed";
    if (!canOpen) {
      this._clearUnlatchConfirm();
      return;
    }
    if (!this._unlatchConfirmArmed) {
      if (this._unlatchConfirmTimer) clearTimeout(this._unlatchConfirmTimer);
      this._unlatchConfirmArmed = true;
      this._unlatchConfirmTimer = setTimeout(() => {
        this._unlatchConfirmTimer = null;
        this._unlatchConfirmArmed = false;
      }, 4000);
      return;
    }
    this._clearUnlatchConfirm();
    if (!this.hass?.callService) return;
    const openScript = this.config?.open_script || "script.door_open_latch";
    const [domain, srv] = openScript.includes(".") ? openScript.split(".", 2) : ["script", openScript];
    if (domain === "script") {
      this.hass.callService("script", "turn_on", { entity_id: openScript });
    } else {
      this.hass.callService(domain, srv, {});
    }
  }

  get translationVersion() {
    return VERSION;
  }

  static async getConfigElement() {
    if (!customElements.get("floorplan-svg-card-editor")) {
      await import(`./floorplan-svg-card-editor.js?v=${VERSION}`);
    }
    return document.createElement("floorplan-svg-card-editor");
  }

  static getStubConfig() {
    return {
      mode: "robot",
      floor: "EG",
      show_toggle: true,
      show_names: false,
      vacuum_only: false
    };
  }

  setConfig(config) {
    if (!config || typeof config !== "object") {
      throw new Error("Invalid floorplan-svg-card configuration");
    }
    this._watchedEntities = null;
    const normFloor = String(config.floor || "EG").toUpperCase();
    const isSafetyHub = (config.mode || "robot") === "safety_hub";
    this.config = {
      ...config,
      mode: config.mode || "robot",
      floor: FLOOR_PLANS[normFloor] ? normFloor : "EG",
      show_toggle: config.show_toggle !== false,
      show_names: config.show_names === true,
      vacuum_only: config.vacuum_only === true,
      show_floor_switcher: isSafetyHub ? true : config.show_floor_switcher === true,
      safety_entity: config.safety_entity !== undefined ? config.safety_entity : "sensor.xsense_safety_issues",
      sbs50_socket_entity: config.sbs50_socket_entity || "switch.wi_fi_power_strip_socket_5"
    };
    if (typeof this.toggleAttribute === "function") {
      this.toggleAttribute("safety-hub", isSafetyHub);
    }
    this._clearUnlatchConfirm();
    this._xsenseModalOpen = false;
    this._xsenseFilter = "all";
    this._climateModalZone = "";
    this._tabletQuietModalOpen = false;
    this._floor = this.config.floor;
    this._tabletQuietFloor = this.config.floor;
    this._layer = this.config.default_layer || "all";
    this._climateFocus = this.config.climate_focus === "hum" ? "hum" : "temp";
    const fp = FLOOR_PLANS[this._floor];
    this._selectedMarkerId = fp.markers[0]?.id || "";
  }

  _getXsenseHealthEntities(entityId) {
    if (!entityId || typeof entityId !== "string") return null;
    const match = entityId.match(/^(.*)_(smoke|co)_status$/);
    if (!match) return null;
    const [, prefix, kind] = match;
    return {
      online: `${prefix}_online_status`,
      battery: `${prefix}_battery_status`,
      fault: `${prefix}_${kind}_fault_status`,
      eol: `${prefix}_end_of_life`
    };
  }

  _getTabletQuietEntities(flKey) {
    const normKey = String(flKey || this.config?.floor || "EG").toUpperCase();
    const flLow = normKey.toLowerCase();
    const isCfgFloor = normKey === String(this.config?.floor || "EG").toUpperCase();
    return {
      modeEnt: (isCfgFloor && this.config?.audio_mode_entity) || `input_select.${flLow}_tablet_audio_mode`,
      activeEnt: (isCfgFloor && this.config?.tablet_quiet_entity) || `binary_sensor.${flLow}_tablet_quiet_active`,
      customEnt: (isCfgFloor && this.config?.custom_quiet_entity) || `input_boolean.${flLow}_tablet_custom_quiet`,
      tabStartEnt: (isCfgFloor && this.config?.tablet_start_entity) || `input_datetime.${flLow}_tablet_quiet_start`,
      tabEndEnt: (isCfgFloor && this.config?.tablet_end_entity) || `input_datetime.${flLow}_tablet_quiet_end`
    };
  }

  _getWatchedEntities(config) {
    const cfg = config || this.config;
    if (!cfg) return [];
    if (this._isWatchedCacheValid(cfg)) return this._watchedEntities;
    const isSelfCfg = cfg === this.config;
    const ents = new Set(super._getWatchedEntities(cfg) || []);
    const addWithHealth = (eid) => {
      if (!eid) return;
      ents.add(eid);
      const h = this._getXsenseHealthEntities(eid);
      if (h) {
        ents.add(h.online);
        ents.add(h.battery);
        ents.add(h.fault);
        ents.add(h.eol);
      }
    };
    const floorsToWatch = cfg?.show_floor_switcher
      ? Object.values(FLOOR_PLANS)
      : [FLOOR_PLANS[(isSelfCfg ? this._floor : null) || cfg?.floor || "EG"] || FLOOR_PLANS.EG];
    for (const fp of floorsToWatch) {
      for (const m of fp.markers) {
        if (m.entity) addWithHealth(m.entity);
        if (m.tempEntity) ents.add(m.tempEntity);
        if (m.humEntity) ents.add(m.humEntity);
      }
    }
    if ((cfg?.mode === "safety" || cfg?.mode === "safety_hub") && cfg?.safety_entity) {
      ents.add(cfg.safety_entity);
    }
    if (cfg?.mode === "safety_hub") {
      for (const dev of XSENSE_DEVICES) addWithHealth(dev.entity);
      [
        cfg.sbs50_socket_entity || "switch.wi_fi_power_strip_socket_5",
        "input_datetime.xsense_sbs50_last_power_cycle",
        cfg.audio_mode_entity,
        cfg.quiet_entity,
        "sensor.main_door_battery",
        "sensor.washroom_side_door_sensor_battery",
        "sensor.office_hp_color_laser_mfp_179fnw_status",
        "sensor.office_hp_color_laser_mfp_179fnw_cyan_level",
        "sensor.office_hp_color_laser_mfp_179fnw_magenta_level",
        "sensor.office_hp_color_laser_mfp_179fnw_yellow_level",
        "sensor.office_hp_color_laser_mfp_179fnw_black_level",
        "sensor.og1_robot_display_state",
        "sensor.og1_robot_battery_level",
        "sensor.front_load_washer_current_status",
        "sensor.dryer_current_status",
        "input_text.washer_finished_time",
        "input_text.dryer_finished_time",
        "binary_sensor.washer_needs_unload",
        "binary_sensor.dryer_needs_unload",
        "binary_sensor.washer_damp_warning"
      ].forEach(e => { if (e) ents.add(e); });
    }
    if (cfg?.mode === "door_camera") {
      [
        cfg.door_entity || "sensor.main_door_combined_state",
        cfg.door_battery_entity || "sensor.main_door_battery",
        cfg.camera_entity || "camera.main_entrance",
        cfg.talk_entity
      ].forEach(e => { if (e) ents.add(e); });
    }
    if (cfg?.mode === "kiosk_control") {
      const kp = cfg.kiosk_prefix || "tab_20_wifi";
      const flLow = String(cfg.floor || "EG").toLowerCase();
      [
        cfg.charger_entity || `switch.${flLow}_tablet_power`,
        `sensor.${kp}_battery`,
        `sensor.${kp}_battery_temperature_2`,
        `binary_sensor.${kp}_plugged_in`,
        `sensor.${kp}_free_memory`,
        `sensor.${kp}_total_memory`,
        `switch.${kp}_screen`,
        `switch.${kp}_screensaver`,
        `switch.${kp}_motion_detection`,
        `switch.${kp}_kiosk_lock`,
        `switch.${kp}_maintenance_mode`,
        `number.${kp}_screen_brightness`,
        `number.${kp}_screen_off_timer`,
        `button.${kp}_load_start_url`,
        `button.${kp}_clear_browser_cache`,
        `button.${kp}_restart_browser`,
        `button.${kp}_bring_to_foreground`,
        `input_boolean.${flLow}_kiosk_face_detection`,
        `input_boolean.${flLow}_kiosk_darkness_screen_off`,
        `input_number.${flLow}_kiosk_face_confidence`,
        `input_number.${flLow}_kiosk_motion_sensitivity`,
        `input_number.${flLow}_kiosk_camera_fps`,
        `input_number.${flLow}_kiosk_darkness_limit`,
        `input_number.${flLow}_kiosk_media_volume`,
        "binary_sensor.quiet_time_active"
      ].forEach(e => ents.add(e));
    }
    if (cfg?.mode === "drying_limits") {
      [
        "sensor.sonoff_snzb_02d_temperature",
        "sensor.sonoff_snzb_02d_humidity",
        "binary_sensor.washroom_side_door_sensor",
        "input_select.washroom_control",
        "climate.kesser_oil_radiator",
        "switch.dehumidifier_power_control",
        "timer.kesser_oil_radiator_timer",
        "input_boolean.dehumidifier_tank_full",
        "input_number.dehumidifier_run_time",
        "input_number.dehumidifier_cleaning_threshold",
        "input_boolean.washroom_auto_dehum_enabled",
        "input_boolean.washroom_auto_heat_enabled",
        "input_number.washroom_auto_dehum_on_hum",
        "input_number.washroom_auto_dehum_off_hum",
        "input_number.washroom_auto_heat_on_temp",
        "input_number.washroom_auto_heat_off_temp",
        "input_number.washroom_freeze_alert_temp",
        "input_number.washroom_max_run_hours",
        "script.dehumidifier_mark_emptied"
      ].forEach(e => ents.add(e));
    }
    if (cfg?.mode === "tablet_quiet" || cfg?.mode === "safety_hub" || cfg?.mode === "safety") {
      [
        cfg.house_enabled_entity || "input_boolean.quiet_time_enabled",
        cfg.house_active_entity || "binary_sensor.quiet_time_active",
        cfg.house_start_entity || "input_datetime.quiet_time_start",
        cfg.house_end_entity || "input_datetime.quiet_time_end",
        cfg.audio_mode_entity,
        cfg.tablet_quiet_entity,
        cfg.custom_quiet_entity,
        cfg.tablet_start_entity,
        cfg.tablet_end_entity
      ].forEach(e => { if (e) ents.add(e); });
      for (const fl of ["eg", "og1", "og2", "ug"]) {
        ents.add(`input_select.${fl}_tablet_audio_mode`);
        ents.add(`binary_sensor.${fl}_tablet_quiet_active`);
        ents.add(`input_boolean.${fl}_tablet_custom_quiet`);
        ents.add(`input_datetime.${fl}_tablet_quiet_start`);
        ents.add(`input_datetime.${fl}_tablet_quiet_end`);
      }
    }
    const addZoneWatched = (zk) => {
      const z = CLIMATE_ZONE_LIMITS[zk];
      if (!z) return;
      ents.add(z.tempEntity);
      ents.add(z.humEntity);
      z.temp.helpers.forEach(h => ents.add(h));
      z.hum.helpers.forEach(h => ents.add(h));
      (z.temp.auto || []).forEach(a => ents.add(a.entity));
      (z.hum.auto || []).forEach(a => ents.add(a.entity));
    };
    if (cfg?.mode === "climate_limits") {
      addZoneWatched(this._resolveClimateZoneKey(cfg.climate_zone, cfg.floor));
    } else if (cfg?.mode === "safety" || cfg?.mode === "safety_hub" || cfg?.mode === "climate") {
      Object.keys(CLIMATE_ZONE_LIMITS).forEach(addZoneWatched);
    }
    ents.add(cfg?.weather_entity || "weather.forecast_home");
    if (cfg?.vacuum_entity) ents.add(cfg.vacuum_entity);
    if (cfg?.battery_entity) ents.add(cfg.battery_entity);
    if (cfg?.output_entity) ents.add(cfg.output_entity);
    if (cfg?.currently_cleaning_entity) ents.add(cfg.currently_cleaning_entity);
    if (cfg?.readonly_entity) ents.add(cfg.readonly_entity);
    if (cfg?.climate_entities && typeof cfg.climate_entities === "object") {
      Object.values(cfg.climate_entities).forEach(e => { if (typeof e === "string" && e) ents.add(e); });
    }
    if (cfg?.marker_entities && typeof cfg.marker_entities === "object") {
      Object.values(cfg.marker_entities).forEach(e => {
        if (typeof e === "string" && e) addWithHealth(e);
        else if (e && typeof e === "object") {
          if (e.temp) ents.add(e.temp);
          if (e.hum) ents.add(e.hum);
          if (e.entity) addWithHealth(e.entity);
        }
      });
    }
    return this._cacheWatchedEntities(cfg, Array.from(ents));
  }

  _isRaining() {
    const wEnt = this.config?.weather_entity || "weather.forecast_home";
    const st = this.hass?.states?.[wEnt]?.state;
    return RAIN_CONDITIONS.has(String(st || "").toLowerCase());
  }

  _getSelectedRoomIds() {
    const out = this.config?.output_entity;
    if (!out || !this.hass?.states?.[out]) return [];
    const raw = this.hass.states[out].state;
    if (!raw || ["unknown", "unavailable", "none"].includes(raw)) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return raw.replace(/[\[\]\s]/g, "").split(",").filter(Boolean);
    }
  }

  _getRoomSegmentId(roomId) {
    const map = this.config?.room_map || {};
    return map[roomId] !== undefined && map[roomId] !== null ? String(map[roomId]) : String(roomId);
  }

  _isRoomCleanable(r, fp) {
    if (!r || r.ext || r.stairs || r.linkedTo || fp?.dock?.future) return false;
    const disabled = Array.isArray(this.config?.disabled_rooms) ? this.config.disabled_rooms : [];
    if (disabled.includes(r.id)) return false;
    const map = this.config?.room_map;
    if (map && typeof map === "object" && Object.keys(map).length > 0) {
      return map[r.id] !== undefined && map[r.id] !== null && map[r.id] !== "" && map[r.id] !== false;
    }
    return true;
  }

  _isReadonly() {
    const ro = this.config?.readonly_entity;
    return Boolean(ro && this.hass?.states?.[ro]?.state === "on");
  }

  _toggleRoom(roomId) {
    if (this.config.mode !== "robot" || this._isReadonly()) return;
    const fp = FLOOR_PLANS[this._floor] || FLOOR_PLANS.EG;
    const rawRoom = fp.rooms.find(rm => rm.id === roomId);
    const targetId = rawRoom?.linkedTo || roomId;
    const roomObj = fp.rooms.find(rm => rm.id === targetId);
    if (!roomObj || !this._isRoomCleanable(roomObj, fp)) return;
    const out = this.config?.output_entity;
    if (!out || !this.hass?.callService) return;
    const segId = this._getRoomSegmentId(targetId);
    const current = this._getSelectedRoomIds();
    const next = current.includes(segId)
      ? current.filter(id => id !== segId)
      : [...current, segId];
    this._writeSelection(out, next);
  }

  _toggleAllRooms() {
    if (this.config.mode !== "robot" || this._isReadonly()) return;
    const out = this.config?.output_entity;
    if (!out || !this.hass?.callService) return;
    const fp = FLOOR_PLANS[this._floor] || FLOOR_PLANS.EG;
    const cleanable = fp.rooms
      .filter(r => this._isRoomCleanable(r, fp))
      .map(r => this._getRoomSegmentId(r.id));
    const current = this._getSelectedRoomIds();
    const allSelected = cleanable.length > 0 && cleanable.every(id => current.includes(id));
    this._writeSelection(out, allSelected ? [] : cleanable);
  }

  _writeSelection(entityId, list) {
    const domain = entityId.startsWith("input_text.") ? "input_text" : "select";
    const service = domain === "input_text" ? "set_value" : "select_option";
    const field = domain === "input_text" ? "value" : "option";
    const numeric = list.map(x => (/^\d+$/.test(x) ? Number(x) : x));
    this.hass.callService(domain, service, {
      entity_id: entityId,
      [field]: JSON.stringify(numeric)
    });
  }

  _loc(key, fallback) {
    const val = this._localize(key);
    return val && val !== key ? val : fallback;
  }

  _getMarkerVisual(m, st) {
    let base = { color: "#38bdf8", shape: "pill", glyph: "", dashed: false };
    if (m.kind === "smoke") base = { color: "#10b981", shape: "circle", glyph: "S", dashed: false };
    else if (m.kind === "co") base = { color: "#a855f7", shape: "diamond", glyph: "CO", dashed: false };
    else if (m.kind === "leak") base = { color: "#06b6d4", shape: "circle", glyph: "W", dashed: false };
    else if (m.kind === "opening") base = { color: "#3b82f6", shape: "square", glyph: m.roof ? "R" : "D", dashed: false };
    else if (m.kind === "info") base = { color: "#94a3b8", shape: "square", glyph: m.glyph || "P", dashed: false };

    if (st.level === "danger") base.color = "#ef4444";
    else if (st.level === "amber") base.color = "#f59e0b";
    else if (st.level === "muted") {
      base.color = "#64748b";
      base.dashed = true;
    }
    return base;
  }

  _evalMarkerState(m, raining) {
    const override = this.config?.marker_entities?.[m.id];
    const entityId = typeof override === "string" ? override : (override?.entity || m.entity);
    const raw = entityId ? this.hass?.states?.[entityId]?.state : undefined;

    if (m.kind === "smoke" || m.kind === "co" || m.kind === "leak") {
      if (!entityId) {
        return { active: false, level: "muted", text: this._loc("unassigned", "Unassigned") };
      }
      if (raw === "on") {
        return { active: true, level: "danger", text: this._loc("alarm", "Alarm") };
      }
      const h = (m.kind === "smoke" || m.kind === "co") ? this._getXsenseHealthEntities(entityId) : null;
      const stMap = this.hass?.states || {};
      if (raw === undefined || raw === "unavailable" || raw === "unknown" || (h && stMap[h.online]?.state === "off")) {
        return { active: true, level: "amber", text: this._loc("offline", "Offline") };
      }
      if (h && stMap[h.eol]?.state === "on") {
        return { active: true, level: "amber", text: this._loc("end_of_life", "End of Life") };
      }
      if (h && stMap[h.fault]?.state === "on") {
        return { active: true, level: "amber", text: this._loc("fault", "Fault") };
      }
      if (h && stMap[h.battery]?.state === "on") {
        return { active: true, level: "amber", text: this._loc("low_battery", "Low Battery") };
      }
      return { active: false, level: "ok", text: "OK" };
    }
    if (m.kind === "opening") {
      if (!entityId || raw === undefined || raw === "unavailable" || raw === "unknown") {
        return { active: false, level: "muted", text: this._loc("offline", "Offline") };
      }
      const open = raw === "on";
      if (open && m.roof && raining) return { active: true, level: "danger", text: this._loc("open_in_rain", "Open in Rain!") };
      if (open) return { active: true, level: "amber", text: this._loc("open", "Open") };
      return { active: false, level: "ok", text: this._loc("closed", "Closed") };
    }
    if (m.kind === "climate") {
      const tEnt = (override && typeof override === "object" ? override.temp : null) || m.tempEntity;
      const hEnt = (override && typeof override === "object" ? override.hum : null) || m.humEntity;
      const tVal = tEnt ? parseFloat(this.hass?.states?.[tEnt]?.state) : NaN;
      const hVal = hEnt ? parseFloat(this.hass?.states?.[hEnt]?.state) : NaN;
      const tStr = !isNaN(tVal) ? `${tVal.toFixed(1)}°` : "—";
      const hStr = !isNaN(hVal) ? `${Math.round(hVal)}%` : "—";
      const cEv = this._evalFloorClimate(m.zone || "living", tVal, hVal);
      const sev = cEv.worst === "danger" ? "danger" : cEv.worst === "amber" ? "amber" : "sky";
      return { active: false, level: sev, text: `${tStr} · ${hStr}` };
    }
    if (m.kind === "info" && m.future) {
      return { active: false, level: "muted", text: this._loc("future_slot", "Future") };
    }
    return { active: false, level: "sky", text: raw || "Ready" };
  }

  _getVisibleMarkers(fp) {
    return fp.markers.filter(m => {
      if (this._layer === "all") return true;
      if (this._layer === "safety") return m.kind === "smoke" || m.kind === "co" || m.kind === "leak";
      if (this._layer === "openings") return m.kind === "opening";
      if (this._layer === "climate") return m.kind === "climate" || m.kind === "info";
      return true;
    });
  }

  _getFloorAlertLevel(floorKey, raining) {
    const fp = FLOOR_PLANS[floorKey];
    if (!fp) return null;
    let highest = null;
    for (const m of fp.markers) {
      if (m.kind === "climate") continue;
      const st = this._evalMarkerState(m, raining);
      if (st.level === "danger") return "danger";
      if (st.active && st.level === "amber") highest = "amber";
    }
    const safetyEnt = this.config?.safety_entity;
    const byFloor = safetyEnt ? this.hass?.states?.[safetyEnt]?.attributes?.by_floor : null;
    if (byFloor && Number(byFloor[floorKey] || 0) > 0) {
      const sev = this.hass?.states?.[safetyEnt]?.attributes?.severity;
      return sev === "alarm" ? "danger" : (highest || "amber");
    }
    return highest;
  }

  _getSafetySummary() {
    if ((this.config?.mode !== "safety" && this.config?.mode !== "safety_hub") || !this.config?.safety_entity) return null;
    const stObj = this.hass?.states?.[this.config.safety_entity];
    if (!stObj) return null;
    const count = parseInt(stObj.state, 10);
    const activeAlarms = Array.isArray(stObj.attributes?.active_alarms) ? stObj.attributes.active_alarms : [];
    const severity = stObj.attributes?.severity || (activeAlarms.length > 0 ? "alarm" : "ok");
    if (activeAlarms.length > 0 || severity === "alarm") {
      return {
        level: "danger",
        text: activeAlarms.length > 0 ? `ALARM: ${activeAlarms.join(", ")}` : `${count || 1} Active Safety Alarm(s)`
      };
    }
    if (!isNaN(count) && count > 0) {
      return { level: "amber", text: `${count} Safety Issue(s)` };
    }
    return null;
  }

  _climateFill(tempVal) {
    if (tempVal === null || isNaN(tempVal)) return "#111b2e";
    if (tempVal < 19 || tempVal > 24) return "rgba(239, 68, 68, 0.25)";
    if (tempVal < 20 || tempVal > 22.5) return "rgba(245, 158, 11, 0.22)";
    return "rgba(16, 185, 129, 0.20)";
  }

  _switchFloor(fl) {
    if (!FLOOR_PLANS[fl]) return;
    this._floor = fl;
    const visible = this._getVisibleMarkers(FLOOR_PLANS[fl]);
    this._selectedMarkerId = visible[0]?.id || FLOOR_PLANS[fl].markers[0]?.id || "";
    this._watchedEntities = null;
    this.requestUpdate();
  }

  _renderSvg(fp, raining, visibleMarkers) {
    const mode = this.config.mode;
    const selected = this._getSelectedRoomIds();
    const cleanable = fp.rooms.filter(r => this._isRoomCleanable(r, fp));
    const activeSegRaw = this.config?.currently_cleaning_entity
      ? this.hass?.states?.[this.config.currently_cleaning_entity]?.state
      : null;
    const parsedSeg = activeSegRaw !== null && activeSegRaw !== undefined && !["unknown", "unavailable", "none"].includes(activeSegRaw)
      ? parseFloat(activeSegRaw)
      : NaN;
    const activeSeg = !isNaN(parsedSeg) && Math.floor(parsedSeg) > 0
      ? String(Math.floor(parsedSeg))
      : null;

    // IMPORTANT: Wrap each mapped SVG fragment in `<svg overflow="visible">` with ZERO nested `html` calls
    // so Lit's HTML5 `<template>` parser instantiates every `<g>/<rect>/<circle>/<text>` inside the SVG namespace.
    const roomEls = fp.rooms.map(r => {
      const targetId = r.linkedTo || r.id;
      const targetRoom = r.linkedTo ? (fp.rooms.find(rm => rm.id === r.linkedTo) || r) : r;
      const segId = this._getRoomSegmentId(targetId);
      const isSelectable = mode === "robot" && this._isRoomCleanable(targetRoom, fp);
      const isSel = isSelectable && selected.includes(segId);
      const seqIdx = !r.linkedTo && isSel ? selected.indexOf(segId) + 1 : 0;
      const isCleaning = mode === "robot" && activeSeg !== null && activeSeg === segId;

      let fill = r.ext ? "#0c1526" : r.stairs ? "#131c30" : "#111b2e";
      let stroke = r.ext ? "#1e3a5f" : "#263248";
      let sw = 1.2;

      if (isCleaning) {
        fill = "rgba(16, 185, 129, 0.30)";
        stroke = "#10b981";
        sw = 2;
      } else if (isSel) {
        fill = "rgba(56, 189, 248, 0.24)";
        stroke = "#38bdf8";
        sw = 2;
      } else if (mode === "climate" && !r.ext && !r.stairs) {
        const cEnt = this.config?.climate_entities?.[targetId];
        const cObj = cEnt ? this.hass?.states?.[cEnt] : null;
        const cTemp = cObj ? parseFloat(cObj.attributes?.current_temperature ?? cObj.state) : NaN;
        fill = this._climateFill(cTemp);
      }

      const cx = r.x + r.w / 2;
      const cy = r.y + r.h / 2;
      const cEnt = mode === "climate" && !r.linkedTo ? this.config?.climate_entities?.[r.id] : null;
      const cObj = cEnt ? this.hass?.states?.[cEnt] : null;
      const cTemp = cObj ? parseFloat(cObj.attributes?.current_temperature ?? cObj.state) : NaN;
      const cTarget = cObj?.attributes?.temperature;
      const showClimate = mode === "climate" && !r.linkedTo && !isNaN(cTemp);
      const showName = Boolean(!r.linkedTo && (this.config.show_names || mode === "climate") && r.name);
      const climateLabel = showClimate
        ? `${cTemp.toFixed(1)}°${cTarget !== undefined ? ` / ${Number(cTarget).toFixed(1)}°` : ""}`
        : "";
      const showSeq = isSel && seqIdx > 0;
      const dockConflict = mode === "robot" && fp.dock && Math.abs(fp.dock.x - (r.x + 12)) < 22 && Math.abs(fp.dock.y - (r.y + 12)) < 22;
      const seqX = dockConflict ? (r.x + r.w - 13) : (r.x + 12);
      const iconPath = (!r.linkedTo && r.icon && ROOM_ICON_PATHS[r.icon]) ? ROOM_ICON_PATHS[r.icon] : "";
      const iconSize = Math.min(20, Math.max(13, Math.floor(Math.min(r.w, r.h) * 0.42)));
      const iconX = cx - iconSize / 2;
      const iconY = (showName || showClimate) ? (cy - iconSize / 2 - 7) : (cy - iconSize / 2);
      const iconColor = isCleaning ? "#a7f3d0" : isSel ? "#bae6fd" : r.ext ? "#475569" : "#64748b";
      const showSeam = r.linkedTo === "hall";
      const nameY = iconPath ? (showClimate ? cy + 8 : cy + 12) : (showClimate ? cy - 4 : cy + 4);
      const climY = iconPath ? (cy + 19) : (cy + 9);

      return html`<svg overflow="visible">
        <g class="fp-room ${isSelectable ? 'selectable' : ''}" @click="${() => isSelectable && this._toggleRoom(targetId)}">
          <rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="4"
                fill="${fill}" stroke="${stroke}" stroke-width="${sw}"
                stroke-dasharray="${r.ext ? '4 3' : 'none'}"></rect>
          <rect x="${r.x + 1.5}" y="${r.y - 2}" width="${Math.max(0, r.w - 3)}" height="5"
                fill="${fill}" stroke="none" display="${showSeam ? 'inline' : 'none'}"></rect>
          <svg x="${iconX}" y="${iconY}" width="${iconSize}" height="${iconSize}" viewBox="0 0 24 24"
               display="${iconPath ? 'inline' : 'none'}">
            <path d="${iconPath}" fill="none" stroke="${iconColor}" stroke-width="1.9"
                  stroke-linecap="round" stroke-linejoin="round"></path>
          </svg>
          <text x="${cx}" y="${nameY}"
                display="${showName ? 'inline' : 'none'}"
                text-anchor="middle" font-size="9.5" font-weight="600"
                fill="${isSel || isCleaning ? '#f8fafc' : '#94a3b8'}">${r.name || ''}</text>
          <text x="${cx}" y="${climY}"
                display="${showClimate ? 'inline' : 'none'}"
                text-anchor="middle" font-size="10" font-weight="700" fill="#bae6fd">${climateLabel}</text>
          <g display="${showSeq ? 'inline' : 'none'}">
            <circle cx="${seqX}" cy="${r.y + 12}" r="8" fill="#0284c7" stroke="#bae6fd" stroke-width="1"></circle>
            <text x="${seqX}" y="${r.y + 15.5}" text-anchor="middle" font-size="9" font-weight="800" fill="#ffffff">${seqIdx || ''}</text>
          </g>
        </g>
      </svg>`;
    });

    const activeRoom = (mode === "robot" && activeSeg !== null)
      ? fp.rooms.find(rm => !rm.linkedTo && !rm.ext && !rm.stairs && this._getRoomSegmentId(rm.id) === activeSeg) || null
      : null;
    const dockEl = mode === "robot" ? html`<svg overflow="visible">
      <g>
        <rect x="${fp.dock.x - 9}" y="${fp.dock.y - 9}" width="18" height="18" rx="4.5"
              fill="#070b14" fill-opacity="0.92"
              stroke="${fp.dock.future ? '#64748b' : '#38bdf8'}" stroke-width="1.5"
              stroke-dasharray="${fp.dock.future ? '3 2' : 'none'}"></rect>
        <circle cx="${fp.dock.x}" cy="${fp.dock.y}" r="${fp.dock.future ? 4 : 5.2}"
                fill="${fp.dock.future ? '#64748b' : '#38bdf8'}"
                fill-opacity="0.28"
                stroke="${fp.dock.future ? '#64748b' : '#38bdf8'}" stroke-width="1.6"
                display="${activeRoom ? 'none' : 'inline'}"></circle>
      </g>
      <g display="${activeRoom ? 'inline' : 'none'}">
        <circle cx="${activeRoom ? activeRoom.x + activeRoom.w / 2 + 16 : 0}"
                cy="${activeRoom ? activeRoom.y + activeRoom.h / 2 - 12 : 0}"
                r="13" fill="#10b981" fill-opacity="0.28" class="fp-radar"></circle>
        <circle cx="${activeRoom ? activeRoom.x + activeRoom.w / 2 + 16 : 0}"
                cy="${activeRoom ? activeRoom.y + activeRoom.h / 2 - 12 : 0}"
                r="6.5" fill="#070d19" stroke="#10b981" stroke-width="2.2"></circle>
      </g>
    </svg>` : "";

    const isSafetyLike = mode === "safety" || mode === "safety_hub";
    const markerEls = isSafetyLike ? visibleMarkers.map(m => {
      const st = this._evalMarkerState(m, raining);
      const isSelected = m.id === this._selectedMarkerId;
      const vis = this._getMarkerVisual(m, st);
      const stroke = isSelected ? "#f8fafc" : vis.color;
      const sw = isSelected ? 2 : 1.4;
      const dash = vis.dashed ? "2.2 1.8" : "none";
      if (m.kind === "climate") {
        return html`<svg overflow="visible">
          <g class="fp-marker" @click="${() => {
            if (this._selectedMarkerId === m.id) {
              this._climateFocus = "temp";
              this._climateModalZone = this._resolveClimateZoneKey(m.zone || "living", this._floor);
            } else {
              this._selectedMarkerId = m.id;
            }
            this.requestUpdate();
          }}">
            <rect x="${m.x - 27}" y="${m.y - 8}" width="54" height="16" rx="6"
                  fill="#070d19" fill-opacity="0.92"
                  stroke="${stroke}" stroke-width="${isSelected ? 1.8 : 1.2}"></rect>
            <text x="${m.x}" y="${m.y + 3}" text-anchor="middle" font-size="8" font-weight="700" fill="${vis.color}">${st.text}</text>
          </g>
        </svg>`;
      }
      const r = isSelected || st.active ? 8 : 7;
      const fs = vis.glyph.length > 1 ? 6.5 : 8;
      if (vis.shape === "diamond") {
        return html`<svg overflow="visible">
          <g class="fp-marker" @click="${() => { this._selectedMarkerId = m.id; this.requestUpdate(); }}">
            <circle cx="${m.x}" cy="${m.y}" r="14" fill="none" stroke="${vis.color}" stroke-width="1.6"
                    class="fp-radar" display="${st.active ? 'inline' : 'none'}"></circle>
            <polygon points="${m.x},${m.y - 8.5} ${m.x + 8.5},${m.y} ${m.x},${m.y + 8.5} ${m.x - 8.5},${m.y}"
                     fill="#070d19" stroke="${stroke}" stroke-width="${sw}" stroke-dasharray="${dash}"></polygon>
            <text x="${m.x}" y="${m.y + 2.4}" text-anchor="middle" font-size="${fs}" font-weight="800"
                  font-family="ui-monospace, SFMono-Regular, Menlo, monospace" fill="${vis.color}">${vis.glyph}</text>
          </g>
        </svg>`;
      }
      if (vis.shape === "square") {
        return html`<svg overflow="visible">
          <g class="fp-marker" @click="${() => { this._selectedMarkerId = m.id; this.requestUpdate(); }}">
            <circle cx="${m.x}" cy="${m.y}" r="14" fill="none" stroke="${vis.color}" stroke-width="1.6"
                    class="fp-radar" display="${st.active ? 'inline' : 'none'}"></circle>
            <rect x="${m.x - 7}" y="${m.y - 7}" width="14" height="14" rx="3"
                  fill="#070d19" stroke="${stroke}" stroke-width="${sw}" stroke-dasharray="${dash}"></rect>
            <text x="${m.x}" y="${m.y + 2.8}" text-anchor="middle" font-size="${fs}" font-weight="800"
                  font-family="ui-monospace, SFMono-Regular, Menlo, monospace" fill="${vis.color}">${vis.glyph}</text>
          </g>
        </svg>`;
      }
      return html`<svg overflow="visible">
        <g class="fp-marker" @click="${() => { this._selectedMarkerId = m.id; this.requestUpdate(); }}">
          <circle cx="${m.x}" cy="${m.y}" r="14" fill="none" stroke="${vis.color}" stroke-width="1.6"
                  class="fp-radar" display="${st.active ? 'inline' : 'none'}"></circle>
          <circle cx="${m.x}" cy="${m.y}" r="${r}" fill="#070d19"
                  stroke="${stroke}" stroke-width="${sw}" stroke-dasharray="${dash}"></circle>
          <text x="${m.x}" y="${m.y + 2.8}" text-anchor="middle" font-size="${fs}" font-weight="800"
                font-family="ui-monospace, SFMono-Regular, Menlo, monospace" fill="${vis.color}">${vis.glyph}</text>
        </g>
      </svg>`;
    }) : [];

    return html`
      <svg class="fp-svg" viewBox="0 0 420 320" preserveAspectRatio="xMidYMid meet" data-cleanable="${cleanable.length}">
        <rect x="2" y="2" width="416" height="316" rx="6" fill="#070d19" stroke="#1e293b" stroke-width="1.5"></rect>
        ${roomEls}
        ${dockEl}
        ${markerEls}
      </svg>
    `;
  }

  _openMoreInfo(entityId) {
    if (!entityId) return;
    this.dispatchEvent(new CustomEvent("hass-more-info", {
      detail: { entityId },
      bubbles: true,
      composed: true
    }));
  }

  _resolveClimateZoneKey(rawZone, floorHint) {
    const z = String(rawZone || "").toLowerCase();
    if (CLIMATE_ZONE_LIMITS[z]) return z;
    if (z === "living") {
      return String(floorHint || this._floor || "EG").toUpperCase() === "OG1" ? "og1" : "eg";
    }
    if (z === "ug") return "washroom";
    if (z === "og1") return "og1";
    return "eg";
  }

  _readZoneThresholds(zoneKey, metricKey) {
    const z = CLIMATE_ZONE_LIMITS[this._resolveClimateZoneKey(zoneKey)];
    const spec = z?.[metricKey];
    if (!spec) return [0, 0, 100, 100];
    const states = this.hass?.states || {};
    return spec.helpers.map((eid, idx) => {
      const n = parseFloat(states[eid]?.state);
      return Number.isFinite(n) ? n : spec.defaults[idx];
    });
  }

  _evalSingleClimateMetric(val, thresholds) {
    if (!Number.isFinite(val)) return "ok";
    const [aLow, wLow, wHigh, aHigh] = thresholds;
    if (val < aLow || val > aHigh) return "danger";
    if (val < wLow || val > wHigh) return "amber";
    return "ok";
  }

  _evalFloorClimate(zone, tempVal, humVal) {
    const zk = this._resolveClimateZoneKey(zone, this._floor);
    const tLim = this._readZoneThresholds(zk, "temp");
    const hLim = this._readZoneThresholds(zk, "hum");
    const tCls = this._evalSingleClimateMetric(tempVal, tLim);
    const hCls = this._evalSingleClimateMetric(humVal, hLim);
    const rank = { ok: 0, amber: 1, danger: 2 };
    const worst = rank[tCls] >= rank[hCls] ? tCls : hCls;
    const colorFor = (c) => c === "danger" ? "#fecaca" : c === "amber" ? "#fde68a" : "#a7f3d0";
    return { worst, tCls, hCls, tCol: colorFor(tCls), hCol: colorFor(hCls) };
  }

  updated(changedProps) {
    super.updated(changedProps);
    if (this.config?.mode === "safety_hub" && this.hass) {
      this._maybeFetchTimelineHistory();
    }
  }

  _appendLiveTimelineStates(seriesMap, trackedIds, states) {
    if (!seriesMap || typeof seriesMap !== "object") return seriesMap;
    let mutated = false;
    const nextMap = { ...seriesMap };
    for (const id of trackedIds) {
      const st = states[id];
      if (!st || ["unavailable", "unknown"].includes(st.state)) continue;
      const curSeries = Array.isArray(nextMap[id]) ? nextMap[id] : [];
      const lastPt = curSeries.length > 0 ? curSeries[curSeries.length - 1] : null;
      const liveTs = st.last_changed || st.last_updated || new Date().toISOString();
      if (!lastPt || lastPt.state !== st.state) {
        nextMap[id] = [
          ...curSeries,
          { entity_id: id, state: st.state, last_changed: liveTs }
        ];
        mutated = true;
      }
    }
    return mutated ? nextMap : seriesMap;
  }

  async _maybeFetchTimelineHistory() {
    if (!this.hass || typeof this.hass.callApi !== "function" || this._historyInFlight) return;
    if (this._hasConnected && !this.isConnected) return;
    const states = this.hass.states || {};
    const trackedIds = [
      "sensor.front_load_washer_current_status",
      "sensor.dryer_current_status",
      "binary_sensor.main_door",
      "binary_sensor.washroom_side_door_sensor",
      "binary_sensor.second_floor_livingroom",
      "binary_sensor.second_floor_kitchen",
      "binary_sensor.second_floor_bathroom",
      "binary_sensor.second_floor_toilet",
      ...XSENSE_DEVICES.map(d => d.entity)
    ];
    const sig = trackedIds.map(id => `${id}:${states[id]?.state ?? ""}:${states[id]?.last_changed ?? ""}`).join("|");
    const nowMs = Date.now();
    const apiKey = this.hass.callApi;
    let cacheEntry = TIMELINE_HISTORY_CACHE.get(apiKey);
    if (!cacheEntry) {
      cacheEntry = { series: null, fetchedAt: 0, inFlight: null };
      TIMELINE_HISTORY_CACHE.set(apiKey, cacheEntry);
    }

    if (cacheEntry.series) {
      if (sig !== this._lastTimelineSig) {
        cacheEntry.series = this._appendLiveTimelineStates(cacheEntry.series, trackedIds, states);
        this._lastTimelineSig = sig;
      }
      const cacheFresh = (nowMs - cacheEntry.fetchedAt) < TIMELINE_CACHE_TTL_MS;
      const throttled = (nowMs - Math.max(this._historyFetchedAt, cacheEntry.fetchedAt)) < TIMELINE_MIN_THROTTLE_MS;
      if (cacheFresh || throttled) {
        if (this._historySeries !== cacheEntry.series) {
          this._historySeries = cacheEntry.series;
        }
        this._historyFetchedAt = cacheEntry.fetchedAt;
        return;
      }
    }

    if (cacheEntry.inFlight) {
      this._historyInFlight = true;
      try {
        const shared = await cacheEntry.inFlight;
        if (shared && (!this._hasConnected || this.isConnected)) {
          this._historyFetchedAt = cacheEntry.fetchedAt;
          this._historySeries = shared;
          this._lastTimelineSig = sig;
        }
      } finally {
        this._historyInFlight = false;
      }
      return;
    }

    this._historyInFlight = true;
    this._lastTimelineSig = sig;
    const fetchPromise = (async () => {
      const startIso = new Date(nowMs - 12 * 3600000).toISOString();
      const filterParam = encodeURIComponent(trackedIds.join(","));
      const resp = await this.hass.callApi(
        "GET",
        `history/period/${encodeURIComponent(startIso)}?filter_entity_id=${filterParam}&minimal_response&no_attributes`
      );
      if (Array.isArray(resp)) {
        const byEntity = {};
        for (const series of resp) {
          if (Array.isArray(series) && series.length > 0 && series[0]?.entity_id) {
            byEntity[series[0].entity_id] = series;
          }
        }
        const merged = this._appendLiveTimelineStates(byEntity, trackedIds, states);
        cacheEntry.fetchedAt = Date.now();
        cacheEntry.series = merged;
        return merged;
      }
      return null;
    })();
    cacheEntry.inFlight = fetchPromise;

    try {
      const byEntity = await fetchPromise;
      if (byEntity && (!this._hasConnected || this.isConnected)) {
        this._historyFetchedAt = cacheEntry.fetchedAt;
        this._historySeries = byEntity;
      }
    } catch {
      // Fall back gracefully to synchronous state/helper timestamps
    } finally {
      if (cacheEntry.inFlight === fetchPromise) {
        cacheEntry.inFlight = null;
      }
      this._historyInFlight = false;
    }
  }

  _getRecentSafetyActivity(raining) {
    const states = this.hass?.states || {};
    const nowMs = Date.now();
    const windowMs = 12 * 3600000;
    const fmtHM = (ms) => {
      const dt = new Date(ms);
      return `${String(dt.getHours()).padStart(2, "0")}:${String(dt.getMinutes()).padStart(2, "0")}`;
    };
    const leftFor = (tsMs) => {
      const age = Math.max(0, Math.min(windowMs, nowMs - tsMs));
      return Math.max(6, Math.min(89, (1 - age / windowMs) * 94));
    };
    const parsePtMs = (pt) => {
      if (!pt) return NaN;
      if (pt.last_changed || pt.last_updated) return new Date(pt.last_changed || pt.last_updated).getTime();
      if (typeof pt.lu === "number") return pt.lu * 1000;
      if (typeof pt.lc === "number") return pt.lc * 1000;
      return NaN;
    };

    const candidates = [
      { floor: "EG",  markerId: "eg-door",      short: "Main",  entity: "binary_sensor.main_door", roof: false },
      { floor: "UG",  markerId: "ug-door",      short: "Side",  entity: "binary_sensor.washroom_side_door_sensor", roof: false },
      { floor: "OG2", markerId: "o2-win-kids",  short: "Kids",  entity: "binary_sensor.second_floor_livingroom", roof: true },
      { floor: "OG2", markerId: "o2-win-kitch", short: "Kitch", entity: "binary_sensor.second_floor_kitchen", roof: true },
      { floor: "OG2", markerId: "o2-win-bath",  short: "Bath",  entity: "binary_sensor.second_floor_bathroom", roof: true },
      { floor: "OG2", markerId: "o2-win-toil",  short: "Toil",  entity: "binary_sensor.second_floor_toilet", roof: true },
      ...XSENSE_DEVICES.map(d => ({ floor: d.floor, markerId: d.markerId, short: d.name.replace(/^(EG|OG1|OG2|UG)\s+/, ""), entity: d.entity, alarm: true }))
    ];

    const events = [];
    const histMap = this._historySeries;

    for (const c of candidates) {
      const st = states[c.entity];
      if (!st || ["unavailable", "unknown"].includes(st.state)) continue;
      const isOn = st.state === "on";
      const series = histMap?.[c.entity];

      if (Array.isArray(series) && series.length > 0) {
        // Extract real 'on' transitions from 12h Recorder history (ignoring restart unavailable -> off noise)
        let lastRealTs = NaN;
        for (let i = 1; i < series.length; i++) {
          const prev = String(series[i - 1]?.state ?? "").toLowerCase();
          const curr = String(series[i]?.state ?? "").toLowerCase();
          const ptMs = parsePtMs(series[i]);
          if (isNaN(ptMs) || ptMs < nowMs - windowMs || ptMs > nowMs + 60000) continue;
          if (curr === "on" && prev !== "on") {
            lastRealTs = ptMs;
          } else if (curr === "off" && prev === "on") {
            lastRealTs = ptMs;
          }
        }
        if (isOn && isNaN(lastRealTs)) {
          const fallbackMs = parsePtMs(series[series.length - 1]) || new Date(st.last_changed || nowMs).getTime();
          lastRealTs = isNaN(fallbackMs) ? nowMs : fallbackMs;
        }
        if (isNaN(lastRealTs)) continue;
        const hhmm = fmtHM(lastRealTs);
        let cls = "ok past";
        let bang = "";
        if (isOn) {
          if (c.alarm || (c.roof && raining)) {
            cls = "danger sh-anim-pulse";
            bang = "!";
          } else {
            cls = "amber";
          }
        }
        events.push({
          floor: c.floor,
          markerId: c.markerId,
          entity: c.entity,
          left: leftFor(lastRealTs),
          sortMs: lastRealTs,
          cls,
          label: `${hhmm} ${c.short}${bang}`,
          title: `${c.floor} · ${c.short} (${isOn ? "Active/Open" : "Cleared/Closed"} at ${hhmm})`
        });
      } else {
        const tsStr = st.last_changed || st.last_updated;
        const tsMs = tsStr ? new Date(tsStr).getTime() : NaN;
        const ageMs = !isNaN(tsMs) ? (nowMs - tsMs) : Infinity;
        if (!isOn && (ageMs < 0 || ageMs > windowMs)) continue;
        const validMs = !isNaN(tsMs) ? tsMs : nowMs;
        const hhmm = fmtHM(validMs);
        let cls = "ok past";
        let bang = "";
        if (isOn) {
          if (c.alarm || (c.roof && raining)) {
            cls = "danger sh-anim-pulse";
            bang = "!";
          } else {
            cls = "amber";
          }
        }
        events.push({
          floor: c.floor,
          markerId: c.markerId,
          entity: c.entity,
          left: leftFor(validMs),
          sortMs: validMs,
          cls,
          label: `${hhmm} ${c.short}${bang}`,
          title: `${c.floor} · ${c.short} (${isOn ? "Active/Open" : "Cleared/Closed"} at ${hhmm})`
        });
      }
    }

    // Washer & Dryer Start / Finish / Error Events (UG Washroom)
    const appliances = [
      {
        short: "Wash",
        name: "Washer",
        entity: "sensor.front_load_washer_current_status",
        finHelper: "input_text.washer_finished_time",
        needsUnloadEntity: "binary_sensor.washer_needs_unload",
        dampEntity: "binary_sensor.washer_damp_warning"
      },
      {
        short: "Dry",
        name: "Dryer",
        entity: "sensor.dryer_current_status",
        finHelper: "input_text.dryer_finished_time",
        needsUnloadEntity: "binary_sensor.dryer_needs_unload",
        dampEntity: null
      }
    ];

    for (const app of appliances) {
      const curState = String(states[app.entity]?.state || "").toLowerCase();
      const isCurrentlyActive = APPLIANCE_ACTIVE_STATES.has(curState);
      const isCurrentlyError = APPLIANCE_ERROR_STATES.has(curState);
      const needsUnload = APPLIANCE_FINISH_STATES.has(curState) || states[app.needsUnloadEntity]?.state === "on";
      const isDamp = Boolean(app.dampEntity && states[app.dampEntity]?.state === "on");
      const series = histMap?.[app.entity];
      const appFinishTimes = [];
      let latestStartMs = NaN;

      if (Array.isArray(series) && series.length > 1) {
        const extracted = [];
        for (let i = 1; i < series.length; i++) {
          const prev = String(series[i - 1]?.state ?? "").toLowerCase();
          const curr = String(series[i]?.state ?? "").toLowerCase();
          const ptMs = parsePtMs(series[i]);
          if (isNaN(ptMs) || ptMs < nowMs - windowMs || ptMs > nowMs + 60000) continue;
          if (["unavailable", "unknown"].includes(prev)) continue;

          if (APPLIANCE_ACTIVE_STATES.has(curr) && !APPLIANCE_ACTIVE_STATES.has(prev)) {
            extracted.push({ kind: "start", tsMs: ptMs });
            latestStartMs = ptMs;
          } else if (APPLIANCE_FINISH_STATES.has(curr) && !APPLIANCE_FINISH_STATES.has(prev)) {
            extracted.push({ kind: "finish", tsMs: ptMs });
            appFinishTimes.push(ptMs);
          } else if (APPLIANCE_ERROR_STATES.has(curr) && !APPLIANCE_ERROR_STATES.has(prev)) {
            extracted.push({ kind: "error", tsMs: ptMs });
          }
        }
        const latestFinishMs = appFinishTimes.length > 0 ? appFinishTimes[appFinishTimes.length - 1] : NaN;
        for (const ev of extracted) {
          const hhmm = fmtHM(ev.tsMs);
          if (ev.kind === "start") {
            const activeRun = isCurrentlyActive && ev.tsMs === latestStartMs;
            events.push({
              floor: "UG",
              markerId: "ug-leak",
              entity: app.entity,
              left: leftFor(ev.tsMs),
              sortMs: ev.tsMs,
              cls: activeRun ? "sky" : "sky past",
              label: `${hhmm} ${app.short} ▶`,
              title: `UG · ${app.name} Started at ${hhmm}`
            });
          } else if (ev.kind === "finish") {
            const isLatestFinish = ev.tsMs === latestFinishMs;
            const cls = isLatestFinish && needsUnload
              ? (isDamp ? "amber" : "ok")
              : "ok past";
            events.push({
              floor: "UG",
              markerId: "ug-leak",
              entity: app.entity,
              left: leftFor(ev.tsMs),
              sortMs: ev.tsMs,
              cls,
              label: `${hhmm} ${app.short} ✓`,
              title: `UG · ${app.name} Finished at ${hhmm}${isLatestFinish && needsUnload ? (isDamp ? " (Damp — Needs Unload)" : " (Needs Unload)") : " (Unloaded)"}`
            });
          } else if (ev.kind === "error") {
            events.push({
              floor: "UG",
              markerId: "ug-leak",
              entity: app.entity,
              left: leftFor(ev.tsMs),
              sortMs: ev.tsMs,
              cls: isCurrentlyError ? "danger sh-anim-pulse" : "amber past",
              label: `${hhmm} ${app.short} !`,
              title: `UG · ${app.name} Error at ${hhmm}`
            });
          }
        }
      } else if (isCurrentlyActive && states[app.entity]?.last_changed) {
        const startMs = new Date(states[app.entity].last_changed).getTime();
        if (!isNaN(startMs) && startMs >= nowMs - windowMs) {
          const hhmm = fmtHM(startMs);
          events.push({
            floor: "UG",
            markerId: "ug-leak",
            entity: app.entity,
            left: leftFor(startMs),
            sortMs: startMs,
            cls: "sky",
            label: `${hhmm} ${app.short} ▶`,
            title: `UG · ${app.name} Started at ${hhmm}`
          });
        }
      }

      // Synchronous helper fallback for today's recorded finish time (HH:MM)
      const finRaw = String(states[app.finHelper]?.state || "").trim();
      if (/^\d{1,2}:\d{2}$/.test(finRaw)) {
        const [hStr, mStr] = finRaw.split(":");
        const finDt = new Date(nowMs);
        finDt.setHours(parseInt(hStr, 10), parseInt(mStr, 10), 0, 0);
        let finMs = finDt.getTime();
        if (finMs > nowMs + 60000) finMs -= 86400000;
        const age = nowMs - finMs;
        const alreadyPlotted = appFinishTimes.some(ms => Math.abs(ms - finMs) < 180000);
        if (!alreadyPlotted && age >= -60000 && age <= windowMs && !isCurrentlyActive) {
          const hhmm = `${String(parseInt(hStr, 10)).padStart(2, "0")}:${mStr}`;
          events.push({
            floor: "UG",
            markerId: "ug-leak",
            entity: app.entity,
            left: leftFor(finMs),
            sortMs: finMs,
            cls: needsUnload ? (isDamp ? "amber" : "ok") : "ok past",
            label: `${hhmm} ${app.short} ✓`,
            title: `UG · ${app.name} Finished at ${hhmm}${needsUnload ? (isDamp ? " (Damp — Needs Unload)" : " (Needs Unload)") : " (Unloaded)"}`
          });
        }
      }
    }

    events.sort((a, b) => a.sortMs - b.sortMs);
    const trimmed = events.slice(-8);
    // Bidirectional anti-overlap spacing so up to 8 pips never collide horizontally
    const minGap = 8.4;
    for (let i = 1; i < trimmed.length; i++) {
      if (trimmed[i].left - trimmed[i - 1].left < minGap) {
        trimmed[i].left = Math.min(90, trimmed[i - 1].left + minGap);
      }
    }
    for (let i = trimmed.length - 2; i >= 0; i--) {
      if (trimmed[i + 1].left - trimmed[i].left < minGap) {
        trimmed[i].left = Math.max(5.5, trimmed[i + 1].left - minGap);
      }
    }
    return trimmed;
  }

  _getXsenseAudit() {
    const states = this.hass?.states || {};
    let onlineCount = 0;
    let issueCount = 0;
    let alarmCount = 0;

    const rows = XSENSE_DEVICES.map(dev => {
      const h = this._getXsenseHealthEntities(dev.entity);
      const alarmSt = states[dev.entity]?.state;
      const onlineSt = h ? states[h.online]?.state : undefined;
      const batSt = h ? states[h.battery]?.state : undefined;
      const faultSt = h ? states[h.fault]?.state : undefined;
      const eolSt = h ? states[h.eol]?.state : undefined;

      const isAlarm = alarmSt === "on";
      const isOnline = onlineSt === "on" || (onlineSt === undefined && alarmSt === "off");
      const isLowBat = batSt === "on";
      const isFault = faultSt === "on";
      const isEol = eolSt === "on";
      const isOffline = !isOnline;

      if (isOnline) onlineCount++;
      if (isAlarm) alarmCount++;
      const hasIssue = isAlarm || isOffline || isLowBat || isFault || isEol;
      if (hasIssue) issueCount++;

      return {
        ...dev,
        isAlarm,
        isOnline,
        isLowBat,
        isFault,
        isEol,
        hasIssue
      };
    });

    const summaryObj = this.config?.safety_entity ? states[this.config.safety_entity] : null;
    const reportedIssues = summaryObj && !isNaN(parseInt(summaryObj.state, 10))
      ? parseInt(summaryObj.state, 10)
      : issueCount;

    return {
      rows,
      total: XSENSE_DEVICES.length,
      onlineCount,
      issueCount: Math.max(issueCount, reportedIssues),
      alarmCount
    };
  }

  _renderFloorScopedDetailCard(fl, raining) {
    const states = this.hass?.states || {};

    if (fl === "EG") {
      const pStatus = states["sensor.office_hp_color_laser_mfp_179fnw_status"]?.state || "Idle";
      const readPct = (eid, fb = 0) => {
        const n = parseFloat(states[eid]?.state);
        return !isNaN(n) ? Math.max(0, Math.min(100, Math.round(n))) : fb;
      };
      const toners = [
        ["C", readPct("sensor.office_hp_color_laser_mfp_179fnw_cyan_level", 100), "c"],
        ["M", readPct("sensor.office_hp_color_laser_mfp_179fnw_magenta_level", 100), "m"],
        ["Y", readPct("sensor.office_hp_color_laser_mfp_179fnw_yellow_level", 100), "y"],
        ["K", readPct("sensor.office_hp_color_laser_mfp_179fnw_black_level", 100), "k"]
      ];
      const minPct = Math.min(...toners.map(([, p]) => p));
      return html`
        <section class="sh-card b-purple">
          <div class="sh-card-head">
            <div class="sh-card-title">
              <ha-icon icon="mdi:printer-outline"></ha-icon>
              <span>Printer · EG Office</span>
            </div>
            <span class="sh-pill ${minPct < 20 ? 'pill-danger' : 'pill-ok'}">${minPct < 20 ? `Low · ${minPct}%` : pStatus}</span>
          </div>
          <div class="sh-g4">
            ${toners.map(([lbl, pct, cls]) => html`
              <button type="button"
                      class="sh-tile btn-tile"
                      style="padding: 7px 4px; gap: 5px;"
                      @click="${() => this._openMoreInfo('sensor.office_hp_color_laser_mfp_179fnw_status')}">
                <span class="sh-xs sh-mono sh-bold sh-bright">${lbl}</span>
                <div class="sh-toner-track">
                  <div class="sh-toner-fill ${pct < 20 ? 'danger' : cls}" style="height: ${pct}%;"></div>
                </div>
                <span class="sh-xs sh-mono">${pct}%</span>
              </button>
            `)}
          </div>
        </section>
      `;
    }

    if (fl === "OG2") {
      const wins = [
        ["Kids", "binary_sensor.second_floor_livingroom"],
        ["Kitchen", "binary_sensor.second_floor_kitchen"],
        ["Bath", "binary_sensor.second_floor_bathroom"],
        ["Toilet", "binary_sensor.second_floor_toilet"]
      ];
      const anyOpen = wins.some(([, e]) => states[e]?.state === "on");
      const rainDanger = raining && anyOpen;
      return html`
        <section class="sh-card ${rainDanger ? 'b-danger' : 'b-ok'}">
          <div class="sh-card-head">
            <div class="sh-card-title">
              <ha-icon icon="${raining ? 'mdi:weather-pouring' : 'mdi:window-closed-variant'}"></ha-icon>
              <span>OG2 Roof Windows</span>
            </div>
            <span class="sh-pill ${rainDanger ? 'pill-danger sh-anim-pulse' : raining ? 'pill-amber' : 'pill-ok'}">
              ${raining ? "Rain Guard" : "Dry"}
            </span>
          </div>
          <div class="sh-g4">
            ${wins.map(([name, eid]) => {
              const open = states[eid]?.state === "on";
              const wet = open && raining;
              return html`
                <button type="button"
                        class="sh-tile btn-tile ${wet ? 't-danger sh-anim-pulse' : open ? 't-amber' : 't-ok'}"
                        style="padding: 10px 4px; gap: 5px;"
                        @click="${() => this._openMoreInfo(eid)}">
                  <ha-icon icon="${wet ? 'mdi:weather-pouring' : open ? 'mdi:window-open-variant' : 'mdi:window-closed-variant'}" style="--mdc-icon-size: 22px;"></ha-icon>
                  <span class="sh-xs sh-bold">${name}</span>
                </button>
              `;
            })}
          </div>
        </section>
      `;
    }

    if (fl === "OG1") {
      const t = parseFloat(states["sensor.og_1_temperature_sensor_temperature"]?.state);
      const h = parseFloat(states["sensor.og_1_temperature_sensor_humidity"]?.state);
      const cEv = this._evalFloorClimate("og1", t, h);
      const rState = states["sensor.og1_robot_display_state"]?.state || "Docked";
      const rBat = states["sensor.og1_robot_battery_level"]?.state;
      return html`
        <section class="sh-card b-sky">
          <div class="sh-card-head">
            <div class="sh-card-title">
              <ha-icon icon="mdi:home-floor-1"></ha-icon>
              <span>OG1 Status</span>
            </div>
            <span class="sh-pill pill-ok">${rState}${rBat && !isNaN(parseFloat(rBat)) ? ` · ${Math.round(parseFloat(rBat))}%` : ""}</span>
          </div>
          <div class="sh-g2">
            <button type="button"
                    class="sh-tile btn-tile ${cEv.worst === 'danger' ? 't-danger' : cEv.worst === 'amber' ? 't-amber' : 't-ok'}"
                    style="padding: 11px 8px; gap: 5px;"
                    title="Tap to configure OG1 Temperature &amp; Humidity limits"
                    @click="${() => { this._climateFocus = 'temp'; this._climateModalZone = 'og1'; }}">
              <div class="sh-row" style="gap: 4px;">
                <span class="sh-pill ${cEv.tCls === 'danger' ? 'pill-danger' : cEv.tCls === 'amber' ? 'pill-amber' : 'pill-ok'}">${!isNaN(t) ? `${t.toFixed(1)}°` : "—"}</span>
                <span class="sh-pill ${cEv.hCls === 'danger' ? 'pill-danger' : cEv.hCls === 'amber' ? 'pill-amber' : 'pill-ok'}">${!isNaN(h) ? `${Math.round(h)}%` : "—"}</span>
              </div>
              <span class="sh-xs sh-mono sh-muted">OG1 Living · Limits ⚙</span>
            </button>
            <div class="sh-tile t-ok" style="padding: 11px 8px; gap: 5px;">
              <ha-icon icon="mdi:robot-vacuum" style="--mdc-icon-size: 22px;"></ha-icon>
              <span class="sh-mono sh-bold sh-bright">OG1 ${rState}</span>
            </div>
          </div>
        </section>
      `;
    }

    // UG Floor Detail Card
    const coAlarm = states["binary_sensor.carbon_monoxide_alarm_sbs5015498072_0000000d_co_status"]?.state === "on";
    const sideOpen = states["binary_sensor.washroom_side_door_sensor"]?.state === "on";
    return html`
      <section class="sh-card ${coAlarm ? 'b-danger' : 'b-teal'}">
        <div class="sh-card-head">
          <div class="sh-card-title">
            <ha-icon icon="mdi:flash-outline"></ha-icon>
            <span>UG Utility &amp; Sensors</span>
          </div>
        </div>
        <div class="sh-g2">
          <div class="sh-tile ${coAlarm ? 't-danger sh-anim-pulse' : 't-ok'}" style="flex-direction: row; gap: 7px; padding: 10px;">
            <ha-icon icon="mdi:molecule-co" style="--mdc-icon-size: 19px;"></ha-icon>
            <span class="sh-bold sh-sm">Hall CO</span>
          </div>
          <div class="sh-tile t-teal" style="flex-direction: row; gap: 7px; padding: 10px;">
            <ha-icon icon="mdi:water-alert-outline" style="--mdc-icon-size: 19px;"></ha-icon>
            <span class="sh-bold sh-sm">Wash Leak</span>
          </div>
          <div class="sh-tile ${sideOpen ? 't-amber' : 't-purple'}" style="flex-direction: row; gap: 7px; padding: 10px;">
            <ha-icon icon="${sideOpen ? 'mdi:door-open' : 'mdi:flash-outline'}" style="--mdc-icon-size: 19px;"></ha-icon>
            <span class="sh-bold sh-sm">${sideOpen ? "Side Open" : "Utility"}</span>
          </div>
          <div class="sh-tile t-sky" style="flex-direction: row; gap: 7px; padding: 10px;">
            <ha-icon icon="mdi:pipe-valve" style="--mdc-icon-size: 19px;"></ha-icon>
            <span class="sh-bold sh-sm">Water Main</span>
          </div>
        </div>
      </section>
    `;
  }

  _renderXsenseModal(audit) {
    if (!this._xsenseModalOpen) return html``;
    const states = this.hass?.states || {};
    const sockId = this.config.sbs50_socket_entity || "switch.wi_fi_power_strip_socket_5";
    const sockOn = states[sockId]?.state !== "off";
    const lastCycle = states["input_datetime.xsense_sbs50_last_power_cycle"]?.state;
    const hasCycle = lastCycle && !["unknown", "unavailable", ""].includes(lastCycle);

    const filteredRows = audit.rows.filter(r => {
      if (this._xsenseFilter === "issues") return r.hasIssue;
      if (["EG", "OG1", "OG2", "UG"].includes(this._xsenseFilter)) return r.floor === this._xsenseFilter;
      return true;
    });

    return html`
      <div class="xs-modal-scrim" @click="${(e) => { if (e.target === e.currentTarget) this._xsenseModalOpen = false; }}">
        <div class="xs-modal-panel">
          <div class="sh-card-head">
            <div class="sh-card-title" style="font-size: 14px;">
              <span class="sh-medallion ${audit.alarmCount > 0 ? 'm-danger sh-anim-pulse' : audit.issueCount > 0 ? 'm-amber' : ''}">
                <ha-icon icon="${audit.issueCount > 0 ? 'mdi:shield-alert-outline' : 'mdi:shield-check-outline'}"></ha-icon>
              </span>
              <span>X-Sense Safety System · 17 Detectors</span>
            </div>
            <div class="sh-row">
              <span class="sh-pill ${audit.alarmCount > 0 ? 'pill-danger' : audit.issueCount > 0 ? 'pill-amber' : 'pill-ok'}">
                ${audit.onlineCount}/${audit.total} Online · ${audit.issueCount} Issue${audit.issueCount === 1 ? "" : "s"}
              </span>
              <button type="button" class="sh-btn" @click="${() => { this._xsenseModalOpen = false; }}">✕</button>
            </div>
          </div>

          <!-- SBS50 Base Station & Filter Bar -->
          <div class="xs-hub-banner">
            <div class="sh-row" style="gap: 8px;">
              <ha-icon icon="mdi:access-point-network" style="--mdc-icon-size: 18px; color: ${sockOn ? '#10b981' : '#ef4444'};"></ha-icon>
              <div>
                <div class="sh-xs sh-bold sh-bright">SBS50 Base Station · Corridor Power Strip Socket 5</div>
                <div class="sh-xs sh-muted">Auto-watchdog active${hasCycle ? ` · Last recovery: ${lastCycle}` : ""}</div>
              </div>
              <span class="sh-pill ${sockOn ? 'pill-ok' : 'pill-danger'}">${sockOn ? "Power ON" : "Socket OFF!"}</span>
            </div>

            <div class="sh-segmented">
              ${[
                ["all", `All (${audit.total})`],
                ["issues", `Issues (${audit.rows.filter(r => r.hasIssue).length})`],
                ["EG", "EG (6)"],
                ["OG1", "OG1 (6)"],
                ["OG2", "OG2 (1)"],
                ["UG", "UG (4)"]
              ].map(([id, lbl]) => html`
                <button type="button" class="${this._xsenseFilter === id ? 'active' : ''}" @click="${() => { this._xsenseFilter = id; }}">${lbl}</button>
              `)}
            </div>
          </div>

          <!-- 1-Per-Line Scrollable 17-Sensor List (Never Squashed) -->
          <div class="xs-device-list">
            ${filteredRows.length > 0 ? filteredRows.map(dev => html`
              <div class="xs-device-row ${dev.isAlarm ? 'alarm' : dev.hasIssue ? 'warn' : ''}">
                <div class="sh-row" style="gap: 9px; min-width: 0;">
                  <ha-icon icon="${dev.kind === 'co' ? 'mdi:molecule-co' : 'mdi:smoke-detector-variant'}"
                           style="--mdc-icon-size: 19px; color: ${dev.isAlarm ? '#ef4444' : dev.kind === 'co' ? '#a855f7' : '#10b981'};"></ha-icon>
                  <span class="sh-bold sh-bright sh-sm" style="white-space: nowrap;">${dev.name}</span>
                  <span class="sh-pill pill-sky" style="font-size: 9.5px; padding: 1px 6px;">${dev.floor}</span>
                </div>

                <div class="xs-badges-row">
                  <span class="xs-stat-pill ${dev.isAlarm ? 'danger sh-anim-pulse' : 'ok'}" title="Smoke / CO Alarm Status">
                    <ha-icon icon="${dev.kind === 'co' ? 'mdi:molecule-co' : 'mdi:smoke-detector-alert'}"></ha-icon>
                    <span>${dev.isAlarm ? "ALARM" : "Clear"}</span>
                  </span>
                  <span class="xs-stat-pill ${dev.isLowBat ? 'danger' : 'ok'}" title="Battery Status">
                    <ha-icon icon="${dev.isLowBat ? 'mdi:battery-alert' : 'mdi:battery'}"></ha-icon>
                    <span>${dev.isLowBat ? "Low" : "Bat"}</span>
                  </span>
                  <span class="xs-stat-pill ${dev.isOnline ? 'ok' : 'danger'}" title="RF / Hub Connectivity">
                    <ha-icon icon="${dev.isOnline ? 'mdi:wifi' : 'mdi:wifi-off'}"></ha-icon>
                    <span>${dev.isOnline ? "Online" : "Offline"}</span>
                  </span>
                  <span class="xs-stat-pill ${dev.isFault ? 'warn' : ''}" title="Hardware Fault Sensor">
                    <ha-icon icon="mdi:alert-circle-outline"></ha-icon>
                    <span>${dev.isFault ? "Fault" : "OK"}</span>
                  </span>
                  <span class="xs-stat-pill ${dev.isEol ? 'danger' : ''}" title="End-of-Life Status">
                    <ha-icon icon="mdi:clock-alert-outline"></ha-icon>
                    <span>${dev.isEol ? "EOL" : "Life"}</span>
                  </span>
                  <button type="button"
                          class="sh-btn"
                          style="padding: 3px 7px; font-size: 10px;"
                          title="Locate sensor on floorplan"
                          @click="${() => {
                            this._floor = dev.floor;
                            this._layer = "all";
                            this._selectedMarkerId = dev.markerId;
                            this._xsenseModalOpen = false;
                          }}">
                    <ha-icon icon="mdi:map-marker-radius-outline"></ha-icon>
                    <span>Map</span>
                  </button>
                </div>
              </div>
            `) : html`
              <div class="xs-device-row" style="justify-content: center; color: #a7f3d0;">
                <ha-icon icon="mdi:check-circle-outline" style="--mdc-icon-size: 18px;"></ha-icon>
                <span class="sh-bold sh-sm">0 X-Sense issues — all 17 detectors healthy</span>
              </div>
            `}
          </div>
        </div>
      </div>
    `;
  }

  _renderSafetyHub() {
    const fl = this._floor;
    const fp = FLOOR_PLANS[fl] || FLOOR_PLANS.EG;
    const raining = this._isRaining();
    const states = this.hass?.states || {};
    const visibleMarkers = this._getVisibleMarkers(fp);
    const selMarker = visibleMarkers.find(m => m.id === this._selectedMarkerId) || visibleMarkers[0] || fp.markers[0];
    const selState = selMarker ? this._evalMarkerState(selMarker, raining) : { level: "ok", text: "OK" };

    const audit = this._getXsenseAudit();
    const roofEntities = [
      "binary_sensor.second_floor_livingroom",
      "binary_sensor.second_floor_kitchen",
      "binary_sensor.second_floor_bathroom",
      "binary_sensor.second_floor_toilet"
    ];
    const openRoofs = roofEntities.filter(e => states[e]?.state === "on").length;
    const rainRoofAlert = raining && openRoofs > 0;
    const mainDoorOpen = states["binary_sensor.main_door"]?.state === "on";
    const coAlarm = states["binary_sensor.carbon_monoxide_alarm_sbs5015498072_0000000d_co_status"]?.state === "on";

    const hasDanger = audit.alarmCount > 0 || rainRoofAlert || coAlarm;
    const hasWarn = !hasDanger && (audit.issueCount > 0 || openRoofs > 0 || mainDoorOpen);
    const stageAccent = hasDanger ? "b-danger" : hasWarn ? "b-amber" : "b-ok";

    const activityPips = this._getRecentSafetyActivity(raining);

    const floorClimateMap = {
      OG1: ["og1", "sensor.og_1_temperature_sensor_temperature", "sensor.og_1_temperature_sensor_humidity"],
      EG:  ["eg", "sensor.eg_temparature_sensor_temperature", "sensor.eg_temparature_sensor_humidity"],
      UG:  ["washroom", "sensor.sonoff_snzb_02d_temperature", "sensor.sonoff_snzb_02d_humidity"]
    };

    const mainDoorBat = parseFloat(states["sensor.main_door_battery"]?.state);
    const sideDoorBat = parseFloat(states["sensor.washroom_side_door_sensor_battery"]?.state);
    const flLow = fl.toLowerCase();
    const floorAudioObj = states[`input_select.${flLow}_tablet_audio_mode`];
    const floorQuietObj = states[`binary_sensor.${flLow}_tablet_quiet_active`];
    const audioMode = floorAudioObj?.state
      || (this.config.audio_mode_entity ? states[this.config.audio_mode_entity]?.state : null)
      || "Auto";
    const quietActive = floorQuietObj
      ? floorQuietObj.state === "on"
      : (this.config.quiet_entity ? states[this.config.quiet_entity]?.state === "on" : false);
    const audioText = audioMode === "Muted"
      ? "Muted ↗"
      : audioMode === "Silent"
        ? "Silent ↗"
        : (quietActive ? "Auto · Quiet ↗" : `${audioMode} ↗`);
    const audioCls = (audioMode === "Muted" || quietActive)
      ? "purple"
      : audioMode === "Silent"
        ? "amber"
        : "ok";

    const xsenseBtnLabel = audit.alarmCount > 0
      ? `ALARM · ${audit.alarmCount} Active`
      : audit.issueCount > 0
        ? `${audit.issueCount} X-Sense Issue${audit.issueCount === 1 ? "" : "s"}`
        : "17 X-Sense · OK";

    return html`
      ${this.renderStyle('floorplan-svg-card.css')}
      <div class="sh-stage">
        <!-- 1. Top Control Bar -->
        <div class="sh-card sh-top-bar">
          <div class="sh-row" style="gap: 9px; flex-wrap: wrap;">
            <span class="sh-medallion ${hasDanger ? 'm-danger sh-anim-pulse' : hasWarn ? 'm-amber' : ''}">
              <ha-icon icon="${hasDanger || hasWarn ? 'mdi:shield-alert-outline' : 'mdi:shield-check-outline'}"></ha-icon>
            </span>

            <div class="sh-segmented">
              ${["OG2", "OG1", "EG", "UG"].map(f => {
                const fLvl = this._getFloorAlertLevel(f, raining);
                return html`
                  <button type="button" class="${fl === f ? 'active' : ''}" @click="${() => this._switchFloor(f)}">
                    <span>${f}</span>
                    ${fLvl ? html`<span class="fp-floor-dot ${fLvl}"></span>` : ''}
                  </button>
                `;
              })}
            </div>

            <div class="sh-segmented">
              ${[
                ["all", this._loc("layer_all", "All")],
                ["safety", this._loc("layer_safety", "Safety")],
                ["openings", this._loc("layer_openings", "Open")],
                ["climate", this._loc("layer_climate", "Info")]
              ].map(([id, lbl]) => html`
                <button type="button" class="${this._layer === id ? 'active' : ''}" @click="${() => {
                  this._layer = id;
                  const vis = this._getVisibleMarkers(fp);
                  if (!vis.some(m => m.id === this._selectedMarkerId)) {
                    this._selectedMarkerId = vis[0]?.id || "";
                  }
                }}">${lbl}</button>
              `)}
            </div>
          </div>

          <div class="sh-row" style="gap: 7px;">
            <span class="sh-pill ${raining ? 'pill-danger sh-anim-pulse' : 'pill-ok'}">
              <ha-icon icon="${raining ? 'mdi:weather-pouring' : 'mdi:white-balance-sunny'}"></ha-icon>
              <span>${raining ? "Rain Guard" : "Dry"}</span>
            </span>
            <button type="button"
                    class="sh-pill clickable ${audit.alarmCount > 0 ? 'pill-danger sh-anim-pulse' : audit.issueCount > 0 ? 'pill-amber' : 'pill-ok'}"
                    title="Click to inspect all 17 X-Sense detectors &amp; SBS50 Base Station"
                    @click="${() => { this._xsenseFilter = 'all'; this._xsenseModalOpen = true; }}">
              <ha-icon icon="mdi:shield-home-outline"></ha-icon>
              <span>${xsenseBtnLabel}</span>
            </button>
          </div>
        </div>

        <!-- 2. Compact Recent Activity Rail (-12h ... NOW) -->
        <section class="sh-card ${stageAccent} sh-rail-card">
          <div class="sh-row-between">
            <span class="sh-card-title" style="font-size: 11.5px;">
              <ha-icon icon="mdi:clock-outline"></ha-icon>
              <span>Recent Activity · Last 12h</span>
            </span>
            <span class="sh-xs sh-mono sh-soft">Click pip to inspect floor &amp; sensor</span>
          </div>
          <div class="sh-rail-wrap">
            <div class="sh-rail-past"></div>
            <div class="sh-rail-tick" style="left: 25%;"></div>
            <div class="sh-rail-tick" style="left: 50%;"></div>
            <div class="sh-rail-tick" style="left: 75%;"></div>
            <div class="sh-rail-now"></div>
            <span class="sh-rail-lbl" style="left: 8px;">-12h</span>
            <span class="sh-rail-lbl" style="left: 25%; transform: translateX(-50%);">-9h</span>
            <span class="sh-rail-lbl" style="left: 50%; transform: translateX(-50%);">-6h</span>
            <span class="sh-rail-lbl" style="left: 75%; transform: translateX(-50%);">-3h</span>
            <span class="sh-rail-lbl now" style="left: 94%;">NOW</span>
            ${activityPips.length > 0 ? activityPips.map(ev => html`
              <button type="button"
                      class="sh-rail-pip ${ev.cls}"
                      style="left: ${ev.left.toFixed(1)}%;"
                      title="${ev.title}"
                      @click="${() => {
                        if (this._floor === ev.floor && this._selectedMarkerId === ev.markerId && ev.entity) {
                          this._openMoreInfo(ev.entity);
                        } else {
                          this._floor = ev.floor;
                          this._layer = "all";
                          this._selectedMarkerId = ev.markerId;
                        }
                      }}">
                ${ev.label}
              </button>
            `) : html`
              <span class="sh-rail-pip ok past" style="left: 50%; cursor: default;">All sensors quiet · 12h</span>
            `}
          </div>
        </section>

        <!-- 3. 2-Column Main Stage -->
        <div class="sh-main-grid">
          <!-- LEFT: Unobstructed SVG Safety Map + Legend + Live Divider -->
          <section class="sh-card ${stageAccent}">
            <div class="fp-canvas" style="min-height: 0;">
              ${this._renderSvg(fp, raining, visibleMarkers)}
            </div>
            <div class="fp-legend" aria-label="Sensor color and shape legend">
              <span class="fp-leg-item"><span class="fp-swatch circle" style="--sw:#10b981">S</span>Smoke</span>
              <span class="fp-leg-item"><span class="fp-swatch diamond" style="--sw:#a855f7"><span>CO</span></span>CO</span>
              <span class="fp-leg-item"><span class="fp-swatch circle" style="--sw:#06b6d4">W</span>Leak</span>
              <span class="fp-leg-item"><span class="fp-swatch square" style="--sw:#3b82f6">D</span>Door/Roof (R)</span>
              <span class="fp-leg-item"><span class="fp-swatch pill" style="--sw:#38bdf8">°·%</span>T/H</span>
              <span class="fp-leg-item"><span class="fp-swatch circle dashed" style="--sw:#64748b"></span>Future</span>
              <span class="fp-leg-item"><span class="fp-swatch dot" style="--sw:#f59e0b"></span>Warn/Open</span>
              <span class="fp-leg-item"><span class="fp-swatch dot" style="--sw:#ef4444"></span>Alarm/Rain</span>
            </div>
            <div class="sh-live-divider">
              <span class="sh-live-line ${selState.level === 'danger' ? 'danger' : selState.level === 'amber' ? 'amber' : ''}"></span>
              <span class="sh-live-pill ${selState.level === 'danger' ? 'danger' : selState.level === 'amber' ? 'amber' : ''}">
                <span class="sh-dot ${selState.level === 'danger' ? 'danger sh-anim-pulse' : selState.level === 'amber' ? 'amber' : 'teal'}"></span>
                <span>${fl} · ${selMarker?.label || "Safety"} · ${selState.text}</span>
              </span>
              <span class="sh-live-line ${selState.level === 'danger' ? 'danger' : selState.level === 'amber' ? 'amber' : ''}"></span>
            </div>
          </section>

          <!-- RIGHT: 4-Floor Tiles + Spotlight + Floor-Scoped Detail Card + Health & Network -->
          <div class="sh-right-col">
            <section class="sh-card b-sky" style="gap: 7px;">
              <div class="sh-g4">
                ${["OG2", "OG1", "EG", "UG"].map(f => {
                  const fAlert = this._getFloorAlertLevel(f, raining);
                  if (f === "OG2") {
                    const cls = fAlert === "danger" ? "t-danger sh-anim-pulse" : fl === f ? "t-sky" : openRoofs > 0 ? "t-amber" : "t-ok";
                    return html`
                      <button type="button" class="sh-tile btn-tile ${cls}" @click="${() => this._switchFloor(f)}">
                        <span class="sh-bold sh-mono sh-bright">${f}</span>
                        <span class="sh-xs sh-mono">${openRoofs > 0 ? `${openRoofs} Open` : "4/4 Shut"}</span>
                        <span class="sh-xs sh-mono sh-muted">Roof</span>
                      </button>
                    `;
                  }
                  const [zone, tEnt, hEnt] = floorClimateMap[f];
                  const tVal = parseFloat(states[tEnt]?.state);
                  const hVal = parseFloat(states[hEnt]?.state);
                  const cEv = this._evalFloorClimate(zone, tVal, hVal);
                  const cls = (fAlert === "danger" || cEv.worst === "danger")
                    ? "t-danger"
                    : fl === f
                      ? "t-sky"
                      : (fAlert === "amber" || cEv.worst === "amber")
                        ? "t-amber"
                        : "t-ok";
                  return html`
                    <button type="button" class="sh-tile btn-tile ${cls}" @click="${() => this._switchFloor(f)}">
                      <span class="sh-bold sh-mono sh-bright">${f}</span>
                      <span class="sh-xs sh-mono" style="color: ${cEv.tCol};">${!isNaN(tVal) ? `${tVal.toFixed(1)}°` : "—"}</span>
                      <span class="sh-xs sh-mono" style="color: ${cEv.hCol};">${!isNaN(hVal) ? `${Math.round(hVal)}%` : "—"}</span>
                    </button>
                  `;
                })}
              </div>

              <div class="sh-hero-spot ${selState.level === 'danger' ? 'danger' : selState.level === 'amber' ? 'amber' : ''}">
                <div class="sh-row-between">
                  <div class="sh-row" style="gap: 8px;">
                    <span class="sh-dot ${selState.level === 'danger' ? 'danger sh-anim-pulse' : selState.level === 'amber' ? 'amber' : 'sky'}"></span>
                    <span class="sh-bold sh-bright sh-sm">${selMarker?.label || "Select sensor"}</span>
                  </div>
                  <div class="sh-row" style="gap: 5px;">
                    ${selMarker?.kind === "climate" ? html`
                      <button type="button"
                              class="sh-btn"
                              style="padding: 2px 8px; font-size: 10px;"
                              @click="${() => {
                                this._climateFocus = "temp";
                                this._climateModalZone = this._resolveClimateZoneKey(selMarker.zone || "living", fl);
                              }}">
                        <ha-icon icon="mdi:tune-variant"></ha-icon>
                        <span>Limits</span>
                      </button>
                    ` : ''}
                    <span class="sh-pill ${selState.level === 'danger' ? 'pill-danger' : selState.level === 'amber' ? 'pill-amber' : 'pill-ok'}">${selState.text}</span>
                    <span class="sh-pill pill-sky">${fl}</span>
                  </div>
                </div>
              </div>
            </section>

            ${this._renderFloorScopedDetailCard(fl, raining)}

            <section class="sh-card b-teal grow" style="gap: 7px;">
              <div class="sh-card-head">
                <div class="sh-card-title">
                  <ha-icon icon="mdi:battery-heart-variant"></ha-icon>
                  <span>Health &amp; Network</span>
                </div>
                <span class="sh-xs sh-mono sh-soft">Tap X-Sense for 17 devices</span>
              </div>
              <div class="sh-g2 grow">
                <button type="button"
                        class="sh-chip-row btn-chip ${!isNaN(mainDoorBat) && mainDoorBat <= 15 ? 'danger' : !isNaN(mainDoorBat) && mainDoorBat <= 35 ? 'amber' : 'ok'}"
                        @click="${() => this._openMoreInfo('sensor.main_door_battery')}">
                  <span class="sh-row sh-xs sh-bold sh-bright"><span class="sh-dot ${!isNaN(mainDoorBat) && mainDoorBat <= 15 ? 'danger' : 'ok'}"></span>Main Door</span>
                  <span class="sh-xs sh-mono">${!isNaN(mainDoorBat) ? `${Math.round(mainDoorBat)}%` : "—"}</span>
                </button>

                <button type="button"
                        class="sh-chip-row btn-chip ${!isNaN(sideDoorBat) && sideDoorBat <= 15 ? 'danger' : !isNaN(sideDoorBat) && sideDoorBat <= 35 ? 'amber' : 'ok'}"
                        @click="${() => this._openMoreInfo('sensor.washroom_side_door_sensor_battery')}">
                  <span class="sh-row sh-xs sh-bold sh-bright"><span class="sh-dot ${!isNaN(sideDoorBat) && sideDoorBat <= 15 ? 'danger' : 'ok'}"></span>Side Door</span>
                  <span class="sh-xs sh-mono">${!isNaN(sideDoorBat) ? `${Math.round(sideDoorBat)}%` : "—"}</span>
                </button>

                <button type="button"
                        class="sh-chip-row btn-chip ${rainRoofAlert ? 'danger' : openRoofs > 0 ? 'amber' : 'ok'}"
                        @click="${() => this._switchFloor('OG2')}">
                  <span class="sh-row sh-xs sh-bold sh-bright"><span class="sh-dot ${rainRoofAlert ? 'danger sh-anim-pulse' : openRoofs > 0 ? 'amber' : 'ok'}"></span>Roof Guard</span>
                  <span class="sh-xs sh-mono">${openRoofs > 0 ? `${openRoofs} Open!` : "4/4"}</span>
                </button>

                <div class="sh-chip-row teal">
                  <span class="sh-row sh-xs sh-bold sh-bright"><span class="sh-dot teal"></span>Wash Leak</span>
                  <span class="sh-xs sh-mono">Ready</span>
                </div>

                <button type="button"
                        class="sh-chip-row btn-chip ${coAlarm ? 'danger' : 'ok'}"
                        @click="${() => this._openMoreInfo('binary_sensor.carbon_monoxide_alarm_sbs5015498072_0000000d_co_status')}">
                  <span class="sh-row sh-xs sh-bold sh-bright"><span class="sh-dot ${coAlarm ? 'danger sh-anim-pulse' : 'ok'}"></span>Hall CO</span>
                  <span class="sh-xs sh-mono">${coAlarm ? "Alarm!" : "OK"}</span>
                </button>

                <div class="sh-chip-row purple">
                  <span class="sh-row sh-xs sh-bold sh-bright"><span class="sh-dot purple"></span>UniFi Net</span>
                  <span class="sh-xs sh-mono">Ready</span>
                </div>

                <button type="button"
                        class="sh-chip-row btn-chip ${audit.alarmCount > 0 ? 'danger' : audit.issueCount > 0 ? 'amber' : 'ok'}"
                        title="Open 17-detector X-Sense Hub Popup"
                        @click="${() => { this._xsenseFilter = 'all'; this._xsenseModalOpen = true; }}">
                  <span class="sh-row sh-xs sh-bold sh-bright"><span class="sh-dot ${audit.alarmCount > 0 ? 'danger sh-anim-pulse' : audit.issueCount > 0 ? 'amber' : 'ok'}"></span>X-Sense</span>
                  <span class="sh-xs sh-mono">${audit.issueCount > 0 ? `${audit.issueCount} Issue!` : `Hub · ${audit.onlineCount}/17 ↗`}</span>
                </button>

                <button type="button"
                        class="sh-chip-row btn-chip ${audioCls}"
                        title="Open ${fl} Tablet Audio &amp; Quiet Period settings"
                        @click="${() => { this._tabletQuietFloor = fl; this._tabletQuietModalOpen = true; }}">
                  <span class="sh-row sh-xs sh-bold sh-bright"><span class="sh-dot ${audioCls}"></span>${`${fl} Audio`}</span>
                  <span class="sh-xs sh-mono">${audioText}</span>
                </button>
              </div>
            </section>
          </div>
        </div>
      </div>

      ${this._renderXsenseModal(audit)}
      ${this._renderClimateModal()}
      ${this._renderTabletQuietModal()}
    `;
  }

  _adjustClimateThreshold(zoneKey, metricKey, idx, delta) {
    if (!this.hass?.callService) return;
    const zk = this._resolveClimateZoneKey(zoneKey);
    const spec = CLIMATE_ZONE_LIMITS[zk]?.[metricKey];
    if (!spec) return;
    const vals = this._readZoneThresholds(zk, metricKey);
    const step = spec.step;
    const entityId = spec.helpers[idx];
    const stObj = this.hass.states?.[entityId];
    const attrMin = Number.isFinite(parseFloat(stObj?.attributes?.min)) ? parseFloat(stObj.attributes.min) : spec.mins[idx];
    const attrMax = Number.isFinite(parseFloat(stObj?.attributes?.max)) ? parseFloat(stObj.attributes.max) : spec.maxs[idx];
    const lowBound = idx > 0 ? Math.max(attrMin, vals[idx - 1] + step) : attrMin;
    const highBound = idx < 3 ? Math.min(attrMax, vals[idx + 1] - step) : attrMax;
    if (lowBound > highBound) return;
    const rawNext = Math.max(lowBound, Math.min(highBound, vals[idx] + delta * step));
    const rounded = Math.round(rawNext / step) * step;
    this.hass.callService("input_number", "set_value", {
      entity_id: entityId,
      value: Number(rounded.toFixed(spec.decimals))
    });
  }

  _adjustAutoThreshold(autoSpec, delta) {
    if (!this.hass?.callService || !autoSpec) return;
    const states = this.hass.states || {};
    const stObj = states[autoSpec.entity];
    const cur = Number.isFinite(parseFloat(stObj?.state)) ? parseFloat(stObj.state) : autoSpec.default;
    const pairVal = Number.isFinite(parseFloat(states[autoSpec.pairEntity]?.state))
      ? parseFloat(states[autoSpec.pairEntity].state)
      : autoSpec.pairDefault;
    const attrMin = Number.isFinite(parseFloat(stObj?.attributes?.min)) ? parseFloat(stObj.attributes.min) : autoSpec.min;
    const attrMax = Number.isFinite(parseFloat(stObj?.attributes?.max)) ? parseFloat(stObj.attributes.max) : autoSpec.max;
    const lowBound = autoSpec.rel === "gt" ? Math.max(attrMin, pairVal + autoSpec.step) : attrMin;
    const highBound = autoSpec.rel === "lt" ? Math.min(attrMax, pairVal - autoSpec.step) : attrMax;
    if (lowBound > highBound) return;
    const rawNext = Math.max(lowBound, Math.min(highBound, cur + delta * autoSpec.step));
    const rounded = Math.round(rawNext / autoSpec.step) * autoSpec.step;
    this.hass.callService("input_number", "set_value", {
      entity_id: autoSpec.entity,
      value: Number(rounded.toFixed(autoSpec.decimals))
    });
  }

  _resetClimateDefaults(zoneKey, metricKey) {
    if (!this.hass?.callService) return;
    const zk = this._resolveClimateZoneKey(zoneKey);
    const spec = CLIMATE_ZONE_LIMITS[zk]?.[metricKey];
    if (!spec) return;
    spec.helpers.forEach((eid, idx) => {
      this.hass.callService("input_number", "set_value", {
        entity_id: eid,
        value: spec.defaults[idx]
      });
    });
    (spec.auto || []).forEach(a => {
      this.hass.callService("input_number", "set_value", {
        entity_id: a.entity,
        value: a.default
      });
    });
  }

  _renderClimateLimitsBody(zoneKey) {
    const zk = this._resolveClimateZoneKey(zoneKey);
    const zone = CLIMATE_ZONE_LIMITS[zk] || CLIMATE_ZONE_LIMITS.eg;
    const states = this.hass?.states || {};
    const focus = this._climateFocus === "hum" ? "hum" : "temp";

    const tVal = parseFloat(states[zone.tempEntity]?.state);
    const hVal = parseFloat(states[zone.humEntity]?.state);
    const tLim = this._readZoneThresholds(zk, "temp");
    const hLim = this._readZoneThresholds(zk, "hum");
    const tCls = this._evalSingleClimateMetric(tVal, tLim);
    const hCls = this._evalSingleClimateMetric(hVal, hLim);

    const activeSpec = zone[focus];
    const activeEntity = focus === "hum" ? zone.humEntity : zone.tempEntity;
    const activeVal = focus === "hum" ? hVal : tVal;
    const activeLim = focus === "hum" ? hLim : tLim;
    const activeCls = focus === "hum" ? hCls : tCls;
    const fmt = (n, dec = activeSpec.decimals) => Number.isFinite(n) ? `${n.toFixed(dec)}${activeSpec.unit}` : "—";

    const [sMin, sMax] = activeSpec.scale;
    const pctPos = (v) => Math.max(0, Math.min(100, ((v - sMin) / Math.max(1, sMax - sMin)) * 100));
    const p0 = pctPos(activeLim[0]);
    const p1 = pctPos(activeLim[1]);
    const p2 = pctPos(activeLim[2]);
    const p3 = pctPos(activeLim[3]);
    const livePct = Number.isFinite(activeVal) ? Math.max(3, Math.min(97, pctPos(activeVal))) : null;

    const statusText = (cls) => cls === "danger" ? "Alert" : cls === "amber" ? "Warning" : "Comfort";
    const pillTone = (cls) => cls === "danger" ? "pill-danger" : cls === "amber" ? "pill-amber" : "pill-ok";

    const steppers = [
      { idx: 0, title: "Alert Low", rule: `Red below ${fmt(activeLim[0])}`, tone: "danger", icon: "mdi:arrow-collapse-down" },
      { idx: 1, title: "Comfort Min", rule: `Green from ${fmt(activeLim[1])}`, tone: "ok", icon: "mdi:check-circle-outline" },
      { idx: 2, title: "Comfort Max", rule: `Green up to ${fmt(activeLim[2])}`, tone: "ok", icon: "mdi:check-circle-outline" },
      { idx: 3, title: "Alert High", rule: `Red above ${fmt(activeLim[3])}`, tone: "danger", icon: "mdi:arrow-collapse-up" }
    ];

    return html`
      <div class="cl-popup">
        <!-- 1. Clickable Temperature & Humidity Sensor Selector Cards -->
        <div class="cl-sensor-grid">
          <button type="button"
                  class="cl-sensor-card ${focus === 'temp' ? 'selected' : ''} ${tCls}"
                  @click="${() => { this._climateFocus = 'temp'; }}">
            <div class="sh-row-between">
              <span class="sh-row" style="gap: 6px;">
                <ha-icon icon="mdi:thermometer" style="--mdc-icon-size: 18px; color: ${tCls === 'danger' ? '#f87171' : tCls === 'amber' ? '#fbbf24' : '#34d399'};"></ha-icon>
                <span class="sh-bold sh-bright sh-sm">Temperature</span>
              </span>
              <span class="sh-pill ${pillTone(tCls)}">${statusText(tCls)}</span>
            </div>
            <div class="sh-row-between" style="align-items: baseline; margin-top: 2px;">
              <span class="cl-reading">${Number.isFinite(tVal) ? `${tVal.toFixed(1)}°C` : "—"}</span>
              <span class="sh-xs sh-mono sh-muted">${tLim[1].toFixed(1)}° – ${tLim[2].toFixed(1)}°</span>
            </div>
            <span class="cl-select-hint">${focus === "temp" ? "● Editing Temperature Limits" : "Tap sensor to set limits"}</span>
          </button>

          <button type="button"
                  class="cl-sensor-card ${focus === 'hum' ? 'selected' : ''} ${hCls}"
                  @click="${() => { this._climateFocus = 'hum'; }}">
            <div class="sh-row-between">
              <span class="sh-row" style="gap: 6px;">
                <ha-icon icon="mdi:water-percent" style="--mdc-icon-size: 18px; color: ${hCls === 'danger' ? '#f87171' : hCls === 'amber' ? '#fbbf24' : '#38bdf8'};"></ha-icon>
                <span class="sh-bold sh-bright sh-sm">Humidity</span>
              </span>
              <span class="sh-pill ${pillTone(hCls)}">${statusText(hCls)}</span>
            </div>
            <div class="sh-row-between" style="align-items: baseline; margin-top: 2px;">
              <span class="cl-reading">${Number.isFinite(hVal) ? `${Math.round(hVal)}%` : "—"}</span>
              <span class="sh-xs sh-mono sh-muted">${Math.round(hLim[1])}% – ${Math.round(hLim[2])}%</span>
            </div>
            <span class="cl-select-hint">${focus === "hum" ? "● Editing Humidity Limits" : "Tap sensor to set limits"}</span>
          </button>
        </div>

        <!-- 2. Visual 5-Band Threshold Spectrum + Live Reading Pin -->
        <div class="cl-spectrum-box">
          <div class="sh-row-between">
            <span class="sh-xs sh-bold sh-bright">
              ${zone.label} · ${focus === "hum" ? "Humidity" : "Temperature"} Threshold Spectrum
            </span>
            <div class="sh-row" style="gap: 6px;">
              <button type="button"
                      class="sh-btn"
                      style="padding: 3px 8px; font-size: 10.5px;"
                      title="Restore default limits for this sensor"
                      @click="${() => this._resetClimateDefaults(zk, focus)}">
                <ha-icon icon="mdi:restore"></ha-icon>
                <span>Defaults</span>
              </button>
              <button type="button"
                      class="sh-btn"
                      style="padding: 3px 8px; font-size: 10.5px;"
                      title="Open Home Assistant sensor history graph"
                      @click="${() => {
                        this._climateModalZone = "";
                        this.dispatchEvent(new CustomEvent("close-grid-popup", { bubbles: true, composed: true }));
                        this._openMoreInfo(activeEntity);
                      }}">
                <ha-icon icon="mdi:chart-bell-curve-cumulative"></ha-icon>
                <span>Sensor Info</span>
              </button>
            </div>
          </div>

          <div class="cl-bar-track">
            <div class="cl-band danger" style="left: 0%; width: ${p0}%;"></div>
            <div class="cl-band amber" style="left: ${p0}%; width: ${Math.max(0, p1 - p0)}%;"></div>
            <div class="cl-band ok" style="left: ${p1}%; width: ${Math.max(0, p2 - p1)}%;"></div>
            <div class="cl-band amber" style="left: ${p2}%; width: ${Math.max(0, p3 - p2)}%;"></div>
            <div class="cl-band danger" style="left: ${p3}%; width: ${Math.max(0, 100 - p3)}%;"></div>
            ${livePct !== null ? html`
              <div class="cl-live-pin ${activeCls}" style="left: ${livePct}%;" title="Current reading: ${fmt(activeVal)}">
                <span>${fmt(activeVal)}</span>
              </div>
            ` : ''}
          </div>

          <div class="cl-bar-legend">
            <span><i class="cl-dot danger"></i>&lt; ${fmt(activeLim[0])} Alert</span>
            <span><i class="cl-dot amber"></i>Warn</span>
            <span><i class="cl-dot ok"></i>${fmt(activeLim[1])} – ${fmt(activeLim[2])} Comfort</span>
            <span><i class="cl-dot amber"></i>Warn</span>
            <span><i class="cl-dot danger"></i>&gt; ${fmt(activeLim[3])} Alert</span>
          </div>
        </div>

        <!-- 3. 2x2 Interactive Limit Steppers -->
        <div class="cl-stepper-grid">
          ${steppers.map(s => html`
            <div class="cl-stepper-card ${s.tone}">
              <div class="sh-row-between">
                <span class="sh-row sh-xs sh-bold sh-bright" style="gap: 5px;">
                  <ha-icon icon="${s.icon}" style="--mdc-icon-size: 14px;"></ha-icon>
                  <span>${s.title}</span>
                </span>
                <span class="sh-xs sh-mono sh-muted">${s.rule}</span>
              </div>
              <div class="cl-stepper-row">
                <button type="button"
                        class="cl-step-btn"
                        aria-label="Decrease ${s.title}"
                        @click="${() => this._adjustClimateThreshold(zk, focus, s.idx, -1)}">
                  <ha-icon icon="mdi:minus"></ha-icon>
                </button>
                <span class="cl-step-val">${fmt(activeLim[s.idx])}</span>
                <button type="button"
                        class="cl-step-btn"
                        aria-label="Increase ${s.title}"
                        @click="${() => this._adjustClimateThreshold(zk, focus, s.idx, 1)}">
                  <ha-icon icon="mdi:plus"></ha-icon>
                </button>
              </div>
            </div>
          `)}
        </div>
      </div>
    `;
  }

  _renderClimateLimitsPopup() {
    const zk = this._resolveClimateZoneKey(this.config.climate_zone, this.config.floor);
    return html`
      ${this.renderStyle("floorplan-svg-card.css")}
      ${this._renderClimateLimitsBody(zk)}
    `;
  }

  _renderClimateModal() {
    if (!this._climateModalZone) return html``;
    const zk = this._resolveClimateZoneKey(this._climateModalZone, this._floor);
    const zone = CLIMATE_ZONE_LIMITS[zk] || CLIMATE_ZONE_LIMITS.eg;
    return html`
      <div class="xs-modal-scrim" @click="${(e) => { if (e.target === e.currentTarget) this._climateModalZone = ''; }}">
        <div class="xs-modal-panel" style="max-width: 620px;">
          <div class="sh-card-head">
            <div class="sh-card-title" style="font-size: 14px;">
              <span class="sh-medallion m-sky">
                <ha-icon icon="mdi:tune-variant"></ha-icon>
              </span>
              <span>${zone.label} · Climate Limits</span>
            </div>
            <button type="button" class="sh-btn" @click="${() => { this._climateModalZone = ''; }}">✕</button>
          </div>
          ${this._renderClimateLimitsBody(zk)}
        </div>
      </div>
    `;
  }

  _parseQuietHM(rawVal, fallbackHM = "22:00") {
    const fbParts = fallbackHM.split(":");
    const fbH = parseInt(fbParts[0], 10) || 0;
    const fbM = parseInt(fbParts[1], 10) || 0;
    if (!rawVal || typeof rawVal !== "string" || !rawVal.includes(":")) {
      return {
        h: fbH,
        m: fbM,
        total: fbH * 60 + fbM,
        text: `${String(fbH).padStart(2, "0")}:${String(fbM).padStart(2, "0")}`
      };
    }
    const parts = rawVal.trim().split(":");
    const h = Math.max(0, Math.min(23, parseInt(parts[0], 10) || 0));
    const m = Math.max(0, Math.min(59, parseInt(parts[1], 10) || 0));
    return {
      h,
      m,
      total: h * 60 + m,
      text: `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`
    };
  }

  _stepQuietTime(entityId, fallbackHM, deltaMinutes, partnerEntityId = "") {
    if (!this.hass?.callService || !entityId) return;
    const states = this.hass.states || {};
    const raw = states[entityId]?.state;
    const partnerRaw = partnerEntityId ? states[partnerEntityId]?.state : "";
    const isUnsetZeroPair = raw === "00:00:00" && partnerRaw === "00:00:00";
    const parsed = this._parseQuietHM(isUnsetZeroPair ? "" : raw, fallbackHM);
    const nextTotal = ((parsed.total + deltaMinutes) % 1440 + 1440) % 1440;
    const hh = String(Math.floor(nextTotal / 60)).padStart(2, "0");
    const mm = String(nextTotal % 60).padStart(2, "0");
    this.hass.callService("input_datetime", "set_datetime", {
      entity_id: entityId,
      time: `${hh}:${mm}:00`
    });
  }

  _setTabletCustomQuiet(flLower, enableCustom) {
    if (!this.hass?.callService) return;
    const states = this.hass.states || {};
    const { customEnt, tabStartEnt: sEnt, tabEndEnt: eEnt } = this._getTabletQuietEntities(flLower);
    const hsEnt = this.config?.house_start_entity || "input_datetime.quiet_time_start";
    const heEnt = this.config?.house_end_entity || "input_datetime.quiet_time_end";
    if (enableCustom) {
      if (states[sEnt]?.state === "00:00:00" && states[eEnt]?.state === "00:00:00") {
        const hs = this._parseQuietHM(states[hsEnt]?.state, "22:00");
        const he = this._parseQuietHM(states[heEnt]?.state, "07:00");
        this.hass.callService("input_datetime", "set_datetime", { entity_id: sEnt, time: `${hs.text}:00` });
        this.hass.callService("input_datetime", "set_datetime", { entity_id: eEnt, time: `${he.text}:00` });
      }
      this.hass.callService("input_boolean", "turn_on", { entity_id: customEnt });
    } else {
      this.hass.callService("input_boolean", "turn_off", { entity_id: customEnt });
    }
  }

  _renderTabletQuietBody() {
    const states = this.hass?.states || {};
    const flKey = ["EG", "OG1", "OG2", "UG"].includes(this._tabletQuietFloor) ? this._tabletQuietFloor : "EG";
    const flLow = flKey.toLowerCase();
    const deviceTitleMap = {
      EG: "EG Corridor Tablet (Tab 20 WiFi)",
      OG1: "OG1 Corridor Tablet",
      OG2: "OG2 Corridor Tablet",
      UG: "UG Washroom Phone (Redmi 9)"
    };

    const { modeEnt, activeEnt, customEnt, tabStartEnt, tabEndEnt } = this._getTabletQuietEntities(flKey);

    const houseEnabledEnt = this.config.house_enabled_entity || "input_boolean.quiet_time_enabled";
    const houseActiveEnt = this.config.house_active_entity || "binary_sensor.quiet_time_active";
    const houseStartEnt = this.config.house_start_entity || "input_datetime.quiet_time_start";
    const houseEndEnt = this.config.house_end_entity || "input_datetime.quiet_time_end";

    const audioMode = states[modeEnt]?.state || "Auto";
    const tabQuietActive = states[activeEnt]?.state === "on";
    const useCustom = states[customEnt]?.state === "on";

    const houseEnabled = states[houseEnabledEnt]?.state !== "off";
    const houseActive = states[houseActiveEnt]?.state === "on";
    const houseStart = this._parseQuietHM(states[houseStartEnt]?.state, "22:00");
    const houseEnd = this._parseQuietHM(states[houseEndEnt]?.state, "07:00");

    const rawTabStart = states[tabStartEnt]?.state;
    const rawTabEnd = states[tabEndEnt]?.state;
    const zeroUnset = rawTabStart === "00:00:00" && rawTabEnd === "00:00:00";
    const tabStart = this._parseQuietHM(zeroUnset ? "" : rawTabStart, houseStart.text);
    const tabEnd = this._parseQuietHM(zeroUnset ? "" : rawTabEnd, houseEnd.text);

    const effStart = useCustom ? tabStart : houseStart;
    const effEnd = useCustom ? tabEnd : houseEnd;
    const effEnabled = useCustom ? true : houseEnabled;

    // Build 24h quiet segments (percentages along 00:00..24:00)
    const quietSegments = [];
    if (effEnabled && effStart.total !== effEnd.total) {
      if (effStart.total > effEnd.total) {
        quietSegments.push({ left: 0, width: (effEnd.total / 1440) * 100 });
        quietSegments.push({ left: (effStart.total / 1440) * 100, width: ((1440 - effStart.total) / 1440) * 100 });
      } else {
        quietSegments.push({ left: (effStart.total / 1440) * 100, width: ((effEnd.total - effStart.total) / 1440) * 100 });
      }
    }

    const nowDt = new Date();
    const nowMin = nowDt.getHours() * 60 + nowDt.getMinutes();
    const nowPct = Math.max(2, Math.min(98, (nowMin / 1440) * 100));
    const nowText = `${String(nowDt.getHours()).padStart(2, "0")}:${String(nowDt.getMinutes()).padStart(2, "0")}`;

    let statusPillCls = "pill-ok";
    let statusText = "Day · Normal Audio";
    if (audioMode === "Muted") {
      statusPillCls = "pill-purple";
      statusText = "Muted · Emergency Only";
    } else if (audioMode === "Silent") {
      statusPillCls = "pill-amber";
      statusText = "Silent · Warnings Only";
    } else if (tabQuietActive) {
      statusPillCls = "pill-purple";
      statusText = `Quiet Active · ${effStart.text}–${effEnd.text}`;
    }

    const audioModes = [
      { id: "Auto",   icon: "mdi:bell-outline",          sub: "Follows quiet hours",   tone: "ok" },
      { id: "Silent", icon: "mdi:weather-night",         sub: "Warnings & emergency",  tone: "amber" },
      { id: "Muted",  icon: "mdi:bell-off-outline",      sub: "Emergency alarms only", tone: "purple" }
    ];

    return html`
      <div class="tq-popup">
        <!-- 1. Current Dashboard Floor Tablet Audio & Schedule Card -->
        <section class="tq-section accent-sky">
          <div class="sh-row-between" style="flex-wrap: wrap; gap: 6px;">
            <div class="sh-row" style="gap: 8px;">
              <span class="sh-medallion m-sky" style="width: 28px; height: 28px;">
                <ha-icon icon="mdi:tablet-dashboard" style="--mdc-icon-size: 16px;"></ha-icon>
              </span>
              <div>
                <div class="sh-bold sh-bright sh-sm">${deviceTitleMap[flKey]}</div>
                <div class="sh-xs sh-muted">${useCustom ? `Custom ${flKey} quiet schedule` : `Inherits House Quiet Period (${houseStart.text}–${houseEnd.text})`}</div>
              </div>
            </div>
            <span class="sh-pill ${statusPillCls}">${statusText}</span>
          </div>

          <!-- 3-Mode Audio Routing Selector -->
          <div class="tq-mode-grid">
            ${audioModes.map(m => {
              const active = audioMode === m.id;
              return html`
                <button type="button"
                        class="tq-mode-btn ${active ? `active ${m.tone}` : ''}"
                        @click="${() => this.hass?.callService?.('input_select', 'select_option', { entity_id: modeEnt, option: m.id })}">
                  <span class="sh-row" style="gap: 6px;">
                    <ha-icon icon="${m.icon}" style="--mdc-icon-size: 17px;"></ha-icon>
                    <span class="sh-bold sh-bright" style="font-size: 12px;">${m.id}</span>
                  </span>
                  <span class="tq-mode-sub">${m.sub}</span>
                </button>
              `;
            })}
          </div>

          <!-- Schedule Source Toggle + 24h Visual Quiet Window Track -->
          <div class="tq-schedule-box">
            <div class="sh-row-between" style="flex-wrap: wrap; gap: 6px;">
              <span class="sh-xs sh-bold sh-bright">
                ${flKey} Quiet Window · ${effEnabled ? `${effStart.text} – ${effEnd.text}` : "Off"}
              </span>
              <div class="sh-segmented">
                <button type="button"
                        class="${!useCustom ? 'active' : ''}"
                        @click="${() => this._setTabletCustomQuiet(flLow, false)}">
                  House Default
                </button>
                <button type="button"
                        class="${useCustom ? 'active' : ''}"
                        @click="${() => this._setTabletCustomQuiet(flLow, true)}">
                  Custom ${flKey}
                </button>
              </div>
            </div>

            <div class="tq-24h-track">
              ${quietSegments.map(seg => html`
                <div class="tq-24h-quiet" style="left: ${seg.left.toFixed(2)}%; width: ${seg.width.toFixed(2)}%;"></div>
              `)}
              <div class="tq-24h-now ${tabQuietActive ? 'quiet' : ''}" style="left: ${nowPct.toFixed(1)}%;">
                <span>${nowText}</span>
              </div>
            </div>
            <div class="tq-24h-ticks">
              <span>00:00</span>
              <span>06:00</span>
              <span>12:00</span>
              <span>18:00</span>
              <span>24:00</span>
            </div>

            ${useCustom ? html`
              <div class="cl-stepper-grid" style="margin-top: 2px;">
                <div class="cl-stepper-card sky">
                  <div class="sh-row-between">
                    <span class="sh-row sh-xs sh-bold sh-bright" style="gap: 5px;">
                      <ha-icon icon="mdi:clock-start" style="--mdc-icon-size: 14px;"></ha-icon>
                      <span>${flKey} Quiet Start</span>
                    </span>
                    <span class="sh-xs sh-mono sh-muted">±15m</span>
                  </div>
                  <div class="cl-stepper-row">
                    <button type="button" class="cl-step-btn" @click="${() => this._stepQuietTime(tabStartEnt, houseStart.text, -15, tabEndEnt)}">
                      <ha-icon icon="mdi:minus"></ha-icon>
                    </button>
                    <span class="cl-step-val">${tabStart.text}</span>
                    <button type="button" class="cl-step-btn" @click="${() => this._stepQuietTime(tabStartEnt, houseStart.text, 15, tabEndEnt)}">
                      <ha-icon icon="mdi:plus"></ha-icon>
                    </button>
                  </div>
                </div>

                <div class="cl-stepper-card sky">
                  <div class="sh-row-between">
                    <span class="sh-row sh-xs sh-bold sh-bright" style="gap: 5px;">
                      <ha-icon icon="mdi:clock-end" style="--mdc-icon-size: 14px;"></ha-icon>
                      <span>${flKey} Quiet End</span>
                    </span>
                    <span class="sh-xs sh-mono sh-muted">±15m</span>
                  </div>
                  <div class="cl-stepper-row">
                    <button type="button" class="cl-step-btn" @click="${() => this._stepQuietTime(tabEndEnt, houseEnd.text, -15, tabStartEnt)}">
                      <ha-icon icon="mdi:minus"></ha-icon>
                    </button>
                    <span class="cl-step-val">${tabEnd.text}</span>
                    <button type="button" class="cl-step-btn" @click="${() => this._stepQuietTime(tabEndEnt, houseEnd.text, 15, tabStartEnt)}">
                      <ha-icon icon="mdi:plus"></ha-icon>
                    </button>
                  </div>
                </div>
              </div>
            ` : ''}
          </div>
        </section>

        <!-- 2. Shared House Quiet Period + All-Floors Status Strip -->
        <section class="tq-section accent-purple">
          <div class="sh-row-between" style="flex-wrap: wrap; gap: 6px;">
            <div class="sh-row" style="gap: 7px;">
              <ha-icon icon="mdi:home-clock-outline" style="--mdc-icon-size: 17px; color: #c084fc;"></ha-icon>
              <div>
                <div class="sh-bold sh-bright sh-sm">House Quiet Period (Shared Schedule)</div>
                <div class="sh-xs sh-muted">Controls default tablet quiet hours, door auto-lock &amp; deferred robot empty</div>
              </div>
            </div>
            <div class="sh-row" style="gap: 6px;">
              <span class="sh-pill ${!houseEnabled ? '' : houseActive ? 'pill-purple' : 'pill-ok'}">
                ${!houseEnabled ? "Disabled" : houseActive ? "Active Now" : "Standby"}
              </span>
              <button type="button"
                      class="sh-btn ${houseEnabled ? 'tq-toggle-on' : ''}"
                      @click="${() => this.hass?.callService?.('input_boolean', 'toggle', { entity_id: houseEnabledEnt })}">
                <ha-icon icon="${houseEnabled ? 'mdi:toggle-switch' : 'mdi:toggle-switch-off-outline'}"></ha-icon>
                <span>${houseEnabled ? "Enabled" : "Off"}</span>
              </button>
            </div>
          </div>

          <div class="cl-stepper-grid">
            <div class="cl-stepper-card purple">
              <div class="sh-row-between">
                <span class="sh-row sh-xs sh-bold sh-bright" style="gap: 5px;">
                  <ha-icon icon="mdi:weather-night" style="--mdc-icon-size: 14px; color: #c084fc;"></ha-icon>
                  <span>House Quiet Start</span>
                </span>
                <span class="sh-xs sh-mono sh-muted">±15m</span>
              </div>
              <div class="cl-stepper-row">
                <button type="button" class="cl-step-btn" @click="${() => this._stepQuietTime(houseStartEnt, '22:00', -15)}">
                  <ha-icon icon="mdi:minus"></ha-icon>
                </button>
                <span class="cl-step-val">${houseStart.text}</span>
                <button type="button" class="cl-step-btn" @click="${() => this._stepQuietTime(houseStartEnt, '22:00', 15)}">
                  <ha-icon icon="mdi:plus"></ha-icon>
                </button>
              </div>
            </div>

            <div class="cl-stepper-card purple">
              <div class="sh-row-between">
                <span class="sh-row sh-xs sh-bold sh-bright" style="gap: 5px;">
                  <ha-icon icon="mdi:white-balance-sunny" style="--mdc-icon-size: 14px; color: #38bdf8;"></ha-icon>
                  <span>House Quiet End</span>
                </span>
                <span class="sh-xs sh-mono sh-muted">±15m</span>
              </div>
              <div class="cl-stepper-row">
                <button type="button" class="cl-step-btn" @click="${() => this._stepQuietTime(houseEndEnt, '07:00', -15)}">
                  <ha-icon icon="mdi:minus"></ha-icon>
                </button>
                <span class="cl-step-val">${houseEnd.text}</span>
                <button type="button" class="cl-step-btn" @click="${() => this._stepQuietTime(houseEndEnt, '07:00', 15)}">
                  <ha-icon icon="mdi:plus"></ha-icon>
                </button>
              </div>
            </div>
          </div>

          <!-- Compact 4-Floor Status & Switcher Strip -->
          <div class="tq-floors-strip">
            ${["EG", "OG1", "OG2", "UG"].map(f => {
              const fEnts = this._getTabletQuietEntities(f);
              const fMode = states[fEnts.modeEnt]?.state || "Auto";
              const fQuiet = states[fEnts.activeEnt]?.state === "on";
              const fCustom = states[fEnts.customEnt]?.state === "on";
              const dotCls = fMode === "Muted" || fQuiet ? "purple" : fMode === "Silent" ? "amber" : "ok";
              return html`
                <button type="button"
                        class="tq-floor-chip ${flKey === f ? 'selected' : ''}"
                        title="Inspect ${f} tablet audio &amp; quiet settings"
                        @click="${() => { this._tabletQuietFloor = f; this._watchedEntities = null; }}">
                  <span class="sh-row" style="gap: 5px;">
                    <span class="sh-dot ${dotCls}"></span>
                    <span class="sh-bold sh-bright sh-xs">${f}</span>
                  </span>
                  <span class="sh-xs sh-mono sh-muted">${fMode}${fCustom ? " · Custom" : ""}</span>
                </button>
              `;
            })}
          </div>
        </section>
      </div>
    `;
  }

  _renderTabletQuietPopup() {
    return html`
      ${this.renderStyle("floorplan-svg-card.css")}
      ${this._renderTabletQuietBody()}
    `;
  }

  _renderTabletQuietModal() {
    if (!this._tabletQuietModalOpen) return html``;
    const flKey = ["EG", "OG1", "OG2", "UG"].includes(this._tabletQuietFloor) ? this._tabletQuietFloor : "EG";
    return html`
      <div class="xs-modal-scrim" @click="${(e) => { if (e.target === e.currentTarget) this._tabletQuietModalOpen = false; }}">
        <div class="xs-modal-panel" style="max-width: 640px;">
          <div class="sh-card-head">
            <div class="sh-card-title" style="font-size: 14px;">
              <span class="sh-medallion m-sky">
                <ha-icon icon="mdi:tablet-dashboard"></ha-icon>
              </span>
              <span>${`${flKey} Tablet & Quiet Period`}</span>
            </div>
            <button type="button" class="sh-btn" @click="${() => { this._tabletQuietModalOpen = false; }}">✕</button>
          </div>
          ${this._renderTabletQuietBody()}
        </div>
      </div>
    `;
  }

  _setOptimisticNumber(entityId, value, ttlMs = 35000) {
    if (!entityId) return;
    if (!this._optimisticNumbers) this._optimisticNumbers = {};
    if (!this._optimisticTimers) this._optimisticTimers = new Map();
    const prevTimer = this._optimisticTimers.get(entityId);
    if (prevTimer) {
      clearTimeout(prevTimer);
      this._optimisticTimers.delete(entityId);
    }
    const entry = {
      value,
      baselineState: this.hass?.states?.[entityId]?.state,
      expiresAt: Date.now() + ttlMs
    };
    this._optimisticNumbers = { ...this._optimisticNumbers, [entityId]: entry };
    const timer = setTimeout(() => {
      this._optimisticTimers.delete(entityId);
      if (this._optimisticNumbers && entityId in this._optimisticNumbers) {
        const next = { ...this._optimisticNumbers };
        delete next[entityId];
        this._optimisticNumbers = next;
      }
    }, ttlMs);
    this._optimisticTimers.set(entityId, timer);
  }

  _getEffectiveNumber(entityId) {
    const liveRaw = this.hass?.states?.[entityId]?.state;
    const entry = this._optimisticNumbers?.[entityId];
    if (entry && Date.now() < entry.expiresAt) {
      if (liveRaw !== entry.baselineState) {
        if (
          entry.value === null &&
          (liveRaw === undefined || liveRaw === "" || liveRaw === "unknown" || liveRaw === "unavailable")
        ) {
          return NaN;
        }
        const liveParsed = parseFloat(liveRaw);
        if (entry.value !== null && Number.isFinite(liveParsed) && Math.abs(liveParsed - entry.value) <= 1) {
          return liveParsed;
        }
      }
      return entry.value === null ? NaN : entry.value;
    }
    return parseFloat(liveRaw);
  }

  _stepHelperNumber(entityId, fallbackVal, delta, minVal, maxVal) {
    if (!this.hass?.callService || !entityId) return;
    const stObj = this.hass.states?.[entityId];
    const cur = this._getEffectiveNumber(entityId);
    const base = Number.isFinite(cur) ? cur : fallbackVal;
    const lo = Number.isFinite(parseFloat(stObj?.attributes?.min)) ? parseFloat(stObj.attributes.min) : minVal;
    const hi = Number.isFinite(parseFloat(stObj?.attributes?.max)) ? parseFloat(stObj.attributes.max) : maxVal;
    const nextVal = Math.max(lo, Math.min(hi, Math.round(base + delta)));
    const domain = entityId.startsWith("number.") ? "number" : "input_number";
    if (entityId.startsWith("number.")) {
      this._setOptimisticNumber(entityId, nextVal);
    }
    this.hass.callService(domain, "set_value", {
      entity_id: entityId,
      value: nextVal
    });
  }

  _stepKioskBrightness(entityId, deltaPct) {
    if (!this.hass?.callService || !entityId) return;
    const stObj = this.hass.states?.[entityId];
    const maxBri = parseFloat(stObj?.attributes?.max) || 255;
    const raw = this._getEffectiveNumber(entityId);
    const curPct = Number.isFinite(raw) ? Math.round((raw / maxBri) * 100) : 70;
    const nextPct = Math.max(10, Math.min(100, Math.round((curPct + deltaPct) / 10) * 10));
    const nextByte = Math.max(1, Math.min(maxBri, Math.round((nextPct / 100) * maxBri)));
    this._setOptimisticNumber(entityId, nextByte);
    this.hass.callService("number", "set_value", {
      entity_id: entityId,
      value: nextByte
    });
  }

  _renderKioskControlPopup() {
    const states = this.hass?.states || {};
    const flKey = String(this.config.floor || "EG").toUpperCase();
    const flLow = flKey.toLowerCase();
    const kp = this.config.kiosk_prefix || "tab_20_wifi";
    const chargerEnt = this.config.charger_entity || `switch.${flLow}_tablet_power`;
    const devId = this.config.kiosk_device_id || "";

    const batVal = parseFloat(states[`sensor.${kp}_battery`]?.state);
    const batTemp = parseFloat(states[`sensor.${kp}_battery_temperature_2`]?.state);
    const plugged = states[`binary_sensor.${kp}_plugged_in`]?.state === "on";
    const chargerOn = states[chargerEnt]?.state === "on";
    const freeMb = parseFloat(states[`sensor.${kp}_free_memory`]?.state);
    const totMb = parseFloat(states[`sensor.${kp}_total_memory`]?.state);

    const screenEnt = `switch.${kp}_screen`;
    const motionEnt = `switch.${kp}_motion_detection`;
    const lockEnt = `switch.${kp}_kiosk_lock`;
    const brightEnt = `number.${kp}_screen_brightness`;
    const idleOffEnt = `number.${kp}_screen_off_timer`;

    const faceOnEnt = `input_boolean.${flLow}_kiosk_face_detection`;
    const darkOffEnt = `input_boolean.${flLow}_kiosk_darkness_screen_off`;
    const faceConfEnt = `input_number.${flLow}_kiosk_face_confidence`;
    const motionSensEnt = `input_number.${flLow}_kiosk_motion_sensitivity`;
    const camFpsEnt = `input_number.${flLow}_kiosk_camera_fps`;
    const darkLimEnt = `input_number.${flLow}_kiosk_darkness_limit`;
    const volEnt = `input_number.${flLow}_kiosk_media_volume`;

    const screenOn = states[screenEnt]?.state !== "off";
    const motionOn = states[motionEnt]?.state !== "off";
    const kioskLocked = states[lockEnt]?.state === "on";
    const faceOn = states[faceOnEnt] ? states[faceOnEnt].state === "on" : true;
    const darkOffOn = states[darkOffEnt] ? states[darkOffEnt].state === "on" : true;
    const quietNow = states["binary_sensor.quiet_time_active"]?.state === "on";

    const rawFaceConf = parseFloat(states[faceConfEnt]?.state);
    const faceConf = Number.isFinite(rawFaceConf) ? Math.round(rawFaceConf) : 51;
    const rawMotionSens = parseFloat(states[motionSensEnt]?.state);
    const motionSens = Number.isFinite(rawMotionSens) ? Math.round(rawMotionSens) : 60;
    const rawCamFps = parseFloat(states[camFpsEnt]?.state);
    const camFps = Number.isFinite(rawCamFps) ? Math.round(rawCamFps) : 5;
    const rawDarkLim = parseFloat(states[darkLimEnt]?.state);
    const darkLim = Number.isFinite(rawDarkLim) ? Math.round(rawDarkLim) : 30;
    const rawVol = parseFloat(states[volEnt]?.state);
    const mediaVol = Number.isFinite(rawVol) ? Math.round(rawVol) : 100;

    const rawBright = this._getEffectiveNumber(brightEnt);
    const maxBri = parseFloat(states[brightEnt]?.attributes?.max) || 255;
    const hasManualBright = Number.isFinite(rawBright);
    const brightPct = hasManualBright ? Math.round((rawBright / maxBri) * 100) : null;

    const rawIdleOff = this._getEffectiveNumber(idleOffEnt);
    const idleOffSec = Number.isFinite(rawIdleOff) ? Math.round(rawIdleOff) : 0;

    const ramText = Number.isFinite(freeMb) && Number.isFinite(totMb) && totMb > 0
      ? `${(freeMb / 1024).toFixed(1)} / ${(totMb / 1024).toFixed(1)} GB free`
      : (Number.isFinite(freeMb) ? `${Math.round(freeMb)} MB free` : "RAM OK");
    const kioskTitle = kp === "tab_20_wifi" ? `${flKey} Wall Kiosk · Tab 20 WiFi` : `${flKey} Wall Kiosk`;

    return html`
      ${this.renderStyle("floorplan-svg-card.css")}
      <div class="kc-popup">
        <!-- 1. Power, Battery & Smart Charger Health Bar -->
        <section class="tq-section accent-sky" style="padding: 8px 11px;">
          <div class="sh-row-between" style="flex-wrap: wrap; gap: 8px;">
            <div class="sh-row" style="gap: 8px;">
              <span class="sh-medallion ${!isNaN(batVal) && batVal <= 20 ? 'm-danger' : chargerOn ? 'm-amber' : 'm-sky'}" style="width: 30px; height: 30px;">
                <ha-icon icon="${chargerOn ? 'mdi:battery-charging-high' : 'mdi:tablet-dashboard'}" style="--mdc-icon-size: 17px;"></ha-icon>
              </span>
              <div>
                <div class="sh-bold sh-bright sh-sm">${kioskTitle}</div>
                <div class="sh-xs sh-mono sh-muted">
                  ${Number.isFinite(batVal) ? `${Math.round(batVal)}%` : "—"}${Number.isFinite(batTemp) ? ` · ${Math.round(batTemp)}°C` : ""} · ${ramText}
                </div>
              </div>
            </div>

            <div class="sh-row" style="gap: 6px;">
              <span class="sh-pill ${plugged ? 'pill-amber' : 'pill-sky'}">${plugged ? "AC Plugged" : "On Battery"}</span>
              <button type="button"
                      class="sh-btn ${chargerOn ? 'kc-btn-amber' : ''}"
                      title="Toggle smart charger socket (auto-managed 21%–80%)"
                      @click="${() => this.hass?.callService?.('switch', 'toggle', { entity_id: chargerEnt })}">
                <ha-icon icon="${chargerOn ? 'mdi:power-plug' : 'mdi:power-plug-off'}"></ha-icon>
                <span>Charger: ${chargerOn ? "ON" : "OFF"}</span>
              </button>
            </div>
          </div>
        </section>

        <!-- 2. Display Power, Brightness & Darkness Turn-Off -->
        <section class="tq-section accent-teal">
          <div class="sh-row-between" style="flex-wrap: wrap; gap: 6px;">
            <div class="sh-row" style="gap: 7px;">
              <ha-icon icon="mdi:brightness-6" style="--mdc-icon-size: 17px; color: #14b8a6;"></ha-icon>
              <div>
                <div class="sh-bold sh-bright sh-sm">Display &amp; Darkness Turn-Off</div>
                <div class="sh-xs sh-muted">Turns display completely off when ambient light drops below limit</div>
              </div>
            </div>

            <div class="sh-row" style="gap: 6px;">
              <button type="button"
                      class="sh-btn ${screenOn ? 'kc-btn-ok' : ''}"
                      @click="${() => this.hass?.callService?.('switch', 'toggle', { entity_id: screenEnt })}">
                <ha-icon icon="${screenOn ? 'mdi:monitor' : 'mdi:monitor-off'}"></ha-icon>
                <span>Screen: ${screenOn ? "ON" : "OFF"}</span>
              </button>
              <button type="button"
                      class="sh-btn ${darkOffOn ? 'tq-toggle-on' : ''}"
                      @click="${() => this.hass?.callService?.('input_boolean', 'toggle', { entity_id: darkOffEnt })}">
                <ha-icon icon="${darkOffOn ? 'mdi:weather-night' : 'mdi:sleep-off'}"></ha-icon>
                <span>Darkness Off: ${darkOffOn ? "ON" : "OFF"}</span>
              </button>
            </div>
          </div>

          <div class="cl-stepper-grid">
            <!-- Darkness Turn-Off Limit -->
            <div class="cl-stepper-card purple">
              <div class="sh-row-between">
                <span class="sh-row sh-xs sh-bold sh-bright" style="gap: 4px;">
                  <ha-icon icon="mdi:brightness-4" style="--mdc-icon-size: 14px; color: #c084fc;"></ha-icon>
                  <span>Darkness Limit</span>
                </span>
                <span class="sh-xs sh-mono sh-muted">&lt; ${darkLim} off</span>
              </div>
              <div class="cl-stepper-row">
                <button type="button" class="cl-step-btn" @click="${() => this._stepHelperNumber(darkLimEnt, 30, -5, 5, 150)}">
                  <ha-icon icon="mdi:minus"></ha-icon>
                </button>
                <span class="cl-step-val">${darkLim} <small class="kc-unit">luma</small></span>
                <button type="button" class="cl-step-btn" @click="${() => this._stepHelperNumber(darkLimEnt, 30, 5, 5, 150)}">
                  <ha-icon icon="mdi:plus"></ha-icon>
                </button>
              </div>
            </div>

            <!-- Idle Screen-Off Timer (Daylight Eco Sleep) -->
            <div class="cl-stepper-card ok">
              <div class="sh-row-between">
                <span class="sh-row sh-xs sh-bold sh-bright" style="gap: 4px;">
                  <ha-icon icon="mdi:timer-off-outline" style="--mdc-icon-size: 14px; color: #10b981;"></ha-icon>
                  <span>Idle Off Timer</span>
                </span>
                <span class="sh-xs sh-mono sh-muted">Daylight sleep</span>
              </div>
              <div class="cl-stepper-row">
                <button type="button" class="cl-step-btn" @click="${() => this._stepHelperNumber(idleOffEnt, 60, -15, 0, 600)}">
                  <ha-icon icon="mdi:minus"></ha-icon>
                </button>
                <span class="cl-step-val">${idleOffSec > 0 ? `${idleOffSec}s` : "Off"}</span>
                <button type="button" class="cl-step-btn" @click="${() => this._stepHelperNumber(idleOffEnt, 60, 15, 0, 600)}">
                  <ha-icon icon="mdi:plus"></ha-icon>
                </button>
              </div>
            </div>

            <!-- Active Screen Brightness -->
            <div class="cl-stepper-card sky">
              <div class="sh-row-between">
                <span class="sh-row sh-xs sh-bold sh-bright" style="gap: 4px;">
                  <ha-icon icon="mdi:brightness-7" style="--mdc-icon-size: 14px; color: #38bdf8;"></ha-icon>
                  <span>Brightness</span>
                </span>
                ${devId && hasManualBright ? html`
                  <button type="button"
                          class="kc-inline-chip"
                          @click="${() => { this._setOptimisticNumber(brightEnt, null); this.hass?.callService?.('fully_kiosk', 'set_config', { device_id: devId, key: 'screenBrightness', value: '' }); }}">
                    Auto
                  </button>
                ` : html`<span class="sh-xs sh-mono sh-muted">${hasManualBright ? "Manual" : "System"}</span>`}
              </div>
              <div class="cl-stepper-row">
                <button type="button" class="cl-step-btn" @click="${() => this._stepKioskBrightness(brightEnt, -10)}">
                  <ha-icon icon="mdi:minus"></ha-icon>
                </button>
                <span class="cl-step-val">${brightPct !== null ? `${brightPct}%` : "Auto"}</span>
                <button type="button" class="cl-step-btn" @click="${() => this._stepKioskBrightness(brightEnt, 10)}">
                  <ha-icon icon="mdi:plus"></ha-icon>
                </button>
              </div>
            </div>

            <!-- Media & TTS Announcement Volume -->
            <div class="cl-stepper-card amber">
              <div class="sh-row-between">
                <span class="sh-row sh-xs sh-bold sh-bright" style="gap: 4px;">
                  <ha-icon icon="${mediaVol === 0 ? 'mdi:volume-off' : 'mdi:volume-high'}" style="--mdc-icon-size: 14px; color: #f59e0b;"></ha-icon>
                  <span>Media / TTS Vol</span>
                </span>
                <span class="sh-xs sh-mono sh-muted">Voice ±10%</span>
              </div>
              <div class="cl-stepper-row">
                <button type="button" class="cl-step-btn" @click="${() => this._stepHelperNumber(volEnt, 100, -10, 0, 100)}">
                  <ha-icon icon="mdi:minus"></ha-icon>
                </button>
                <span class="cl-step-val">${mediaVol}%</span>
                <button type="button" class="cl-step-btn" @click="${() => this._stepHelperNumber(volEnt, 100, 10, 0, 100)}">
                  <ha-icon icon="mdi:plus"></ha-icon>
                </button>
              </div>
            </div>
          </div>
        </section>

        <!-- 3. Camera Wake & Face Detection Limits -->
        <section class="tq-section accent-sky">
          <div class="sh-row-between" style="flex-wrap: wrap; gap: 6px;">
            <div class="sh-row" style="gap: 7px;">
              <ha-icon icon="mdi:face-recognition" style="--mdc-icon-size: 17px; color: #38bdf8;"></ha-icon>
              <div>
                <div class="sh-bold sh-bright sh-sm">Camera Wake &amp; Face Detection</div>
                <div class="sh-xs sh-muted">Wakes display when a face meets the detection confidence threshold</div>
              </div>
            </div>

            <div class="sh-row" style="gap: 6px;">
              <button type="button"
                      class="sh-btn ${motionOn ? 'kc-btn-ok' : ''}"
                      @click="${() => this.hass?.callService?.('switch', 'toggle', { entity_id: motionEnt })}">
                <ha-icon icon="mdi:camera-outline"></ha-icon>
                <span>Camera Wake: ${motionOn ? "ON" : "OFF"}</span>
              </button>
              <button type="button"
                      class="sh-btn ${faceOn ? 'kc-btn-sky' : ''}"
                      @click="${() => this.hass?.callService?.('input_boolean', 'toggle', { entity_id: faceOnEnt })}">
                <ha-icon icon="mdi:face-recognition"></ha-icon>
                <span>Faces Only: ${faceOn ? "ON" : "OFF"}</span>
              </button>
            </div>
          </div>

          <div class="kc-grid-3">
            <!-- Face Detection Confidence Limit (Current: 51%) -->
            <div class="cl-stepper-card sky">
              <div class="sh-row-between">
                <span class="sh-row sh-xs sh-bold sh-bright" style="gap: 4px;">
                  <ha-icon icon="mdi:face-recognition" style="--mdc-icon-size: 14px; color: #38bdf8;"></ha-icon>
                  <span>Face Limit</span>
                </span>
                <span class="sh-xs sh-mono sh-muted">Min size</span>
              </div>
              <div class="cl-stepper-row">
                <div class="sh-row" style="gap: 2px;">
                  <button type="button" class="cl-step-btn kc-dual-btn" @click="${() => this._stepHelperNumber(faceConfEnt, 51, -5, 10, 100)}">-5</button>
                  <button type="button" class="cl-step-btn" style="width: 25px;" @click="${() => this._stepHelperNumber(faceConfEnt, 51, -1, 10, 100)}">
                    <ha-icon icon="mdi:minus"></ha-icon>
                  </button>
                </div>
                <span class="cl-step-val">${faceConf}%</span>
                <div class="sh-row" style="gap: 2px;">
                  <button type="button" class="cl-step-btn" style="width: 25px;" @click="${() => this._stepHelperNumber(faceConfEnt, 51, 1, 10, 100)}">
                    <ha-icon icon="mdi:plus"></ha-icon>
                  </button>
                  <button type="button" class="cl-step-btn kc-dual-btn" @click="${() => this._stepHelperNumber(faceConfEnt, 51, 5, 10, 100)}">+5</button>
                </div>
              </div>
            </div>

            <!-- Camera Motion Sensitivity (Current: 60%) -->
            <div class="cl-stepper-card ok">
              <div class="sh-row-between">
                <span class="sh-row sh-xs sh-bold sh-bright" style="gap: 4px;">
                  <ha-icon icon="mdi:motion-sensor" style="--mdc-icon-size: 14px; color: #10b981;"></ha-icon>
                  <span>Sensitivity</span>
                </span>
                <span class="sh-xs sh-mono sh-muted">±5%</span>
              </div>
              <div class="cl-stepper-row">
                <button type="button" class="cl-step-btn" @click="${() => this._stepHelperNumber(motionSensEnt, 60, -5, 10, 100)}">
                  <ha-icon icon="mdi:minus"></ha-icon>
                </button>
                <span class="cl-step-val">${motionSens}%</span>
                <button type="button" class="cl-step-btn" @click="${() => this._stepHelperNumber(motionSensEnt, 60, 5, 10, 100)}">
                  <ha-icon icon="mdi:plus"></ha-icon>
                </button>
              </div>
            </div>

            <!-- Eco Camera Scan Rate (Default 5 FPS / Auto 2 FPS in Quiet Hours) -->
            <div class="cl-stepper-card purple">
              <div class="sh-row-between">
                <span class="sh-row sh-xs sh-bold sh-bright" style="gap: 4px;">
                  <ha-icon icon="mdi:speedometer-slow" style="--mdc-icon-size: 14px; color: #c084fc;"></ha-icon>
                  <span>Eco Cam FPS</span>
                </span>
                <span class="sh-xs sh-mono sh-muted">${quietNow ? `Now ${Math.min(2, camFps)} fps` : "2 in Quiet"}</span>
              </div>
              <div class="cl-stepper-row">
                <button type="button" class="cl-step-btn" @click="${() => this._stepHelperNumber(camFpsEnt, 5, -1, 1, 15)}">
                  <ha-icon icon="mdi:minus"></ha-icon>
                </button>
                <span class="cl-step-val">${camFps} <small class="kc-unit">fps</small></span>
                <button type="button" class="cl-step-btn" @click="${() => this._stepHelperNumber(camFpsEnt, 5, 1, 1, 15)}">
                  <ha-icon icon="mdi:plus"></ha-icon>
                </button>
              </div>
            </div>
          </div>
        </section>

        <!-- 4. Browser & Kiosk Maintenance Actions -->
        <section class="tq-section accent-purple">
          <div class="sh-row-between">
            <span class="sh-row sh-xs sh-bold sh-bright" style="gap: 6px;">
              <ha-icon icon="mdi:cog-sync-outline" style="--mdc-icon-size: 15px; color: #c084fc;"></ha-icon>
              <span>Browser &amp; Kiosk Maintenance (Auto Nightly 03:30)</span>
            </span>
            <button type="button"
                    class="sh-btn"
                    style="padding: 2px 8px; font-size: 10px;"
                    @click="${() => this.hass?.callService?.('button', 'press', { entity_id: `button.${kp}_bring_to_foreground` })}">
              <ha-icon icon="mdi:arrange-bring-to-front"></ha-icon>
              <span>Foreground</span>
            </button>
          </div>

          <div class="tq-kiosk-grid">
            <button type="button"
                    class="sh-tile btn-tile t-sky"
                    style="padding: 7px 6px; gap: 3px;"
                    @click="${() => this.hass?.callService?.('button', 'press', { entity_id: `button.${kp}_load_start_url` })}">
              <ha-icon icon="mdi:reload" style="--mdc-icon-size: 17px;"></ha-icon>
              <span class="sh-xs sh-bold sh-bright">Reload UI</span>
              <span class="sh-xs sh-mono sh-muted">Start URL</span>
            </button>

            <button type="button"
                    class="sh-tile btn-tile t-teal"
                    style="padding: 7px 6px; gap: 3px;"
                    @click="${() => {
                      this.hass?.callService?.('button', 'press', { entity_id: `button.${kp}_clear_browser_cache` });
                      this.hass?.callService?.('button', 'press', { entity_id: `button.${kp}_load_start_url` });
                    }}">
              <ha-icon icon="mdi:cached" style="--mdc-icon-size: 17px;"></ha-icon>
              <span class="sh-xs sh-bold sh-bright">Clear Cache</span>
              <span class="sh-xs sh-mono sh-muted">Cache + Reload</span>
            </button>

            <button type="button"
                    class="sh-tile btn-tile t-amber"
                    style="padding: 7px 6px; gap: 3px;"
                    @click="${() => this.hass?.callService?.('button', 'press', { entity_id: `button.${kp}_restart_browser` })}">
              <ha-icon icon="mdi:restart" style="--mdc-icon-size: 17px;"></ha-icon>
              <span class="sh-xs sh-bold sh-bright">Restart App</span>
              <span class="sh-xs sh-mono sh-muted">Fully Browser</span>
            </button>

            <button type="button"
                    class="sh-tile btn-tile ${kioskLocked ? 't-purple' : ''}"
                    style="padding: 7px 6px; gap: 3px;"
                    @click="${() => this.hass?.callService?.('switch', 'toggle', { entity_id: lockEnt })}">
              <ha-icon icon="${kioskLocked ? 'mdi:lock' : 'mdi:lock-open-variant-outline'}" style="--mdc-icon-size: 17px;"></ha-icon>
              <span class="sh-xs sh-bold sh-bright">Kiosk Lock</span>
              <span class="sh-xs sh-mono sh-muted">${kioskLocked ? "Locked" : "Unlocked"}</span>
            </button>
          </div>
        </section>
      </div>
    `;
  }

  _stepFloatHelper(entityId, fallbackVal, delta, minVal, maxVal, decimals = 1) {
    if (!this.hass?.callService || !entityId) return;
    const stObj = this.hass.states?.[entityId];
    const cur = parseFloat(stObj?.state);
    const base = Number.isFinite(cur) ? cur : fallbackVal;
    const attrMin = parseFloat(stObj?.attributes?.min);
    const attrMax = parseFloat(stObj?.attributes?.max);
    const lo = Number.isFinite(attrMin) ? Math.max(attrMin, minVal) : minVal;
    const hi = Number.isFinite(attrMax) ? Math.min(attrMax, maxVal) : maxVal;
    const step = Math.abs(delta) || 0.5;
    const clamped = Math.max(lo, Math.min(hi, base + delta));
    const rounded = Math.round(clamped / step) * step;
    const domain = entityId.startsWith("number.") ? "number" : "input_number";
    this.hass.callService(domain, "set_value", {
      entity_id: entityId,
      value: Number(rounded.toFixed(decimals))
    });
  }

  _resetDehumidifierTank() {
    if (!this.hass?.callService) return;
    if (this.hass.states?.["script.dehumidifier_mark_emptied"]) {
      this.hass.callService("script", "turn_on", { entity_id: "script.dehumidifier_mark_emptied" });
    } else {
      this.hass.callService("input_boolean", "turn_off", { entity_id: "input_boolean.dehumidifier_tank_full" });
      this.hass.callService("input_number", "set_value", { entity_id: "input_number.dehumidifier_run_time", value: 0 });
    }
  }

  _renderDryingLimitsPopup() {
    const states = this.hass?.states || {};
    const readNum = (eid, fb) => {
      const n = parseFloat(states[eid]?.state);
      return Number.isFinite(n) ? n : fb;
    };

    const tempVal = parseFloat(states["sensor.sonoff_snzb_02d_temperature"]?.state);
    const humVal = parseFloat(states["sensor.sonoff_snzb_02d_humidity"]?.state);
    const doorOpen = states["binary_sensor.washroom_side_door_sensor"]?.state === "on";
    const tankFull = states["input_boolean.dehumidifier_tank_full"]?.state === "on";
    const activeMode = states["input_select.washroom_control"]?.state || "None";
    const timerActive = states["timer.kesser_oil_radiator_timer"]?.state === "active";

    const autoDehumOn = states["input_boolean.washroom_auto_dehum_enabled"]
      ? states["input_boolean.washroom_auto_dehum_enabled"].state !== "off"
      : true;
    const autoHeatOn = states["input_boolean.washroom_auto_heat_enabled"]
      ? states["input_boolean.washroom_auto_heat_enabled"].state !== "off"
      : true;

    const dehumStart = Math.round(readNum("input_number.washroom_auto_dehum_on_hum", 60));
    const dehumStop = Math.round(readNum("input_number.washroom_auto_dehum_off_hum", 45));
    const heatStart = readNum("input_number.washroom_auto_heat_on_temp", 10.0);
    const heatStop = readNum("input_number.washroom_auto_heat_off_temp", 18.0);
    const freezeTemp = readNum("input_number.washroom_freeze_alert_temp", 6.0);
    const maxRunHrs = readNum("input_number.washroom_max_run_hours", 2.0);
    const tankRunHrs = readNum("input_number.dehumidifier_run_time", 0.0);
    const tankMaxHrs = Math.round(readNum("input_number.dehumidifier_cleaning_threshold", 6));

    const dehumStartSpec = {
      entity: "input_number.washroom_auto_dehum_on_hum",
      default: 60, min: 40, max: 85, step: 1, decimals: 0,
      pairEntity: "input_number.washroom_auto_dehum_off_hum", pairDefault: 45, rel: "gt"
    };
    const dehumStopSpec = {
      entity: "input_number.washroom_auto_dehum_off_hum",
      default: 45, min: 30, max: 75, step: 1, decimals: 0,
      pairEntity: "input_number.washroom_auto_dehum_on_hum", pairDefault: 60, rel: "lt"
    };
    const heatStartSpec = {
      entity: "input_number.washroom_auto_heat_on_temp",
      default: 10.0, min: Math.max(4, freezeTemp), max: 22, step: 0.5, decimals: 1,
      pairEntity: "input_number.washroom_auto_heat_off_temp", pairDefault: 18.0, rel: "lt"
    };
    const heatStopSpec = {
      entity: "input_number.washroom_auto_heat_off_temp",
      default: 18.0, min: 10, max: 26, step: 0.5, decimals: 1,
      pairEntity: "input_number.washroom_auto_heat_on_temp", pairDefault: 10.0, rel: "gt"
    };

    const modeTone = doorOpen || tankFull
      ? "pill-danger"
      : activeMode === "Heating"
        ? "pill-amber"
        : activeMode === "Dehumidify"
          ? "pill-sky"
          : "pill-ok";
    const modeLabel = doorOpen
      ? "Side Door Open · Paused"
      : tankFull
        ? "Tank Full · Paused"
        : activeMode === "None"
          ? "Standby"
          : activeMode;

    return html`
      ${this.renderStyle("floorplan-svg-card.css")}
      <div class="kc-popup">
        <!-- 1. Live Washroom & Drying Climate Status Bar -->
        <section class="tq-section accent-teal" style="padding: 8px 11px;">
          <div class="sh-row-between" style="flex-wrap: wrap; gap: 8px;">
            <div class="sh-row" style="gap: 8px;">
              <span class="sh-medallion ${activeMode === 'Heating' ? 'm-amber' : activeMode === 'Dehumidify' ? 'm-sky' : ''}" style="width: 30px; height: 30px;">
                <ha-icon icon="${activeMode === 'Heating' ? 'mdi:radiator' : activeMode === 'Dehumidify' ? 'mdi:air-humidifier' : 'mdi:tune-variant'}" style="--mdc-icon-size: 17px;"></ha-icon>
              </span>
              <div>
                <div class="sh-bold sh-bright sh-sm">UG Washroom · Drying Climate Automations</div>
                <div class="sh-xs sh-mono sh-muted">
                  Live: ${Number.isFinite(tempVal) ? `${tempVal.toFixed(1)}°C` : "—"} · ${Number.isFinite(humVal) ? `${Math.round(humVal)}% RH` : "—"} · Tank ${tankRunHrs.toFixed(1)} / ${tankMaxHrs} h
                </div>
              </div>
            </div>

            <div class="sh-row" style="gap: 6px;">
              <span class="sh-pill ${modeTone}">${modeLabel}</span>
              <button type="button"
                      class="sh-btn"
                      style="padding: 3px 8px; font-size: 10.5px;"
                      title="Open native Kesser Oil Radiator thermostat info"
                      @click="${() => {
                        this.dispatchEvent(new CustomEvent('close-grid-popup', { bubbles: true, composed: true }));
                        this._openMoreInfo('climate.kesser_oil_radiator');
                      }}">
                <ha-icon icon="mdi:radiator"></ha-icon>
                <span>Device Info</span>
              </button>
            </div>
          </div>
        </section>

        <!-- 2. Automatic Dehumidification Trigger Limits -->
        <section class="tq-section accent-sky">
          <div class="sh-row-between" style="flex-wrap: wrap; gap: 6px;">
            <div class="sh-row" style="gap: 7px;">
              <ha-icon icon="mdi:air-humidifier" style="--mdc-icon-size: 17px; color: #38bdf8;"></ha-icon>
              <div>
                <div class="sh-bold sh-bright sh-sm">Automatic Dehumidifier</div>
                <div class="sh-xs sh-muted">Starts above ${dehumStart}% when idle, door closed &amp; tank clear · stops below ${dehumStop}%</div>
              </div>
            </div>
            <button type="button"
                    class="sh-btn ${autoDehumOn ? 'kc-btn-sky' : ''}"
                    @click="${() => this.hass?.callService?.('input_boolean', 'toggle', { entity_id: 'input_boolean.washroom_auto_dehum_enabled' })}">
              <ha-icon icon="${autoDehumOn ? 'mdi:toggle-switch' : 'mdi:toggle-switch-off-outline'}"></ha-icon>
              <span>Auto-Dehum: ${autoDehumOn ? "ON" : "OFF"}</span>
            </button>
          </div>

          <div class="cl-stepper-grid">
            <div class="cl-stepper-card sky">
              <div class="sh-row-between">
                <span class="sh-row sh-xs sh-bold sh-bright" style="gap: 5px;">
                  <ha-icon icon="mdi:water-plus-outline" style="--mdc-icon-size: 14px; color: #38bdf8;"></ha-icon>
                  <span>Start Dehumidify Above</span>
                </span>
                <span class="sh-xs sh-mono sh-muted">&gt; ${dehumStart}%</span>
              </div>
              <div class="cl-stepper-row">
                <button type="button" class="cl-step-btn" @click="${() => this._adjustAutoThreshold(dehumStartSpec, -1)}">
                  <ha-icon icon="mdi:minus"></ha-icon>
                </button>
                <span class="cl-step-val">${dehumStart}%</span>
                <button type="button" class="cl-step-btn" @click="${() => this._adjustAutoThreshold(dehumStartSpec, 1)}">
                  <ha-icon icon="mdi:plus"></ha-icon>
                </button>
              </div>
            </div>

            <div class="cl-stepper-card ok">
              <div class="sh-row-between">
                <span class="sh-row sh-xs sh-bold sh-bright" style="gap: 5px;">
                  <ha-icon icon="mdi:water-check-outline" style="--mdc-icon-size: 14px; color: #10b981;"></ha-icon>
                  <span>Stop Dehumidify Below</span>
                </span>
                <span class="sh-xs sh-mono sh-muted">&lt; ${dehumStop}%</span>
              </div>
              <div class="cl-stepper-row">
                <button type="button" class="cl-step-btn" @click="${() => this._adjustAutoThreshold(dehumStopSpec, -1)}">
                  <ha-icon icon="mdi:minus"></ha-icon>
                </button>
                <span class="cl-step-val">${dehumStop}%</span>
                <button type="button" class="cl-step-btn" @click="${() => this._adjustAutoThreshold(dehumStopSpec, 1)}">
                  <ha-icon icon="mdi:plus"></ha-icon>
                </button>
              </div>
            </div>
          </div>
        </section>

        <!-- 3. Automatic Heating & Freeze Protection Limits -->
        <section class="tq-section accent-teal">
          <div class="sh-row-between" style="flex-wrap: wrap; gap: 6px;">
            <div class="sh-row" style="gap: 7px;">
              <ha-icon icon="mdi:radiator" style="--mdc-icon-size: 17px; color: #f59e0b;"></ha-icon>
              <div>
                <div class="sh-bold sh-bright sh-sm">Automatic Heating &amp; Freeze Protection</div>
                <div class="sh-xs sh-muted">Starts below ${heatStart.toFixed(1)}°C · stops above ${heatStop.toFixed(1)}°C · voice alert below ${freezeTemp.toFixed(1)}°C</div>
              </div>
            </div>
            <button type="button"
                    class="sh-btn ${autoHeatOn ? 'kc-btn-amber' : ''}"
                    @click="${() => this.hass?.callService?.('input_boolean', 'toggle', { entity_id: 'input_boolean.washroom_auto_heat_enabled' })}">
              <ha-icon icon="${autoHeatOn ? 'mdi:toggle-switch' : 'mdi:toggle-switch-off-outline'}"></ha-icon>
              <span>Auto-Heat: ${autoHeatOn ? "ON" : "OFF"}</span>
            </button>
          </div>

          <div class="kc-grid-3">
            <div class="cl-stepper-card amber">
              <div class="sh-row-between">
                <span class="sh-row sh-xs sh-bold sh-bright" style="gap: 4px;">
                  <ha-icon icon="mdi:thermometer-low" style="--mdc-icon-size: 14px; color: #f59e0b;"></ha-icon>
                  <span>Start Below</span>
                </span>
                <span class="sh-xs sh-mono sh-muted">&lt; ${heatStart.toFixed(1)}°</span>
              </div>
              <div class="cl-stepper-row">
                <button type="button" class="cl-step-btn" @click="${() => this._adjustAutoThreshold(heatStartSpec, -1)}">
                  <ha-icon icon="mdi:minus"></ha-icon>
                </button>
                <span class="cl-step-val">${heatStart.toFixed(1)}°C</span>
                <button type="button" class="cl-step-btn" @click="${() => this._adjustAutoThreshold(heatStartSpec, 1)}">
                  <ha-icon icon="mdi:plus"></ha-icon>
                </button>
              </div>
            </div>

            <div class="cl-stepper-card ok">
              <div class="sh-row-between">
                <span class="sh-row sh-xs sh-bold sh-bright" style="gap: 4px;">
                  <ha-icon icon="mdi:thermometer-check" style="--mdc-icon-size: 14px; color: #10b981;"></ha-icon>
                  <span>Stop Above</span>
                </span>
                <span class="sh-xs sh-mono sh-muted">&gt; ${heatStop.toFixed(1)}°</span>
              </div>
              <div class="cl-stepper-row">
                <button type="button" class="cl-step-btn" @click="${() => this._adjustAutoThreshold(heatStopSpec, -1)}">
                  <ha-icon icon="mdi:minus"></ha-icon>
                </button>
                <span class="cl-step-val">${heatStop.toFixed(1)}°C</span>
                <button type="button" class="cl-step-btn" @click="${() => this._adjustAutoThreshold(heatStopSpec, 1)}">
                  <ha-icon icon="mdi:plus"></ha-icon>
                </button>
              </div>
            </div>

            <div class="cl-stepper-card danger">
              <div class="sh-row-between">
                <span class="sh-row sh-xs sh-bold sh-bright" style="gap: 4px;">
                  <ha-icon icon="mdi:snowflake-alert" style="--mdc-icon-size: 14px; color: #ef4444;"></ha-icon>
                  <span>Freeze Alert</span>
                </span>
                <span class="sh-xs sh-mono sh-muted">Voice warn</span>
              </div>
              <div class="cl-stepper-row">
                <button type="button" class="cl-step-btn" @click="${() => this._stepFloatHelper('input_number.washroom_freeze_alert_temp', 6.0, -0.5, 2, Math.min(12, heatStart), 1)}">
                  <ha-icon icon="mdi:minus"></ha-icon>
                </button>
                <span class="cl-step-val">${freezeTemp.toFixed(1)}°C</span>
                <button type="button" class="cl-step-btn" @click="${() => this._stepFloatHelper('input_number.washroom_freeze_alert_temp', 6.0, 0.5, 2, Math.min(12, heatStart), 1)}">
                  <ha-icon icon="mdi:plus"></ha-icon>
                </button>
              </div>
            </div>
          </div>
        </section>

        <!-- 4. Safety Auto-Shutoff Run Timer & Dehumidifier Water Tank Limit -->
        <section class="tq-section accent-purple">
          <div class="sh-row-between" style="flex-wrap: wrap; gap: 6px;">
            <span class="sh-row sh-xs sh-bold sh-bright" style="gap: 6px;">
              <ha-icon icon="mdi:timer-cog-outline" style="--mdc-icon-size: 15px; color: #c084fc;"></ha-icon>
              <span>Safety Auto-Shutoff &amp; Dehumidifier Water Tank Limit</span>
            </span>
            <div class="sh-row" style="gap: 6px;">
              ${activeMode !== "None" ? html`
                <button type="button"
                        class="sh-btn"
                        style="padding: 2px 8px; font-size: 10px;"
                        @click="${() => this.hass?.callService?.('script', 'turn_on', { entity_id: 'script.radiator_start_or_extend' })}">
                  <ha-icon icon="mdi:timer-plus-outline"></ha-icon>
                  <span>+30m</span>
                </button>
                ${timerActive ? html`
                  <button type="button"
                          class="sh-btn"
                          style="padding: 2px 8px; font-size: 10px;"
                          @click="${() => this.hass?.callService?.('script', 'turn_on', { entity_id: 'script.radiator_cap_timer' })}">
                    <ha-icon icon="mdi:timer-sand"></ha-icon>
                    <span>Cap 30m</span>
                  </button>
                ` : ''}
              ` : ''}
              <button type="button"
                      class="sh-btn ${tankFull ? 'kc-btn-amber' : ''}"
                      style="padding: 2px 8px; font-size: 10px;"
                      title="Reset accumulated dehumidifier tank runtime counter to 0.0 h"
                      @click="${() => this._resetDehumidifierTank()}">
                <ha-icon icon="mdi:cup-water"></ha-icon>
                <span>Reset Tank (${tankRunHrs.toFixed(1)}h)</span>
              </button>
            </div>
          </div>

          <div class="cl-stepper-grid">
            <div class="cl-stepper-card purple">
              <div class="sh-row-between">
                <span class="sh-row sh-xs sh-bold sh-bright" style="gap: 5px;">
                  <ha-icon icon="mdi:timer-outline" style="--mdc-icon-size: 14px; color: #c084fc;"></ha-icon>
                  <span>Max Safety Run Timer</span>
                </span>
                <span class="sh-xs sh-mono sh-muted">Auto-off buffer</span>
              </div>
              <div class="cl-stepper-row">
                <button type="button" class="cl-step-btn" @click="${() => this._stepFloatHelper('input_number.washroom_max_run_hours', 2.0, -0.5, 0.5, 8.0, 1)}">
                  <ha-icon icon="mdi:minus"></ha-icon>
                </button>
                <span class="cl-step-val">${maxRunHrs.toFixed(1)} <small class="kc-unit">h</small></span>
                <button type="button" class="cl-step-btn" @click="${() => this._stepFloatHelper('input_number.washroom_max_run_hours', 2.0, 0.5, 0.5, 8.0, 1)}">
                  <ha-icon icon="mdi:plus"></ha-icon>
                </button>
              </div>
            </div>

            <div class="cl-stepper-card sky">
              <div class="sh-row-between">
                <span class="sh-row sh-xs sh-bold sh-bright" style="gap: 5px;">
                  <ha-icon icon="mdi:cup-water" style="--mdc-icon-size: 14px; color: #38bdf8;"></ha-icon>
                  <span>Tank Full Threshold</span>
                </span>
                <span class="sh-xs sh-mono sh-muted">${tankRunHrs.toFixed(1)} / ${tankMaxHrs} h used</span>
              </div>
              <div class="cl-stepper-row">
                <button type="button" class="cl-step-btn" @click="${() => this._stepHelperNumber('input_number.dehumidifier_cleaning_threshold', 6, -1, 1, 24)}">
                  <ha-icon icon="mdi:minus"></ha-icon>
                </button>
                <span class="cl-step-val">${tankMaxHrs} <small class="kc-unit">h</small></span>
                <button type="button" class="cl-step-btn" @click="${() => this._stepHelperNumber('input_number.dehumidifier_cleaning_threshold', 6, 1, 1, 24)}">
                  <ha-icon icon="mdi:plus"></ha-icon>
                </button>
              </div>
            </div>
          </div>
        </section>
      </div>
    `;
  }

  _renderDoorCameraPopup() {
    const states = this.hass?.states || {};
    const doorId = this.config.door_entity || "sensor.main_door_combined_state";
    const batId = this.config.door_battery_entity || "sensor.main_door_battery";
    const camId = this.config.camera_entity || "camera.main_entrance";
    const lockScript = this.config.lock_script || "script.door_toggle_lock";
    const talkId = this.config.talk_entity || "";

    const doorRaw = String(states[doorId]?.state || "Unavailable");
    const doorNorm = doorRaw.toLowerCase();
    const batNum = parseFloat(states[batId]?.state);
    const batText = Number.isFinite(batNum) ? ` · ${Math.round(batNum)}%` : "";

    const camObj = camId ? states[camId] : null;
    const camPic = (camObj && !["unavailable", "unknown"].includes(String(camObj.state).toLowerCase()))
      ? camObj.attributes?.entity_picture
      : "";

    const canToggleLock = doorNorm === "locked" || doorNorm === "closed";
    const isBusy = doorNorm === "locking" || doorNorm === "unlocking" || doorNorm === "opening";
    const isDanger = doorNorm === "open" || doorNorm === "ajar" || doorNorm === "jammed";

    if (!canToggleLock && this._unlatchConfirmArmed) {
      if (this._unlatchConfirmTimer) {
        clearTimeout(this._unlatchConfirmTimer);
        this._unlatchConfirmTimer = null;
      }
      this._unlatchConfirmArmed = false;
    }

    let lockBtnCls = "t-ok";
    let lockIcon = "mdi:lock-open-variant-outline";
    let lockLabel = "Unlock";
    let lockSub = "Unbolt lock";
    if (doorNorm === "closed") {
      lockBtnCls = "t-sky";
      lockIcon = "mdi:lock-outline";
      lockLabel = "Lock";
      lockSub = "Engage bolt";
    } else if (isBusy) {
      lockBtnCls = "t-amber";
      lockIcon = "mdi:loading";
      lockLabel = `${doorRaw}…`;
      lockSub = "In progress";
    } else if (isDanger) {
      lockBtnCls = "t-danger";
      lockIcon = doorNorm === "jammed" ? "mdi:lock-alert-outline" : "mdi:door-open";
      lockLabel = doorNorm === "jammed" ? "Jammed" : "Door Open";
      lockSub = doorNorm === "jammed" ? "Check bolt" : "Close door first";
    } else if (!canToggleLock) {
      lockBtnCls = "";
      lockIcon = "mdi:lock-question";
      lockLabel = doorRaw;
      lockSub = "Offline";
    }

    let openBtnCls = "t-amber";
    let openIcon = "mdi:door-open";
    let openLabel = "Open Door";
    let openSub = "Pull Nuki latch";
    if (doorNorm === "opening") {
      openBtnCls = "t-amber";
      openIcon = "mdi:loading";
      openLabel = "Opening…";
      openSub = "Pulling latch";
    } else if (this._unlatchConfirmArmed && canToggleLock) {
      openBtnCls = "t-danger sh-anim-pulse";
      openIcon = "mdi:alert-circle-outline";
      openLabel = "Confirm Open";
      openSub = "Tap again · 4s";
    } else if (doorNorm === "open" || doorNorm === "ajar") {
      openBtnCls = "";
      openLabel = "Already Open";
      openSub = "Door is open";
    } else if (!canToggleLock) {
      openBtnCls = "";
      openSub = isBusy ? "Please wait" : "Unavailable";
    }

    const statusPillCls = isDanger ? "pill-danger" : isBusy ? "pill-amber" : doorNorm === "closed" ? "pill-sky" : doorNorm === "locked" ? "pill-ok" : "";
    const talkReady = Boolean(talkId && states[talkId] && !["unavailable", "unknown"].includes(states[talkId].state));

    const triggerLock = () => {
      this._clearUnlatchConfirm();
      if (!canToggleLock || !this.hass?.callService) return;
      const [domain, srv] = lockScript.includes(".") ? lockScript.split(".", 2) : ["script", lockScript];
      if (domain === "script") {
        this.hass.callService("script", "turn_on", { entity_id: lockScript });
      } else {
        this.hass.callService(domain, srv, {});
      }
    };

    return html`
      ${this.renderStyle("floorplan-svg-card.css")}
      <div style="width: min(560px, 84vw); max-width: 100%; display: flex; flex-direction: column; gap: 10px; box-sizing: border-box; color: #e2e8f0; --mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;">
        <div style="position: relative; width: 100%; height: 245px; border-radius: 9px; overflow: hidden; border: 1px solid #263248; background: #070d1a;">
          ${camPic ? html`
            <img src="${camPic}" alt="Main Entrance Camera" style="width: 100%; height: 100%; object-fit: cover; display: block;" />
          ` : html`
            <svg viewBox="0 0 640 260" style="width: 100%; height: 100%; display: block; background: #070d1a;">
              <rect x="0" y="185" width="640" height="75" fill="#0f172a"></rect>
              <line x1="0" y1="185" x2="640" y2="185" stroke="#263248" stroke-width="2"></line>
              <rect x="235" y="28" width="170" height="175" rx="6" fill="#111827" stroke="#263248" stroke-width="2.5"></rect>
              <rect x="260" y="50" width="120" height="68" rx="4" fill="#172033" stroke="#38bdf8" stroke-opacity="0.45" stroke-width="1.5"></rect>
              <circle cx="385" cy="135" r="5" fill="#f59e0b"></circle>
              <circle cx="28" cy="26" r="5.5" fill="#64748b"></circle>
              <text x="42" y="30" fill="#94a3b8" font-size="11.5" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-weight="700">DOORSTEP CAMERA SLOT · NOT INSTALLED YET</text>
            </svg>
          `}
          <span class="sh-pill ${statusPillCls}" style="position: absolute; top: 10px; right: 10px;">
            ${doorRaw}${batText}
          </span>
        </div>

        <div style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px;">
          <button type="button"
                  class="sh-tile btn-tile ${lockBtnCls}"
                  ?disabled="${!canToggleLock}"
                  style="height: 58px; gap: 2px; opacity: ${canToggleLock ? '1' : '0.65'}; cursor: ${canToggleLock ? 'pointer' : 'not-allowed'};"
                  @click="${triggerLock}">
            <span class="sh-row" style="gap: 6px;">
              <ha-icon icon="${lockIcon}" style="--mdc-icon-size: 20px;"></ha-icon>
              <span class="sh-bold sh-bright" style="font-size: 12.5px;">${lockLabel}</span>
            </span>
            <span class="sh-xs sh-muted" style="font-size: 10px;">${lockSub}</span>
          </button>

          <button type="button"
                  class="sh-tile btn-tile ${openBtnCls}"
                  ?disabled="${!canToggleLock}"
                  style="height: 58px; gap: 2px; opacity: ${canToggleLock ? '1' : '0.65'}; cursor: ${canToggleLock ? 'pointer' : 'not-allowed'};"
                  title="2-tap safety confirm: pulls Nuki spring latch (lock.open) to physically open the front door"
                  @click="${() => this._handleOpenDoorLatch()}">
            <span class="sh-row" style="gap: 6px;">
              <ha-icon icon="${openIcon}" style="--mdc-icon-size: 20px;"></ha-icon>
              <span class="sh-bold sh-bright" style="font-size: 12.5px;">${openLabel}</span>
            </span>
            <span class="sh-xs ${this._unlatchConfirmArmed && canToggleLock ? 'sh-bright sh-bold' : 'sh-muted'}" style="font-size: 10px;">${openSub}</span>
          </button>

          <button type="button"
                  class="sh-tile btn-tile t-sky"
                  ?disabled="${!talkReady}"
                  style="height: 58px; gap: 2px; opacity: ${talkReady ? '1' : '0.45'}; cursor: ${talkReady ? 'pointer' : 'not-allowed'};"
                  title="${talkReady ? 'Talk to entrance' : 'Intercom audio not installed yet'}">
            <span class="sh-row" style="gap: 6px;">
              <ha-icon icon="mdi:microphone-outline" style="--mdc-icon-size: 20px;"></ha-icon>
              <span class="sh-bold sh-bright" style="font-size: 12.5px;">Talk</span>
            </span>
            <span class="sh-xs sh-muted" style="font-size: 10px;">Intercom</span>
          </button>
        </div>
      </div>
    `;
  }

  render() {
    if (!this.config) return html``;
    if (this.config.mode === "safety_hub") return this._renderSafetyHub();
    if (this.config.mode === "door_camera") return this._renderDoorCameraPopup();
    if (this.config.mode === "climate_limits") return this._renderClimateLimitsPopup();
    if (this.config.mode === "tablet_quiet") return this._renderTabletQuietPopup();
    if (this.config.mode === "kiosk_control") return this._renderKioskControlPopup();
    if (this.config.mode === "drying_limits") return this._renderDryingLimitsPopup();
    const fp = FLOOR_PLANS[this._floor] || FLOOR_PLANS.EG;
    const raining = this._isRaining();
    const mode = this.config.mode;
    const cleanable = fp.rooms.filter(r => this._isRoomCleanable(r, fp));
    const selected = this._getSelectedRoomIds();
    const allSelected = cleanable.length > 0 && cleanable.every(r => selected.includes(this._getRoomSegmentId(r.id)));
    const visibleMarkers = mode === "safety" ? this._getVisibleMarkers(fp) : [];
    const selMarker = visibleMarkers.find(m => m.id === this._selectedMarkerId) || visibleMarkers[0] || null;
    const selMarkerState = selMarker ? this._evalMarkerState(selMarker, raining) : null;
    const safetySummary = this._getSafetySummary();
    const isVacOnly = Boolean(fp.dock.vacuumOnly || this.config.vacuum_only);
    const vacOnlyLabel = this._loc("vacuum_only", "Vac Only");
    const dockBadgeText = fp.dock.future
      ? (isVacOnly ? `${this._loc("future_slot", "Future")} · ${vacOnlyLabel}` : this._loc("future_slot", "Future"))
      : `Dock: ${fp.dock.room}${isVacOnly ? ` · ${vacOnlyLabel}` : ""}`;

    const batRaw = this.config?.battery_entity ? parseFloat(this.hass?.states?.[this.config.battery_entity]?.state) : NaN;
    const hasBat = mode === "robot" && !isNaN(batRaw);
    const batPct = hasBat ? Math.round(batRaw) : 0;
    const isFlat = this.config.flat === true;
    const rawCanvasH = this.config.canvas_height;
    const canvasStyle = rawCanvasH !== undefined && rawCanvasH !== null && String(rawCanvasH).trim() !== ''
      ? `height: ${isNaN(rawCanvasH) ? rawCanvasH : `${rawCanvasH}px`}; flex: 0 0 auto;`
      : '';

    return html`
      ${this.renderStyle('floorplan-svg-card.css')}
      <ha-card class="${isFlat ? 'is-flat' : ''}" style="${canvasStyle ? 'height: auto;' : ''}">
        <div class="fp-header">
          <div class="fp-title">
            <ha-icon icon="${mode === 'safety' ? 'mdi:shield-home' : mode === 'climate' ? 'mdi:thermometer' : 'mdi:robot-vacuum'}"></ha-icon>
            <span>${this.config.title || `${fp.label} ${mode === 'safety' ? 'Safety' : mode === 'climate' ? 'Climate' : 'Robot'}`}</span>
          </div>
          <div class="fp-controls">
            ${this.config.show_floor_switcher ? html`
              <div class="fp-seg">
                ${["OG2", "OG1", "EG", "UG"].map(f => {
                  const fLvl = mode === "safety" ? this._getFloorAlertLevel(f, raining) : null;
                  return html`
                    <button type="button" class="${this._floor === f ? 'active' : ''}" @click="${() => this._switchFloor(f)}">
                      ${f}${fLvl ? html`<span class="fp-floor-dot ${fLvl}"></span>` : ''}
                    </button>
                  `;
                })}
              </div>
            ` : ''}
            ${mode === "robot" && this.config.show_toggle && !fp.dock.future ? html`
              <button type="button" class="fp-btn ${allSelected ? 'active' : ''}" ?disabled="${this._isReadonly()}" @click="${() => this._toggleAllRooms()}">
                ${allSelected ? this._loc('clear', 'Clear') : this._loc('select_all', 'Select All')}
              </button>
            ` : ''}
            ${mode === "robot" ? html`
              <span class="fp-pill ${fp.dock.future ? '' : 'sky'}">${dockBadgeText}</span>
            ` : ''}
            ${hasBat ? html`
              <span class="fp-pill ${batPct < 40 ? 'amber' : 'ok'}">
                <ha-icon icon="${batPct < 40 ? 'mdi:battery-30' : 'mdi:battery'}" style="--mdc-icon-size:12px;"></ha-icon>
                ${batPct}%
              </span>
            ` : ''}
            ${mode === "safety" ? html`
              ${safetySummary ? html`
                <span class="fp-pill ${safetySummary.level}">${safetySummary.text}</span>
              ` : ''}
              <div class="fp-seg">
                ${[
                  ["all", this._loc("layer_all", "All")],
                  ["safety", this._loc("layer_safety", "Safety")],
                  ["openings", this._loc("layer_openings", "Open")],
                  ["climate", this._loc("layer_climate", "Info")]
                ].map(([id, lbl]) => html`
                  <button type="button" class="${this._layer === id ? 'active' : ''}" @click="${() => {
                    this._layer = id;
                    const vis = this._getVisibleMarkers(fp);
                    if (!vis.some(m => m.id === this._selectedMarkerId)) {
                      this._selectedMarkerId = vis[0]?.id || "";
                    }
                    this.requestUpdate();
                  }}">${lbl}</button>
                `)}
              </div>
              <span class="fp-pill ${raining ? 'danger' : 'ok'}">${raining ? this._loc('rain_guard', 'Rain Guard') : this._loc('dry', 'Dry')}</span>
              <button type="button" class="fp-btn" @click="${() => { this._xsenseFilter = 'all'; this._xsenseModalOpen = true; }}">17 X-Sense ↗</button>
            ` : ''}
          </div>
        </div>
        <div class="fp-canvas" style="${canvasStyle}">
          ${this._renderSvg(fp, raining, visibleMarkers)}
        </div>
        ${mode === "safety" ? html`
          <div class="fp-legend" aria-label="Sensor color and shape legend">
            <span class="fp-leg-item"><span class="fp-swatch circle" style="--sw:#10b981">S</span>Smoke</span>
            <span class="fp-leg-item"><span class="fp-swatch diamond" style="--sw:#a855f7"><span>CO</span></span>CO</span>
            <span class="fp-leg-item"><span class="fp-swatch circle" style="--sw:#06b6d4">W</span>Leak</span>
            <span class="fp-leg-item"><span class="fp-swatch square" style="--sw:#3b82f6">D</span>Door/Roof (R)</span>
            <span class="fp-leg-item"><span class="fp-swatch pill" style="--sw:#38bdf8">°·%</span>T/H</span>
            <span class="fp-leg-item"><span class="fp-swatch circle dashed" style="--sw:#64748b"></span>Future</span>
            <span class="fp-leg-item"><span class="fp-swatch dot" style="--sw:#f59e0b"></span>Warn/Open</span>
            <span class="fp-leg-item"><span class="fp-swatch dot" style="--sw:#ef4444"></span>Alarm/Rain</span>
          </div>
        ` : ''}
        ${mode === "safety" && selMarker && selMarkerState ? html`
          <div class="fp-inspector ${selMarkerState.level === 'danger' ? 'danger' : selMarkerState.level === 'amber' ? 'amber' : ''}">
            <span>${fp.label} · ${selMarker.label}</span>
            <strong>${selMarkerState.text}</strong>
          </div>
        ` : ''}
      </ha-card>
      ${mode === "safety" ? this._renderXsenseModal(this._getXsenseAudit()) : ''}
      ${mode === "safety" ? this._renderClimateModal() : ''}
      ${mode === "safety" ? this._renderTabletQuietModal() : ''}
    `;
  }
}

if (!customElements.get("floorplan-svg-card")) {
  customElements.define("floorplan-svg-card", FloorplanSvgCard);
}

window.customCards = window.customCards || [];
window.customCards.push({
  type: "floorplan-svg-card",
  name: "Floorplan SVG Card",
  description: "Architectural dark-slate SVG floorplan for robot room selection, 4-floor safety overlays, and future climate views.",
  preview: true
});

export { FLOOR_PLANS, FloorplanSvgCard };
