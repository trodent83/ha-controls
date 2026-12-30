import { HAControlThresholdBase, html } from "../ha-control-threshold-base.js?v=0.8.1";

/**
 * Cache-busting version parameter for dynamic asset loading, parsed from module import query string.
 * @type {string}
 */
const VERSION = new URL(import.meta.url).searchParams.get('v') || '1.1.7';

/**
 * RadiatorControlCard
 * A reusable Lovelace custom dashboard card designed to monitor and control radiators.
 * Combines climate target temp controllers, current temp sensor thresholds, mode selections,
 * and timer countdown visual trackers.
 * 
 * @extends HAControlThresholdBase
 */
class RadiatorControlCard extends HAControlThresholdBase {
  /**
   * Defines reactive properties tracked by LitElement.
   * Inherits properties from HAControlThresholdBase and tracks config.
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

  _getWatchedEntities(config) {
    const cfg = config !== undefined ? config : this.config;
    if (this._isWatchedCacheValid(cfg)) return this._watchedEntities;
    const entities = new Set();
    if (cfg?.climate_entity) entities.add(cfg.climate_entity);
    if (cfg?.sensor_entity) entities.add(cfg.sensor_entity);
    if (cfg?.select_entity) entities.add(cfg.select_entity);
    if (cfg?.timer_entity) entities.add(cfg.timer_entity);
    if (cfg?.door_sensor_entity) entities.add(cfg.door_sensor_entity);
    if (cfg?.heat_level_entity) entities.add(cfg.heat_level_entity);
    if (cfg?.child_lock_entity) entities.add(cfg.child_lock_entity);
    if (cfg?.power_entity) entities.add(cfg.power_entity);
    if (cfg?.tank_full_entity) entities.add(cfg.tank_full_entity);
    entities.add(cfg?.dehumidifier_entity || 'switch.dehumidifier_power_control');
    entities.add(cfg?.dehumidifier_run_time_entity || 'input_number.dehumidifier_run_time');
    entities.add(cfg?.dehumidifier_threshold_entity || 'input_number.dehumidifier_cleaning_threshold');

    const isWashroomSensor = cfg?.sensor_entity === 'sensor.sonoff_snzb_02d_temperature';
    if (isWashroomSensor) {
      [
        'input_number.washroom_temp_alert_low',
        'input_number.washroom_temp_warn_low',
        'input_number.washroom_temp_warn_high',
        'input_number.washroom_temp_alert_high'
      ].forEach(e => entities.add(e));
    }
    if (isWashroomSensor || (cfg?.compact === true && cfg?.select_entity === 'input_select.washroom_control')) {
      entities.add('input_number.washroom_auto_dehum_on_hum');
      entities.add('input_number.washroom_auto_dehum_off_hum');
    }

    const scanned = super._getWatchedEntities(cfg);
    if (Array.isArray(scanned)) {
      scanned.forEach(e => entities.add(e));
    }
    return this._cacheWatchedEntities(cfg, Array.from(entities));
  }

  /**
   * Creates and returns the configuration editor element for this card.
   * Home Assistant Lovelace visual editor links to this method.
   * 
   * @static
   * @returns {HTMLElement} The radiator-control-card-editor configuration element
   */
  static async getConfigElement() {
    if (!customElements.get("radiator-control-card-editor")) {
      await import(`./radiator-control-card-editor.js?v=${VERSION}`);
    }
    return document.createElement("radiator-control-card-editor");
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
      name: "Radiator",
      climate_entity: "climate.radiator",
      sensor_entity: "sensor.temperature",
      select_entity: "input_select.radiator_mode",
      timer_entity: "timer.radiator_timer",
      temperature_thresholds: [
        { value: 22.5, color: "red" },
        { value: 18.0, color: "green" },
        { value: 0.0, color: "yellow" }
      ]
    };
  }

  /**
   * Detects state changes to start/stop dynamic active timer tracking intervals.
   * 
   * @param {Map<string, any>} changedProps - Changed properties map
   */
  updated(changedProps) {
    super.updated(changedProps);
    if (!this.hass || !this.config?.timer_entity) return;

    if (changedProps.has("hass")) {
      const stateObj = this.hass.states[this.config.timer_entity];
      if (stateObj && stateObj.state === "active") {
        this._startTimer();
      } else {
        this._stopTimer();
      }
    }
  }

  /**
   * Establishes a periodic interval loop to force dynamic renders every second for ticking active timers.
   * 
   * @private
   */
  _startTimer() {
    if (!this._visibilityHandler && typeof document !== "undefined") {
      this._visibilityHandler = () => {
        if (document.hidden) {
          this._clearTickInterval();
        } else if (this.hass && this.config?.timer_entity && this.hass.states[this.config.timer_entity]?.state === "active") {
          this._startTimer();
          this.requestUpdate();
        }
      };
      document.addEventListener("visibilitychange", this._visibilityHandler);
    }
    if (typeof document !== "undefined" && document.hidden) return;
    if (this._interval) return;
    this._lastTimerFormatted = null;
    this._interval = setInterval(() => {
      if (!this.hass || !this.config?.timer_entity || (typeof document !== "undefined" && document.hidden)) return;
      const timerState = this.hass.states[this.config.timer_entity];
      const formatted = this._formatTimer(timerState);
      if (formatted !== this._lastTimerFormatted) {
        this._lastTimerFormatted = formatted;
        this.requestUpdate();
      }
    }, 1000);
  }

  _clearTickInterval() {
    if (this._interval) {
      clearInterval(this._interval);
      this._interval = null;
    }
  }

  /**
   * Destroys ticking rendering interval timers when paused or inactive.
   * 
   * @private
   */
  _stopTimer() {
    this._clearTickInterval();
    if (this._visibilityHandler && typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", this._visibilityHandler);
      this._visibilityHandler = null;
    }
  }

  /**
   * LitElement lifecycle cleanups to avoid detached rendering memory leaks.
   */
  disconnectedCallback() {
    super.disconnectedCallback();
    this._stopTimer();
    if (this._holdTimer) {
      clearTimeout(this._holdTimer);
      this._holdTimer = null;
    }
  }

  /**
   * Increases or decreases the target temperature of the climate entity.
   * 
   * @param {number} amount - The degrees delta (e.g. +0.5 or -0.5)
   * @private
   */
  _adjustTemperature(amount) {
    if (!this.hass || !this.config?.climate_entity) return;
    const climateState = this.hass.states[this.config.climate_entity];
    if (!climateState) return;

    if (climateState.state === "unavailable" || climateState.state === "unknown") return;

    const step = parseFloat(climateState.attributes.target_temp_step) || 0.5;
    const direction = amount > 0 ? 1 : -1;
    const adjustAmount = direction * step;

    const currentTarget = parseFloat(climateState.attributes.temperature) || 21.0;
    const parsedMinTemp = parseFloat(climateState.attributes.min_temp);
    const minTemp = Number.isFinite(parsedMinTemp) ? parsedMinTemp : 5.0;
    const parsedMaxTemp = parseFloat(climateState.attributes.max_temp);
    const maxTemp = Number.isFinite(parsedMaxTemp) ? parsedMaxTemp : 35.0;

    let newTemp = currentTarget + adjustAmount;
    newTemp = Math.max(minTemp, Math.min(maxTemp, newTemp));

    // Round to nearest step
    newTemp = Math.round(newTemp / step) * step;

    const serviceData = {
      entity_id: this.config.climate_entity,
      temperature: newTemp
    };

    // If the climate device is currently off, turn it on by setting hvac_mode to 'heat'
    if (climateState.state === "off") {
      const hvacModes = climateState.attributes.hvac_modes || [];
      if (hvacModes.includes("heat")) {
        serviceData.hvac_mode = "heat";
      } else {
        const fallbackMode = hvacModes.find(m => m !== "off");
        if (fallbackMode) {
          serviceData.hvac_mode = fallbackMode;
        }
      }
    }

    this.hass.callService("climate", "set_temperature", serviceData);
  }

  /**
   * Triggers select_option service to update the input_select state.
   * 
   * @param {string} option - Option name
   * @private
   */
  _selectOption(option) {
    if (!this.hass || !this.config?.select_entity) return;
    const domain = this.config.select_entity.startsWith("select.") ? "select" : "input_select";
    this.hass.callService(domain, "select_option", {
      entity_id: this.config.select_entity,
      option: option
    });
  }

  _handleHeaderTap(ev) {
    if (ev && typeof ev.stopPropagation === "function") ev.stopPropagation();
    const cfg = this.config?.header_tap_action;
    if (cfg) {
      if (cfg.action === "none") return;
      if (cfg.action === "fire-dom-event") {
        this.dispatchEvent(new CustomEvent("ll-custom", { detail: cfg, bubbles: true, composed: true }));
      } else {
        this.dispatchEvent(new CustomEvent("hass-action", {
          detail: { config: { entity: this.config.climate_entity, tap_action: cfg }, action: "tap" },
          bubbles: true,
          composed: true
        }));
      }
      return;
    }
    this._handleAction({ action: "more-info" });
  }

  _selectHeatLevel(option) {
    if (!this.hass || !this.config?.heat_level_entity) return;
    const domain = this.config.heat_level_entity.startsWith("input_select.") ? "input_select" : "select";
    this.hass.callService(domain, "select_option", {
      entity_id: this.config.heat_level_entity,
      option
    });
  }

  _toggleChildLock() {
    if (!this.hass || !this.config?.child_lock_entity) return;
    const rawDomain = this.config.child_lock_entity.split(".")[0];
    const domain = ["switch", "input_boolean", "lock"].includes(rawDomain) ? rawDomain : "switch";
    const service = domain === "lock"
      ? (this.hass.states[this.config.child_lock_entity]?.state === "locked" ? "unlock" : "lock")
      : "toggle";
    this.hass.callService(domain, service, {
      entity_id: this.config.child_lock_entity
    });
  }

  _markTankEmptied() {
    if (!this.hass || !this.config) return;
    if (this.config.tank_emptied_action) {
      if (typeof this.config.tank_emptied_action === "string") {
        const [domain, service] = this.config.tank_emptied_action.split(".");
        if (domain && service) this.hass.callService(domain, service, {});
      } else {
        this._handleAction(this.config.tank_emptied_action);
      }
      return;
    }
    if (this.hass.states?.["script.dehumidifier_mark_emptied"] || this.hass.services?.script?.dehumidifier_mark_emptied) {
      this.hass.callService("script", "dehumidifier_mark_emptied", {});
      return;
    }
    if (this.config.tank_full_entity && this.config.tank_full_entity.startsWith("input_boolean.")) {
      this.hass.callService("input_boolean", "turn_off", { entity_id: this.config.tank_full_entity });
    }
    const rtEnt = this.config.dehumidifier_run_time_entity || "input_number.dehumidifier_run_time";
    if (this.hass.states?.[rtEnt]) {
      this.hass.callService("input_number", "set_value", { entity_id: rtEnt, value: 0 });
    }
  }

  /**
   * Evaluates active actions configured on holds.
   * 
   * @param {string} option - Option name
   * @private
   */
  _handleHold(option) {
    if (!this.hass || !this.config) return;
    // Check if a hold action is configured for timers
    const timerStateObj = this.config.timer_entity ? this.hass.states[this.config.timer_entity] : null;
    if (timerStateObj && (option === 'Heating' || option === 'Dehumidify')) {
      if (this.config.timer_hold_action) {
        this._handleAction(this.config.timer_hold_action);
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

    if (action === 'call-service' || action === 'perform-action') {
      const { service, data, target, perform_action } = actionConfig;
      const svc = service || perform_action;
      const [domain, serviceName] = svc.split('.');
      this.hass.callService(domain, serviceName, data, target);
    } else if (action === 'navigate') {
      window.history.pushState(null, '', actionConfig.navigation_path);
      window.dispatchEvent(new Event('location-changed', { bubbles: true, composed: true }));
    } else if (action === 'url') {
      window.open(actionConfig.url_path);
    } else if (action === 'more-info') {
      const entityId = this.config.climate_entity;
      const event = new CustomEvent("hass-more-info", {
        bubbles: true,
        composed: true,
        detail: { entityId }
      });
      this.dispatchEvent(event);
    }
  }

  /**
   * Formats the remaining time of the timer entity.
   * 
   * @param {Object} timerState - State object of the timer entity
   * @private
   * @returns {string} Formatted duration string (hh:mm:ss)
   */
  _formatTimer(timerState) {
    if (!timerState) return "";
    if (timerState.state === "active" && timerState.attributes.finishes_at) {
      const left = Math.max(0, new Date(timerState.attributes.finishes_at) - Date.now());
      return new Date(left).toISOString().slice(11, 19);
    }
    return timerState.attributes.duration || "00:00:00";
  }

  /**
   * Renders the custom card's HTML template.
   * Generates header blocks, target temperature dials, mode rows, and timer status alerts.
   * 
   * @protected
   * @returns {import('lit-html').TemplateResult} The rendered template output
   */
  render() {
    if (!this.hass || !this.config) return html``;

    const climateEntity = this.config.climate_entity;
    const climateState = climateEntity ? this.hass.states[climateEntity] : null;

    if (!climateState) {
      return this.renderError(this._localize('invalid_climate', { entity: climateEntity || 'None' }));
    }

    const sensorEntity = this.config.sensor_entity;
    const sensorState = sensorEntity ? this.hass.states[sensorEntity] : null;

    const selectEntity = this.config.select_entity;
    const selectState = selectEntity ? this.hass.states[selectEntity] : null;

    const timerEntity = this.config.timer_entity;
    const timerState = timerEntity ? this.hass.states[timerEntity] : null;

    // Check heating active state
    const isHeating = climateState.state === "heating" ||
      climateState.state === "heat" ||
      climateState.attributes.hvac_action === "heating";

    const isUnavailable = climateState.state === "unavailable" || climateState.state === "unknown";

    // Target Temperature Details
    const targetTemp = parseFloat(climateState.attributes.temperature);
    const formattedTarget = isUnavailable ? "--" : (isNaN(targetTemp) ? "21.0" : targetTemp.toFixed(1));

    // Current Room Temperature Threshold Styling
    let currentTempText = "--";
    let badgeColor = "var(--secondary-text-color)";

    const resolveTempColor = (tempVal) => {
      if (this.config.sensor_entity === 'sensor.sonoff_snzb_02d_temperature') {
        const aLow = parseFloat(this.hass.states['input_number.washroom_temp_alert_low']?.state);
        const wLow = parseFloat(this.hass.states['input_number.washroom_temp_warn_low']?.state);
        const wHigh = parseFloat(this.hass.states['input_number.washroom_temp_warn_high']?.state);
        const aHigh = parseFloat(this.hass.states['input_number.washroom_temp_alert_high']?.state);
        if (Number.isFinite(aLow) && Number.isFinite(wLow) && Number.isFinite(wHigh) && Number.isFinite(aHigh)) {
          if (tempVal < aLow || tempVal > aHigh) return "#ef4444";
          if (tempVal < wLow || tempVal > wHigh) return "#f59e0b";
          return "#10b981";
        }
      }
      return this._getMatchedProperty(tempVal, this.config.temperature_thresholds, 'color');
    };

    if (sensorState && sensorState.state !== "unavailable" && sensorState.state !== "unknown") {
      const currentTemp = parseFloat(sensorState.state);
      if (!isNaN(currentTemp)) {
        currentTempText = `${currentTemp.toFixed(1)} °C`;
        const matchedColor = resolveTempColor(currentTemp);
        if (matchedColor) {
          badgeColor = matchedColor;
        }
      }
    } else if (climateState.attributes.current_temperature !== undefined) {
      const currentTemp = parseFloat(climateState.attributes.current_temperature);
      if (!isNaN(currentTemp)) {
        currentTempText = `${currentTemp.toFixed(1)} °C`;
        const matchedColor = resolveTempColor(currentTemp);
        if (matchedColor) {
          badgeColor = matchedColor;
        }
      }
    }

    // Modes Configuration
    const dehumidifierEntity = this.config.dehumidifier_entity || 'switch.dehumidifier_power_control';
    const dehumidifierState = this.hass.states[dehumidifierEntity];

    const isRadiatorUnavailable = climateState.state === "unavailable" || climateState.state === "unknown";
    const isDehumidifierUnavailable = !dehumidifierState || dehumidifierState.state === "unavailable" || dehumidifierState.state === "unknown";

    const modes = [
      {
        name: "None",
        label: this._localize('none_mode'),
        icon: "mdi:power",
        color: "var(--disabled-text-color)",
        anim: "",
        disabled: false
      },
      {
        name: "Heating",
        label: isRadiatorUnavailable ? `${this._localize('heating_mode')} (Offline)` : this._localize('heating_mode'),
        icon: isRadiatorUnavailable ? "mdi:cloud-off-outline" : "mdi:fire",
        color: "orange",
        anim: this.config.heating_animation || "pulse",
        disabled: isRadiatorUnavailable
      },
      {
        name: "Dehumidify",
        label: isDehumidifierUnavailable ? `${this._localize('dehumidify_mode')} (Offline)` : this._localize('dehumidify_mode'),
        icon: isDehumidifierUnavailable ? "mdi:cloud-off-outline" : "mdi:water-percent",
        color: "blue",
        anim: this.config.dehumidifier_animation || "rotating",
        disabled: isDehumidifierUnavailable
      }
    ];

    let activeMode = selectState ? selectState.state : "None";
    if (activeMode === "None" && dehumidifierState && dehumidifierState.state === "on") {
      activeMode = "Dehumidify";
    }
    const timerActive = timerState && timerState.state === "active";

    // Dehumidifier run hours and threshold
    const dehumidifierRunTimeEntity = this.config.dehumidifier_run_time_entity || 'input_number.dehumidifier_run_time';
    const dehumidifierThresholdEntity = this.config.dehumidifier_threshold_entity || 'input_number.dehumidifier_cleaning_threshold';

    const runTimeState = this.hass.states[dehumidifierRunTimeEntity];
    const thresholdState = this.hass.states[dehumidifierThresholdEntity];

    const rawRunTime = runTimeState ? parseFloat(runTimeState.state) : 0;
    const runTime = Number.isFinite(rawRunTime) ? Math.max(0, rawRunTime) : 0;
    const rawThreshold = thresholdState ? parseFloat(thresholdState.state) : 6;
    const threshold = Number.isFinite(rawThreshold) && rawThreshold > 0 ? rawThreshold : 6;
    const doorSensorEntity = this.config.door_sensor_entity;
    const isDoorOpen = doorSensorEntity ? this.hass.states[doorSensorEntity]?.state === 'on' : false;

    const heatLevelEntity = this.config.heat_level_entity;
    const heatLevelState = heatLevelEntity ? this.hass.states[heatLevelEntity] : null;
    const heatLevelOptions = Array.isArray(heatLevelState?.attributes?.options) ? heatLevelState.attributes.options : [];

    const childLockEntity = this.config.child_lock_entity;
    const childLockState = childLockEntity ? this.hass.states[childLockEntity] : null;
    const isChildLocked = childLockState?.state === 'on' || childLockState?.state === 'locked';

    const powerEntity = this.config.power_entity;
    const powerState = powerEntity ? this.hass.states[powerEntity] : null;
    const powerVal = powerState && !['unavailable', 'unknown', ''].includes(powerState.state)
      ? Math.round(parseFloat(powerState.state))
      : null;

    const tankFullEntity = this.config.tank_full_entity;
    const isTankFull = tankFullEntity ? this.hass.states[tankFullEntity]?.state === 'on' : false;
    modes[2].disabled = modes[2].disabled || isTankFull;
    if (isTankFull && !isDehumidifierUnavailable) {
      modes[2].label = `${this._localize('dehumidify_mode')} (Full)`;
    }

    if (this.config.compact === true) {
      const compactPct = isTankFull ? 100 : Math.min(100, Math.round((runTime / (threshold || 6)) * 100));
      const compactBarCls = isTankFull || compactPct >= 85 ? 'danger' : compactPct >= 65 ? 'amber' : '';
      const compactTone = (isDoorOpen || isTankFull)
        ? 'tone-danger'
        : activeMode === 'Heating'
          ? 'tone-amber'
          : activeMode === 'Dehumidify'
            ? 'tone-sky'
            : 'tone-idle';
      const compactIcon = activeMode === 'Heating'
        ? 'mdi:fire'
        : activeMode === 'Dehumidify'
          ? 'mdi:fan'
          : 'mdi:power';
      const compactModes = [
        { name: 'None', label: 'Off', icon: 'mdi:power', cls: 'none', disabled: false },
        { name: 'Heating', label: 'Heat', icon: isRadiatorUnavailable ? 'mdi:cloud-off-outline' : 'mdi:fire', cls: 'heating', disabled: isRadiatorUnavailable || isDoorOpen },
        { name: 'Dehumidify', label: isTankFull ? 'Full' : 'Dehum', icon: isDehumidifierUnavailable ? 'mdi:cloud-off-outline' : 'mdi:water-outline', cls: 'dehumidify', disabled: isDehumidifierUnavailable || isTankFull || isDoorOpen }
      ];

      return html`
        ${this.renderStyle('radiator-control-card.css')}
        <ha-card class="is-compact-tile ${compactTone}">
          <div class="compact-head">
            <div class="compact-title" @click="${(e) => this._handleHeaderTap(e)}">
              <ha-icon class="compact-ico ${activeMode === 'Dehumidify' ? 'spin' : activeMode === 'Heating' ? 'heating' : ''}" .icon="${compactIcon}"></ha-icon>
              <span>${this.config.name || 'Drying Climate'}</span>
            </div>
            <div class="compact-badges">
              ${isDoorOpen ? html`
                <span class="compact-pill danger"><ha-icon icon="mdi:door-open"></ha-icon>Door Open</span>
              ` : isTankFull ? html`
                <button type="button" class="compact-pill amber clickable" @click="${() => this._markTankEmptied()}">
                  <ha-icon icon="mdi:cup-water"></ha-icon>Tank Full · Reset
                </button>
              ` : timerActive ? html`
                <button type="button" class="compact-pill sky clickable"
                        @click="${(e) => { e.stopPropagation(); this.hass.callService('timer', 'pause', { entity_id: timerEntity }); }}"
                        title="Tap to pause timer">
                  <ha-icon icon="mdi:clock-outline"></ha-icon>${this._formatTimer(timerState)}
                </button>
              ` : html`
                <span class="compact-pill muted">Standby</span>
              `}
              ${this.config.header_tap_action ? html`
                <button type="button"
                        class="compact-pill sky clickable"
                        title="Configure Drying Climate automation limits"
                        @click="${(e) => this._handleHeaderTap(e)}">
                  <ha-icon icon="mdi:tune-variant"></ha-icon><span>Limits</span>
                </button>
              ` : ''}
            </div>
          </div>

          ${(activeMode === 'Dehumidify' || isTankFull) ? html`
            <div class="compact-dehum-meta">
              <span class="compact-tank-text">Tank ${isNaN(runTime) ? '0.0' : runTime.toFixed(1)} / ${(threshold || 6).toFixed(0)} h</span>
              <span class="compact-power-text">${powerVal !== null && !isNaN(powerVal) ? `${powerVal} W · ` : ''}&gt;${Math.round(parseFloat(this.hass.states['input_number.washroom_auto_dehum_on_hum']?.state) || 60)}%&rarr;&lt;${Math.round(parseFloat(this.hass.states['input_number.washroom_auto_dehum_off_hum']?.state) || 45)}%</span>
            </div>
            <div class="dehumidifier-progress-bar-wrap compact-track">
              <div class="dehumidifier-progress-bar ${compactBarCls}" style="width: ${compactPct}%;"></div>
            </div>
          ` : activeMode === 'Heating' ? html`
            <div class="compact-heat-row">
              <span class="compact-heat-target">${formattedTarget}${isUnavailable ? '' : '°'}</span>
              <div class="compact-steppers">
                <button type="button" class="compact-step-btn" ?disabled="${isUnavailable}" @click="${() => this._adjustTemperature(-0.5)}">
                  <ha-icon icon="mdi:minus"></ha-icon>
                </button>
                <button type="button" class="compact-step-btn" ?disabled="${isUnavailable}" @click="${() => this._adjustTemperature(0.5)}">
                  <ha-icon icon="mdi:plus"></ha-icon>
                </button>
              </div>
            </div>
          ` : ''}

          <div class="compact-seg">
            ${compactModes.map(cm => {
              const isAct = activeMode === cm.name;
              return html`
                <button type="button"
                        class="compact-seg-btn ${cm.cls} ${isAct ? 'active' : ''}"
                        ?disabled="${cm.disabled}"
                        @click="${() => !cm.disabled && this._selectOption(cm.name)}"
                        @contextmenu="${(e) => { e.preventDefault(); if (!cm.disabled) this._handleHold(cm.name); }}"
                        @touchstart="${() => { if (!cm.disabled) { clearTimeout(this._holdTimer); this._holdTimer = setTimeout(() => this._handleHold(cm.name), 1000); } }}"
                        @touchend="${() => { clearTimeout(this._holdTimer); this._holdTimer = null; }}"
                        @touchcancel="${() => { clearTimeout(this._holdTimer); this._holdTimer = null; }}"
                        @touchmove="${() => { clearTimeout(this._holdTimer); this._holdTimer = null; }}">
                  <ha-icon .icon="${cm.icon}"></ha-icon>
                  <span>${cm.label}</span>
                </button>
              `;
            })}
          </div>
        </ha-card>
      `;
    }

    return html`
      ${this.renderStyle('radiator-control-card.css')}
      <ha-card class="${this.config.compact ? 'is-compact' : ''} ${this.config.flat ? 'is-flat' : ''}">
        <!-- Header Info -->
        <div class="header-container">
          <div class="title-area" @click="${(e) => this._handleHeaderTap(e)}" style="cursor: pointer;">
            <ha-icon class="title-icon ${isHeating ? 'heating' : ''}" icon="mdi:radiator"></ha-icon>
            <span>${this.config.name || "Radiator"}</span>
          </div>
          <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap; justify-content: flex-end;">
            ${this.config.header_tap_action ? html`
              <button type="button"
                      class="temp-badge"
                      style="color: #bae6fd; border-color: rgba(56, 189, 248, 0.5); background: rgba(56, 189, 248, 0.14); cursor: pointer; font-family: inherit;"
                      title="Configure Drying Climate automation limits"
                      @click="${(e) => this._handleHeaderTap(e)}">
                <ha-icon icon="mdi:tune-variant"></ha-icon>
                <span>Limits</span>
              </button>
            ` : ''}
            ${isTankFull ? html`
              <button type="button" class="temp-badge tank-full-badge" @click="${() => this._markTankEmptied()}" title="Tap when dehumidifier tank has been emptied">
                <ha-icon icon="mdi:cup-water"></ha-icon>
                <span>Tank Full · Reset</span>
              </button>
            ` : ''}
            ${isDoorOpen ? html`
              <div class="temp-badge door-open-badge">
                <ha-icon icon="mdi:door-open"></ha-icon>
                <span>${this._localize('door_open') !== 'door_open' ? this._localize('door_open') : 'Door Open'}</span>
              </div>
            ` : ''}
            <div class="temp-badge"
                 style="color: ${badgeColor}; cursor: pointer;"
                 @click="${(e) => {
                   e.stopPropagation();
                   const cfg = this.config.sensor_tap_action;
                   if (cfg) {
                     if (cfg.action === 'fire-dom-event') {
                       this.dispatchEvent(new CustomEvent('ll-custom', { detail: cfg, bubbles: true, composed: true }));
                     } else {
                       this.dispatchEvent(new CustomEvent('hass-action', { detail: { config: { entity: sensorEntity, tap_action: cfg }, action: 'tap' }, bubbles: true, composed: true }));
                     }
                   } else if (sensorEntity) {
                     this.dispatchEvent(new CustomEvent('hass-more-info', { detail: { entityId: sensorEntity }, bubbles: true, composed: true }));
                   }
                 }}">
              <ha-icon icon="mdi:thermometer"></ha-icon>
              <span>${currentTempText}</span>
            </div>
          </div>
        </div>

        <!-- Target Controller or Dehumidifier Status -->
        ${(activeMode === 'Dehumidify' || (isTankFull && activeMode === 'None')) ? html`
          <div class="dehumidifier-status-container ${isTankFull ? 'tank-full' : ''}">
            <div class="dehumidifier-progress-bar-wrap">
              <div class="dehumidifier-progress-bar ${isTankFull || runTime >= (threshold || 6) * 0.85 ? 'danger' : runTime >= (threshold || 6) * 0.65 ? 'amber' : ''}" style="width: ${isTankFull ? 100 : Math.min(100, (runTime / (threshold || 6)) * 100)}%;"></div>
            </div>
            <div class="dehumidifier-status-text">
              <span class="status-value">${isNaN(runTime) ? '0.0' : runTime.toFixed(1)} / ${(threshold || 6).toFixed(0)} h</span>
              <span class="status-label">${isTankFull ? 'Tank Full — Empty & Tap Reset' : (this._localize('dehumidifier_runtime_label') || 'Dehumidifier Run Time')}</span>
            </div>
            ${isTankFull ? html`
              <button type="button" class="tank-reset-btn" @click="${() => this._markTankEmptied()}">
                <ha-icon icon="mdi:check-circle-outline"></ha-icon>
                <span>Mark Tank Emptied</span>
              </button>
            ` : ''}
            ${powerVal !== null && !isNaN(powerVal) && activeMode === 'Dehumidify' ? html`
              <div class="power-badge">
                <ha-icon icon="mdi:flash-outline"></ha-icon>
                <span>${powerVal} W</span>
              </div>
            ` : ''}
          </div>
        ` : html`
          <div class="target-controller ${isUnavailable ? 'disabled' : ''}">
            <button class="adjust-btn" ?disabled="${isUnavailable}" @click="${() => this._adjustTemperature(-0.5)}">
              <ha-icon icon="mdi:minus"></ha-icon>
            </button>
            <div class="target-display">
              <span class="target-value">${formattedTarget}${isUnavailable ? '' : '°'}</span>
              <span class="target-label">${this._localize('target_temp', { temp: formattedTarget }).split(' ')[0]}</span>
            </div>
            <button class="adjust-btn" ?disabled="${isUnavailable}" @click="${() => this._adjustTemperature(0.5)}">
              <ha-icon icon="mdi:plus"></ha-icon>
            </button>
          </div>
          ${(heatLevelOptions.length > 0 || childLockEntity) ? html`
            <div class="extras-row">
              ${heatLevelOptions.length > 0 ? html`
                <div class="heat-levels">
                  ${heatLevelOptions.map((opt, idx) => {
                    const isLvlActive = heatLevelState?.state === opt;
                    const flames = Array.from({ length: Math.min(4, idx + 1) });
                    return html`
                      <button type="button"
                              class="level-btn ${isLvlActive ? 'active' : ''}"
                              ?disabled="${isUnavailable}"
                              title="${opt}"
                              @click="${() => this._selectHeatLevel(opt)}">
                        ${flames.map(() => html`<ha-icon icon="mdi:fire"></ha-icon>`)}
                      </button>
                    `;
                  })}
                </div>
              ` : ''}
              ${childLockEntity ? html`
                <button type="button"
                        class="lock-btn ${isChildLocked ? 'active' : ''}"
                        ?disabled="${isUnavailable}"
                        title="${isChildLocked ? 'Child lock ON' : 'Child lock OFF'}"
                        @click="${() => this._toggleChildLock()}">
                  <ha-icon icon="${isChildLocked ? 'mdi:lock' : 'mdi:lock-open-outline'}"></ha-icon>
                </button>
              ` : ''}
            </div>
          ` : ''}
        `}

        <!-- Mode Segmented Selector -->
        <div class="mode-selector">
          ${modes.map(mode => {
      const isActive = activeMode === mode.name;
      const isDisabled = mode.disabled;
      const modeClass = mode.name === 'Heating' ? 'heating' : mode.name === 'Dehumidify' ? 'dehumidify' : 'none';

      return html`
              <div class="mode-btn ${modeClass} ${isActive ? 'active ' + mode.anim : ''} ${isDisabled ? 'disabled' : ''}"
                   @click="${() => !isDisabled && this._selectOption(mode.name)}"
                   @contextmenu="${(e) => { e.preventDefault(); if (!isDisabled) this._handleHold(mode.name); }}"
                   @touchstart="${() => { if (!isDisabled) { clearTimeout(this._holdTimer); this._holdTimer = setTimeout(() => this._handleHold(mode.name), 1000); } }}"
                   @touchend="${() => { clearTimeout(this._holdTimer); this._holdTimer = null; }}"
                   @touchcancel="${() => { clearTimeout(this._holdTimer); this._holdTimer = null; }}"
                   @touchmove="${() => { clearTimeout(this._holdTimer); this._holdTimer = null; }}">
                <ha-icon .icon="${mode.icon}"></ha-icon>
                <span class="mode-label">${mode.label}</span>
              </div>
            `;
    })}
        </div>

        <!-- Timer Countdowns -->
        ${timerActive ? html`
          <div class="timer-container" @click="${(e) => {
          e.stopPropagation();
          this.hass.callService('timer', 'pause', { entity_id: timerEntity });
        }}" style="cursor: pointer;">
            <ha-icon icon="mdi:clock-outline"></ha-icon>
            <span>${this._localize('timer_label')}: ${this._formatTimer(timerState)}</span>
          </div>
        ` : ''}
      </ha-card>
    `;
  }

  /**
   * Sets the user configuration object for the card, updating fallback default settings.
   * 
   * @param {Object} config - The raw configuration schema from Lovelace dashboard
   */
  setConfig(config) {
    if (!config.climate_entity) {
      throw new Error("You must configure 'climate_entity'");
    }
    this._watchedEntities = null;
    this.config = {
      name: "Radiator",
      temperature_thresholds: [],
      ...config
    };
  }
}

if (!customElements.get("radiator-control-card")) {
  customElements.define("radiator-control-card", RadiatorControlCard);
}

window.customCards = window.customCards || [];
window.customCards.push({
  type: "radiator-control-card",
  name: "Radiator Control Card",
  description: "A premium reusable climate radiator controller with built-in mode selectors and timer support.",
  preview: true
});
