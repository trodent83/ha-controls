import { HAControlBase, html } from "../ha-control-base.js?v=0.8.0";

const VERSION = new URL(import.meta.url).searchParams.get("v") || "1.0.0";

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
  }

  _cleanConfig() {
    if (!this._config) return;
    const next = { type: this._config.type || "custom:tasks-hub-card" };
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
        <strong>Studio Slate Tasks &amp; Events Hub</strong>
        <span style="font-size: 12px; opacity: 0.75;">Configure todo_entities, calendar_entities, max_days, and optional view_entity in YAML.</span>
      </div>
    `;
  }
}

if (!customElements.get("tasks-hub-card-editor")) {
  customElements.define("tasks-hub-card-editor", TasksHubCardEditor);
}
