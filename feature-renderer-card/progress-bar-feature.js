import { HAControlThresholdBase, html } from "../ha-control-threshold-base.js?v=0.8.0";
import { evaluateExpression } from "../utilities/expression-evaluator.js?v=1.0.1";

/**
 * Cache-busting version parameter for dynamic asset loading.
 * @type {string}
 */
const VERSION = new URL(import.meta.url).searchParams.get('v') || '0.1.45';

/**
 * ProgressBarFeature
 * A custom Lovelace card feature (for use in Multi State cards, Multi Property cards, or Tile cards)
 * that renders entity states or numerical attributes as a sleek, animated progress bar.
 * 
 * @extends HAControlThresholdBase
 */
class ProgressBarFeature extends HAControlThresholdBase {
  static get properties() {
    return {
      ...super.properties,
      config: { state: true },
      stateObj: { attribute: false },
      color: { state: true }
    };
  }

  get translationPath() { return "/local/ha-controls/feature-renderer-card/translations"; }
  get translationVersion() { return VERSION; }

  static async getConfigElement() {
    if (!customElements.get("progress-bar-feature-editor")) {
      await import(`./progress-bar-feature-editor.js?v=${VERSION}`);
    }
    return document.createElement("progress-bar-feature-editor");
  }

  static getStubConfig() {
    return {
      type: "custom:progress-bar-feature",
      name: "Progress Bar",
      icon: "mdi:progress-clock",
      min: 0,
      max: 100
    };
  }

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
      console.error("[ProgressBarFeature] Error evaluating expression:", expr, e);
      return undefined;
    }
  }

  setConfig(config) {
    this.config = config;
  }

  render() {
    if (!this.hass || !this.config) return html``;

    const entityId = this.config.entity || this.stateObj?.entity_id;
    const stateObj = entityId ? (this.hass.states[entityId] || this.stateObj) : this.stateObj;
    if (!stateObj) {
      return html`<div class="error">${this._localize(entityId ? 'entity_not_found' : 'invalid_entity')}</div>`;
    }

    const rawState = stateObj.state;
    const isUnavailable = rawState === 'unavailable' || rawState === 'unknown' || rawState === undefined || rawState === null;

    const numVal = parseFloat(rawState);
    const min = parseFloat(this.config.min ?? 0);
    const max = parseFloat(this.config.max ?? 100);
    const range = Math.max(0.001, max - min);

    let percent = (isUnavailable || isNaN(numVal)) ? 0 : Math.min(100, Math.max(0, ((numVal - min) / range) * 100));
    if (!isUnavailable && !isNaN(numVal) && (this.config.reverse || this.config.reverse_bar)) {
      percent = 100 - percent;
    }

    let exprColor = undefined;
    if (this.config.color_expression) {
      exprColor = this._evalExpression(this.config.color_expression, stateObj);
    }
    const matchColor = exprColor ?? this._getMatchedProperty(rawState, this.config.thresholds, 'color');
    const matchAnim = this._getMatchedProperty(rawState, this.config.thresholds, 'animation');
    const finalColor = isUnavailable ? 'var(--disabled-text-color)' : (matchColor || this.config.color || this.color || 'var(--primary-color)');
    const finalAnim = matchAnim || this.config.animation || '';

    const icon = this.config.icon || stateObj.attributes?.icon || 'mdi:progress-clock';
    const name = this.config.name ?? this.config.label ?? this.config.title ?? this._getEntityName(stateObj, '');
    const unit = this.config.unit !== undefined ? this.config.unit : (stateObj.attributes?.unit_of_measurement || '%');
    const showIcon = this.config.show_icon !== false;
    const showLabel = this.config.show_label !== false;
    const showValue = this.config.show_value !== false;
    const hasHeader = showIcon || showLabel || showValue;
    const valueOnly = !showIcon && !showLabel && showValue;

    return html`
      ${this.renderStyle('progress-bar-feature.css')}
      ${this.renderStyle('shared-animations.css')}
      <div class="progress-bar-feature-container ${isUnavailable ? 'is-unavailable' : ''}" style="color: ${finalColor};">
        ${hasHeader ? html`
          <div class="progress-header ${valueOnly ? 'value-only' : ''}">
            ${showIcon ? html`<ha-icon .icon="${icon}" class="${finalAnim}"></ha-icon>` : ''}
            ${showLabel ? html`<span class="progress-title">${name}</span>` : ''}
            ${showValue ? html`<span class="progress-value">${rawState}${isUnavailable ? '' : unit}</span>` : ''}
          </div>
        ` : ''}
        <div class="progress-bar-track">
          <div class="progress-bar-fill" style="width: ${percent}%; background-color: ${finalColor};"></div>
        </div>
      </div>
    `;
  }
}

if (!customElements.get("progress-bar-feature")) {
  customElements.define("progress-bar-feature", ProgressBarFeature);
}

window.customCardFeatures = window.customCardFeatures || [];
window.customCardFeatures.push({
  type: "custom:progress-bar-feature",
  name: "Progress Bar Display",
  configurable: true,
  tags: ["multi-state-card", "multi-property-card", "room-status-card"],
});
