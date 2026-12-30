import { HAControlBase, html } from "../ha-control-base.js?v=0.8.0";

/**
 * Cache-busting version parameter for dynamic asset loading, parsed from module import query string.
 * @type {string}
 */
const VERSION = new URL(import.meta.url).searchParams.get('v') || '1.1.6';

/**
 * RadiatorControlCardEditor
 * Visual configuration editor UI for RadiatorControlCard.
 * Manages binding forms for climate, sensor, select, and timer entities.
 * 
 * @extends HAControlBase
 */
class RadiatorControlCardEditor extends HAControlBase {
  /**
   * Defines reactive properties tracked by LitElement.
   * Tracks editor config copy.
   * 
   * @static
   * @returns {Object} LitElement properties definition
   */
  static get properties() {
    return {
      ...super.properties,
      _config: { type: Object }
    };
  }

  /**
   * Resolves the directory path hosting the translation localizations.
   * 
   * @type {string}
   */
  get translationPath() {
    return "/local/ha-controls/radiator-control-card/translations";
  }

  /**
   * Version parameter for translation cache-busting.
   * 
   * @type {string}
   */
  get translationVersion() {
    return VERSION;
  }

  /**
   * Receives configuration details from Lovelace dashboard interface.
   * 
   * @param {Object} config - Config parameters
   */
  setConfig(config) {
    this._config = config;

    const knownKeys = [
      "name",
      "header_tap_action",
      "climate_entity",
      "sensor_entity",
      "sensor_tap_action",
      "select_entity",
      "timer_entity",
      "dehumidifier_entity",
      "timer_hold_action",
      "temperature_thresholds",
      "heating_animation",
      "dehumidifier_animation",
      "dehumidifier_run_time_entity",
      "dehumidifier_threshold_entity",
      "door_sensor_entity",
      "heat_level_entity",
      "child_lock_entity",
      "power_entity",
      "tank_full_entity",
      "tank_emptied_action",
      "compact",
      "flat"
    ];
    this._unrecognizedKeys = this._validateConfigKeys(config, knownKeys);
  }

  /**
   * Invoked when top-level card configuration parameters are changed.
   * 
   * @param {CustomEvent} ev - Form value-changed event details
   * @private
   */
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

  /**
   * Dispatches the updated config state back to the Lovelace dashboard configuration framework.
   * 
   * @private
   */
  _fireConfigChanged() {
    this.dispatchEvent(new CustomEvent("config-changed", {
      detail: { config: this._config },
      bubbles: true,
      composed: true,
    }));
  }

  /**
   * Constructs the top-level card settings form schema fields dictionary.
   * 
   * @private
   * @returns {Array<Object>} Form fields schema definition for ha-form
   */
  _schema() {
    return [
      { name: "name", label: this._localize('name') || "Card Title", selector: { text: {} } },
      { name: "climate_entity", label: this._localize('climate_entity'), selector: { entity: { domain: "climate" } } },
      { name: "sensor_entity", label: this._localize('sensor_entity'), selector: { entity: { domain: "sensor" } } },
      { name: "select_entity", label: this._localize('select_entity'), selector: { entity: { domain: ["input_select", "select"] } } },
      { name: "timer_entity", label: this._localize('timer_entity'), selector: { entity: { domain: "timer" } } },
      { name: "door_sensor_entity", label: "Door Sensor Entity (binary_sensor)", selector: { entity: { domain: "binary_sensor" } } },
      { name: "dehumidifier_entity", label: "Dehumidifier Entity (switch / fan)", selector: { entity: {} } },
      { name: "dehumidifier_run_time_entity", label: "Dehumidifier Run Time Entity", selector: { entity: { domain: "input_number" } } },
      { name: "dehumidifier_threshold_entity", label: "Dehumidifier Threshold Entity", selector: { entity: { domain: "input_number" } } },
      { name: "heat_level_entity", label: "Heat Level Entity (select / input_select)", selector: { entity: { domain: ["select", "input_select"] } } },
      { name: "child_lock_entity", label: "Child Lock Entity (switch / input_boolean / lock)", selector: { entity: { domain: ["switch", "input_boolean", "lock"] } } },
      { name: "power_entity", label: "Dehumidifier Power Entity (sensor, W)", selector: { entity: { domain: "sensor" } } },
      { name: "tank_full_entity", label: "Tank Full Flag Entity (input_boolean / binary_sensor)", selector: { entity: { domain: ["input_boolean", "binary_sensor"] } } },
      {
        name: "tank_emptied_action",
        label: "Tank Emptied Action / Script",
        selector: typeof this._config?.tank_emptied_action === "object" && this._config?.tank_emptied_action !== null
          ? { "ui-action": {} }
          : { entity: { domain: "script" } }
      },
      { name: "compact", label: "Compact Studio Slate Tile Mode", selector: { boolean: {} } },
      { name: "flat", label: "Flat Panel Mode", selector: { boolean: {} } }
    ];
  }

  /**
   * Cleans the active configuration of any unrecognized properties.
   * 
   * @private
   */
  _cleanConfig() {
    if (!this._config) return;
    const cleaned = {
      type: this._config.type
    };

    for (const key of [
      "name",
      "header_tap_action",
      "climate_entity",
      "sensor_entity",
      "sensor_tap_action",
      "select_entity",
      "timer_entity",
      "dehumidifier_entity",
      "timer_hold_action",
      "temperature_thresholds",
      "heating_animation",
      "dehumidifier_animation",
      "dehumidifier_run_time_entity",
      "dehumidifier_threshold_entity",
      "door_sensor_entity",
      "heat_level_entity",
      "child_lock_entity",
      "power_entity",
      "tank_full_entity",
      "tank_emptied_action",
      "compact",
      "flat"
    ]) {
      if (this._config[key] !== undefined) cleaned[key] = this._config[key];
    }

    this._preserveStandardKeys(this._config, cleaned);
    this._config = cleaned;
    this._fireConfigChanged();
  }

  /**
   * Resets the active configuration back to standard stub values.
   * 
   * @private
   */
  _resetConfig() {
    this._config = {
      type: this._config?.type || "custom:radiator-control-card",
      climate_entity: ""
    };
    this._fireConfigChanged();
  }

  /**
   * Renders the editor configuration interface layout.
   * 
   * @protected
   * @returns {import('lit-html').TemplateResult} The rendered template output
   */
  render() {
    if (!this.hass || !this._config) return html``;

    return html`
      ${this.renderStyle('radiator-control-card-editor.css')}
      ${this.renderConfigValidationWarning()}
      
      <div class="editor-form">
        <ha-form
          .hass=${this.hass}
          .data=${this._config}
          .schema=${this._schema()}
          .computeLabel=${(schema) => schema.label || schema.name}
          @value-changed=${this._valueChanged}
        ></ha-form>
      </div>

      <div class="editor-actions">
        <ha-button @click=${this._cleanConfig} appearance="outlined">
          <ha-icon icon="mdi:broom" slot="icon"></ha-icon>
          ${this._localize('clean') || 'Clean'}
        </ha-button>
        <ha-button @click=${this._resetConfig} appearance="outlined" variant="danger">
          <ha-icon icon="mdi:restore" slot="icon"></ha-icon>
          ${this._localize('reset') || 'Reset'}
        </ha-button>
      </div>
    `;
  }
}

if (!customElements.get("radiator-control-card-editor")) {
  customElements.define("radiator-control-card-editor", RadiatorControlCardEditor);
}
