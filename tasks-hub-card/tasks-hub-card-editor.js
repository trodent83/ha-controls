import { HAControlBase, html } from "../ha-control-base.js?v=0.8.1";

const VERSION = new URL(import.meta.url).searchParams.get("v") || "1.0.2";

const KNOWN_KEYS = [
  "title",
  "view_entity",
  "default_view",
  "max_days",
  "calendar_days",
  "block_future_toggles",
  "show_completed",
  "todo_entities",
  "calendar_entities"
];

class TasksHubCardEditor extends HAControlBase {
  static get properties() {
    return {
      ...super.properties,
      _config: { type: Object }
    };
  }

  get translationPath() { return "/local/ha-controls/tasks-hub-card/translations"; }
  get translationVersion() { return VERSION; }

  setConfig(config) {
    this._config = { ...config };
    this._unrecognizedKeys = this._validateConfigKeys(config, KNOWN_KEYS);
  }

  _schema() {
    return [
      { name: "title", label: "Title (Optional)", selector: { text: {} } },
      { name: "view_entity", label: "View Mode Helper (input_select / select)", selector: { entity: { domain: ["input_select", "select"] } } },
      {
        name: "default_view",
        label: "Default View",
        selector: {
          select: {
            options: [
              { value: "agenda", label: "Agenda (7-Day Rail + UP NEXT + ToDo)" },
              { value: "week", label: "Week Grid" },
              { value: "month", label: "Month Grid" }
            ]
          }
        }
      },
      { name: "max_days", label: "Agenda Due Window (Days)", selector: { number: { min: 0, max: 30, mode: "box" } } },
      { name: "calendar_days", label: "Calendar Lookahead Days", selector: { number: { min: 7, max: 180, mode: "box" } } },
      { name: "block_future_toggles", label: "Lock Future Tasks Until Due Date", selector: { boolean: {} } },
      { name: "show_completed", label: "Show Completed Tasks by Default", selector: { boolean: {} } }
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
    const next = { type: this._config.type || "custom:tasks-hub-card" };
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
      default_view: "agenda",
      max_days: 3,
      calendar_days: 42,
      block_future_toggles: true,
      show_completed: false,
      ...this._config
    };
    return html`
      <div style="padding: 12px; display: flex; flex-direction: column; gap: 12px;">
        ${this.renderConfigValidationWarning()}
        <strong>Studio Slate Tasks &amp; Events Hub</strong>
        ${this.hass ? html`
          <ha-form
            .hass=${this.hass}
            .data=${formData}
            .schema=${this._schema()}
            .computeLabel=${(s) => s.label || s.name}
            @value-changed=${this._valueChanged}
          ></ha-form>
        ` : ''}
        <span style="font-size: 12px; opacity: 0.75;">Configure todo_entities and calendar_entities arrays (with optional regex filters) in YAML.</span>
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

if (!customElements.get("tasks-hub-card-editor")) {
  customElements.define("tasks-hub-card-editor", TasksHubCardEditor);
}
