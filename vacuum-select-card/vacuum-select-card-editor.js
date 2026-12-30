import { HAControlBase, html } from "../ha-control-base.js?v=0.8.0";

/**
 * Cache-busting version parameter for dynamic asset loading, parsed from module import query string.
 * @type {string}
 */
const VERSION = new URL(import.meta.url).searchParams.get('v') || '1.1.2';

/**
 * VacuumSelectCardEditor
 * Visual configuration editor for VacuumSelectCard.
 * Leverages Home Assistant's custom `<ha-form>` to generate a rich UI configuration form.
 * 
 * @extends HAControlBase
 */
class VacuumSelectCardEditor extends HAControlBase {
  /**
   * Defines the reactive properties tracked by LitElement.
   * Inherits properties from HAControlBase, tracks the editor config copy and active tab selection state.
   * 
   * @static
   * @returns {Object} LitElement properties definition
   */
  static get properties() {
    return {
      ...super.properties,
      _config: { type: Object },
      _activeTab: { type: String }
    };
  }

  /**
   * Initializes the VacuumSelectCardEditor component instance,
   * setting default active tab to 'general'.
   */
  constructor() {
    super();
    this._activeTab = 'general';
  }

  /**
   * Resolves the directory path hosting the translation localizations.
   * 
   * @type {string}
   */
  get translationPath() { return "/local/ha-controls/vacuum-select-card/translations"; }

  /**
   * Version parameter for translation cache-busting.
   * 
   * @type {string}
   */
  get translationVersion() { return VERSION; }

  /**
   * Receives the configuration object from Home Assistant Lovelace dashboard,
   * setting default parameters for the editor form controls.
   * 
   * @param {Object} config - The raw configuration schema from Lovelace dashboard
   */
  setConfig(config) {
    this._config = { ...config };

    const knownKeys = [
      "vacuum_entity",
      "output_entity",
      "currently_cleaning_entity",
      "readonly_entity",
      "mark_active_room",
      "mark_animation",
      "mark_animation_background",
      "mark_animation_foreground",
      "columns",
      "show_toggle",
      "sort_by_sequence",
      "vacuum_only",
      "selection_color",
      "selection_foreground",
      "rooms"
    ];
    this._unrecognizedKeys = this._validateConfigKeys(config, knownKeys);
  }

  /**
   * Dynamically constructs the visual form schema for general settings.
   * 
   * @private
   * @returns {Array<Object>} Array of form fields definition objects for ha-form
   */
  _baseSchema() {
    return [
      { name: "vacuum_entity", label: this._localize('vacuum_entity'), selector: { entity: { domain: "vacuum" } } },
      { name: "output_entity", label: this._localize('selection_helper'), selector: { entity: {} } },
      { name: "currently_cleaning_entity", label: this._localize('currently_cleaning'), selector: { entity: {} } },
      { name: "readonly_entity", label: this._localize('lock_entity'), selector: { entity: { domain: "binary_sensor" } } },
      { name: "mark_active_room", label: this._localize('display_active_room'), selector: { entity: { domain: "binary_sensor" } } },
      {
        name: "mark_animation",
        label: this._localize('animation_selected_room'),
        selector: {
          select: {
            options: [
              { value: "none", label: this._localize('none_static') },
              { value: "spinning", label: this._localize('spinning') },
              { value: "pulsing", label: this._localize('pulsing') },
              { value: "flash", label: this._localize('flashing') },
              { value: "bouncing", label: this._localize('bouncing') },
              { value: "shaking", label: this._localize('shaking') },
              { value: "floating", label: this._localize('floating') },
              { value: "spin-slow", label: this._localize('slow_spin') }
            ],
            mode: "list"
          }
        }
      },
      {
        name: "",
        type: "grid",
        schema: [
          { name: "mark_animation_background", label: this._localize('animation_bg_color'), selector: { text: {} } },
          { name: "mark_animation_foreground", label: this._localize('animation_fg_color'), selector: { text: {} } }
        ]
      },
      {
        name: "columns",
        label: this._localize('columns'),
        selector: { number: { min: 2, max: 6, mode: "slider" } }
      },
      {
        name: "",
        type: "grid",
        schema: [
          { name: "show_toggle", label: this._localize('show_toggle_all'), selector: { boolean: {} } },
          { name: "sort_by_sequence", label: this._localize('sort_by_sequence'), selector: { boolean: {} } },
          { name: "vacuum_only", label: "Vacuum Only (Hide Mop Controls)", selector: { boolean: {} } }
        ]
      },
      {
        name: "",
        type: "grid",
        schema: [
          { name: "selection_color", label: this._localize('active_color'), selector: { text: {} } },
          { name: "selection_foreground", label: this._localize('active_text_color'), selector: { text: {} } }
        ]
      }
    ];
  }

  /**
   * Dynamically constructs the visual form schema for rooms settings.
   * 
   * @private
   * @returns {Array<Object>} Array of form fields definition objects for ha-form
   */
  _roomsSchema() {
    const vacuumId = this._config?.vacuum_entity;
    const vacuum = vacuumId ? this.hass.states[vacuumId] : null;
    const currentMap = vacuum?.attributes?.selected_map;
    const roomsData = vacuum?.attributes?.rooms?.[currentMap] || [];

    if (roomsData.length === 0) return [];

    return [
      {
        name: "rooms",
        type: "grid",
        schema: roomsData.map(room => ({
          name: room.id.toString(),
          label: this._localize('room', { name: room.name }),
          type: "expandable",
          schema: [
            { name: "label", label: this._localize('custom_name'), selector: { text: {} } },
            { name: "icon", label: this._localize('custom_icon'), selector: { icon: {} } },
            {
              name: "animation",
              label: this._localize('animation_class'),
              selector: {
                select: {
                  options: [
                    { value: "none", label: this._localize('none_static') },
                    { value: "spinning", label: this._localize('spinning') },
                    { value: "pulsing", label: this._localize('pulsing') },
                    { value: "flash", label: this._localize('flashing') },
                    { value: "bounce", label: this._localize('bouncing') },
                    { value: "shake", label: this._localize('shaking') },
                    { value: "float", label: this._localize('floating') },
                    { value: "spin-slow", label: this._localize('slow_spin') }
                  ],
                  mode: "list"
                }
              }
            },
            { name: "disabled", label: this._localize('disable_room'), selector: { boolean: {} } }
          ]
        }))
      }
    ];
  }

  /**
   * Cleans the active configuration of any unrecognized properties.
   * Keeps only vacuum select card schema fields.
   * 
   * @private
   */
  _cleanConfig() {
    if (!this._config) return;
    const cleaned = {
      type: this._config.type
    };
    const addIfDiff = (key, defaultVal) => {
      const val = this._config[key];
      if (val !== undefined && val !== null && String(val) !== String(defaultVal)) {
        cleaned[key] = val;
      }
    };
    if (this._config.vacuum_entity !== undefined) cleaned.vacuum_entity = this._config.vacuum_entity;
    if (this._config.output_entity !== undefined) cleaned.output_entity = this._config.output_entity;
    if (this._config.currently_cleaning_entity !== undefined) cleaned.currently_cleaning_entity = this._config.currently_cleaning_entity;
    if (this._config.readonly_entity !== undefined) cleaned.readonly_entity = this._config.readonly_entity;
    if (this._config.mark_active_room !== undefined) cleaned.mark_active_room = this._config.mark_active_room;
    if (this._config.mark_animation !== undefined) cleaned.mark_animation = this._config.mark_animation;
    if (this._config.mark_animation_background !== undefined) cleaned.mark_animation_background = this._config.mark_animation_background;
    if (this._config.mark_animation_foreground !== undefined) cleaned.mark_animation_foreground = this._config.mark_animation_foreground;
    addIfDiff("columns", 4);
    addIfDiff("show_toggle", true);
    addIfDiff("sort_by_sequence", true);
    addIfDiff("vacuum_only", false);
    if (this._config.selection_color !== undefined) cleaned.selection_color = this._config.selection_color;
    if (this._config.selection_foreground !== undefined) cleaned.selection_foreground = this._config.selection_foreground;

    if (this._config.rooms && typeof this._config.rooms === 'object') {
      cleaned.rooms = {};
      for (const [roomId, roomConf] of Object.entries(this._config.rooms)) {
        const r = {};
        if (roomConf.label !== undefined) r.label = roomConf.label;
        if (roomConf.icon !== undefined) r.icon = roomConf.icon;
        if (roomConf.animation !== undefined) r.animation = roomConf.animation;
        if (roomConf.disabled !== undefined) r.disabled = roomConf.disabled;
        cleaned.rooms[roomId] = r;
      }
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
      type: this._config?.type || "custom:vacuum-select-card",
      vacuum_entity: "",
      rooms: {}
    };
    this._fireConfigChanged();
  }

  /**
   * Renders the editor configuration form.
   * Renders a blank screen if hass or _config are not yet loaded.
   * 
   * @protected
   * @returns {import('lit-html').TemplateResult} The rendered template output
   */
  render() {
    if (!this.hass || !this._config) return html``;
    const vacuumId = this._config?.vacuum_entity;
    const vacuum = vacuumId ? this.hass.states[vacuumId] : null;
    const currentMap = vacuum?.attributes?.selected_map;
    const roomsData = vacuum?.attributes?.rooms?.[currentMap] || [];

    const formData = {
      columns: 4,
      show_toggle: true,
      sort_by_sequence: true,
      vacuum_only: false,
      rooms: {},
      ...this._config
    };

    return html`
      ${this.renderStyle('vacuum-select-card-editor.css')}
      ${this.renderConfigValidationWarning()}
      
      <div class="ha-tabs">
        <div 
          class="ha-tab ${this._activeTab === 'general' ? 'active' : ''}" 
          @click=${() => { this._activeTab = 'general'; }}
        >
          ${this._localize('general') || 'General'}
        </div>
        <div 
          class="ha-tab ${this._activeTab === 'rooms' ? 'active' : ''}" 
          @click=${() => { this._activeTab = 'rooms'; }}
        >
          ${this._localize('rooms') || 'Rooms'}
        </div>
      </div>

      ${this._activeTab === 'general' ? html`
        <ha-form
          .hass=${this.hass}
          .data=${formData}
          .schema=${this._baseSchema()}
          .computeLabel=${(s) => s.label || s.name}
          @value-changed=${this._valueChanged}
        ></ha-form>
      ` : html`
        ${roomsData.length === 0 ? html`
          <div style="padding: 16px; text-align: center; color: var(--secondary-text-color);">
            ${this._localize('no_rooms_found') || 'No rooms found for the selected vacuum entity.'}
          </div>
        ` : html`
          <ha-form
            .hass=${this.hass}
            .data=${formData}
            .schema=${this._roomsSchema()}
            .computeLabel=${(s) => s.label || s.name}
            @value-changed=${this._valueChanged}
          ></ha-form>
        `}
      `}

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

  _fireConfigChanged() {
    this.dispatchEvent(new CustomEvent("config-changed", {
      detail: { config: this._config },
      bubbles: true,
      composed: true,
    }));
  }

  /**
   * Dispatches a custom 'config-changed' event up to Lovelace card configuration frame
   * to notify it that configuration options have been updated.
   * 
   * @param {CustomEvent} ev - Form value-changed event containing updated config dictionary
   * @private
   */
  _valueChanged(ev) {
    const formVal = ev.detail.value || {};
    const activeSchema = this._activeTab === 'rooms' ? this._roomsSchema() : this._baseSchema();
    const schemaNames = new Set(activeSchema.map(s => s.name));
    const next = {};
    for (const [k, v] of Object.entries(this._config || {})) {
      if (!schemaNames.has(k)) next[k] = v;
    }
    Object.assign(next, formVal);
    this._config = next;
    this._fireConfigChanged();
  }
}

if (!customElements.get("vacuum-select-card-editor")) {
  customElements.define("vacuum-select-card-editor", VacuumSelectCardEditor);
}
