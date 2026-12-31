import { HAControlBase, html } from "../ha-control-base.js?v=0.8.1";

const VERSION = new URL(import.meta.url).searchParams.get('v') || '1.1.9';

const KNOWN_KEYS = [
  "title", "mode", "floor", "default_layer", "show_floor_switcher",
  "show_toggle", "show_names", "vacuum_only",
  "vacuum_entity", "output_entity", "currently_cleaning_entity",
  "battery_entity", "flat", "canvas_height",
  "readonly_entity", "weather_entity", "safety_entity",
  "audio_mode_entity", "quiet_entity", "sbs50_socket_entity",
  "door_entity", "door_battery_entity", "camera_entity", "lock_script", "open_script", "talk_entity",
  "climate_zone", "climate_focus",
  "tablet_quiet_entity", "custom_quiet_entity", "tablet_start_entity", "tablet_end_entity",
  "house_enabled_entity", "house_active_entity", "house_start_entity", "house_end_entity",
  "kiosk_prefix", "kiosk_device_id", "charger_entity",
  "disabled_rooms", "room_map", "marker_entities", "climate_entities"
];

class FloorplanSvgCardEditor extends HAControlBase {
  static get properties() {
    return {
      ...super.properties,
      _config: { type: Object }
    };
  }

  get translationPath() {
    return "/local/ha-controls/floorplan-svg-card/translations";
  }

  get translationVersion() {
    return VERSION;
  }

  setConfig(config) {
    this._config = { ...config };
    this._unrecognizedKeys = this._validateConfigKeys(config, KNOWN_KEYS);
  }

  _valueChanged(ev) {
    const formVal = ev.detail.value || {};
    const schemaNames = new Set(this._schema().map(s => s.name));
    const next = {};
    for (const [k, v] of Object.entries(this._config || {})) {
      if (!schemaNames.has(k)) next[k] = v;
    }
    Object.assign(next, formVal);
    this._config = next;
    this._fireConfigChanged();
  }

  _fireConfigChanged() {
    this.dispatchEvent(new CustomEvent("config-changed", {
      detail: { config: this._config },
      bubbles: true,
      composed: true
    }));
  }

  _cleanConfig() {
    if (!this._config) return;
    const cleaned = { type: this._config.type };
    for (const key of KNOWN_KEYS) {
      if (this._config[key] !== undefined) cleaned[key] = this._config[key];
    }
    this._preserveStandardKeys(this._config, cleaned);
    this._config = cleaned;
    this._fireConfigChanged();
  }

  _schema() {
    const mode = this._config?.mode || "robot";
    const base = [
      { name: "title", label: "Title", selector: { text: {} } },
      { name: "mode", label: "Mode", selector: { select: { options: ["robot", "safety", "safety_hub", "climate", "climate_limits", "door_camera", "tablet_quiet", "kiosk_control", "drying_limits"] } } },
      { name: "floor", label: "Floor", selector: { select: { options: ["EG", "OG1", "OG2", "UG"] } } },
      { name: "flat", label: "Flat Panel Mode", selector: { boolean: {} } }
    ];

    if (mode === "door_camera") {
      return [
        ...base,
        { name: "door_entity", label: "Door Combined State Entity", selector: { entity: {} } },
        { name: "door_battery_entity", label: "Door Battery Entity", selector: { entity: { domain: "sensor" } } },
        { name: "camera_entity", label: "Doorstep Camera Entity", selector: { entity: { domain: "camera" } } },
        { name: "lock_script", label: "Toggle Lock Script", selector: { entity: { domain: "script" } } },
        { name: "open_script", label: "Open Latch Script", selector: { entity: { domain: "script" } } },
        { name: "talk_entity", label: "Intercom / Talk Entity (Optional)", selector: { entity: {} } }
      ];
    }

    if (mode === "climate_limits") {
      return [
        ...base,
        { name: "climate_zone", label: "Climate Zone", selector: { select: { options: ["eg", "stairs", "og1", "washroom"] } } },
        { name: "climate_focus", label: "Initial Sensor Focus", selector: { select: { options: ["temp", "hum"] } } }
      ];
    }

    if (mode === "tablet_quiet") {
      return [
        ...base,
        { name: "audio_mode_entity", label: "Floor Tablet Audio Mode Entity", selector: { entity: { domain: ["input_select", "select"] } } },
        { name: "tablet_quiet_entity", label: "Floor Quiet Active Binary Sensor", selector: { entity: { domain: "binary_sensor" } } },
        { name: "custom_quiet_entity", label: "Floor Custom Quiet Toggle", selector: { entity: { domain: "input_boolean" } } },
        { name: "tablet_start_entity", label: "Floor Quiet Start Time", selector: { entity: { domain: "input_datetime" } } },
        { name: "tablet_end_entity", label: "Floor Quiet End Time", selector: { entity: { domain: "input_datetime" } } },
        { name: "house_enabled_entity", label: "House Quiet Enabled Toggle", selector: { entity: { domain: "input_boolean" } } },
        { name: "house_active_entity", label: "House Quiet Active Sensor", selector: { entity: { domain: "binary_sensor" } } },
        { name: "house_start_entity", label: "House Quiet Start Time", selector: { entity: { domain: "input_datetime" } } },
        { name: "house_end_entity", label: "House Quiet End Time", selector: { entity: { domain: "input_datetime" } } }
      ];
    }

    if (mode === "kiosk_control") {
      return [
        ...base,
        { name: "kiosk_prefix", label: "Fully Kiosk Entity Prefix (e.g. tab_20_wifi)", selector: { text: {} } },
        { name: "kiosk_device_id", label: "Fully Kiosk Device ID", selector: { text: {} } },
        { name: "charger_entity", label: "Tablet Smart Charger Switch", selector: { entity: { domain: "switch" } } }
      ];
    }

    if (mode === "drying_limits") {
      return base;
    }

    if (mode === "safety" || mode === "safety_hub") {
      return [
        ...base,
        { name: "default_layer", label: "Default Safety Layer", selector: { select: { options: ["all", "safety", "openings", "climate"] } } },
        { name: "show_floor_switcher", label: "Show Floor Switcher", selector: { boolean: {} } },
        { name: "safety_entity", label: "Safety Summary Entity", selector: { entity: { domain: "sensor" } } },
        { name: "weather_entity", label: "Weather Entity (Rain Guard)", selector: { entity: { domain: "weather" } } },
        { name: "sbs50_socket_entity", label: "X-Sense SBS50 Smart Socket", selector: { entity: { domain: "switch" } } },
        { name: "audio_mode_entity", label: "Audio Mode Fallback Entity", selector: { entity: { domain: ["input_select", "select"] } } },
        { name: "quiet_entity", label: "Quiet Active Fallback Entity", selector: { entity: { domain: "binary_sensor" } } }
      ];
    }

    return [
      ...base,
      { name: "show_floor_switcher", label: "Show Floor Switcher", selector: { boolean: {} } },
      { name: "show_toggle", label: "Show Select All / Clear", selector: { boolean: {} } },
      { name: "show_names", label: "Show Room Names", selector: { boolean: {} } },
      { name: "vacuum_only", label: "Vacuum Only (Hide Mop Controls)", selector: { boolean: {} } },
      { name: "vacuum_entity", label: "Vacuum Entity", selector: { entity: { domain: "vacuum" } } },
      { name: "battery_entity", label: "Robot Battery Entity", selector: { entity: { domain: "sensor" } } },
      { name: "output_entity", label: "Room Selection Helper", selector: { entity: {} } },
      { name: "currently_cleaning_entity", label: "Active Room Entity", selector: { entity: {} } },
      { name: "readonly_entity", label: "Read-Only Lock Entity", selector: { entity: { domain: ["binary_sensor", "input_boolean"] } } }
    ];
  }

  render() {
    if (!this.hass || !this._config) return html``;
    const formData = {
      mode: "robot",
      floor: "EG",
      show_toggle: true,
      show_names: false,
      vacuum_only: false,
      show_floor_switcher: false,
      ...this._config
    };
    return html`
      ${this.renderConfigValidationWarning()}
      <ha-form
        .hass=${this.hass}
        .data=${formData}
        .schema=${this._schema()}
        .computeLabel=${(s) => s.label || s.name}
        @value-changed=${this._valueChanged}
      ></ha-form>
      <div style="display:flex;gap:8px;margin-top:12px;">
        <ha-button @click=${this._cleanConfig} appearance="outlined">Clean</ha-button>
      </div>
    `;
  }
}

if (!customElements.get("floorplan-svg-card-editor")) {
  customElements.define("floorplan-svg-card-editor", FloorplanSvgCardEditor);
}
