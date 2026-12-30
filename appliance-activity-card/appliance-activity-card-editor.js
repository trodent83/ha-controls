import { HAControlBase, html } from "../ha-control-base.js?v=0.8.0";

const VERSION = new URL(import.meta.url).searchParams.get("v") || "1.0.0";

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
  }

  _cleanConfig() {
    if (!this._config) return;
    const next = { type: this._config.type || "custom:appliance-activity-card" };
    for (const k of KNOWN_KEYS) {
      if (this._config[k] !== undefined) next[k] = this._config[k];
    }
    const preserved = this._preserveStandardKeys(this._config, next);
    this._config = preserved;
    this.dispatchEvent(new CustomEvent("config-changed", {
      detail: { config: preserved },
      bubbles: true,
      composed: true
    }));
  }

  render() {
    if (!this._config) return html``;
    return html`
      <div style="padding: 12px; display: flex; flex-direction: column; gap: 8px;">
        <strong>Studio Slate 24h Appliance Activity Card</strong>
        <span style="font-size: 12px; opacity: 0.75;">Configure entity, appliance_type, hours, power_entity, energy_entity, and unload helpers in YAML.</span>
      </div>
    `;
  }
}

if (!customElements.get("appliance-activity-card-editor")) {
  customElements.define("appliance-activity-card-editor", ApplianceActivityCardEditor);
}
