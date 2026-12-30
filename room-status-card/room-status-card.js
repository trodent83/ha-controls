import { HAControlBase, html } from "../ha-control-base.js?v=0.8.0";
import { evaluateExpression } from "../utilities/expression-evaluator.js?v=1.0.1";

/**
 * Cache-busting version parameter for dynamic asset loading, parsed from module import query string.
 * @type {string}
 */
const VERSION = new URL(import.meta.url).searchParams.get('v') || '1.0.59';

/**
 * RoomStatusCard
 * A custom Home Assistant Lovelace dashboard card that presents room status at a glance.
 * Displays room header title/icon and a row of status badges.
 * Badge contents are completely dynamic and determined by nested custom features.
 * 
 * @extends HAControlBase
 */
class RoomStatusCard extends HAControlBase {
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

  /**
   * Resolves the directory path hosting the translation localizations.
   * 
   * @type {string}
   */
  get translationPath() { return "/local/ha-controls/room-status-card/translations"; }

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
   * @returns {HTMLElement} The room-status-card-editor configuration element
   */
  static async getConfigElement() {
    if (!customElements.get("room-status-card-editor")) {
      await import(`./room-status-card-editor.js?v=${VERSION}`);
    }
    return document.createElement("room-status-card-editor");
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
      name: "My Room",
      icon: "mdi:home",
      header_settings: {
        show_header: true,
        show_icon: true
      },
      badges: [
        {
          entity: "sensor.temperature",
          color: "var(--primary-text-color)",
          features: [
            {
              type: "custom:icon-card-feature",
              icon: "mdi:thermometer"
            },
            {
              type: "custom:state-value-feature"
            }
          ]
        }
      ]
    };
  }

  /**
   * Dispatches hass-more-info event to open entity detail dialogs.
   * 
   * @param {Event} ev - Click event
   * @param {string} entityId - Target entity ID
   * @private
   */
  _handleTap(ev, entityId) {
    if (ev) ev.stopPropagation();
    if (!entityId) return;
    this.dispatchEvent(new CustomEvent("hass-more-info", {
      detail: { entityId },
      bubbles: true,
      composed: true
    }));
  }

  _handleActionBtn(ev, act) {
    if (ev) ev.stopPropagation();
    if (!act) return;
    if (act.navigation_path) {
      this.dispatchEvent(new CustomEvent("hass-action", {
        detail: {
          config: { tap_action: { action: "navigate", navigation_path: act.navigation_path } },
          action: "tap"
        },
        bubbles: true,
        composed: true
      }));
    } else if (act.popup || act.tap_action) {
      const cfg = act.popup || act.tap_action;
      if (cfg.action === "fire-dom-event") {
        this.dispatchEvent(new CustomEvent("ll-custom", { detail: cfg, bubbles: true, composed: true }));
      } else {
        this.dispatchEvent(new CustomEvent("hass-action", { detail: { config: { tap_action: cfg }, action: "tap" }, bubbles: true, composed: true }));
      }
    }
  }

  _handleBadgeTap(ev, badgeConfig, entityId) {
    if (ev) ev.stopPropagation();
    const cfg = badgeConfig?.popup || badgeConfig?.tap_action;
    if (cfg) {
      if (cfg.action === "none") return;
      if (cfg.action === "fire-dom-event") {
        this.dispatchEvent(new CustomEvent("ll-custom", { detail: cfg, bubbles: true, composed: true }));
      } else {
        this.dispatchEvent(new CustomEvent("hass-action", {
          detail: { config: { entity: entityId, tap_action: cfg }, action: "tap" },
          bubbles: true,
          composed: true
        }));
      }
      return;
    }
    this._handleTap(null, entityId);
  }

  /**
   * Renders the custom card's HTML template.
   * Generates header blocks and parses status badges list applying dynamic child features.
   * 
   * @protected
   * @returns {import('lit-html').TemplateResult} The rendered template output
   */
  render() {
    if (!this.hass || !this.config) return html``;

    const header_settings = this.config.header_settings || {};
    const show_header = header_settings.show_header !== false; // Default true
    const show_icon = header_settings.show_icon !== false;     // Default true
    const heading_style = header_settings.heading_style || 'subtitle'; // Default subtitle

    const show_background = this.config.show_background === true || this.config.has_background === true;
    const has_divider = this.config.divider === true || header_settings.divider === true;
    const icon_color = this.config.icon_color || header_settings.icon_color || '';
    const badges = this.config.badges || [];
    const actions = Array.isArray(this.config.actions) ? this.config.actions : [];

    return html`
      ${this.renderStyle('room-status-card.css')}
      <ha-card class="${show_background ? 'has-background' : 'no-background'} ${has_divider ? 'has-divider' : ''}" style="${icon_color ? `--room-icon-color: ${icon_color};` : ''}">
        <div class="card-content ${heading_style}">
          <div class="header_container ${heading_style} ${this.config.entity ? 'clickable' : ''}" @click=${(e) => this._handleTap(e, this.config.entity)}>
          ${show_icon ? html`<ha-icon .icon="${this.config.icon || 'mdi:home'}"></ha-icon>` : ''}
          ${show_header ? html`<span class="room_title">${this.config.name}</span>` : ''}
          </div>
          <div class="status_badges">
          ${badges.map(badgeConfig => {
      const entityId = badgeConfig.entity;
      const stateObj = entityId ? this.hass.states[entityId] : null;

      let finalColor = badgeConfig.color || 'var(--primary-text-color)';
      if (badgeConfig.color_expression) {
        try {
          const evaluated = evaluateExpression(badgeConfig.color_expression, {
            hass: this.hass,
            entity: stateObj,
            state: stateObj?.state,
            attributes: stateObj?.attributes || {}
          });
          if (evaluated) finalColor = String(evaluated);
        } catch (e) {
          console.error("Error evaluating color_expression for badge", badgeConfig, e);
        }
      }
      const isClickable = Boolean(entityId || badgeConfig.popup || badgeConfig.tap_action) && badgeConfig?.tap_action?.action !== 'none';

      return html`
              <div class="status_badge ${isClickable ? 'clickable' : ''}" style="--badge-color: ${finalColor}" @click=${(e) => this._handleBadgeTap(e, badgeConfig, entityId)}>
                ${(badgeConfig.features && Array.isArray(badgeConfig.features)) ? html`
                  ${badgeConfig.features.filter(featureConfig => {
        if (featureConfig.condition) {
          try {
            return Boolean(evaluateExpression(featureConfig.condition, {
              hass: this.hass,
              entity: stateObj,
              state: stateObj?.state,
              attributes: stateObj?.attributes || {}
            }));
          } catch (e) {
            console.error("Error evaluating condition for feature", featureConfig, e);
            return false;
          }
        }
        return true;
      }).map(featureConfig => html`
                    <feature-renderer-card
                      .hass=${this.hass}
                      .config=${featureConfig}
                      .stateObj=${stateObj}
                      .color=${finalColor}
                    ></feature-renderer-card>
                  `)}
                ` : ''}
              </div>
            `;
    })}
          ${actions.map(act => html`
            <button type="button" class="room_action_btn" @click=${(e) => this._handleActionBtn(e, act)}>
              ${act.icon ? html`<ha-icon .icon="${act.icon}"></ha-icon>` : ''}
              <span>${act.label || ''}</span>
            </button>
          `)}
          </div>
        </div>
      </ha-card>
    `;
  }

  /**
   * Sets the user configuration object for the card, updating fallback default settings.
   * 
   * @param {Object} config - The raw configuration schema from Lovelace dashboard
   */
  setConfig(config) {
    this.config = {
      name: "Room",
      icon: "mdi:home",
      ...config
    };
  }
}

if (!customElements.get("room-status-card")) {
  customElements.define("room-status-card", RoomStatusCard);
}

window.customCards = window.customCards || [];
window.customCards.push({
  type: "room-status-card",
  name: "Room Status Card",
  description: "A 2026 styled room status badge card with dynamic nested features",
  preview: true,
});