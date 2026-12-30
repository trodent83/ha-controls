import { HAControlBase, html } from "../ha-control-base.js?v=0.8.1";

const VERSION = new URL(import.meta.url).searchParams.get('v') || '1.2.6';

const RAIN_CONDITIONS = new Set(["rainy", "pouring", "lightning-rainy", "snowy-rainy", "hail"]);

// ---------------------------------------------------------------------------
// Module-level helper functions shared between WeatherGridCard and WeatherGridCardDialog
// Defined once here to avoid object literal recreation on every method call
// ---------------------------------------------------------------------------

const CONDITION_ICON_MAP = {
  "clear-night": "mdi:weather-night",
  "cloudy": "mdi:weather-cloudy",
  "fog": "mdi:weather-fog",
  "hail": "mdi:weather-hail",
  "lightning": "mdi:weather-lightning",
  "lightning-rainy": "mdi:weather-lightning-rainy",
  "partlycloudy": "mdi:weather-partly-cloudy",
  "pouring": "mdi:weather-pouring",
  "rainy": "mdi:weather-rainy",
  "snowy": "mdi:weather-snowy",
  "snowy-rainy": "mdi:weather-snowy-rainy",
  "sunny": "mdi:weather-sunny",
  "windy": "mdi:weather-windy",
  "windy-variant": "mdi:weather-windy-variant",
  "exceptional": "mdi:alert-circle-outline"
};

const CONDITION_COLOR_MAP = {
  "clear-night": "var(--state-weather-clear-night-color, #7986cb)",
  "cloudy": "var(--state-weather-cloudy-color, #90a4ae)",
  "fog": "var(--state-weather-fog-color, #b0bec5)",
  "hail": "var(--state-weather-hail-color, #80deea)",
  "lightning": "var(--state-weather-lightning-color, #fdd835)",
  "lightning-rainy": "var(--state-weather-lightning-rainy-color, #ffb300)",
  "partlycloudy": "var(--state-weather-partlycloudy-color, #b0bec5)",
  "pouring": "var(--state-weather-pouring-color, #0288d1)",
  "rainy": "var(--state-weather-rainy-color, #29b6f6)",
  "snowy": "var(--state-weather-snowy-color, #e0f7fa)",
  "snowy-rainy": "var(--state-weather-snowy-rainy-color, #80deea)",
  "sunny": "var(--state-weather-sunny-color, #ffb300)",
  "windy": "var(--state-weather-windy-color, #4db6ac)",
  "windy-variant": "var(--state-weather-windy-variant-color, #80cbc4)",
  "exceptional": "var(--state-weather-exceptional-color, #e57373)"
};

function getConditionIcon(cond) {
  return CONDITION_ICON_MAP[cond?.toLowerCase()] || "mdi:weather-sunny";
}

function getConditionColor(cond) {
  return CONDITION_COLOR_MAP[cond?.toLowerCase()] || "var(--primary-color, #ff9800)";
}

function getConditionLabel(cond) {
  if (!cond) return "";
  return cond.replace("-", " ").replace(/(^\w|\s\w)/g, m => m.toUpperCase());
}

function getYYYYMMDD(dt) {
  if (!dt) return "";
  if (typeof dt === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dt.trim())) {
    return dt.trim();
  }
  try {
    const d = new Date(dt);
    if (Number.isNaN(d.getTime())) return "";
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const dayVal = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${dayVal}`;
  } catch (e) {
    return "";
  }
}

/**
 * WeatherGridCard
 * Custom Home Assistant card that displays weather forecasts in a clean daily grid layout.
 * Supports summary navigation mode, warning banner alerts, maximum forecast days limits,
 * and detailed day popups with custom hourly forecasts and climate parameters.
 * 
 * @extends HAControlBase
 */
class WeatherGridCard extends HAControlBase {
  /**
   * Defines LitElement reactive properties.
   */
  static get properties() {
    return {
      ...super.properties,
      config: {},
      _forecast: { state: true },
      _hourlyForecast: { state: true },
      _fetching: { state: true },
      _selectedDay: { state: true },
      _nowTick: { state: true }
    };
  }

  /**
   * Returns Lovelace visual editor config element.
   */
  static async getConfigElement() {
    if (!customElements.get("weather-grid-card-editor")) {
      await import(`./weather-grid-card-editor.js?v=${VERSION}`);
    }
    return document.createElement("weather-grid-card-editor");
  }

  get translationPath() { return "/local/ha-controls/weather-grid-card/translations"; }
  get translationVersion() { return VERSION; }

  constructor() {
    super();
    this._forecast = null;
    this._hourlyForecast = null;
    this._fetching = false;
    this._selectedDay = null;
    this._useSubscription = true;
    this._subToken = 0;
    this._nowTick = Date.now();
    this._clockTimer = null;
    this._visListenerAttached = false;
    this._onVisibilityChange = () => {
      if (typeof document !== "undefined" && document.hidden) {
        this._clearClockTimer();
      } else {
        this._nowTick = Date.now();
        this._syncClockTimer();
      }
    };
  }

  /**
   * Handles configuration parameters assignment and validations.
   * 
   * @param {Object} config - Config parameters defined in YAML
   */
  setConfig(config) {
    if (!config.entity) {
      throw new Error("Missing 'entity' parameter.");
    }
    if (!config.entity.startsWith("weather.")) {
      throw new Error("Target entity must be a 'weather' domain entity.");
    }
    this.config = {
      max_days: 7,
      mode: 'grid', // 'grid', 'summary', or 'hero_rail'
      ...config
    };
    this._syncClockTimer();
  }

  _clearClockTimer() {
    if (this._clockTimer) {
      clearTimeout(this._clockTimer);
      this._clockTimer = null;
    }
  }

  _syncClockTimer() {
    this._clearClockTimer();
    if (typeof document !== 'undefined' && document.hidden) return;
    if (this.isConnected && this.config?.mode === 'hero_rail' && this.config?.show_clock !== false) {
      const scheduleNext = () => {
        const delay = 60000 - (Date.now() % 60000) + 50;
        this._clockTimer = setTimeout(() => {
          this._clockTimer = null;
          if (!this.isConnected || (typeof document !== 'undefined' && document.hidden)) return;
          this._nowTick = Date.now();
          scheduleNext();
        }, delay);
        if (typeof this._clockTimer?.unref === 'function') {
          this._clockTimer.unref();
        }
      };
      scheduleNext();
    }
  }

  /**
   * Lifecycle hook when card is added to DOM.
   */
  connectedCallback() {
    super.connectedCallback();
    if (!this._visListenerAttached && typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this._onVisibilityChange);
      this._visListenerAttached = true;
    }
    this._subscribeForecasts();
    this._syncClockTimer();
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this._clearClockTimer();
    if (this._visListenerAttached && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this._onVisibilityChange);
      this._visListenerAttached = false;
    }
    this._unsubscribeForecasts();
    this._closeDetails();
  }

  _unsubscribeForecasts() {
    this._subToken = (this._subToken || 0) + 1;
    if (this._dailySub) {
      this._dailySub.then(unsub => typeof unsub === 'function' && unsub()).catch(() => {});
      this._dailySub = null;
    }
    if (this._hourlySub) {
      this._hourlySub.then(unsub => typeof unsub === 'function' && unsub()).catch(() => {});
      this._hourlySub = null;
    }
  }

  async _subscribeForecasts() {
    this._unsubscribeForecasts();
    const token = this._subToken;
    if (!this.hass || !this.config?.entity || !this.isConnected) return;
    const entityId = this.config.entity;

    // Check entity attributes fallback immediately before waiting for WebSocket subscription updates
    const stateObj = this.hass.states[entityId];
    if (stateObj) {
      if (!this._forecast && stateObj.attributes?.forecast) {
        this._forecast = stateObj.attributes.forecast;
      }
      if (!this._hourlyForecast) {
        this._hourlyForecast = stateObj.attributes?.hourly_forecast || stateObj.attributes?.forecast_hourly || stateObj.attributes?.hourly || null;
      }
    }

    this._useSubscription = true;

    try {
      const dailySubPromise = this.hass.connection.subscribeMessage(
        (update) => {
          if (token !== this._subToken) return;
          if (update && update.forecast) {
            this._forecast = update.forecast;
            this.requestUpdate();
          }
        },
        {
          type: "weather/subscribe_forecast",
          entity_id: entityId,
          forecast_type: "daily"
        }
      );
      this._dailySub = dailySubPromise;
      const dailyUnsub = await dailySubPromise;
      if (token !== this._subToken || !this.isConnected) {
        if (typeof dailyUnsub === 'function') dailyUnsub();
        return;
      }
    } catch (e) {
      if (token !== this._subToken) return;
      console.warn("Could not subscribe to daily forecast. Falling back to service call.", e);
      this._dailySub = null;
      this._useSubscription = false;
      this._fetchForecasts();
      return;
    }

    try {
      const hourlySubPromise = this.hass.connection.subscribeMessage(
        (update) => {
          if (token !== this._subToken) return;
          if (update && update.forecast) {
            this._hourlyForecast = update.forecast;
            this.requestUpdate();
          }
        },
        {
          type: "weather/subscribe_forecast",
          entity_id: entityId,
          forecast_type: "hourly"
        }
      );
      this._hourlySub = hourlySubPromise;
      const hourlyUnsub = await hourlySubPromise;
      if (token !== this._subToken || !this.isConnected) {
        if (typeof hourlyUnsub === 'function') hourlyUnsub();
      }
    } catch (e) {
      if (token === this._subToken) {
        console.warn("Could not subscribe to hourly forecast.", e);
        this._hourlySub = null;
      }
    }
  }

  /**
   * Lifecycle hook to fetch forecast data when entities update.
   */
  updated(changedProperties) {
    super.updated(changedProperties);
    if (changedProperties.has("config")) {
      this._subscribeForecasts();
    } else if (changedProperties.has("hass")) {
      const oldHass = changedProperties.get("hass");
      const entityId = this.config?.entity;
      if (entityId) {
        const oldState = oldHass?.states[entityId];
        const newState = this.hass.states[entityId];
        if (!oldState || oldState.state !== newState?.state || oldState.last_updated !== newState?.last_updated || !this._forecast) {
          if (this._useSubscription === false) {
            this._fetchForecasts();
          } else if (!this._dailySub && !this._hourlySub) {
            this._subscribeForecasts();
          }
        }
      }

      // Update cached portal dialog hass if open
      if (this._dialog) {
        this._dialog.hass = this.hass;
      }
    }

    if (changedProperties.has("_hourlyForecast")) {
      if (this._dialog) {
        this._dialog.hourlyForecast = this._hourlyForecast;
      }
    }
  }

  /**
   * Retrieves weather forecasts (both daily and hourly) via service calls or attribute fallbacks.
   */
  async _fetchForecasts() {
    if (!this.hass || !this.config?.entity) return;
    const entityId = this.config.entity;
    
    // Step 1: Read legacy/attribute forecast as fallbacks
    const stateObj = this.hass.states[entityId];
    if (stateObj) {
      if (stateObj.attributes.forecast) {
        this._forecast = stateObj.attributes.forecast;
      }
      if (stateObj.attributes.hourly_forecast) {
        this._hourlyForecast = stateObj.attributes.hourly_forecast;
      } else if (stateObj.attributes.forecast_hourly) {
        this._hourlyForecast = stateObj.attributes.forecast_hourly;
      } else if (stateObj.attributes.hourly) {
        this._hourlyForecast = stateObj.attributes.hourly;
      }
    }

    // Step 2: Try fetching via new service call system using WebSocket
    try {
      const dailyResponse = await this.hass.callWS({
        type: "call_service",
        domain: "weather",
        service: "get_forecasts",
        service_data: {
          entity_id: entityId,
          type: "daily"
        },
        return_response: true
      });
      if (dailyResponse) {
        if (dailyResponse.response && dailyResponse.response[entityId]) {
          this._forecast = dailyResponse.response[entityId].forecast;
        } else if (dailyResponse[entityId]) {
          this._forecast = dailyResponse[entityId].forecast;
        } else if (dailyResponse.response && dailyResponse.response.forecast) {
          this._forecast = dailyResponse.response.forecast;
        } else if (dailyResponse.forecast) {
          this._forecast = dailyResponse.forecast;
        }
      }
    } catch (e) {
      console.warn("Could not fetch daily weather forecast via service call.", e);
    }

    try {
      const hourlyResponse = await this.hass.callWS({
        type: "call_service",
        domain: "weather",
        service: "get_forecasts",
        service_data: {
          entity_id: entityId,
          type: "hourly"
        },
        return_response: true
      });
      if (hourlyResponse) {
        if (hourlyResponse.response && hourlyResponse.response[entityId]) {
          this._hourlyForecast = hourlyResponse.response[entityId].forecast;
        } else if (hourlyResponse[entityId]) {
          this._hourlyForecast = hourlyResponse[entityId].forecast;
        } else if (hourlyResponse.response && hourlyResponse.response.forecast) {
          this._hourlyForecast = hourlyResponse.response.forecast;
        } else if (hourlyResponse.forecast) {
          this._hourlyForecast = hourlyResponse.forecast;
        }
      }
    } catch (e) {
      console.warn("Could not fetch hourly weather forecast via service call.", e);
    }
  }


  _getWarning() {
    if (!this.config?.warning_entity || !this.hass) return null;
    const warningObj = this.hass.states[this.config.warning_entity];
    if (!warningObj) return null;
    const state = warningObj.state;
    if (state && !['off', 'none', 'unknown', 'unavailable', 'no_warning', 'no warning', '0'].includes(state.toLowerCase())) {
      const warningName = this._getEntityName(warningObj);
      return warningName ? `${warningName}: ${state}` : state;
    }
    return null;
  }

  /**
   * Renders the custom card layout.
   */
  render() {
    if (!this.hass || !this.config) return html``;

    const stateObj = this.hass.states[this.config.entity];
    if (!stateObj) {
      return this.renderError(`Weather entity not found: ${this.config.entity}`);
    }

    const mode = this.config.mode || 'grid';

    if (mode === 'hero_rail') {
      return this._renderHeroRail(stateObj);
    }
    if (mode === 'summary') {
      return this._renderSummary(stateObj);
    }
    return this._renderGrid(stateObj);
  }

  /**
   * Renders Studio Slate glowing Clock Hero + Weather -1h ... NOW ... +12h mini timeline rail.
   */
  _renderHeroRail(stateObj) {
    const isFlat = this.config.flat === true;
    const showClock = this.config.show_clock !== false;
    const now = new Date(this._nowTick || Date.now());
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const lang = this.hass?.locale?.language || this.hass?.language || 'en';
    const dateStr = now.toLocaleDateString(lang, { weekday: 'short', day: 'numeric', month: 'short' });
    const floorSuffix = this.config.floor_label ? ` · ${this.config.floor_label}` : '';
    const cond = String(stateObj.state || '').toLowerCase();
    const isRaining = RAIN_CONDITIONS.has(cond);
    const curTemp = stateObj.attributes?.temperature;
    const curTempText = (curTemp !== undefined && curTemp !== null && Number.isFinite(Number(curTemp)))
      ? `${Math.round(Number(curTemp))}°`
      : '—';
    const curIcon = getConditionIcon(cond);

    const hourly = Array.isArray(this._hourlyForecast) ? this._hourlyForecast : [];
    const nowMs = now.getTime();
    const pips = [];
    const slots = [
      { targetHrs: 2, left: 28 },
      { targetHrs: 5, left: 48 },
      { targetHrs: 8, left: 68 },
      { targetHrs: 11, left: 88 }
    ];
    if (hourly.length > 0) {
      for (const slot of slots) {
        const targetMs = nowMs + slot.targetHrs * 3600000;
        let best = null;
        let bestDiff = Infinity;
        for (const h of hourly) {
          const t = new Date(h.datetime).getTime();
          if (Number.isNaN(t)) continue;
          const diff = Math.abs(t - targetMs);
          if (diff < bestDiff) { bestDiff = diff; best = h; }
        }
        if (best) {
          const bd = new Date(best.datetime);
          const bCond = String(best.condition || '').toLowerCase();
          const bRain = RAIN_CONDITIONS.has(bCond);
          const bTemp = best.temperature !== undefined && best.temperature !== null ? `${Math.round(Number(best.temperature))}°` : '—';
          pips.push({
            left: slot.left,
            hour: String(bd.getHours()).padStart(2, '0'),
            icon: getConditionIcon(bCond),
            temp: bTemp,
            cls: bRain ? 'sky' : (bCond === 'sunny' ? 'amber' : '')
          });
        }
      }
    } else if (Array.isArray(this._forecast) && this._forecast.length > 0) {
      this._forecast.slice(0, 4).forEach((d, idx) => {
        const dd = new Date(d.datetime);
        const dCond = String(d.condition || '').toLowerCase();
        const dRain = RAIN_CONDITIONS.has(dCond);
        pips.push({
          left: slots[idx]?.left ?? (28 + idx * 20),
          hour: dd.toLocaleDateString(lang, { weekday: 'short' }).slice(0, 2),
          icon: getConditionIcon(dCond),
          temp: d.temperature !== undefined ? `${Math.round(Number(d.temperature))}°` : '—',
          cls: dRain ? 'sky' : (dCond === 'sunny' ? 'amber' : '')
        });
      });
    }

    const openToday = () => {
      const target = this._forecast?.[0] || {
        datetime: now.toISOString(),
        condition: stateObj.state,
        temperature: curTemp
      };
      this._openDetails(target);
    };

    return html`
      ${this.renderStyle('weather-grid-card.css')}
      <ha-card class="hero-rail-card ${isFlat ? 'is-flat' : ''}">
        ${showClock ? html`
          <div class="clock-hero">
            <div class="clock-time">${hh}<span class="clock-colon">:</span>${mm}</div>
            <div class="clock-date"><ha-icon icon="mdi:calendar-today"></ha-icon>${dateStr}${floorSuffix}</div>
          </div>
        ` : ''}
        <div class="hero-weather-wrap" @click="${openToday}" title="Tap for forecast details">
          <div class="hero-weather-head">
            <div class="hero-weather-now">
              <span class="hero-medallion ${isRaining ? 'm-sky' : 'm-amber'}">
                <ha-icon icon="${curIcon}"></ha-icon>
              </span>
              <span class="hero-temp">${curTempText}</span>
            </div>
            <span class="hero-pill ${isRaining ? 'danger' : 'sky'}">
              <ha-icon icon="${isRaining ? 'mdi:weather-pouring' : 'mdi:clock-outline'}"></ha-icon>
              ${isRaining ? 'Rain Guard Active' : 'Weather -1h … +12h'}
            </span>
          </div>
          <div class="rail-wrap">
            <div class="rail-past"></div>
            <div class="rail-tick" style="left:45%;"></div>
            <div class="rail-tick" style="left:75%;"></div>
            <div class="rail-now"></div>
            <span class="rail-lbl" style="left:6px;">-1h</span>
            <span class="rail-lbl now" style="left:14%;">NOW</span>
            <span class="rail-lbl" style="left:45%;transform:translateX(-50%);">+4h</span>
            <span class="rail-lbl" style="left:75%;transform:translateX(-50%);">+8h</span>
            <span class="rail-lbl" style="right:6px;">+12h</span>
            ${pips.map(p => html`
              <span class="rail-pip ${p.cls}" style="left:${p.left}%;">
                <ha-icon icon="${p.icon}"></ha-icon>
                <span>${p.hour}·${p.temp}</span>
              </span>
            `)}
          </div>
        </div>
      </ha-card>
    `;
  }

  /**
   * Renders summary/compact forecast block matching multi-state-card layout.
   * Renders the next 5 days.
   */
  _renderSummary(stateObj) {
    const maxDays = parseInt(this.config?.max_days, 10) || 5;
    const forecastDays = this._forecast ? this._forecast.slice(0, maxDays) : [];
    const locale = this.hass.locale || { language: 'en' };

    return html`
      ${this.renderStyle('weather-grid-card.css')}
      <ha-card class="summary-card">
        <div class="content-container layout-row">
          ${forecastDays.length === 0 ? html`
            <div class="empty-text">Loading forecast...</div>
          ` : forecastDays.map((day) => {
            const date = new Date(day.datetime);
            const dayName = date.toLocaleDateString(locale.language, { weekday: 'short' });
            const icon = getConditionIcon(day.condition);
            const iconColor = getConditionColor(day.condition);
            const rainProb = day.precipitation_probability ?? day.cloud_coverage;
            
            return html`
              <div class="multi-state-entity" @click="${() => this._openDetails(day)}">
                <div class="btn">
                  <ha-icon .icon="${icon}" style="color: ${iconColor};"></ha-icon>
                  <div class="info-container">
                    <span class="label">${dayName}</span>
                    <div class="value-container">
                      <span class="value-text">${day.temperature}°</span>
                      ${day.templow !== undefined ? html`<span class="value-low">/ ${day.templow}°</span>` : ''}
                    </div>
                    ${rainProb !== undefined && rainProb !== null && rainProb > 0 ? html`<span class="rain-text">${rainProb}%</span>` : ''}
                  </div>
                </div>
              </div>
            `;
          })}
        </div>
      </ha-card>
    `;
  }

  /**
   * Renders full forecast grid view block.
   */
  _renderGrid(stateObj) {
    const warning = this._getWarning();
    const maxDays = parseInt(this.config.max_days, 10) || 7;
    const forecastDays = this._forecast ? this._forecast.slice(0, maxDays) : [];
    const locale = this.hass.locale || { language: 'en' };

    return html`
      ${this.renderStyle('weather-grid-card.css')}
      <ha-card class="grid-card">
        <!-- Header Info -->
        <div class="header-container">
          <div class="title-area">
            <ha-icon class="title-icon" icon="mdi:weather-partly-cloudy"></ha-icon>
            <span>${this.config.name || this._getEntityName(stateObj, "Weather Forecast")}</span>
          </div>
        </div>

        <div class="grid-wrapper">
          <!-- Optional Warning Banner -->
          ${warning ? html`
            <div class="warning-banner">
              <ha-icon icon="mdi:alert-decagram" class="warning-icon"></ha-icon>
              <span class="warning-text">${warning}</span>
            </div>
          ` : ''}

          <!-- Daily Forecast Grid -->
          <div class="forecast-grid">
            ${forecastDays.length === 0 ? html`
              <div class="empty-text">No forecast data available.</div>
            ` : forecastDays.map((day) => {
              const date = new Date(day.datetime);
              const dayName = date.toLocaleDateString(locale.language, { weekday: 'long' });
              const dateStr = date.toLocaleDateString(locale.language, { month: 'short', day: 'numeric' });
              const icon = getConditionIcon(day.condition);
              const iconColor = getConditionColor(day.condition);

              return html`
                <div class="grid-cell" @click="${() => this._openDetails(day)}">
                  <div class="cell-day">${dayName}</div>
                  <div class="cell-date">${dateStr}</div>
                  <ha-icon .icon="${icon}" class="cell-icon" style="color: ${iconColor};"></ha-icon>
                  <div class="cell-label">${getConditionLabel(day.condition)}</div>
                  <div class="cell-temps">
                    <span class="temp-high">${day.temperature}°</span>
                    ${day.templow !== undefined ? html`<span class="temp-low">${day.templow}°</span>` : ''}
                  </div>
                </div>
              `;
            })}
          </div>
        </div>
      </ha-card>
    `;
  }

  /**
   * Sets selection to open detailed overlay.
   */
  _openDetails(day) {
    this._selectedDay = day;
    
    // Clean up any existing dialog first
    this._closeDetails();
    
    const locale = this.hass.locale || { language: 'en' };
    const dialog = document.createElement("weather-grid-card-dialog");
    dialog.id = "weather-grid-card-dialog-instance";
    dialog.hass = this.hass;
    dialog.day = day;
    dialog.hourlyForecast = this._hourlyForecast;
    dialog.locale = locale;
    dialog.entityId = this.config.entity;
    
    dialog.addEventListener("close-dialog", () => {
      this._closeDetails();
    });
    
    // Cache the reference so updated() doesn't need getElementById
    this._dialog = dialog;
    document.body.appendChild(dialog);
  }

  /**
   * Clears selection to hide detailed overlay.
   */
  _closeDetails() {
    this._selectedDay = null;
    if (this._dialog) {
      this._dialog.remove();
      this._dialog = null;
    } else {
      // Fallback cleanup for stale dialogs
      const existing = (typeof document !== "undefined" && typeof document.getElementById === "function")
        ? document.getElementById("weather-grid-card-dialog-instance")
        : null;
      if (existing) existing.remove();
    }
  }
}

/**
 * WeatherGridCardDialog
 * Dialog custom element to display detailed weather forecasts at 1:1 scale appended directly to document.body,
 * avoiding container scaling and clipping constraints.
 */
class WeatherGridCardDialog extends HAControlBase {
  static get properties() {
    return {
      ...super.properties,
      day: { type: Object },
      hourlyForecast: { type: Array },
      locale: { type: Object },
      entityId: { type: String }
    };
  }

  get translationPath() { return "/local/ha-controls/weather-grid-card/translations"; }
  get translationVersion() { return VERSION; }

  _close() {
    this.dispatchEvent(new CustomEvent("close-dialog", { bubbles: true, composed: true }));
  }

  render() {
    if (!this.hass || !this.day || !this.entityId) return html``;
    const stateObj = this.hass.states[this.entityId];
    if (!stateObj) return html``;

    const day = this.day;
    const date = new Date(day.datetime);
    const dayTitle = date.toLocaleDateString(this.locale?.language || 'en', { weekday: 'long', month: 'long', day: 'numeric' });
    const condIcon = getConditionIcon(day.condition);
    const condColor = getConditionColor(day.condition);
    const condLabel = getConditionLabel(day.condition);

    const tempUnit = stateObj.attributes.temperature_unit || "°C";
    const windSpeedUnit = stateObj.attributes.wind_speed_unit || "km/h";
    const precipUnit = stateObj.attributes.precipitation_unit || "mm";
    const pressureUnit = stateObj.attributes.pressure_unit || "hPa";

    // Parameter value resolution with fallback keys and sensor entity fallbacks
    const precipVal = day.precipitation ?? stateObj.attributes.precipitation;
    const rainChance = day.precipitation_probability ?? day.cloud_coverage ?? stateObj.attributes.precipitation_probability;
    const humidityVal = day.humidity ?? stateObj.attributes.humidity;
    const windSpeedVal = day.wind_speed ?? stateObj.attributes.wind_speed;
    const pressureVal = day.pressure ?? stateObj.attributes.pressure;

    let uvVal = day.uv_index ?? day.uv ?? stateObj.attributes.uv_index ?? stateObj.attributes.uv ?? stateObj.attributes.uv_index_max;
    if ((uvVal === undefined || uvVal === null) && this.hass.states) {
      const uvSensor = this.hass.states["sensor.uv_index"] || this.hass.states["sensor.current_uv_index"] || this.hass.states["sensor.uv"];
      if (uvSensor && !isNaN(parseFloat(uvSensor.state))) {
        uvVal = uvSensor.state;
      }
    }

    const targetDateStr = getYYYYMMDD(day.datetime);
    const dayHours = this.hourlyForecast ? this.hourlyForecast.filter(hour => {
      return getYYYYMMDD(hour.datetime) === targetDateStr;
    }) : [];

    return html`
      ${this.renderStyle('weather-grid-card.css')}
      <div class="dialog-overlay" @click="${this._close}">
        <div class="dialog-card" @click="${(e) => e.stopPropagation()}">
          <div class="dialog-header">
            <div class="dialog-header-text">
              <h2 class="dialog-title">${dayTitle}</h2>
              <span class="dialog-subtitle">${condLabel}</span>
            </div>
            <div class="dialog-close-button" @click="${this._close}">
              <ha-icon icon="mdi:close"></ha-icon>
            </div>
          </div>

          <div class="dialog-body">
            <div class="details-top">
              <ha-icon .icon="${condIcon}" class="details-big-icon" style="color: ${condColor};"></ha-icon>
              <div class="details-main-temps">
                <span class="details-high">${day.temperature}${tempUnit}</span>
                ${day.templow !== undefined ? html`<span class="details-low">/ ${day.templow}${tempUnit}</span>` : ''}
              </div>
            </div>

            <div class="parameters-grid">
              ${precipVal !== undefined && precipVal !== null ? html`
                <div class="param-item">
                  <ha-icon icon="mdi:weather-rainy" class="param-icon param-rain"></ha-icon>
                  <div class="param-meta">
                    <span class="param-value">${precipVal} ${precipUnit}</span>
                    <span class="param-label">Precipitation</span>
                  </div>
                </div>
              ` : ''}
              
              ${rainChance !== undefined && rainChance !== null ? html`
                <div class="param-item">
                  <ha-icon icon="mdi:water-percent" class="param-icon param-probability"></ha-icon>
                  <div class="param-meta">
                    <span class="param-value">${rainChance}%</span>
                    <span class="param-label">Rain Chance</span>
                  </div>
                </div>
              ` : ''}

              ${humidityVal !== undefined && humidityVal !== null ? html`
                <div class="param-item">
                  <ha-icon icon="mdi:water" class="param-icon param-humidity"></ha-icon>
                  <div class="param-meta">
                    <span class="param-value">${humidityVal}%</span>
                    <span class="param-label">Humidity</span>
                  </div>
                </div>
              ` : ''}

              ${windSpeedVal !== undefined && windSpeedVal !== null ? html`
                <div class="param-item">
                  <ha-icon icon="mdi:weather-windy" class="param-icon param-wind"></ha-icon>
                  <div class="param-meta">
                    <span class="param-value">${windSpeedVal} ${windSpeedUnit}</span>
                    <span class="param-label">Wind Speed</span>
                  </div>
                </div>
              ` : ''}

              ${pressureVal !== undefined && pressureVal !== null ? html`
                <div class="param-item">
                  <ha-icon icon="mdi:gauge" class="param-icon param-pressure"></ha-icon>
                  <div class="param-meta">
                    <span class="param-value">${pressureVal} ${pressureUnit}</span>
                    <span class="param-label">Pressure</span>
                  </div>
                </div>
              ` : ''}

              ${uvVal !== undefined && uvVal !== null ? html`
                <div class="param-item">
                  <ha-icon icon="mdi:white-balance-sunny" class="param-icon param-uv"></ha-icon>
                  <div class="param-meta">
                    <span class="param-value">${uvVal}</span>
                    <span class="param-label">UV Index</span>
                  </div>
                </div>
              ` : ''}
            </div>

            ${dayHours.length > 0 ? html`
              <div class="hourly-header">Hourly Forecast</div>
              <div class="hourly-timeline">
                ${dayHours.map((hour) => {
                  const hourTimeObj = new Date(hour.datetime);
                  const timeLabel = hourTimeObj.toLocaleTimeString(this.locale?.language || 'en', { hour: '2-digit', minute: '2-digit' });
                  const hourIcon = getConditionIcon(hour.condition);
                  
                  return html`
                    <div class="hourly-slot">
                      <span class="slot-time">${timeLabel}</span>
                      <ha-icon .icon="${hourIcon}" class="slot-icon" style="color: ${getConditionColor(hour.condition)};"></ha-icon>
                      <span class="slot-temp">${hour.temperature}${tempUnit}</span>
                      ${hour.precipitation_probability ? html`<span class="slot-rain">${hour.precipitation_probability}%</span>` : ''}
                    </div>
                  `;
                })}
              </div>
            ` : ''}
          </div>
        </div>
      </div>
    `;
  }
}

if (!customElements.get("weather-grid-card-dialog")) {
  customElements.define("weather-grid-card-dialog", WeatherGridCardDialog);
}
if (!customElements.get("weather-grid-card")) {
  customElements.define("weather-grid-card", WeatherGridCard);
}
