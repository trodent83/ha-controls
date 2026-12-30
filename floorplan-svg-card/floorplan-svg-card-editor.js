import { HAControlBase, html } from "../ha-control-base.js?v=0.8.0";

const VERSION = new URL(import.meta.url).searchParams.get('v') || '1.1.5';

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
    return [
      { name: "title", label: "Title", selector: { text: {} } },
      { name: "mode", label: "Mode", selector: { select: { options: ["robot", "safety", "safety_hub", "climate", "climate_limits", "door_camera", "tablet_quiet", "kiosk_control"] } } },
      { name: "floor", label: "Floor", selector: { select: { options: ["EG", "OG1", "OG2", "UG"] } } },
      { name: "default_layer", label: "Default Safety Layer", selector: { select: { options: ["all", "safety", "openings", "climate"] } } },
      { name: "show_floor_switcher", label: "Show Floor Switcher", selector: { boolean: {} } },
      { name: "show_toggle", label: "Show Select All / Clear", selector: { boolean: {} } },
      { name: "show_names", label: "Show Room Names", selector: { boolean: {} } },
      { name: "vacuum_only", label: "Vacuum Only (Hide Mop Controls)", selector: { boolean: {} } },
      { name: "vacuum_entity", label: "Vacuum Entity", selector: { entity: { domain: "vacuum" } } },
      { name: "output_entity", label: "Room Selection Helper", selector: { entity: {} } },
      { name: "currently_cleaning_entity", label: "Active Room Entity", selector: { entity: {} } },
      { name: "readonly_entity", label: "Read-Only Lock Entity", selector: { entity: { domain: ["binary_sensor", "input_boolean"] } } },
      { name: "safety_entity", label: "Safety Summary Entity", selector: { entity: { domain: "sensor" } } },
      { name: "weather_entity", label: "Weather Entity (Rain Guard)", selector: { entity: { domain: "weather" } } }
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
