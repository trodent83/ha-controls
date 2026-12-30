import { HAControlBase, html } from "../ha-control-base.js?v=0.8.1";
import { evaluateExpression } from "../utilities/expression-evaluator.js?v=1.0.2";

/**
 * Cache-busting version parameter for dynamic asset loading, parsed from module import query string.
 * @type {string}
 */
const VERSION = new URL(import.meta.url).searchParams.get('v') || '0.1.50';

/**
 * MultiStateCard
 * A Home Assistant dashboard card displaying dynamic controls entirely composed of card features.
 * Supports conditional JS expression parsing (`eval` execution against state changes) to filter entity visibility.
 * 
 * @extends HAControlBase
 */
class MultiStateCard extends HAControlBase {
  /**
   * Defines reactive properties tracked by LitElement.
   * Inherits properties from HAControlBase and tracks the config object.
   * 
   * @static
   * @returns {Object} LitElement properties definition
   */
  static get properties() {
    return { ...super.properties, config: {} };
  }

  constructor() {
    super();
    this._holdTimer = null;
    this._holdFired = false;
  }

  disconnectedCallback() {
    this._cancelHold();
    super.disconnectedCallback();
  }

  _cancelHold() {
    if (this._holdTimer) {
      clearTimeout(this._holdTimer);
      this._holdTimer = null;
    }
  }

  _startHold(entConf, isDisabled) {
    this._cancelHold();
    this._holdFired = false;
    if (isDisabled || !entConf || typeof entConf !== 'object') return;
    const hasHold = entConf.hold_action && entConf.hold_action.action && entConf.hold_action.action !== 'none';
    if (!hasHold) return;
    this._holdTimer = setTimeout(() => {
      this._holdTimer = null;
      this._holdFired = true;
      this._runAction(entConf, 'hold', isDisabled);
    }, 500);
  }

  _handleTileClick(entConf, isDisabled) {
    this._cancelHold();
    if (this._holdFired) {
      this._holdFired = false;
      return;
    }
    this._runAction(entConf, 'tap', isDisabled);
  }

  _handleTileContextMenu(e, entConf, isDisabled) {
    const hasHold = entConf && typeof entConf === 'object' && entConf.hold_action && entConf.hold_action.action && entConf.hold_action.action !== 'none';
    if (hasHold && e && typeof e.preventDefault === 'function') {
      e.preventDefault();
    }
    this._cancelHold();
    if (this._holdFired) return;
    if (hasHold) {
      this._holdFired = true;
      this._runAction(entConf, 'hold', isDisabled);
    }
  }

  /**
   * Resolves the directory path hosting the translation localizations.
   * 
   * @type {string}
   */
  get translationPath() { return "/local/ha-controls/multi-state-card/translations"; }

  /**
   * Version parameter for translation cache-busting.
   * 
   * @type {string}
   */
  get translationVersion() { return VERSION; }

  /**
   * Creates and returns the configuration editor element for this card.
   * Home Assistant Lovelace visual editor links to this method.
   * 
   * @static
   * @returns {HTMLElement} The multi-state-card-editor configuration element
   */
  static async getConfigElement() {
    if (!customElements.get("multi-state-card-editor")) {
      await import(`./multi-state-card-editor.js?v=${VERSION}`);
    }
    return document.createElement("multi-state-card-editor");
  }

  /**
   * Controls when the element should re-render to optimize dashboard performance.
   * Evaluates javascript conditional expressions on state changes to update element presentation conditionally.
   * 
   * @param {Map<string, any>} changedProps - Map of properties that changed in this cycle
   * @returns {boolean} True if the card should re-render, false otherwise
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
      console.error("[MultiStateCard] Error evaluating expression:", expr, e);
      return undefined;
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
      layout: "row",
      entities: [
        {
          entity: "sun.sun",
          features: [
            {
              type: "custom:icon-card-feature"
            }
          ]
        }
      ]
    };
  }

  _getWatchedEntities(config) {
    const cfg = config !== undefined ? config : this.config;
    if (this._isWatchedCacheValid(cfg)) return this._watchedEntities;
    const ents = new Set(super._getWatchedEntities(cfg) || []);
    for (const entConf of (cfg?.entities || [])) {
      if (typeof entConf === 'string') {
        ents.add(entConf);
      } else if (entConf && typeof entConf === 'object') {
        if (entConf.entity) ents.add(entConf.entity);
        if (entConf.corner_badge_entity) ents.add(entConf.corner_badge_entity);
        if (Array.isArray(entConf.features)) {
          for (const feat of entConf.features) {
            if (feat?.entity) ents.add(feat.entity);
          }
        }
      }
    }
    return this._cacheWatchedEntities(cfg, Array.from(ents));
  }

  _resolveTileRole(entConf, stateObj) {
    if (!entConf || typeof entConf !== 'object') return '';
    const validRoles = new Set(['sky', 'ok', 'teal', 'amber', 'orange', 'purple', 'danger', 'off']);
    if (entConf.tile_color_expression) {
      const evaluated = String(this._evalExpression(entConf.tile_color_expression, stateObj) || '').toLowerCase().trim();
      if (validRoles.has(evaluated)) return evaluated;
    }
    if (entConf.state_tile_colors && typeof entConf.state_tile_colors === 'object' && stateObj) {
      const stKey = String(stateObj.state ?? '').toLowerCase();
      for (const [k, v] of Object.entries(entConf.state_tile_colors)) {
        if (String(k).toLowerCase() === stKey) {
          const role = String(v || '').toLowerCase().trim();
          if (validRoles.has(role)) return role;
        }
      }
    }
    if (entConf.tile_color) {
      const role = String(entConf.tile_color).toLowerCase().trim();
      if (validRoles.has(role)) return role;
    }
    return '';
  }

  _resolveCornerBadge(entConf, stateObj) {
    if (!entConf || typeof entConf !== 'object') return null;
    let text = '';
    if (entConf.corner_badge_expression) {
      const val = this._evalExpression(entConf.corner_badge_expression, stateObj);
      if (val !== undefined && val !== null && String(val).trim() !== '') {
        text = String(val).trim();
      }
    } else if (entConf.corner_badge_entity) {
      const cbObj = this.hass?.states?.[entConf.corner_badge_entity];
      const raw = cbObj?.state;
      if (raw !== undefined && raw !== null && !['unknown', 'unavailable', 'none', ''].includes(String(raw).toLowerCase())) {
        const minVal = entConf.corner_badge_min;
        const num = parseFloat(raw);
        if (minVal !== undefined && !isNaN(num) && num <= Number(minVal)) {
          return null;
        }
        const display = !isNaN(num) && entConf.corner_badge_round !== false ? String(Math.round(num)) : String(raw);
        text = `${display}${entConf.corner_badge_suffix || ''}`;
      }
    }
    if (!text) return null;
    const validCbColors = new Set(['ok', 'sky', 'amber', 'danger', 'teal', 'purple']);
    let color = '';
    if (entConf.corner_badge_color_expression) {
      const evaluated = String(this._evalExpression(entConf.corner_badge_color_expression, stateObj) || '').toLowerCase().trim();
      if (validCbColors.has(evaluated)) color = evaluated;
    } else if (entConf.corner_badge_color) {
      const role = String(entConf.corner_badge_color).toLowerCase().trim();
      if (validCbColors.has(role)) color = role;
    }
    return { text, color };
  }

  /**
   * Renders the custom card's HTML template.
   * Maps out buttons and embedded renderer features.
   * 
   * @protected
   * @returns {import('lit-html').TemplateResult} The rendered template output
   */
  render() {
    if (!this.config?.entities || !this.hass) return this.renderError(this._localize('no_entities'));

    const isFlat = this.config.flat === true;
    const isGrow = this.config.grow === true;
    const isAlignBottom = this.config.align_bottom === true;
    const rawMinH = this.config.tile_min_height;
    const tileMinStyle = rawMinH !== undefined && rawMinH !== null && String(rawMinH).trim() !== ''
      ? `min-height: ${isNaN(rawMinH) ? rawMinH : `${rawMinH}px`};`
      : '';
    const cols = parseInt(this.config.columns, 10);
    const hasGridCols = Number.isFinite(cols) && cols >= 1;
    const layoutClass = hasGridCols ? 'layout-grid' : (this.config.layout === 'column' ? 'layout-column' : 'layout-row');
    const gridStyle = hasGridCols ? `grid-template-columns: repeat(${cols}, minmax(0, 1fr));` : '';
    const isDividerMode = this.config.divider_mode === true;

    return html`
      ${this.renderStyle('multi-state-card.css')}
      <ha-card class="${isFlat ? 'is-flat' : ''} ${isGrow ? 'is-grow' : ''} ${isAlignBottom ? 'is-align-bottom' : ''}">
        <div class="content-container ${layoutClass} ${isDividerMode ? 'is-divider-mode' : ''}" style="${gridStyle}">
      ${(this.config.entities || [])
        .map(entConf => {
          const entityId = (typeof entConf === 'string' ? entConf : entConf.entity);
          let stateObj;

          if (entityId) {
            stateObj = this.hass.states[entityId];
            if (!stateObj && !this.config.show_unavailable) {
              return html``;
            }
          }

          const isUnavailable = Boolean(entityId) && (!stateObj || stateObj.state === 'unavailable');
          const cardDim = this.config.dim_unavailable !== false;
          const dimUnavailable = (typeof entConf === 'object' && entConf.dim_unavailable !== undefined)
            ? entConf.dim_unavailable
            : cardDim;
          const applyUnavailableStyle = isUnavailable && dimUnavailable;
          const isDisabled = (typeof entConf === 'object' && entConf.disabled_expression)
            ? !!this._evalExpression(entConf.disabled_expression, stateObj)
            : false;
          const hasTap = typeof entConf === 'object' && entConf.tap_action && entConf.tap_action.action && entConf.tap_action.action !== 'none';
          const hasHold = typeof entConf === 'object' && entConf.hold_action && entConf.hold_action.action && entConf.hold_action.action !== 'none';
          const isActionable = hasTap || hasHold;
          const tileRole = this._resolveTileRole(entConf, stateObj);
          const tileAnim = (typeof entConf === 'object' && entConf.tile_animation_expression)
            ? String(this._evalExpression(entConf.tile_animation_expression, stateObj) || '').trim()
            : '';
          const isHorizontal = (typeof entConf === 'object' && entConf.horizontal !== undefined)
            ? entConf.horizontal === true
            : this.config.horizontal === true;
          const cornerBadge = this._resolveCornerBadge(entConf, stateObj);
          const renderedFeatures = (typeof entConf === 'object' && entConf?.features && Array.isArray(entConf.features))
            ? entConf.features.filter(featureConfig => {
              if (featureConfig.condition) {
                return !!this._evalExpression(featureConfig.condition, stateObj);
              }
              return true;
            }).map(featureConfig => html`
              <feature-renderer-card
                .hass=${this.hass}
                .config=${featureConfig}
                .stateObj=${stateObj}
              ></feature-renderer-card>
            `)
            : '';

          if (isDividerMode) {
            return html`<div class="multi-state-entity is-divider-entity">
              <div class="live-divider ${tileRole ? `d-${tileRole}` : ''} ${tileAnim}"
                   @pointerdown="${(e) => { if (!e || e.button === undefined || e.button === 0) this._startHold(entConf, isDisabled); }}"
                   @pointerup="${() => this._cancelHold()}"
                   @pointercancel="${() => this._cancelHold()}"
                   @pointerleave="${() => this._cancelHold()}"
                   @click="${() => this._handleTileClick(entConf, isDisabled)}"
                   @contextmenu="${(e) => this._handleTileContextMenu(e, entConf, isDisabled)}">
                <span class="live-divider-line"></span>
                <span class="live-divider-pill">
                  <span class="status-dot"></span>
                  ${renderedFeatures}
                </span>
                <span class="live-divider-line"></span>
              </div>
            </div>`;
          }

          const validDotRoles = new Set(['ok', 'sky', 'teal', 'amber', 'orange', 'purple', 'danger', 'off']);
          let dotRole = '';
          if (typeof entConf === 'object' && entConf) {
            if (entConf.status_dot_expression) {
              const evDot = String(this._evalExpression(entConf.status_dot_expression, stateObj) || '').toLowerCase().trim();
              if (validDotRoles.has(evDot)) dotRole = evDot;
            } else if (entConf.status_dot) {
              const stDot = String(entConf.status_dot).toLowerCase().trim();
              if (validDotRoles.has(stDot)) dotRole = stDot;
            }
          }

          return html`<div class="multi-state-entity">
            <div
              class="btn ${tileRole ? `t-${tileRole}` : ''} ${tileAnim} ${isHorizontal ? 'is-horizontal' : ''} ${applyUnavailableStyle ? 'is-unavailable' : ''} ${isDisabled ? 'is-disabled' : ''} ${!isActionable ? 'is-readonly' : ''}"
              style="${tileMinStyle}"
              @pointerdown="${(e) => { if (!e || e.button === undefined || e.button === 0) this._startHold(entConf, isDisabled); }}"
              @pointerup="${() => this._cancelHold()}"
              @pointercancel="${() => this._cancelHold()}"
              @pointerleave="${() => this._cancelHold()}"
              @click="${() => this._handleTileClick(entConf, isDisabled)}"
              @contextmenu="${(e) => this._handleTileContextMenu(e, entConf, isDisabled)}"
            >
              ${cornerBadge ? html`<span class="corner-pill ${cornerBadge.color}">${cornerBadge.text}</span>` : ''}
              ${renderedFeatures ? html`
                <div class="features-container">
                  ${dotRole && Array.isArray(renderedFeatures) && renderedFeatures.length >= 2 && !isHorizontal
                    ? html`
                        ${renderedFeatures[0]}
                        <div class="tile-label-row">
                          <span class="tile-dot dot-${dotRole} ${dotRole === 'danger' || tileAnim ? 'anim-pulse' : ''}"></span>
                          ${renderedFeatures.slice(1)}
                        </div>
                      `
                    : renderedFeatures}
                </div>
              ` : ''}
            </div>
            </div>
          `;
        })}
        </div>
      </ha-card>
    `;
  }

  /**
   * Dispatches Lovelace custom actions (tap/hold) matching user dashboard specifications.
   * 
   * @param {Object} item - Entity card item configuration schema
   * @param {string} actionType - Trigger mode ('tap' or 'hold')
   * @private
   */
  _runAction(item, actionType, isDisabled = false) {
    if (isDisabled || !item || typeof item !== 'object') return;
    const actionConfig = actionType === 'hold' ? item.hold_action : item.tap_action;
    if (!actionConfig || actionConfig.action === "none") return;

    // Direct dispatch of ll-custom for fire-dom-event actions to ensure bubbling to layout container
    if (actionConfig.action === "fire-dom-event") {
      this.dispatchEvent(new CustomEvent("ll-custom", {
        detail: actionConfig,
        bubbles: true,
        composed: true
      }));
      return;
    }

    this.dispatchEvent(new CustomEvent("hass-action", {
      detail: { config: item, action: actionType },
      bubbles: true, composed: true,
    }));
  }

  /**
   * Sets the user configuration object for the card, validating required parameters.
   * Throws configuration errors if essential parameters (e.g. entities list) are missing.
   * 
   * @param {Object} config - The raw configuration schema from Lovelace dashboard
   * @throws {Error} If entities list is missing in dashboard config
   */
  setConfig(config) {
    if (!config.entities) {
      throw new Error("Please define entities");
    }
    this._watchedEntities = null;
    this.config = {
      show_unavailable: false,
      dim_unavailable: true,
      ...config
    };
  }
}

if (!customElements.get("multi-state-card")) {
  customElements.define("multi-state-card", MultiStateCard);
}
window.customCards = window.customCards || [];
window.customCards.push({
  type: "multi-state-card",
  name: "Multi State Card",
  description: "Displays entities using a customizable array of features.",
  preview: true
});
