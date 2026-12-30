import { HAControlThresholdBase, html } from "../ha-control-threshold-base.js?v=0.8.1";

/**
 * Cache-busting version parameter for dynamic asset loading, parsed from module import query string.
 * @type {string}
 */
const VERSION = new URL(import.meta.url).searchParams.get('v') || '1.1.8';

/**
 * NavigationBarCard
 * A custom Home Assistant Lovelace card that displays a row of capsule navigation tabs.
 * Supports auto-detection of the active tab, counter notification badges,
 * and priority threshold-based colors/icons/animations.
 * 
 * @extends HAControlThresholdBase
 */
class NavigationBarCard extends HAControlThresholdBase {
  static get properties() {
    return {
      ...super.properties,
      config: {},
      _filteredCounts: { type: Object },
      _currentPath: { type: String, state: true }
    };
  }

  constructor() {
    super();
    this._filteredCounts = {};
    this._lastFetchedStates = {};
    this._debounceTimer = null;
    this._isUpdatingCounts = false;
    this._actionHoldTimer = null;
    this._actionHoldFired = false;
    this._hasConnected = false;
    this._currentPath = typeof window !== "undefined" ? (window.location?.pathname || "") : "";
    this._onLocationChanged = () => {
      const nextPath = typeof window !== "undefined" ? (window.location?.pathname || "") : "";
      if (nextPath !== this._currentPath) {
        this._currentPath = nextPath;
      }
      this.requestUpdate();
    };
  }

  shouldUpdate(changedProps) {
    if (typeof window !== "undefined") {
      const livePath = window.location?.pathname || "";
      if (livePath !== this._currentPath) {
        this._currentPath = livePath;
        return true;
      }
    }
    return super.shouldUpdate(changedProps);
  }

  connectedCallback() {
    super.connectedCallback();
    this._hasConnected = true;
    if (typeof window !== "undefined") {
      window.addEventListener("location-changed", this._onLocationChanged);
      window.addEventListener("popstate", this._onLocationChanged);
      const livePath = window.location?.pathname || "";
      if (livePath !== this._currentPath) {
        this._currentPath = livePath;
      }
      this.requestUpdate();
    }
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    if (this._debounceTimer) {
      clearTimeout(this._debounceTimer);
      this._debounceTimer = null;
    }
    this._cancelActionHold();
    if (typeof window !== "undefined") {
      window.removeEventListener("location-changed", this._onLocationChanged);
      window.removeEventListener("popstate", this._onLocationChanged);
    }
  }

  static async getConfigElement() {
    if (!customElements.get("navigation-bar-card-editor")) {
      await import(`./navigation-bar-card-editor.js?v=${VERSION}`);
    }
    return document.createElement("navigation-bar-card-editor");
  }

  get translationPath() { return "/local/ha-controls/navigation-bar-card/translations"; }

  get translationVersion() { return VERSION; }

  _getWatchedEntities(config) {
    const cfg = config !== undefined ? config : this.config;
    if (this._isWatchedCacheValid(cfg)) return this._watchedEntities;
    const entities = new Set(super._getWatchedEntities(cfg) || []);
    const collect = (entry) => {
      if (!entry || typeof entry !== "object") return;
      if (entry.entity) entities.add(entry.entity);
      const tgt = entry.tap_action?.target?.entity_id;
      if (typeof tgt === "string") entities.add(tgt);
      else if (Array.isArray(tgt)) tgt.forEach(e => { if (e) entities.add(e); });
      const holdTgt = entry.hold_action?.target?.entity_id;
      if (typeof holdTgt === "string") entities.add(holdTgt);
      else if (Array.isArray(holdTgt)) holdTgt.forEach(e => { if (e) entities.add(e); });
      if (Array.isArray(entry.thresholds)) {
        entry.thresholds.forEach(t => { if (t?.entity) entities.add(t.entity); });
      }
    };
    (cfg?.items || []).forEach(collect);
    (cfg?.actions || []).forEach(collect);
    return this._cacheWatchedEntities(cfg, Array.from(entities));
  }

  static getStubConfig() {
    return {
      items: [
        {
          content: "Home",
          icon: "mdi:home",
          navigation_path: "/eg-dashboard/0"
        },
        {
          content: "Tasks",
          icon: "mdi:calendar",
          navigation_path: "/eg-dashboard/1"
        },
        {
          content: "Overview",
          icon: "mdi:thermometer",
          navigation_path: "/eg-dashboard/2"
        }
      ]
    };
  }

  /**
   * Helper utility checking numeric or string status thresholds.
   * Compares the threshold value in the configured threshold object.
   * 
   * @param {string|number} stateValue - Active state value of the entity
   * @param {string|number} thresholdValue - Configuration threshold value to match
   * @returns {boolean} True if matching, false otherwise
   * @private
   */
  _checkThresholdMatch(stateValue, thresholdValue) {
    if (stateValue === undefined || stateValue === null || thresholdValue === undefined || thresholdValue === null) return false;
    const stringState = String(stateValue).toLowerCase();
    const stringThreshold = String(thresholdValue).toLowerCase();

    // Exact string match
    if (stringState === stringThreshold) return true;

    // Numeric comparison match (parseFloat)
    const numericState = parseFloat(stateValue);
    const numericThreshold = parseFloat(thresholdValue);
    if (!isNaN(numericState) && !isNaN(numericThreshold)) {
      return numericState >= numericThreshold;
    }
    return false;
  }

  /**
   * Lifecycle hook. Checks if configuration or entities have changed state,
   * triggering async fetches for filtered counters.
   * 
   * @param {Map<string, any>} changedProps - Changed properties
   */
  updated(changedProps) {
    super.updated(changedProps);
    if (changedProps.has("hass") || changedProps.has("config")) {
      clearTimeout(this._debounceTimer);
      this._debounceTimer = setTimeout(() => {
        this._updateFilteredCounts();
      }, 150);
    }
  }

  /**
   * Fetches, filters, and caches task list item counts and calendar events counts.
   * Performs comparisons on last_updated timestamps to eliminate redundant fetches.
   * 
   * @private
   * @async
   */
  async _updateFilteredCounts() {
    if (!this.hass || !this.config || this._isUpdatingCounts) return;
    if (this._hasConnected && !this.isConnected) return;

    const items = this.config.items || [];
    const nowLocal = new Date();
    const todayPrefix = `${nowLocal.getFullYear()}-${String(nowLocal.getMonth() + 1).padStart(2, "0")}-${String(nowLocal.getDate()).padStart(2, "0")}`;

    // Synchronous pre-check: skip async work entirely unless a todo/calendar counter entity or local date changed
    const anyChanged = items.some((item, idx) => {
      if (item.disabled || !item.show_counter || !item.entity || item.attribute) return false;
      if (!item.entity.startsWith("todo.") && !item.entity.startsWith("calendar.")) return false;
      const stateObj = this.hass.states[item.entity];
      if (!stateObj) return false;
      if (["unavailable", "unknown"].includes(stateObj.state)) return false;
      const cacheKey = `${idx}:${item.entity}`;
      const stamp = `${todayPrefix}|${stateObj.last_updated || ""}`;
      return this._lastFetchedStates[cacheKey] !== stamp;
    });
    if (!anyChanged) return;

    this._isUpdatingCounts = true;
    try {
      const newCounts = { ...this._filteredCounts };
      let needsUpdate = false;

      await Promise.all(items.map(async (item, idx) => {
        if (item.disabled || !item.show_counter || !item.entity || item.attribute) return;

        const entityId = item.entity;
        const cacheKey = `${idx}:${entityId}`;
        const stateObj = this.hass.states[entityId];
        if (!stateObj) return;

        // Skip fetching when entity is temporarily unavailable or unknown (e.g. during integration reload)
        if (["unavailable", "unknown"].includes(stateObj.state)) {
          return;
        }

        const stamp = `${todayPrefix}|${stateObj.last_updated || ""}`;
        if (this._lastFetchedStates[cacheKey] === stamp) {
          return;
        }

        // Use pre-compiled regex filters from setConfig
        const compiledFilters = this._compiledItemFilters?.[idx] || [];

        if (entityId.startsWith("todo.")) {
          try {
            let tasks = null;

            // 1. Primary query via WebSocket API
            try {
              const response = await this.hass.callWS({
                type: "todo/item/list",
                entity_id: entityId
              });
              if (response && response.items) {
                tasks = response.items;
              }
            } catch (wsErr) {
              // 2. Fallback to todo.get_items service if callWS rejects
              if (this.hass.services?.todo?.get_items) {
                const res = await this.hass.callService("todo", "get_items", { entity_id: entityId }, undefined, true, true);
                if (res && res[entityId]?.items) {
                  tasks = res[entityId].items;
                }
              }
              if (!tasks) throw wsErr;
            }

            if (tasks && Array.isArray(tasks)) {
              if (compiledFilters.length > 0) {
                tasks = tasks.filter(t => {
                  const text = t.summary || '';
                  return !compiledFilters.some(regex => regex.test(text));
                });
              }

              const showCompleted = item.show_completed === true;
              if (!showCompleted) {
                tasks = tasks.filter(t => t.status !== 'completed');
              }

              const showNoDueDate = item.show_no_due_date !== false;
              if (!showNoDueDate) {
                tasks = tasks.filter(t => t.due);
              }

              const maxDays = item.max_days !== undefined && item.max_days !== null && item.max_days !== '' ? parseInt(item.max_days, 10) : null;
              if (maxDays !== null && Number.isFinite(maxDays)) {
                const cutoff = new Date();
                cutoff.setDate(cutoff.getDate() + maxDays);
                cutoff.setHours(23, 59, 59, 999);

                tasks = tasks.filter(t => {
                  if (t.due) return new Date(t.due) <= cutoff;
                  return true;
                });
              }

              newCounts[idx] = tasks.length;
              this._lastFetchedStates[cacheKey] = stamp;
              needsUpdate = true;
            }
          } catch (e) {
            const errMsg = e?.message || e?.code || (typeof e === 'object' ? JSON.stringify(e) : String(e));
            console.warn(`[NavigationBarCard] Could not fetch tasks for ${entityId}: ${errMsg}`);
            if (newCounts[idx] === undefined && !isNaN(parseInt(stateObj.state, 10))) {
              newCounts[idx] = parseInt(stateObj.state, 10);
              needsUpdate = true;
            }
          }
        } else if (entityId.startsWith("calendar.")) {
          try {
            const start = new Date();
            start.setHours(0, 0, 0, 0);

            const maxDays = item.max_days !== undefined && item.max_days !== null && item.max_days !== '' ? parseInt(item.max_days, 10) : 7;
            const end = new Date();
            end.setDate(end.getDate() + (Number.isFinite(maxDays) ? maxDays : 7));
            end.setHours(23, 59, 59, 999);

            const startStr = start.toISOString();
            const endStr = end.toISOString();
            const path = `calendars/${entityId}?start=${startStr}&end=${endStr}`;

            const events = await this.hass.callApi("GET", path);

            if (events && Array.isArray(events)) {
              let filteredEvents = events;

              if (compiledFilters.length > 0) {
                filteredEvents = filteredEvents.filter(event => {
                  const text = event.summary || '';
                  return !compiledFilters.some(regex => regex.test(text));
                });
              }

              const showFinished = item.show_finished_events !== false;
              if (!showFinished) {
                const now = new Date();
                filteredEvents = filteredEvents.filter(e => {
                  const endDt = e.end?.dateTime
                    ? new Date(e.end.dateTime)
                    : (e.end?.date ? new Date(`${e.end.date}T23:59:59`) : null);
                  return endDt && endDt >= now;
                });
              }

              const maxItems = item.max_items !== undefined && item.max_items !== null && item.max_items !== '' ? parseInt(item.max_items, 10) : null;
              if (maxItems !== null && Number.isFinite(maxItems)) {
                filteredEvents = filteredEvents.slice(0, maxItems);
              }

              newCounts[idx] = filteredEvents.length;
              this._lastFetchedStates[cacheKey] = stamp;
              needsUpdate = true;
            }
          } catch (e) {
            const errMsg = e?.message || e?.code || (typeof e === 'object' ? JSON.stringify(e) : String(e));
            console.warn(`[NavigationBarCard] Could not fetch calendar events for ${entityId}: ${errMsg}`);
          }
        }
      }));

      if (this._hasConnected && !this.isConnected) return;
      if (needsUpdate) {
        this._filteredCounts = newCounts;
        this.requestUpdate();
      }
    } finally {
      this._isUpdatingCounts = false;
    }
  }

  _readEntityValue(stateObj, attrName) {
    if (!stateObj) return null;
    if (attrName) {
      return stateObj.attributes ? stateObj.attributes[attrName] : undefined;
    }
    return stateObj.state;
  }

  _handleActionConfig(actionConfig, fallbackEntity) {
    if (!actionConfig) return;
    const action = actionConfig.action;
    if (action === "fire-dom-event") {
      this.dispatchEvent(new CustomEvent("ll-custom", {
        detail: actionConfig,
        bubbles: true,
        composed: true
      }));
    } else if ((action === "perform-action" || action === "call-service") && (actionConfig.perform_action || actionConfig.service)) {
      const svc = actionConfig.perform_action || actionConfig.service;
      const [domain, serviceName] = svc.split(".");
      if (domain && serviceName && this.hass?.callService) {
        this.hass.callService(domain, serviceName, actionConfig.data || actionConfig.service_data || {}, actionConfig.target);
      }
    } else if (action === "navigate" && actionConfig.navigation_path) {
      this._navigate(actionConfig.navigation_path);
    } else if (action === "more-info" && (actionConfig.entity || fallbackEntity)) {
      this.dispatchEvent(new CustomEvent("hass-more-info", {
        detail: { entityId: actionConfig.entity || fallbackEntity },
        bubbles: true,
        composed: true
      }));
    } else {
      this.dispatchEvent(new CustomEvent("hass-action", {
        detail: {
          config: { entity: fallbackEntity, tap_action: actionConfig },
          action: "tap"
        },
        bubbles: true,
        composed: true
      }));
    }
  }

  _startActionHold(act, isDisabled) {
    if (isDisabled || !act?.hold_action || act.hold_action.action === "none") return;
    this._cancelActionHold();
    this._actionHoldFired = false;
    this._actionHoldTimer = setTimeout(() => {
      this._actionHoldTimer = null;
      this._actionHoldFired = true;
      this._handleActionConfig(act.hold_action, act.entity);
    }, 500);
  }

  _cancelActionHold() {
    if (this._actionHoldTimer) {
      clearTimeout(this._actionHoldTimer);
      this._actionHoldTimer = null;
    }
  }

  _handleActionClick(act, resolvedAction, isDisabled) {
    this._cancelActionHold();
    if (this._actionHoldFired) {
      this._actionHoldFired = false;
      return;
    }
    if (!isDisabled && resolvedAction) {
      this._handleActionConfig(resolvedAction, act.entity);
    }
  }

  _handleActionContextMenu(e, act, isDisabled) {
    if (isDisabled || !act?.hold_action || act.hold_action.action === "none") return;
    e.preventDefault();
    this._cancelActionHold();
    if (!this._actionHoldFired) {
      this._handleActionConfig(act.hold_action, act.entity);
    }
  }

  _handleItemClick(item) {
    if (!item || item.disabled) return;
    if (item.popup) {
      const popupAction = item.popup.action ? item.popup : { action: "fire-dom-event", ...item.popup };
      this._handleActionConfig(popupAction, item.entity);
      return;
    }
    if (item.tap_action) {
      this._handleActionConfig(item.tap_action, item.entity);
      return;
    }
    this._navigate(item.navigation_path);
  }

  _resolveItemStyling(entry, idx, isFilteredList) {
    const entityId = entry.entity;
    const stateObj = entityId ? this.hass.states[entityId] : null;
    const stateValue = this._readEntityValue(stateObj, entry.attribute);

    let color = entry.color || '';
    let icon = entry.icon || 'mdi:circle-outline';
    let animation = '';
    let label = entry.content !== undefined ? entry.content : (entry.label || '');

    if (entry.thresholds && Array.isArray(entry.thresholds)) {
      for (const t of entry.thresholds) {
        const targetEntityId = t.entity || entityId;
        if (!targetEntityId) continue;

        let targetValue;
        const targetAttr = t.attribute !== undefined ? t.attribute : (targetEntityId === entityId ? entry.attribute : undefined);
        if (isFilteredList && !targetAttr && targetEntityId === entityId && (entityId.startsWith("todo.") || entityId.startsWith("calendar."))) {
          const val = this._filteredCounts[idx];
          targetValue = val !== undefined ? val : (stateValue !== null && !isNaN(parseFloat(stateValue)) ? parseFloat(stateValue) : 0);
        } else {
          const targetStateObj = this.hass.states[targetEntityId];
          if (!targetStateObj) continue;
          targetValue = this._readEntityValue(targetStateObj, targetAttr);
        }

        if (this._checkThresholdMatch(targetValue, t.value)) {
          if (t.color !== undefined) color = t.color;
          if (t.icon !== undefined) icon = t.icon;
          if (t.animation !== undefined) animation = t.animation;
          if (t.label !== undefined) label = t.label;
          break;
        }
      }
    }

    return { stateObj, stateValue, color, icon, animation, label };
  }

  render() {
    if (!this.hass || !this.config) return html``;

    const items = this.config.items || [];
    const actions = Array.isArray(this.config.actions) ? this.config.actions : [];
    const floorLinks = Array.isArray(this.config.floor_links) ? this.config.floor_links : [];
    const currentPath = (typeof window !== "undefined" && window.location?.pathname)
      ? window.location.pathname
      : (this._currentPath || "/");
    this._currentPath = currentPath;

    return html`
      ${this.renderStyle('navigation-bar-card.css')}
      <div class="nav-bar-container">
        ${floorLinks.length > 0 ? html`
          <div class="nav-floor-seg">
            ${floorLinks.map(fl => {
              const isFlActive = (this.config.floor_badge && String(fl.label || '').toUpperCase() === String(this.config.floor_badge).toUpperCase())
                || (fl.navigation_path && currentPath.startsWith(fl.navigation_path.replace(/\/0$/, '')));
              return html`
                <button type="button" class="${isFlActive ? 'active' : ''}" @click="${() => this._navigate(fl.navigation_path)}">${fl.label}</button>
              `;
            })}
          </div>
        ` : (this.config.floor_badge ? html`<span class="nav-floor-badge">${this.config.floor_badge}</span>` : '')}
        <div class="nav-items-well">
        ${items.map((item, idx) => {
      const entityId = item.entity;
      const isDisabled = item.disabled === true;
      const { stateValue, color, icon, animation } = this._resolveItemStyling(item, idx, true);

      // Active highlighting: exact normalized path match (plus root dashboard fallback for index-0 Home tab)
      const normPath = (p) => (p || '').split('?')[0].replace(/\/+$/, '') || '/';
      const curNorm = normPath(currentPath);
      const itemNorm = item.navigation_path ? normPath(item.navigation_path) : '';
      const isActive = !isDisabled && itemNorm
        ? (curNorm === itemNorm || (idx === 0 && (itemNorm === `${curNorm}/0` || itemNorm === `${curNorm}/home`)))
        : false;

      let itemStyle = '';
      let iconStyle = '';
      let labelStyle = '';
      const tintWholeTab = item.alert_tab === true;
      if (isActive && tintWholeTab && color) {
        itemStyle = `background: rgba(var(--rgb-primary-color, 56, 189, 248), 0.16) !important; border-color: ${color} !important;`;
        iconStyle = `color: ${color} !important;`;
        labelStyle = `color: var(--light-primary-color, #bae6fd) !important;`;
      } else if (isActive) {
        itemStyle = `background: rgba(var(--rgb-primary-color, 56, 189, 248), 0.16) !important; border-color: rgba(var(--rgb-primary-color, 56, 189, 248), 0.55) !important;`;
        iconStyle = `color: var(--primary-color, #38bdf8) !important;`;
        labelStyle = `color: var(--light-primary-color, #bae6fd) !important;`;
      } else if (!isDisabled && tintWholeTab && color) {
        itemStyle = `border-color: ${color} !important; background: color-mix(in srgb, ${color} 14%, transparent) !important;`;
        iconStyle = `color: ${color} !important;`;
        labelStyle = `color: ${color} !important;`;
      }

      // Counter value lookup (supports optional item.attribute reader and show_zero_counter)
      let counterValue = 0;
      let showCounter = false;

      if (!isDisabled && item.show_counter && entityId) {
        if (!item.attribute && (entityId.startsWith("todo.") || entityId.startsWith("calendar."))) {
          const val = this._filteredCounts[idx];
          counterValue = val !== undefined ? val : (stateValue !== null && !isNaN(parseFloat(stateValue)) ? parseFloat(stateValue) : 0);
          showCounter = item.show_zero_counter ? counterValue >= 0 : counterValue > 0;
        } else {
          const parsed = parseFloat(stateValue);
          const hasValidNum = stateValue !== null && stateValue !== undefined && !isNaN(parsed);
          counterValue = hasValidNum ? parsed : -1;
          showCounter = hasValidNum && (item.show_zero_counter ? counterValue >= 0 : counterValue > 0);
        }
      }

      const hasLabel = item.content !== undefined && item.content !== null && String(item.content).trim() !== '';
      const counterSuffix = item.counter_suffix || '';
      const tabAnim = tintWholeTab ? animation : '';
      const badgeAnim = !tintWholeTab ? animation : '';

      return html`
            <div class="nav-item ${isActive ? 'active' : ''} ${isDisabled ? 'disabled' : ''} ${tabAnim}"
                 role="button"
                 aria-disabled="${isDisabled ? 'true' : 'false'}"
                 style="${itemStyle}"
                 @click="${() => this._handleItemClick(item)}">
              <ha-icon .icon="${icon}" style="${iconStyle}"></ha-icon>
              ${hasLabel ? html`<span class="nav-label" style="${labelStyle}">${item.content}</span>` : ''}
              ${showCounter ? html`<span class="nav-counter ${badgeAnim}" style="${color ? `background-color: ${color}2e; color: ${color}; border: 1px solid ${color}88;` : ''}">${Math.round(counterValue)}${counterSuffix}</span>` : ''}
            </div>
          `;
    })}
        </div>
        ${actions.length > 0 ? html`
          <div class="nav-actions">
            ${actions.map((act, aIdx) => {
      const isDisabled = act.disabled === true;
      const { color, icon, animation, label } = this._resolveItemStyling(act, 1000 + aIdx, false);
      let displayLabel = label;
      const baseLabel = act.label ?? '';
      if (act.value_attribute && label === baseLabel && act.entity) {
        const rawVal = this.hass?.states?.[act.entity]?.attributes?.[act.value_attribute];
        if (rawVal !== undefined && rawVal !== null && rawVal !== '' && Number.isFinite(Number(rawVal))) {
          displayLabel = `${Math.round(Number(rawVal))}${act.value_suffix || ''}`;
        }
      }
      const pillStyle = !isDisabled && color ? `border-color: ${color}; color: ${color};` : '';
      const icoStyle = !isDisabled && color ? `color: ${color};` : '';
      const resolvedAction = act.popup
        ? (act.popup.action ? act.popup : { action: 'fire-dom-event', ...act.popup })
        : (act.tap_action || (act.entity ? { action: 'more-info', entity: act.entity } : null));
      return html`
              <button type="button"
                      class="nav-action-pill ${isDisabled ? 'disabled' : ''} ${animation}"
                      ?disabled="${isDisabled}"
                      style="${pillStyle}"
                      @pointerdown="${() => this._startActionHold(act, isDisabled)}"
                      @pointerup="${() => this._cancelActionHold()}"
                      @pointercancel="${() => this._cancelActionHold()}"
                      @pointerleave="${() => this._cancelActionHold()}"
                      @click="${() => this._handleActionClick(act, resolvedAction, isDisabled)}"
                      @contextmenu="${(e) => this._handleActionContextMenu(e, act, isDisabled)}">
                ${icon ? html`<ha-icon .icon="${icon}" style="${icoStyle}"></ha-icon>` : ''}
                ${displayLabel ? html`<span>${displayLabel}</span>` : ''}
              </button>
            `;
    })}
          </div>
        ` : ''}
      </div>
    `;
  }

  _navigate(path) {
    if (!path) return;
    this.dispatchEvent(new CustomEvent("hass-action", {
      detail: {
        config: {
          tap_action: {
            action: 'navigate',
            navigation_path: path
          }
        },
        action: 'tap'
      },
      bubbles: true,
      composed: true
    }));
  }

  setConfig(config) {
    this._watchedEntities = null;
    this._lastFetchedStates = {};
    this.config = {
      items: [],
      actions: [],
      ...config
    };
    // Pre-compile regex filters for each item to avoid recompilation on every update
    this._compiledItemFilters = (this.config.items || []).map(item => {
      const filters = [];
      if (item.filters) filters.push(...item.filters);
      if (item.filter) filters.push({ pattern: item.filter, case_sensitive: item.case_sensitive });
      return filters
        .filter(f => f && f.pattern)
        .map(f => {
          try {
            return new RegExp(f.pattern, f.case_sensitive === false ? 'i' : '');
          } catch (e) {
            return null;
          }
        })
        .filter(Boolean);
    });
  }
}

if (!customElements.get("navigation-bar-card")) {
  customElements.define("navigation-bar-card", NavigationBarCard);
}

window.customCards = window.customCards || [];
window.customCards.push({
  type: "navigation-bar-card",
  name: "Navigation Bar Card",
  description: "A custom horizontal navigation bar with dynamic counters, alerts, and priority thresholds.",
  preview: true,
});
