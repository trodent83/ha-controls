import { HAControlBase, html } from "../ha-control-base.js?v=0.8.0";

/**
 * Cache-busting version parameter for dynamic asset loading, parsed from module import query string.
 * @type {string}
 */
const VERSION = new URL(import.meta.url).searchParams.get('v') || '1.0.44';

/**
 * UniversalSelectCard
 * A versatile segmented control card for Home Assistant dashboard interface.
 * Maps dropdown selection options (from input_select entities) into customizable inline option tiles.
 * Supports action mappings (tap/hold), animations, custom labels/icons, and feature renderers.
 * 
 * @extends HAControlBase
 */
class UniversalSelectCard extends HAControlBase {
  /**
   * Defines reactive properties tracked by LitElement.
   * Inherits properties from HAControlBase and tracks the dashboard configuration object.
   * 
   * @static
   * @returns {Object} LitElement properties definition
   */
  static get properties() {
    return {
      ...super.properties,
      config: {}
    };
  }

  /**
   * Resolves the directory path hosting the translation localizations.
   * 
   * @type {string}
   */
  get translationPath() { return "/local/ha-controls/universal-select-card/translations"; }

  /**
   * Version parameter for translation cache-busting.
   * 
   * @type {string}
   */
  get translationVersion() { return VERSION; }

  /**
   * Returns layout size factor of this card inside dashboard grids.
   * 
   * @returns {number} The visual layout size rating
   */
  getCardSize() {
    return 1;
  }



  /**
   * Renders the custom card's HTML template.
   * Maps out selectable option buttons, applies styling custom variables, and renders embedded features.
   * 
   * @protected
   * @returns {import('lit-html').TemplateResult} The rendered template output
   */
  render() {
    if (!this.config || !this.config.entity || !this.hass) return html``;
    const stateObj = this.hass.states[this.config.entity];
    if (!stateObj) {
      return this.renderError(this._localize('entity_not_found'));
    }
    let options = stateObj?.attributes.options || [];

    // Sort options according to the user-defined order in the configuration, if provided
    if (this.config.options_order) {
      const order = this.config.options_order;
      options = [...options].sort((a, b) => {
        const idxA = order.indexOf(a);
        const idxB = order.indexOf(b);
        if (idxA === -1 && idxB === -1) return 0;
        if (idxA === -1) return 1;
        if (idxB === -1) return -1;
        return idxA - idxB;
      });
    }

    // Check if the card should be disabled based on the lock_entity
    const isLocked = this.config.lock_entity && this.hass.states[this.config.lock_entity]?.state === 'on';

    const layoutClass = this.config.layout === 'column' ? 'layout-column' : 'layout-row';
    const lockedClass = isLocked ? 'locked' : '';
    const compactClass = this.config.compact === true ? 'is-compact' : '';
    const flatClass = this.config.flat === true ? 'is-flat' : '';
    const tilesClass = this.config.tiles === true ? 'is-tiles' : '';
    const bottomClass = this.config.align_bottom === true ? 'is-align-bottom' : '';

    return html`
      ${this.renderStyle('universal-select-card.css')}
      <ha-card class="${layoutClass} ${lockedClass} ${compactClass} ${flatClass} ${tilesClass} ${bottomClass}">
        ${options.map(option => {
      const optCfg = this.config.options_config?.[option] || {};
      const isActive = stateObj.state === option;

      const animationClass = isActive ? (optCfg.animation || '') : '';

      let label = optCfg.label || option;
      // Compute active label dynamically if configured
      if (isActive) {
        // Fallback to active_label_entity state
        if (optCfg.active_label_entity) {
          const activeStateObj = this.hass.states[optCfg.active_label_entity];
          if (activeStateObj) {
            label = this.hass.formatEntityState ? this.hass.formatEntityState(activeStateObj) : activeStateObj.state;
          }
        }
      }

      const activeColor = optCfg.color || 'var(--primary-color, #38bdf8)';

      return html`
            <!-- Renders individual option buttons with vivid semantic icon & label coloring -->
            <div class="btn ${isActive ? 'active' : ''}"
                 style="${isActive
                   ? `--opt-color: ${activeColor}; border-color: color-mix(in srgb, ${activeColor} 58%, transparent); color: color-mix(in srgb, ${activeColor} 35%, #ffffff); background-color: color-mix(in srgb, ${activeColor} 18%, #0f172a);`
                   : `--opt-color: var(--disabled-text-color, #64748b); color: #94a3b8; background-color: ${this.config.tiles ? '#0f172a' : 'transparent'};`}"
                 @mousedown="${(e) => this._handleDown(e, option)}"
                 @touchstart="${(e) => this._handleDown(e, option)}"
                 @mouseup="${(e) => this._handleUp(e)}"
                 @touchend="${(e) => this._handleUp(e)}"
                 @touchcancel="${(e) => this._handleCancel(e)}"
                 @mouseleave="${(e) => this._handleCancel(e)}"
                 @click="${(e) => this._handleClick(e, option)}">
              <ha-icon
                class="${animationClass}"
                style="color: ${isActive ? activeColor : '#64748b'};"
                .icon="${optCfg.icon || 'mdi:circle-outline'}">
              </ha-icon>
              ${this.config.show_label && !(isActive && optCfg.hide_label_if_active) ? html`<div class="label" style="color: ${isActive ? `color-mix(in srgb, ${activeColor} 30%, #f8fafc)` : '#94a3b8'};">${label}</div>` : ''}
              ${isActive && Array.isArray(optCfg.features) ? optCfg.features.map(feature => html`
                <feature-renderer-card 
                  .hass=${this.hass} 
                  .config=${feature} 
                  .stateObj=${stateObj}>
                </feature-renderer-card>
              `) : ''}
            </div>
          `;
    })}
      </ha-card>
    `;
  }

  /**
   * Creates and returns the configuration editor element for this card.
   * Home Assistant Lovelace visual editor links to this method.
   * 
   * @static
   * @returns {HTMLElement} The universal-select-card-editor configuration element
   */
  static async getConfigElement() {
    if (!customElements.get("universal-select-card-editor")) {
      await import(`./universal-select-card-editor.js?v=${VERSION}`);
    }
    return document.createElement("universal-select-card-editor");
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    if (this._longPressTimer) {
      clearTimeout(this._longPressTimer);
      this._longPressTimer = null;
    }
    this._isHolding = false;
  }

  /**
   * Triggers the Home Assistant API service calls to set the dropdown selection.
   * 
   * @param {string} option - The select option value to set
   * @private
   */
  _selectOption(option) {
    const domain = this.config.entity.split(".")[0] === "select" ? "select" : "input_select";
    this.hass.callService(domain, "select_option", {
      entity_id: this.config.entity,
      option: option
    });
  }

  /**
   * Helper utility checking if the card interaction state is locked.
   * 
   * @returns {boolean} True if card interactions are blocked
   * @private
   */
  _isLocked() {
    return this.config.lock_entity && this.hass.states[this.config.lock_entity]?.state === 'on';
  }

  /**
   * Listens to mouse/touch activation, configuring timers to detect holds.
   * 
   * @param {Event} e - Interaction event object
   * @param {string} option - Option associated with the interaction
   * @private
   */
  _handleDown(e, option) {
    if (this._isLocked()) return;
    if (this._longPressTimer) {
      clearTimeout(this._longPressTimer);
      this._longPressTimer = null;
    }
    this._isHolding = false;
    // Set a timer to trigger a long press (hold) action after 1 second
    this._longPressTimer = setTimeout(() => {
      this._isHolding = true;
      this._handleHold(option);
    }, 1000);
  }

  /**
   * Cleans up timers upon interaction release.
   * 
   * @param {Event} e - Interaction end event object
   * @private
   */
  _handleUp(e) {
    if (this._longPressTimer) {
      clearTimeout(this._longPressTimer);
      this._longPressTimer = null;
    }
  }

  /**
   * Cleans up timers and state variables if touch drag offsets trigger cancels.
   * 
   * @param {Event} e - Cancel event object
   * @private
   */
  _handleCancel(e) {
    if (this._longPressTimer) {
      clearTimeout(this._longPressTimer);
      this._longPressTimer = null;
    }
    this._isHolding = false;
  }

  /**
   * Invokes option changes or consumes events if a hold event was executed instead.
   * 
   * @param {Event} e - Click event object
   * @param {string} option - Option clicked
   * @private
   */
  _handleClick(e, option) {
    if (this._isLocked()) return;
    // If the click is actually the end of a hold, don't execute the standard click action
    if (this._isHolding) {
      e.stopPropagation();
      e.preventDefault();
      this._isHolding = false;
      return;
    }
    this._selectOption(option);
  }

  /**
   * Evaluates active actions configured on holds.
   * 
   * @param {string} option - Option clicked
   * @private
   */
  _handleHold(option) {
    const stateObj = this.hass.states[this.config.entity];
    if (stateObj && stateObj.state === option) {
      const optCfg = this.config.options_config?.[option];
      if (optCfg && optCfg.hold_action) {
        this._handleAction(optCfg.hold_action);
      }
    }
  }

  /**
   * Routes general Home Assistant UI Actions (e.g. call-service, navigate, url, more-info).
   * Supports standard Lovelace action protocol schemas.
   * 
   * @param {Object} actionConfig - Configuration details for the hold action
   * @private
   */
  _handleAction(actionConfig) {
    if (!actionConfig) return;
    const action = actionConfig.action;
    // Standard Home Assistant service calls
    if (action === 'call-service' || action === 'perform-action') {
      const { service, data, target, perform_action } = actionConfig;
      const svc = service || perform_action;
      const [domain, serviceName] = svc.split('.');
      this.hass.callService(domain, serviceName, data, target);
      // Navigate to another Home Assistant dashboard view
    } else if (action === 'navigate') {
      window.history.pushState(null, '', actionConfig.navigation_path);
      const event = new Event('location-changed', { bubbles: true, composed: true });
      window.dispatchEvent(event);
      // Open external URL
    } else if (action === 'url') {
      window.open(actionConfig.url_path);
      // Fire a custom DOM event
    } else if (action === 'fire-dom-event') {
      const event = new CustomEvent("ll-custom", {
        bubbles: true,
        composed: true,
        detail: actionConfig
      });
      this.dispatchEvent(event);
      // Open the More Info dialog for the controlled entity
    } else if (action === 'more-info') {
      const event = new CustomEvent("hass-more-info", {
        bubbles: true,
        composed: true,
        detail: { entityId: this.config.entity }
      });
      this.dispatchEvent(event);
    }
  }

  /**
   * Returns default stub configuration details for this custom card.
   * Used when users click to add this card to their dashboards.
   * 
   * @static
   * @returns {Object} Stub configuration details
   */
  static getStubConfig() {
    return {
      entity: "input_select.house_mode",
      show_label: true,
      layout: "row",
      options_config: {
        Home: { icon: "mdi:home", label: "Home" },
        Away: { icon: "mdi:exit-run", label: "Away" }
      }
    };
  }

  /**
   * Receives configuration from Home Assistant and parses it.
   * Merges default attributes and deep-copies nested options_config.
   * 
   * @param {Object} config - The raw configuration schema from Lovelace dashboard
   * @throws {Error} If entity parameter is missing in configuration schema
   */
  setConfig(config) {
    if (!config.entity) {
      throw new Error("You need to define an entity");
    }
    this.config = {
      show_label: true,
      layout: 'row',
      ...config
    };

    // Deep clone options_config to prevent shared reference mutations
    if (this.config.options_config) {
      this.config.options_config = { ...this.config.options_config };
      Object.keys(this.config.options_config).forEach(key => {
        this.config.options_config[key] = { ...this.config.options_config[key] };
      });
    }
  }
}

if (!customElements.get("universal-select-card")) {
  customElements.define("universal-select-card", UniversalSelectCard);
}

window.customCards = window.customCards || [];
window.customCards.push({
  type: "universal-select-card",
  name: "Universal Select Card",
  description: "Displays input_select options as a segmented control block",
  preview: true
});
