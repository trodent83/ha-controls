import { HAControlBase, html } from "../ha-control-base.js?v=0.8.1";

const VERSION = new URL(import.meta.url).searchParams.get("v") || "1.0.2";

const KNOWN_KEYS = [
  "title",
  "entity",
  "appliance_type",
  "hours",
  "power_entity",
  "energy_entity",
  "eta_entity",
  "finished_ago_entity",
  "needs_unload_entity",
  "damp_entity",
  "todo_entity",
  "unload_task_name"
];

class ApplianceActivityCardEditor extends HAControlBase {
  static get properties() {
    return {
      ...super.properties,
      _config: { type: Object }
    };
  }

  get translationPath() { return "/local/ha-controls/appliance-activity-card/translations"; }
  get translationVersion() { return VERSION; }

  setConfig(config) {
    this._config = { ...config };
    this._unrecognizedKeys = this._validateConfigKeys(config, KNOWN_KEYS);
  }

  _schema() {
    return [
      { name: "title", label: "Title (Optional)", selector: { text: {} } },
      { name: "entity", label: "Appliance Status Entity", selector: { entity: {} } },
      {
        name: "appliance_type",
        label: "Appliance Type",
        selector: {
          select: {
            options: [
              { value: "washer", label: "Washing Machine" },
              { value: "dryer", label: "Tumble Dryer" }
            ]
          }
        }
      },
      { name: "hours", label: "Timeline Window (Hours)", selector: { number: { min: 1, max: 72, mode: "box" } } },
      { name: "power_entity", label: "Live Power Sensor (W)", selector: { entity: { domain: "sensor" } } },
      { name: "energy_entity", label: "Total Energy Sensor (kWh)", selector: { entity: { domain: "sensor" } } },
      { name: "eta_entity", label: "ETA / Remaining Sensor", selector: { entity: {} } },
      { name: "finished_ago_entity", label: "Finished Ago Sensor", selector: { entity: {} } },
      { name: "needs_unload_entity", label: "Needs Unload Binary Sensor", selector: { entity: { domain: ["binary_sensor", "input_boolean"] } } },
      { name: "damp_entity", label: "Damp Warning Binary Sensor (Washer)", selector: { entity: { domain: ["binary_sensor", "input_boolean"] } } },
      { name: "todo_entity", label: "ToDo List Entity", selector: { entity: { domain: "todo" } } },
      { name: "unload_task_name", label: "Unload ToDo Task Name", selector: { text: {} } }
    ];
  }

  _valueChanged(ev) {
    if (!this._config) return;
    const formVal = ev.detail?.value || {};
    const schemaNames = new Set(this._schema().map(s => s.name));
    const next = {};
    for (const [k, v] of Object.entries(this._config)) {
      if (!schemaNames.has(k)) next[k] = v;
    }
    Object.assign(next, formVal);
    this._config = next;
    this.dispatchEvent(new CustomEvent("config-changed", {
      detail: { config: next },
      bubbles: true,
      composed: true
    }));
  }

  _cleanConfig() {
    if (!this._config) return;
    const next = { type: this._config.type || "custom:appliance-activity-card" };
    for (const k of KNOWN_KEYS) {
      if (this._config[k] !== undefined) next[k] = this._config[k];
    }
    const preserved = this._preserveStandardKeys(this._config, next);
    this._config = preserved;
    this._unrecognizedKeys = [];
    this.dispatchEvent(new CustomEvent("config-changed", {
      detail: { config: preserved },
      bubbles: true,
      composed: true
    }));
  }

  render() {
    if (!this._config) return html``;
    const formData = {
      appliance_type: "washer",
      hours: 24,
      todo_entity: "todo.german_home",
      ...this._config
    };
    return html`
      <div style="padding: 12px; display: flex; flex-direction: column; gap: 12px;">
        ${this.renderConfigValidationWarning()}
        <strong>Studio Slate 24h Appliance Activity Card</strong>
        ${this.hass ? html`
          <ha-form
            .hass=${this.hass}
            .data=${formData}
            .schema=${this._schema()}
            .computeLabel=${(s) => s.label || s.name}
            @value-changed=${this._valueChanged}
          ></ha-form>
        ` : ''}
        <div style="display: flex; justify-content: flex-end; gap: 8px;">
          <ha-button appearance="outlined" @click=${this._cleanConfig}>
            <ha-icon icon="mdi:broom" slot="icon"></ha-icon>
            Clean
          </ha-button>
        </div>
      </div>
    `;
  }
}

if (!customElements.get("appliance-activity-card-editor")) {
  customElements.define("appliance-activity-card-editor", ApplianceActivityCardEditor);
}
