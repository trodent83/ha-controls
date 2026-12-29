import { HAControlBase, html } from "../ha-control-base.js?v=0.8.0";

const VERSION = new URL(import.meta.url).searchParams.get('v') || '1.0.10';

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

class FloorplanSvgCard extends HAControlBase {
  static get properties() {
    return {
      ...super.properties,
      config: {},
      _floor: { state: true },
      _layer: { state: true },
      _selectedMarkerId: { state: true }
    };
  }

  constructor() {
    super();
    this._floor = "EG";
    this._layer = "all";
    this._selectedMarkerId = "";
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
    this.config = {
      ...config,
      mode: config.mode || "robot",
      floor: FLOOR_PLANS[normFloor] ? normFloor : "EG",
      show_toggle: config.show_toggle !== false,
      show_names: config.show_names === true,
      vacuum_only: config.vacuum_only === true,
      show_floor_switcher: config.show_floor_switcher === true,
      safety_entity: config.safety_entity !== undefined ? config.safety_entity : "sensor.xsense_safety_issues"
    };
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
    if (this.config?.mode === "safety" && this.config?.safety_entity) {
      ents.add(this.config.safety_entity);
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
    if (this.config?.mode !== "safety" || !this.config?.safety_entity) return null;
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
            <circle cx="${r.x + 12}" cy="${r.y + 12}" r="8" fill="#0284c7" stroke="#bae6fd" stroke-width="1"></circle>
            <text x="${r.x + 12}" y="${r.y + 15.5}" text-anchor="middle" font-size="9" font-weight="800" fill="#ffffff">${seqIdx || ''}</text>
          </g>
        </g>
      </svg>`;
    });

    const activeRoom = (mode === "robot" && activeSeg !== null)
      ? fp.rooms.find(rm => !rm.linkedTo && !rm.ext && !rm.stairs && this._getRoomSegmentId(rm.id) === activeSeg) || null
      : null;
    const dockEl = mode === "robot" ? html`<svg overflow="visible">
      <g>
        <rect x="${fp.dock.x - 10}" y="${fp.dock.y - 6}" width="20" height="12" rx="3"
              fill="${fp.dock.future ? '#1e293b' : 'rgba(56, 189, 248, 0.25)'}"
              stroke="${fp.dock.future ? '#64748b' : '#38bdf8'}" stroke-width="1.2"></rect>
        <circle cx="${fp.dock.x}" cy="${fp.dock.y}" r="3"
                fill="${fp.dock.future ? '#64748b' : '#38bdf8'}"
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

    const markerEls = mode === "safety" ? visibleMarkers.map(m => {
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

  render() {
    if (!this.config) return html``;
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

    return html`
      ${this.renderStyle('floorplan-svg-card.css')}
      <ha-card class="${isFlat ? 'is-flat' : ''}">
        <div class="fp-header">
          <div class="fp-title">
            <ha-icon icon="${mode === 'safety' ? 'mdi:shield-home' : mode === 'climate' ? 'mdi:thermometer' : 'mdi:robot-vacuum'}"></ha-icon>
            <span>${this.config.title || `${fp.label} ${mode === 'safety' ? 'Safety' : mode === 'climate' ? 'Climate' : 'Floorplan'}`}</span>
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
            ` : ''}
          </div>
        </div>
        <div class="fp-canvas">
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
