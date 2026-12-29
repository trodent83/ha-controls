import { HAControlBase, html } from "../ha-control-base.js?v=0.8.0";

const VERSION = new URL(import.meta.url).searchParams.get('v') || '1.1.0';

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
      { id: "eg-clim",      kind: "climate", label: "EG Living T/H", zone: "living", x: 82,  y: 112, tempEntity: "sensor.eg_temparature_sensor_temperature", humEntity: "sensor.eg_temparature_sensor_humidity" },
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
      { id: "o1-clim",      kind: "climate", label: "OG1 Living T/H", zone: "living", x: 82,  y: 112, tempEntity: "sensor.og_1_temperature_sensor_temperature", humEntity: "sensor.og_1_temperature_sensor_humidity" }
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
      _xsenseFilter: { state: true }
    };
  }

  constructor() {
    super();
    this._floor = "EG";
    this._layer = "all";
    this._selectedMarkerId = "";
    this._xsenseModalOpen = false;
    this._xsenseFilter = "all";
  }

  get translationPath() {
    return "/local/ha-controls/floorplan-svg-card/translations";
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
    this._floor = this.config.floor;
    this._layer = this.config.default_layer || "all";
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

  _getWatchedEntities(config) {
    const ents = new Set(super._getWatchedEntities(config) || []);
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
    const floorsToWatch = this.config?.show_floor_switcher
      ? Object.values(FLOOR_PLANS)
      : [FLOOR_PLANS[this._floor || config?.floor || "EG"] || FLOOR_PLANS.EG];
    for (const fp of floorsToWatch) {
      for (const m of fp.markers) {
        if (m.entity) addWithHealth(m.entity);
        if (m.tempEntity) ents.add(m.tempEntity);
        if (m.humEntity) ents.add(m.humEntity);
      }
    }
    if ((this.config?.mode === "safety" || this.config?.mode === "safety_hub") && this.config?.safety_entity) {
      ents.add(this.config.safety_entity);
    }
    if (this.config?.mode === "safety_hub") {
      for (const dev of XSENSE_DEVICES) addWithHealth(dev.entity);
      [
        this.config.sbs50_socket_entity || "switch.wi_fi_power_strip_socket_5",
        "input_datetime.xsense_sbs50_last_power_cycle",
        this.config.audio_mode_entity,
        this.config.quiet_entity,
        "sensor.main_door_battery",
        "sensor.washroom_side_door_sensor_battery",
        "sensor.office_hp_color_laser_mfp_179fnw_status",
        "sensor.office_hp_color_laser_mfp_179fnw_cyan_level",
        "sensor.office_hp_color_laser_mfp_179fnw_magenta_level",
        "sensor.office_hp_color_laser_mfp_179fnw_yellow_level",
        "sensor.office_hp_color_laser_mfp_179fnw_black_level",
        "sensor.og1_robot_display_state",
        "sensor.og1_robot_battery_level"
      ].forEach(e => { if (e) ents.add(e); });
    }
    ents.add(this.config?.weather_entity || "weather.forecast_home");
    if (this.config?.vacuum_entity) ents.add(this.config.vacuum_entity);
    if (this.config?.battery_entity) ents.add(this.config.battery_entity);
    if (this.config?.output_entity) ents.add(this.config.output_entity);
    if (this.config?.currently_cleaning_entity) ents.add(this.config.currently_cleaning_entity);
    if (this.config?.readonly_entity) ents.add(this.config.readonly_entity);
    if (this.config?.climate_entities && typeof this.config.climate_entities === "object") {
      Object.values(this.config.climate_entities).forEach(e => { if (typeof e === "string" && e) ents.add(e); });
    }
    if (this.config?.marker_entities && typeof this.config.marker_entities === "object") {
      Object.values(this.config.marker_entities).forEach(e => {
        if (typeof e === "string" && e) addWithHealth(e);
        else if (e && typeof e === "object") {
          if (e.temp) ents.add(e.temp);
          if (e.hum) ents.add(e.hum);
          if (e.entity) addWithHealth(e.entity);
        }
      });
    }
    return Array.from(ents);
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
      let sev = "sky";
      const zone = m.zone || "living";
      if (zone === "stairs") {
        if ((!isNaN(tVal) && (tVal < 10 || tVal > 26)) || (!isNaN(hVal) && (hVal < 30 || hVal > 70))) sev = "danger";
        else if ((!isNaN(tVal) && (tVal < 14 || tVal > 22)) || (!isNaN(hVal) && (hVal < 35 || hVal > 60))) sev = "amber";
      } else if (zone === "washroom") {
        if ((!isNaN(tVal) && (tVal < 10 || tVal > 25)) || (!isNaN(hVal) && (hVal < 35 || hVal > 65))) sev = "danger";
        else if ((!isNaN(tVal) && (tVal < 14 || tVal > 21)) || (!isNaN(hVal) && (hVal < 40 || hVal > 60))) sev = "amber";
      } else {
        if ((!isNaN(tVal) && (tVal < 19 || tVal > 24)) || (!isNaN(hVal) && (hVal < 30 || hVal > 50))) sev = "danger";
        else if ((!isNaN(tVal) && (tVal < 20 || tVal > 22.5)) || (!isNaN(hVal) && (hVal < 35 || hVal > 45))) sev = "amber";
      }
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
          <g class="fp-marker" @click="${() => { this._selectedMarkerId = m.id; this.requestUpdate(); }}">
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

  _evalFloorClimate(zone, tempVal, humVal) {
    let tCls = "ok";
    let hCls = "ok";
    if (!isNaN(tempVal)) {
      if (zone === "washroom") {
        if (tempVal < 10 || tempVal > 25) tCls = "danger";
        else if (tempVal < 14 || tempVal > 21) tCls = "amber";
      } else {
        if (tempVal < 19 || tempVal > 24) tCls = "danger";
        else if (tempVal < 20 || tempVal > 22.5) tCls = "amber";
      }
    }
    if (!isNaN(humVal)) {
      if (zone === "washroom") {
        if (humVal < 35 || humVal > 65) hCls = "danger";
        else if (humVal < 40 || humVal > 60) hCls = "amber";
      } else {
        if (humVal < 30 || humVal > 50) hCls = "danger";
        else if (humVal < 35 || humVal > 45) hCls = "amber";
      }
    }
    const rank = { ok: 0, amber: 1, danger: 2 };
    const worst = rank[tCls] >= rank[hCls] ? tCls : hCls;
    const colorFor = (c) => c === "danger" ? "#fecaca" : c === "amber" ? "#fde68a" : "#a7f3d0";
    return { worst, tCol: colorFor(tCls), hCol: colorFor(hCls) };
  }

  _getRecentSafetyActivity(raining) {
    const states = this.hass?.states || {};
    const nowMs = Date.now();
    const windowMs = 12 * 3600000;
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
    for (const c of candidates) {
      const st = states[c.entity];
      if (!st || ["unavailable", "unknown"].includes(st.state)) continue;
      const isOn = st.state === "on";
      const tsStr = st.last_changed || st.last_updated;
      const tsMs = tsStr ? new Date(tsStr).getTime() : NaN;
      const ageMs = !isNaN(tsMs) ? (nowMs - tsMs) : Infinity;
      if (!isOn && (ageMs < 0 || ageMs > windowMs)) continue;

      const dt = !isNaN(tsMs) ? new Date(tsMs) : new Date(nowMs);
      const hhmm = `${String(dt.getHours()).padStart(2, "0")}:${String(dt.getMinutes()).padStart(2, "0")}`;
      const clampedAge = Math.max(0, Math.min(windowMs, isFinite(ageMs) ? ageMs : 0));
      const left = Math.max(6, Math.min(89, (1 - clampedAge / windowMs) * 94));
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
        left,
        sortMs: isNaN(tsMs) ? nowMs : tsMs,
        cls,
        label: `${hhmm} ${c.short}${bang}`,
        title: `${c.floor} · ${c.short} (${isOn ? "Active/Open" : "Cleared/Closed"} at ${hhmm})`
      });
    }

    events.sort((a, b) => a.sortMs - b.sortMs);
    const trimmed = events.slice(-6);
    // Spread adjacent pips by at least 9% so labels never collide horizontally
    for (let i = 1; i < trimmed.length; i++) {
      if (trimmed[i].left - trimmed[i - 1].left < 9) {
        trimmed[i].left = Math.min(90, trimmed[i - 1].left + 9);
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
      const cEv = this._evalFloorClimate("living", t, h);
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
            <div class="sh-tile ${cEv.worst === 'danger' ? 't-danger' : cEv.worst === 'amber' ? 't-amber' : 't-ok'}" style="padding: 11px 8px; gap: 5px;">
              <div class="sh-row" style="gap: 4px;">
                <span class="sh-pill ${cEv.worst === 'danger' ? 'pill-danger' : cEv.worst === 'amber' ? 'pill-amber' : 'pill-ok'}">${!isNaN(t) ? `${t.toFixed(1)}°` : "—"}</span>
                <span class="sh-pill ${cEv.worst === 'danger' ? 'pill-danger' : cEv.worst === 'amber' ? 'pill-amber' : 'pill-ok'}">${!isNaN(h) ? `${Math.round(h)}%` : "—"}</span>
              </div>
              <span class="sh-xs sh-mono sh-muted">OG1 Living</span>
            </div>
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
      OG1: ["living", "sensor.og_1_temperature_sensor_temperature", "sensor.og_1_temperature_sensor_humidity"],
      EG:  ["living", "sensor.eg_temparature_sensor_temperature", "sensor.eg_temparature_sensor_humidity"],
      UG:  ["washroom", "sensor.sonoff_snzb_02d_temperature", "sensor.sonoff_snzb_02d_humidity"]
    };

    const mainDoorBat = parseFloat(states["sensor.main_door_battery"]?.state);
    const sideDoorBat = parseFloat(states["sensor.washroom_side_door_sensor_battery"]?.state);
    const audioMode = this.config.audio_mode_entity ? states[this.config.audio_mode_entity]?.state : null;
    const quietActive = this.config.quiet_entity ? states[this.config.quiet_entity]?.state === "on" : false;
    const audioText = audioMode === "Silent" || audioMode === "Muted"
      ? audioMode
      : (quietActive ? "Auto Silent" : (audioMode || "Normal"));
    const audioCls = (audioMode === "Silent" || audioMode === "Muted" || quietActive) ? "amber" : "ok";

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
                        this._floor = ev.floor;
                        this._layer = "all";
                        this._selectedMarkerId = ev.markerId;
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

                <div class="sh-chip-row ${audioCls}">
                  <span class="sh-row sh-xs sh-bold sh-bright"><span class="sh-dot ${audioCls}"></span>Audio Mode</span>
                  <span class="sh-xs sh-mono">${audioText}</span>
                </div>
              </div>
            </section>
          </div>
        </div>
      </div>

      ${this._renderXsenseModal(audit)}
    `;
  }

  render() {
    if (!this.config) return html``;
    if (this.config.mode === "safety_hub") return this._renderSafetyHub();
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
