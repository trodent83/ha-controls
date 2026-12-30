import { HAControlThresholdBase, html } from "../ha-control-threshold-base.js?v=0.8.0";
import { evaluateExpression } from "../utilities/expression-evaluator.js?v=1.0.1";

/**
 * Cache-busting version parameter for dynamic asset loading.
 * @type {string}
 */
const VERSION = new URL(import.meta.url).searchParams.get('v') || '0.1.45';

/**
 * StateValueFeature
 * A custom Lovelace card feature that renders the main formatted state value of an entity.
 * Supports prefixes, suffixes, custom styling overrides, and threshold-based colors and animations.
 * 
 * @extends HAControlThresholdBase
 */
class StateValueFeature extends HAControlThresholdBase {
  /**
   * Defines reactive properties tracked by LitElement.
   * 
   * @static
   * @returns {Object} LitElement properties definition
   */
  static get properties() {
    return {
      ...super.properties,
      config: { state: true },
      stateObj: { attribute: false },
      color: { state: true }
    };
  }

  /**
   * Resolves the directory path hosting the translation localizations.
   * 
   * @type {string}
   */
  get translationPath() { return "/local/ha-controls/feature-renderer-card/translations"; }

  /**
   * Version parameter for translation cache-busting.
   * 
   * @type {string}
   */
  get translationVersion() { return VERSION; }

  /**
   * Creates and returns the configuration editor element for this card feature.
   * 
   * @static
   * @returns {HTMLElement} The state-value-feature-editor configuration element
   */
  static async getConfigElement() {
    if (!customElements.get("state-value-feature-editor")) {
      await import(`./state-value-feature-editor.js?v=${VERSION}`);
    }
    return document.createElement("state-value-feature-editor");
  }

  /**
   * Returns default stub configuration details for this custom feature card.
   * 
   * @static
   * @returns {Object} Stub configuration details
   */
  static getStubConfig() {
    return {
      type: "custom:state-value-feature",
      prefix: "",
      suffix: "",
      color: "",
      font_size: "",
      font_weight: "normal",
      text_align: "center",
      thresholds: [],
      state_colors: {},
      state_animations: {}
    };
  }

  /**
   * Configures visual parameters on startup.
   * 
   * @param {Object} config - Raw feature config
   */
  /**
   * Evaluates JavaScript expression securely in a local closure scope.
   * 
   * @param {string} expr - Expression string
   * @param {Object} stateObj - Entity state object
   * @private
   * @returns {any} Result of evaluation
   */
  _evalExpression(expr, stateObj) {
    if (!expr) return undefined;
    try {
      return evaluateExpression(expr, {
        hass: this.hass,
        entity: stateObj,
        state: stateObj?.state,
        attributes: stateObj?.attributes || {}
      });
    } catch (e) {
      console.error("[StateValueFeature] Error evaluating expression:", expr, e);
      return undefined;
    }
  }

  setConfig(config) {
    this.config = config;
  }

  /**
   * Renders the state value feature.
   * 
   * @protected
   * @returns {import('lit-html').TemplateResult} The rendered template output
   */
  render() {
    if (!this.hass || !this.config) return html``;

    // Use explicit overridden entity or fallback to parent card stateObj
    const entityId = this.config.entity || this.stateObj?.entity_id;
    if (!entityId) return html`<div class="error">${this._localize('invalid_entity')}</div>`;

    const stateObj = this.hass.states[entityId];
    if (!stateObj) return html`<div class="error">${this._localize('entity_not_found')}</div>`;

    // Localized or expression/decimal-controlled state formatting
    let displayValue;
    if (this.config.value_expression) {
      const evaluated = this._evalExpression(this.config.value_expression, stateObj);
      displayValue = evaluated !== undefined && evaluated !== null ? String(evaluated) : '';
    } else if (this.config.decimals !== undefined && this.config.decimals !== null && this.config.decimals !== '') {
      const num = parseFloat(stateObj.state);
      const dec = Math.max(0, Math.min(6, parseInt(this.config.decimals, 10) || 0));
      displayValue = !isNaN(num) ? num.toFixed(dec) : String(stateObj.state ?? '');
    } else {
      displayValue = this.hass.formatEntityState
        ? this.hass.formatEntityState(stateObj)
        : stateObj.state;
    }

    // Evaluate expressions or fallback to static configuration
    let prefix = this.config.prefix || '';
    if (this.config.prefix_expression) {
      prefix = this._evalExpression(this.config.prefix_expression, stateObj) ?? prefix;
    }

    let suffix = this.config.suffix || '';
    if (this.config.suffix_expression) {
      suffix = this._evalExpression(this.config.suffix_expression, stateObj) ?? suffix;
    }

    // Threshold or expression evaluation on raw state
    const rawState = stateObj.state;

    let matchedColor = undefined;
    if (this.config.color_expression) {
      matchedColor = this._evalExpression(this.config.color_expression, stateObj);
    }
    if (matchedColor == null) {
      matchedColor = this._getMatchedProperty(rawState, this.config.thresholds, 'color');
    }
    if (matchedColor == null && rawState !== undefined && this.config.state_colors) {
      const lowerVal = String(rawState).toLowerCase();
      matchedColor = this.config.state_colors[lowerVal] ?? this.config.state_colors[rawState];
    }

    let matchedAnim = undefined;
    if (this.config.animation_expression) {
      matchedAnim = this._evalExpression(this.config.animation_expression, stateObj);
    }
    if (matchedAnim == null) {
      matchedAnim = this._getMatchedProperty(rawState, this.config.thresholds, 'animation');
    }
    if (matchedAnim == null && rawState !== undefined && this.config.state_animations) {
      const lowerVal = String(rawState).toLowerCase();
      matchedAnim = this.config.state_animations[lowerVal] ?? this.config.state_animations[rawState];
    }

    const featureColor = matchedColor || this.config.color || this.color || 'inherit';
    const matchedAnimClass = matchedAnim || this.config.animation || '';

    const style = `
      color: ${featureColor};
      font-size: ${this.config.font_size || 'inherit'};
      font-weight: ${this.config.font_weight || 'normal'};
      text-align: ${this.config.text_align || 'center'};
    `;

    // Prevent double-rendering units if the formatted displayValue already contains the unit/suffix
    let finalSuffix = suffix;
    if (suffix && displayValue && typeof displayValue === 'string') {
      const cleanDisplay = displayValue.trim();
      const cleanSuffix = suffix.trim();
      if (cleanDisplay.endsWith(cleanSuffix)) {
        finalSuffix = suffix.replace(cleanSuffix, '').trimEnd();
      }
    }

    return html`
      ${this.renderStyle('state-value-feature.css')}
      ${this.renderStyle('shared-animations.css')}
      <div class="state-value-container ${matchedAnimClass}" style="${style}">
        ${prefix}${displayValue}${finalSuffix}
      </div>
    `;
  }
}

if (!customElements.get("state-value-feature")) {
  customElements.define("state-value-feature", StateValueFeature);
}

window.customCardFeatures = window.customCardFeatures || [];
window.customCardFeatures.push({
  type: "custom:state-value-feature",
  name: "State Value Display",
  configurable: true,
  tags: ["multi-state-card", "multi-property-card", "room-status-card"],
});
