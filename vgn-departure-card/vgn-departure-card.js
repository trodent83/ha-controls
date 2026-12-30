import { HAControlBase, html } from "../ha-control-base.js?v=0.8.1";

/**
 * Cache-busting version parameter for dynamic asset loading.
 * @type {string}
 */
const VERSION = new URL(import.meta.url).searchParams.get('v') || '2.1.2';

/**
 * VGN/VAG API endpoint for departures using the VGN outer-network EFA endpoint.
 * Accepts DHID stop IDs (de:XXXXXX:XXXXX format).
 */
const VGN_EFA_BASE = "https://efa.vgn.de/vgnExt_oeffi/XML_DM_REQUEST";
const VAG_API_BASE = "https://start.vag.de/dm/api/v1/abfahrten/VGN";

/**
 * Shared in-flight fetch Promise cache across multiple card instances for online fallback.
 */
const IN_FLIGHT_FETCHES = new Map();

/**
 * Shared module-level calendar event cache and in-flight request deduplication across card instances.
 * When multiple cards are on the same view,
 * they share a single fetch call to Home Assistant's local calendar API.
 */
const CALENDAR_CACHE = new Map(); // entityId -> { events, timestamp }
const CALENDAR_IN_FLIGHT = new Map(); // entityId -> Promise

function _fmtDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

function _fmtTime(date) {
  const h = String(date.getHours()).padStart(2, '0');
  const m = String(date.getMinutes()).padStart(2, '0');
  return `${h}${m}`;
}

function _fmtTimeHM(date) {
  if (!date) return '—';
  const h = String(date.getHours()).padStart(2, '0');
  const m = String(date.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

export function _cleanTransitSummary(summary) {
  if (!summary) return '';
  return summary.replace(/^(?:Regionalbus|Stadtbus|Expressbus|Nachtbus|Ortsbus|Bus|Tram|Zug|Train|Regionalbahn|Regional-Express|S-Bahn|U-Bahn|Strab|RB|RE|IC|ICE|S|U)?\s*[A-Za-z0-9]+\s*[-–:]\s*/i, '').trim();
}

/**
 * Persistent module-level cache for fetched departure data per stop DHID.
 */
const DEPARTURES_CACHE = new Map(); // dhid -> { result, timestamp }

function fetchStopDeparturesShared(dhid, dateObj, targetTimeStr = null) {
  const timeQuery = targetTimeStr || _fmtTime(dateObj);
  const cacheKey = `${dhid}_${_fmtDate(dateObj)}_${timeQuery}`;
  if (IN_FLIGHT_FETCHES.has(cacheKey)) {
    return IN_FLIGHT_FETCHES.get(cacheKey);
  }

  const promise = (async () => {
    try {
      const numericId = dhid.split(':').pop();
      try {
        const vagUrl = `${VAG_API_BASE}/${numericId}?product=Bus,Tram,UBahn,SBahn,Train`;
        const resp = await fetch(vagUrl);
        if (resp.ok) {
          const data = await resp.json();
          if (data?.Abfahrten?.length > 0) {
            const res = { type: 'vag', data: data.Abfahrten };
            DEPARTURES_CACHE.set(dhid, { result: res, timestamp: new Date() });
            return res;
          }
        }
      } catch (e) {
        // Fall through to EFA
      }

      const efaParams = new URLSearchParams({
        outputFormat: 'rapidJSON',
        coordOutputFormat: 'WGS84[DD.DDDDD]',
        mode: 'direct',
        type_dm: 'stop',
        name_dm: dhid,
        itdDate: _fmtDate(dateObj),
        itdTime: timeQuery,
        useRealtime: '1',
        limit: '200',
        useProxFootSearch: '0'
      });

      const efaResp = await fetch(`${VGN_EFA_BASE}?${efaParams}`);
      if (!efaResp.ok) throw new Error(`EFA API returned ${efaResp.status}`);
      const efaData = await efaResp.json();
      const res = { type: 'efa', data: efaData?.stopEvents || efaData?.departureList || [] };
      DEPARTURES_CACHE.set(dhid, { result: res, timestamp: new Date() });
      return res;
    } finally {
      IN_FLIGHT_FETCHES.delete(cacheKey);
    }
  })();

  IN_FLIGHT_FETCHES.set(cacheKey, promise);
  return promise;
}

/**
 * VGNDepartureCard
 * A custom Lovelace card that displays upcoming bus departures from a local Home Assistant
 * calendar (calendar.bus_scedule) or fallback online VGN/VAG API.
 * Supports per-bus verbal notification indicators, interactive selection/deselection,
 * and high-performance shared caching across dashboard card instances.
 *
 * @extends HAControlBase
 */
class VGNDepartureCard extends HAControlBase {
  static get properties() {
    return {
      ...super.properties,
      config: {},
      _departures: { state: true },
      _lastUpdated: { state: true },
      _error: { state: true },
      _loading: { state: true },
      _hubDir: { state: true },
      _hubTick: { state: true },
    };
  }

  get translationPath() { return "/local/ha-controls/vgn-departure-card/translations"; }
  get translationVersion() { return VERSION; }

  static async getConfigElement() {
    if (!customElements.get("vgn-departure-card-editor")) {
      await import(`./vgn-departure-card-editor.js?v=${VERSION}`);
    }
    return document.createElement("vgn-departure-card-editor");
  }

  static getStubConfig() {
    return {
      calendar_entity: "calendar.bus_scedule",
      refresh_script: "script.vgn_bus_sync_calendar",
      disable_timer: true,
      alert_overrides_helper: "input_text.vgn_bus_alert_overrides",
      stop_name: "Abfahrten",
      time_from: "06:00",
      time_to: "21:00",
      poll_interval: 600,
      near_poll_window_min: 25,
      watches: [
        {
          line: "1",
          direction: "Zentrum",
          helper: "input_number.transit_line1_minutes",
          alerts_enabled_switch: "input_boolean.transit_line1_alerts_enabled",
          alert_minutes: 10,
          color: "#0284c7"
        }
      ]
    };
  }

  constructor() {
    super();
    this._departures = {};
    this._lastUpdated = null;
    this._error = null;
    this._loading = false;
    this._pollTimer = null;
    this._localTickTimer = null;
    this._hubClockTimer = null;
    this._hubDir = "amberg";
    this._hubTick = Date.now();
    this._nextDepartures = {};
    this._goneForDay = {};
    this._rawCalendarEvents = [];
    this._cachedOverridesStr = null;
    this._cachedTokensSet = null;
    this._handleVisibilityChange = this._handleVisibilityChange.bind(this);
    this._handleCalendarRefreshed = this._handleCalendarRefreshed.bind(this);
  }

  _getAllConfiguredWatches(cfg = this.config) {
    const list = [];
    if (Array.isArray(cfg?.watches)) list.push(...cfg.watches);
    if (Array.isArray(cfg?.outbound_watches)) list.push(...cfg.outbound_watches);
    if (Array.isArray(cfg?.return_watches)) list.push(...cfg.return_watches);
    return list;
  }

  _getActiveWatches() {
    if (this.config?.mode === "hub") {
      if (this._hubDir === "back" && Array.isArray(this.config.return_watches) && this.config.return_watches.length > 0) {
        return this.config.return_watches;
      }
      if (Array.isArray(this.config.outbound_watches) && this.config.outbound_watches.length > 0) {
        return this.config.outbound_watches;
      }
    }
    return this.config?.watches || [];
  }

  _syncHubDirectionFromHass() {
    if (this.config?.mode !== "hub" || !this.config?.direction_entity || !this.hass) return false;
    const raw = String(this.hass.states?.[this.config.direction_entity]?.state || "").toLowerCase();
    if (!raw) return false;
    const nextDir = (raw.includes("home") || raw.includes("back") || raw.includes("sulzbach")) ? "back" : "amberg";
    if (nextDir !== this._hubDir) {
      this._hubDir = nextDir;
      return true;
    }
    return false;
  }

  _getWatchedEntities(config) {
    const cfg = config !== undefined ? config : this.config;
    if (this._isWatchedCacheValid(cfg)) return this._watchedEntities;
    const watched = new Set(super._getWatchedEntities(cfg));
    if (cfg?.calendar_entity) {
      watched.add(cfg.calendar_entity);
    }
    if (cfg?.alert_overrides_helper) {
      watched.add(cfg.alert_overrides_helper);
    }
    if (cfg?.direction_entity) {
      watched.add(cfg.direction_entity);
    }
    if (cfg?.holiday_entity) {
      watched.add(cfg.holiday_entity);
    }
    for (const watch of this._getAllConfiguredWatches(cfg)) {
      if (watch.helper) watched.add(watch.helper);
      if (watch.alerts_enabled_switch) watched.add(watch.alerts_enabled_switch);
    }
    return this._cacheWatchedEntities(cfg, Array.from(watched));
  }

  _calendarCacheKey(calEntity) {
    const p = Number(this.config?.rolling_past_hours || 0);
    const f = Number(this.config?.rolling_hours || 0);
    return (p > 0 || f > 0) ? `${calEntity}|${p}|${f}` : calEntity;
  }

  _invalidateCalendarCache(calEntity) {
    CALENDAR_CACHE.delete(calEntity);
    for (const key of Array.from(CALENDAR_CACHE.keys())) {
      if (key.startsWith(`${calEntity}|`)) CALENDAR_CACHE.delete(key);
    }
  }

  _watchKey(watch, idx) {
    const line = String(watch?.line || '');
    const watches = this._getActiveWatches();
    const sameLineCount = watches.filter(w => String(w?.line || '') === line).length;
    return sameLineCount > 1 ? `${idx}:${line}` : line;
  }

  updated(changedProps) {
    super.updated(changedProps);
    if (changedProps.has('hass')) {
      const dirChanged = this._syncHubDirectionFromHass();
      const oldHass = changedProps.get('hass');
      const calEntity = this.config?.calendar_entity;
      if (!oldHass && this.hass) {
        if (calEntity) {
          this._fetchCalendarDepartures();
        } else {
          this._fetchDepartures();
        }
      } else if (oldHass && this.hass && calEntity) {
        const now = new Date();
        const staleFetch = !this._lastCalendarFetchMs
          || (now.getTime() - this._lastCalendarFetchMs > 180000)
          || (_fmtDate(new Date(this._lastCalendarFetchMs)) !== _fmtDate(now));
        if (oldHass.states[calEntity] !== this.hass.states[calEntity]) {
          // Automatically invalidate cache and re-fetch when calendar state changes
          this._invalidateCalendarCache(calEntity);
          this._fetchCalendarDepartures();
        } else if (staleFetch) {
          // Refresh rolling window / midnight date rollover under disable_timer: true
          this._fetchCalendarDepartures();
        } else if (dirChanged && this._rawCalendarEvents?.length > 0) {
          this._processCalendarWatches(this._rawCalendarEvents);
        } else if (this.config?.disable_timer && this._rawCalendarEvents?.length > 0) {
          // Recompute countdowns from calendar events whenever watched helpers or overrides change
          this._recomputeLocalTick();
        }
      } else if (dirChanged && !calEntity && this.hass) {
        this._fetchDepartures();
      }
    }
  }

  setConfig(config) {
    const isHub = config.mode === "hub";
    const calendarEntity = config.calendar_entity !== undefined ? config.calendar_entity : "calendar.bus_scedule";
    const allWatches = this._getAllConfiguredWatches(config);
    if (!calendarEntity && !config.stop_dhid && !allWatches.some(w => w.stop_dhid)) {
      throw new Error("calendar_entity or stop_dhid is required in card config or watches");
    }
    if (allWatches.length === 0) {
      throw new Error("At least one watch entry is required");
    }
    const disableTimer = config.disable_timer !== undefined
      ? (config.disable_timer !== false && config.disable_timer !== "false")
      : Boolean(calendarEntity);
    const refreshScript = config.refresh_script !== undefined
      ? config.refresh_script
      : (calendarEntity ? "script.vgn_bus_sync_calendar" : "");

    this.config = {
      time_from: "00:00",
      time_to: "23:59",
      max_departures: 12,
      ...config,
      calendar_entity: calendarEntity,
      alert_overrides_helper: config.alert_overrides_helper || "input_text.vgn_bus_alert_overrides",
      stop_name: config.stop_name || (calendarEntity ? "Bus Schedule" : config.stop_dhid) || "VGN Abfahrten",
      poll_interval: Number(config.poll_interval) || (calendarEntity ? 600 : 60),
      max_departures: Number(config.max_departures) || 12,
      rolling_hours: config.rolling_hours !== undefined ? Number(config.rolling_hours) : (isHub ? 3 : null),
      rolling_past_hours: config.rolling_past_hours !== undefined ? Number(config.rolling_past_hours) : (isHub ? 1 : 0),
      write_legacy_helpers: config.write_legacy_helpers === true || config.write_legacy_helpers === "true",
      disable_timer: disableTimer,
      refresh_script: refreshScript,
      near_poll_window_min: config.near_poll_window_min !== undefined ? Number(config.near_poll_window_min) : 25
    };
    if (typeof this.toggleAttribute === "function") {
      this.toggleAttribute("hub", isHub);
    }
    this._watchedEntities = null;
    this._unrecognizedKeys = this._validateConfigKeys(config, [
      'mode', 'flat', 'direction_entity', 'holiday_entity', 'outbound_watches', 'return_watches',
      'calendar_entity', 'alert_overrides_helper', 'stop_dhid', 'stop_name', 'time_from', 'time_to',
      'days', 'poll_interval', 'max_departures', 'rolling_hours', 'rolling_past_hours',
      'write_legacy_helpers', 'watches', 'debug', 'disable_timer', 'refresh_script', 'near_poll_window_min'
    ]);
    if (this.hass) {
      this._syncHubDirectionFromHass();
    }
  }

  connectedCallback() {
    super.connectedCallback();
    this._restoreFromCache();
    this._startPolling();
    document.addEventListener('visibilitychange', this._handleVisibilityChange);
    window.addEventListener('vgn-calendar-refreshed', this._handleCalendarRefreshed);
  }

  async _handleCalendarRefreshed(e) {
    if (this._loading || e?.detail?.source === this) return;
    if (this.config?.calendar_entity) {
      await this._fetchCalendarDepartures(false);
      this._lastUpdated = new Date();
      this.requestUpdate();
    }
  }

  _restoreFromCache() {
    if (!this.config) return;
    if (this.config.calendar_entity) {
      const entry = CALENDAR_CACHE.get(this._calendarCacheKey(this.config.calendar_entity));
      if (entry && entry.dateStr === _fmtDate(new Date()) && entry.events?.length > 0) {
        this._rawCalendarEvents = entry.events;
        this._processCalendarWatches(entry.events);
        this._lastUpdated = entry.timestamp;
      }
      return;
    }

    const dhids = new Set();
    if (this.config.stop_dhid) dhids.add(this.config.stop_dhid);
    for (const w of this._getActiveWatches()) {
      if (w.stop_dhid) dhids.add(w.stop_dhid);
    }

    const cachedResults = {};
    let latestTs = null;
    for (const dhid of dhids) {
      const entry = DEPARTURES_CACHE.get(dhid);
      if (entry) {
        cachedResults[dhid] = entry.result;
        if (!latestTs || entry.timestamp > latestTs) {
          latestTs = entry.timestamp;
        }
      }
    }

    if (Object.keys(cachedResults).length > 0) {
      this._processAllWatches(cachedResults);
      if (latestTs) this._lastUpdated = latestTs;
    }
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this._stopPolling();
    document.removeEventListener('visibilitychange', this._handleVisibilityChange);
    window.removeEventListener('vgn-calendar-refreshed', this._handleCalendarRefreshed);
  }

  _syncHubTickIfMinuteChanged() {
    const nowMs = Date.now();
    if (_fmtTimeHM(new Date(nowMs)) !== _fmtTimeHM(new Date(this._hubTick))) {
      this._hubTick = nowMs;
    }
  }

  _startHubClockTimer() {
    this._stopHubClockTimer();
    if (!this.isConnected || this.config?.mode !== "hub" || this.config?.disable_timer) return;
    if (typeof document !== "undefined" && document.hidden) return;
    const scheduleNext = () => {
      const delay = 60000 - (Date.now() % 60000) + 50;
      this._hubClockTimer = setTimeout(() => {
        this._hubClockTimer = null;
        if (!this.isConnected || this.config?.mode !== "hub" || this.config?.disable_timer || (typeof document !== "undefined" && document.hidden)) return;
        this._syncHubTickIfMinuteChanged();
        this._recomputeLocalTick();
        scheduleNext();
      }, delay);
      if (typeof this._hubClockTimer?.unref === "function") {
        this._hubClockTimer.unref();
      }
    };
    scheduleNext();
  }

  _stopHubClockTimer() {
    if (this._hubClockTimer) {
      clearTimeout(this._hubClockTimer);
      this._hubClockTimer = null;
    }
  }

  _handleVisibilityChange() {
    if (document.hidden) {
      this._stopPolling();
    } else {
      this._syncHubTickIfMinuteChanged();
      if (this.config?.disable_timer) {
        // Screen wake / active view: recompute countdowns and refresh departures without starting timers
        if (this.config.calendar_entity) {
          if (this._rawCalendarEvents && this._rawCalendarEvents.length > 0) {
            this._processCalendarWatches(this._rawCalendarEvents);
          }
          this._fetchCalendarDepartures();
        } else {
          this._fetchDepartures();
        }
      } else {
        this._startPolling();
      }
    }
  }

  _startPolling() {
    this._stopPolling();
    if (document.hidden) return;

    // Immediate initial fetch
    this._fetchDepartures();

    // Tablet power saving: if disable_timer is true, skip local countdown loop, hub clock timer, and poll interval
    if (this.config?.disable_timer) {
      return;
    }

    this._startHubClockTimer();

    // Align local countdown ticker with wall clock half-minute marks (:00, :30)
    // Ensures clean rollover of minutes without arbitrary timer phase drift
    const scheduleNextTick = () => {
      if (!this.isConnected || this.config?.disable_timer) return;
      const now = new Date();
      const msToNextBoundary = (30 - (now.getSeconds() % 30)) * 1000 - now.getMilliseconds();
      this._localTickTimer = setTimeout(() => {
        if (!this.isConnected || this.config?.disable_timer) return;
        this._recomputeLocalTick();
        scheduleNextTick();
      }, Math.max(500, msToNextBoundary));
    };
    scheduleNextTick();

    // Schedule periodic background refresh from local calendar
    const interval = (this.config?.poll_interval || 600) * 1000;
    if (interval > 0) {
      this._pollTimer = setInterval(() => {
        this._fetchDepartures();
      }, interval);
    }
  }

  _stopPolling() {
    if (this._pollTimer) {
      clearInterval(this._pollTimer);
      this._pollTimer = null;
    }
    if (this._localTickTimer) {
      clearTimeout(this._localTickTimer);
      this._localTickTimer = null;
    }
    this._stopHubClockTimer();
  }

  _getDeparturesSignature() {
    const up = Object.entries(this._departures || {})
      .map(([k, list]) => `${k}:${(list || []).map(d => `${d.minutesUntil}${d.isCancelled ? 'X' : ''}`).join(',')}`)
      .join('|');
    const past = Object.entries(this._pastDepartures || {})
      .map(([k, list]) => `${k}:${(list || []).map(d => _fmtTimeHM(d.planned)).join(',')}`)
      .join('|');
    return `${up}#${past}`;
  }

  _recomputeLocalTick() {
    if (this.config?.calendar_entity && this._rawCalendarEvents && this._rawCalendarEvents.length > 0) {
      const prevSig = this._getDeparturesSignature();
      this._processCalendarWatches(this._rawCalendarEvents);
      const newSig = this._getDeparturesSignature();

      // Only trigger a LitElement DOM re-render if visible countdown minutes actually changed
      if (prevSig !== newSig) {
        this.requestUpdate();
      }
    }
  }

  _isInTimeWindow() {
    if (!this.config) return false;
    const now = new Date();
    const hm = (t) => {
      const [h, m] = t.split(':').map(Number);
      return h * 60 + m;
    };
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const from = hm(this.config.time_from || "00:00");
    const to = hm(this.config.time_to || "23:59");
    const timeOk = nowMin >= from && nowMin <= to;

    if (!timeOk) return false;

    if (this.config.days) {
      const dayList = Array.isArray(this.config.days)
        ? this.config.days
        : String(this.config.days).split(',').map(s => s.trim());
      if (dayList.length > 0) {
        const dayNames = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
        const currentDayName = dayNames[now.getDay()];
        const currentDayNum = now.getDay();
        const allowed = dayList.map(d => String(d).toLowerCase().trim());
        const dayOk = allowed.includes(currentDayName) || allowed.includes(String(currentDayNum));
        if (!dayOk) return false;
      }
    }

    return true;
  }

  _isDepartureInTimeRange(date) {
    if (!date) return false;
    if ((this.config?.rolling_hours && this.config.rolling_hours > 0) || (this.config?.rolling_past_hours && this.config.rolling_past_hours > 0)) {
      const now = new Date();
      const diffMins = Math.round((date - now) / 60000);
      const pastMins = this.config.rolling_past_hours > 0 ? -(this.config.rolling_past_hours * 60) : -1;
      const futureMins = this.config.rolling_hours > 0 ? (this.config.rolling_hours * 60) : 1440;
      return diffMins >= pastMins && diffMins <= futureMins;
    }
    if (!this.config?.time_from || !this.config?.time_to) return true;
    const hm = (t) => {
      const [h, m] = t.split(':').map(Number);
      return h * 60 + m;
    };
    const depMin = date.getHours() * 60 + date.getMinutes();
    const fromMin = hm(this.config.time_from);
    const toMin = hm(this.config.time_to);
    return depMin >= fromMin && depMin <= toMin;
  }

  async _fetchDepartures(manualRefresh = false) {
    if (!this.config) return;

    this._loading = true;
    this._error = null;
    this.requestUpdate();

    try {
      if (manualRefresh && this.config.refresh_script && this.config.refresh_script !== "none" && this.hass) {
        const scriptId = this.config.refresh_script;
        const fullScriptId = scriptId.startsWith('script.') ? scriptId : `script.${scriptId}`;
        const scriptName = scriptId.startsWith('script.') ? scriptId.substring(7) : scriptId;

        // Only invoke script if it actually exists in Home Assistant states
        const scriptExists = Boolean(this.hass.states && this.hass.states[fullScriptId]);
        if (scriptExists) {
          try {
            if (this.hass.services?.script?.[scriptName]) {
              await this.hass.callService('script', scriptName, {});
            } else if (this.hass.services?.script?.turn_on) {
              await this.hass.callService('script', 'turn_on', { entity_id: fullScriptId });
            }
          } catch (scriptErr) {
            const errMsg = scriptErr?.message || scriptErr?.code || (typeof scriptErr === 'object' ? JSON.stringify(scriptErr) : String(scriptErr));
            console.warn(`[VGNDepartureCard] Refresh script execution warning: ${errMsg}`);
          }
        } else if (this.config.debug) {
          console.info(`[VGNDepartureCard] Refresh script "${fullScriptId}" not present in Home Assistant states; skipping.`);
        }

        if (this.config.calendar_entity) {
          CALENDAR_CACHE.delete(this.config.calendar_entity);
        }
        DEPARTURES_CACHE.clear();
      }

      if (this.config.calendar_entity) {
        await this._fetchCalendarDepartures(manualRefresh);
      } else {
        await this._fetchOnlineDepartures();
      }

      if (manualRefresh) {
        window.dispatchEvent(new CustomEvent('vgn-calendar-refreshed', {
          detail: { source: this, calendar: this.config.calendar_entity }
        }));
      }
    } catch (err) {
      console.error('[VGNDepartureCard] Fetch error:', err);
      this._error = err.message || 'Failed to fetch departures';
    } finally {
      this._loading = false;
      this._lastUpdated = new Date();
      this.requestUpdate();
    }
  }

  async _fetchCalendarDepartures(manualRefresh = false) {
    if (!this.hass || !this.config.calendar_entity) return;
    const calEntity = this.config.calendar_entity;
    const cacheKey = this._calendarCacheKey(calEntity);
    const now = new Date();
    const todayStr = _fmtDate(now);
    const ttl = 30000; // 30-second cross-instance deduplication cache

    if (manualRefresh) {
      this._invalidateCalendarCache(calEntity);
    }

    const cacheEntry = CALENDAR_CACHE.get(cacheKey);
    let events;

    if (cacheEntry && cacheEntry.dateStr === todayStr && (now - cacheEntry.timestamp < ttl)) {
      events = cacheEntry.events;
    } else if (CALENDAR_IN_FLIGHT.has(cacheKey)) {
      events = await CALENDAR_IN_FLIGHT.get(cacheKey);
    } else {
      const fetchPromise = (async () => {
        try {
          const pastMs = ((Number(this.config?.rolling_past_hours) || 0) * 60 + 15) * 60000;
          const futureMs = ((Number(this.config?.rolling_hours) || 0) > 0 ? (Number(this.config.rolling_hours) * 60 + 15) * 60000 : 0);
          const startDt = futureMs > 0 || (Number(this.config?.rolling_past_hours) || 0) > 0
            ? new Date(now.getTime() - pastMs)
            : new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
          const endDt = futureMs > 0
            ? new Date(now.getTime() + futureMs)
            : new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);
          const startStr = startDt.toISOString();
          const endStr = endDt.toISOString();
          const path = `calendars/${calEntity}?start=${startStr}&end=${endStr}`;
          const rawEvents = await this.hass.callApi("GET", path);
          const res = Array.isArray(rawEvents) ? rawEvents.map(e => {
            const startStr = e.start?.dateTime || e.start;
            const parsedDate = startStr ? new Date(startStr) : null;
            const summary = e.summary || '';
            const desc = e.description || '';
            return {
              ...e,
              _parsedDate: parsedDate,
              _timeMs: parsedDate ? parsedDate.getTime() : null,
              _normalizedText: `${summary} ${desc}`.toLowerCase(),
              _cleanDest: _cleanTransitSummary(summary)
            };
          }) : [];
          CALENDAR_CACHE.set(cacheKey, { events: res, timestamp: new Date(), dateStr: todayStr });
          return res;
        } finally {
          CALENDAR_IN_FLIGHT.delete(cacheKey);
        }
      })();
      CALENDAR_IN_FLIGHT.set(cacheKey, fetchPromise);
      events = await fetchPromise;
    }

    this._lastCalendarFetchMs = now.getTime();
    this._rawCalendarEvents = events;
    this._processCalendarWatches(events);
  }

  _processCalendarWatches(events) {
    const now = new Date();
    const nowMs = now.getTime();
    const hm = (t) => {
      const [h, m] = t.split(':').map(Number);
      return h * 60 + m;
    };
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const toMin = hm(this.config?.time_to || "23:59");

    const newDepartures = {};
    const newPast = {};
    const newNext = {};
    const newGoneForDay = {};

    const watchesList = this._getActiveWatches();
    for (let wIdx = 0; wIdx < watchesList.length; wIdx++) {
      const watch = watchesList[wIdx];
      const line = String(watch.line || '');
      const wKey = this._watchKey(watch, wIdx);
      const lineLower = line.toLowerCase();
      const dir = (watch.direction || '').toLowerCase();
      const stopDhid = (watch.stop_dhid || this.config.stop_dhid || '').toLowerCase();

      const matching = events.filter(e => {
        const summary = (e.summary || '').toLowerCase();
        const desc = (e.description || '').toLowerCase();

        // 1. Line matching (word boundary prevents line "1" matching "10" or "41")
        const escapedLine = lineLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const lineRegex = new RegExp(`\\b${escapedLine}\\b`, 'i');
        const matchLine = lineRegex.test(summary) || desc.includes(`line: ${lineLower}`);
        if (!matchLine) return false;

        // 2. Stop DHID matching (if configured on watch or card)
        if (stopDhid) {
          const matchStop = desc.includes(stopDhid) || (e.location || '').toLowerCase().includes(stopDhid);
          if (!matchStop) return false;
        }

        // 3. Direction / Destination matching: match against route destination only (not origin stop name)
        if (dir) {
          const cleanDest = (e._cleanDest || _cleanTransitSummary(e.summary)).toLowerCase();
          const dirMatch = desc.match(/direction:\s*([^|]+)/i);
          const eventDir = dirMatch ? dirMatch[1].trim().toLowerCase() : cleanDest;
          const matchDir = eventDir.includes(dir) || cleanDest.includes(dir);
          if (!matchDir) return false;
        }

        return true;
      });

      const allMapped = matching.map(e => {
        const depTime = e._parsedDate || (e.start?.dateTime || e.start ? new Date(e.start.dateTime || e.start) : null);
        if (!depTime) return null;
        const depTimeMs = e._timeMs || depTime.getTime();
        const minutesUntil = Math.round((depTimeMs - nowMs) / 60000);
        const destination = e._cleanDest || _cleanTransitSummary(e.summary) || (watch.direction || '');
        const descLower = (e.description || '').toLowerCase();
        const isCancelled = Boolean(e.isCancelled || e.cancelled || descLower.includes('cancelled') || descLower.includes('entfällt'));
        return {
          planned: depTime,
          realtime: depTime,
          minutesUntil,
          delay: 0,
          isPast: minutesUntil < -1,
          isCancelled,
          direction: destination,
          summary: e.summary || '',
          description: e.description || '',
          calendarEvent: e
        };
      }).filter(Boolean);

      const pastLimitMin = this.config?.rolling_past_hours > 0 ? -(this.config.rolling_past_hours * 60) : 0;
      const inRangeAll = allMapped
        .filter(d => (d.minutesUntil >= -1 || (pastLimitMin < 0 && d.minutesUntil >= pastLimitMin)) && this._isDepartureInTimeRange(d.realtime))
        .sort((a, b) => a.minutesUntil - b.minutesUntil);

      const seenTimes = new Set();
      const dedupedPast = [];
      const dedupedUpcoming = [];
      for (const d of inRangeAll) {
        const timeKey = _fmtTimeHM(d.planned);
        if (seenTimes.has(timeKey)) continue;
        seenTimes.add(timeKey);
        if (d.minutesUntil < -1) dedupedPast.push(d);
        else dedupedUpcoming.push(d);
      }

      const activeUpcoming = dedupedUpcoming.filter(d => !d.isCancelled);
      if (watch.helper && activeUpcoming.length > 0 && this.hass?.states[watch.helper]) {
        const helperState = parseFloat(this.hass.states[watch.helper].state);
        if (!isNaN(helperState) && helperState >= -1) {
          const firstDep = activeUpcoming[0];
          const nearWindow = this.config?.near_poll_window_min !== undefined ? Number(this.config.near_poll_window_min) : 25;
          if (firstDep.minutesUntil <= (nearWindow + 5) && firstDep.minutesUntil >= -2) {
            const liveMinutes = Math.round(helperState);
            if (liveMinutes >= -1) {
              const liveDelay = liveMinutes - firstDep.minutesUntil;
              firstDep.delay = liveDelay;
              firstDep.minutesUntil = liveMinutes;
              firstDep.realtime = new Date(firstDep.planned.getTime() + liveDelay * 60000);
            }
          }
        }
      }

      const isGoneForDay = dedupedUpcoming.length === 0 && (this.config?.rolling_hours ? false : nowMin > toMin);

      newPast[wKey] = dedupedPast;
      newDepartures[wKey] = dedupedUpcoming;
      newNext[wKey] = activeUpcoming.length > 0 ? activeUpcoming[0].minutesUntil : null;
      newGoneForDay[wKey] = isGoneForDay;
    }

    this._pastDepartures = newPast;
    this._departures = newDepartures;
    this._nextDepartures = newNext;
    this._goneForDay = newGoneForDay;
    this._writeHelpers();
  }

  async _fetchOnlineDepartures() {
    const defaultDhid = this.config.stop_dhid;
    const dhids = new Set();
    if (defaultDhid) dhids.add(defaultDhid);

    for (const watch of this._getActiveWatches()) {
      if (watch.stop_dhid) dhids.add(watch.stop_dhid);
    }

    if (dhids.size === 0) throw new Error("No stop_dhid specified");

    const results = {};
    await Promise.all(
      Array.from(dhids).map(async (dhid) => {
        results[dhid] = await this._fetchSingleStopDepartures(dhid);
      })
    );

    this._processAllWatches(results);
  }

  async _fetchSingleStopDepartures(dhid) {
    const now = new Date();
    if (this.config?.rolling_hours && this.config.rolling_hours > 0) {
      return fetchStopDeparturesShared(dhid, now, null);
    }
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const hm = (t) => {
      const [h, m] = t.split(':').map(Number);
      return h * 60 + m;
    };
    const fromMin = hm(this.config?.time_from || "00:00");

    let targetTimeStr = null;
    if (nowMin < fromMin) {
      targetTimeStr = (this.config.time_from || "00:00").replace(":", "");
    }

    return fetchStopDeparturesShared(dhid, now, targetTimeStr);
  }

  _processAllWatches(stopResults) {
    const now = new Date();
    const hm = (t) => {
      const [h, m] = t.split(':').map(Number);
      return h * 60 + m;
    };
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const toMin = hm(this.config?.time_to || "23:59");

    const newDepartures = {};
    const newPast = {};
    const newNext = {};
    const newGoneForDay = {};

    const watchesList = this._getActiveWatches();
    for (let wIdx = 0; wIdx < watchesList.length; wIdx++) {
      const watch = watchesList[wIdx];
      const line = watch.line;
      const wKey = this._watchKey(watch, wIdx);
      const dir = (watch.direction || '').toLowerCase();
      const stopDhid = watch.stop_dhid || this.config.stop_dhid;
      const stopResult = stopResults[stopDhid] || { type: 'efa', data: [] };

      let allMapped = [];
      if (stopResult.type === 'vag') {
        const matching = stopResult.data.filter(a => {
          const matchLine = String(a.Linienname || a.line || '') === String(line);
          const matchDir = !dir || (a.Richtungstext || a.direction || '').toLowerCase().includes(dir);
          return matchLine && matchDir;
        });

        allMapped = matching.map(a => {
          const planned = new Date(a.AbfahrtszeitSoll || a.plannedDeparture);
          const delay = (a.Verspätung ?? a.delay ?? 0);
          const realtime = new Date(planned.getTime() + delay * 60000);
          const minutesUntil = Math.round((realtime - now) / 60000);
          return { planned, realtime, minutesUntil, delay, direction: a.Richtungstext || a.direction };
        });
      } else {
        const stopEvents = stopResult.data;
        const matching = stopEvents.filter(e => {
          const transportation = e.transportation || e;
          const lineName = transportation?.number || transportation?.disassembledName || '';
          const destination = transportation?.destination?.name || e.routeDescription || '';
          const matchLine = String(lineName) === String(line);
          const matchDir = !dir || destination.toLowerCase().includes(dir);
          return matchLine && matchDir;
        });

        allMapped = matching.map(e => {
          const depTime = e.departureTimePlanned || e.dateTime?.departure;
          const realTime = e.departureTimeEstimated || depTime;
          const planned = depTime ? new Date(depTime) : null;
          const realtime = realTime ? new Date(realTime) : planned;
          if (!realtime) return null;
          const minutesUntil = Math.round((realtime - now) / 60000);
          const delay = planned ? Math.round((realtime - planned) / 60000) : 0;
          const destination = e.transportation?.destination?.name || e.routeDescription || '';
          return { planned, realtime, minutesUntil, delay, direction: destination };
        }).filter(Boolean);
      }

      const pastLimitMin = Number(this.config?.rolling_past_hours) > 0 ? -(Number(this.config.rolling_past_hours) * 60) : 0;
      const inRange = allMapped
        .filter(d => (d.minutesUntil >= -1 || (pastLimitMin < 0 && d.minutesUntil >= pastLimitMin)) && this._isDepartureInTimeRange(d.realtime))
        .sort((a, b) => a.minutesUntil - b.minutesUntil);
      const pastList = inRange.filter(d => d.minutesUntil < -1).map(d => ({ ...d, isPast: true }));
      const upcoming = inRange.filter(d => d.minutesUntil >= -1).map(d => ({ ...d, isPast: false }));
      const activeUp = upcoming.filter(d => !d.isCancelled);

      const isGoneForDay = upcoming.length === 0 && (this.config?.rolling_hours ? false : nowMin > toMin);

      newPast[wKey] = pastList;
      newDepartures[wKey] = upcoming;
      newNext[wKey] = activeUp.length > 0 ? activeUp[0].minutesUntil : null;
      newGoneForDay[wKey] = isGoneForDay;
    }

    this._pastDepartures = newPast;
    this._departures = newDepartures;
    this._nextDepartures = newNext;
    this._goneForDay = newGoneForDay;
    this._writeHelpers();
  }

  /**
   * Writes the next departure time (in minutes) to configured input_number helpers
   * ONLY when write_legacy_helpers: true (default false — backend is single writer).
   */
  _writeHelpers() {
    if (!this.hass || !this.config?.write_legacy_helpers) return;
    const inWindow = this._isInTimeWindow();
    const watchesList = this._getActiveWatches();
    for (let wIdx = 0; wIdx < watchesList.length; wIdx++) {
      const watch = watchesList[wIdx];
      if (!watch.helper) continue;
      const wKey = this._watchKey(watch, wIdx);
      const minutes = inWindow ? this._nextDepartures[wKey] : null;
      const targetVal = Math.max(-1, minutes !== null && minutes !== undefined ? minutes : -1);
      const currentVal = Number(this.hass.states[watch.helper]?.state);

      // Only dispatch service call if value actually changed
      if (currentVal !== targetVal) {
        this.hass.callService('input_number', 'set_value', {
          entity_id: watch.helper,
          value: targetVal
        });
      }
    }
  }

  /**
   * Retrieves or computes a cached Set of alert override tokens.
   * Invalidated only when the raw helper state changes.
   */
  _getOverrideTokens() {
    const overridesHelper = this.config?.alert_overrides_helper || 'input_text.vgn_bus_alert_overrides';
    const overridesStr = this.hass?.states[overridesHelper]?.state || '';
    if (this._cachedOverridesStr === overridesStr && this._cachedTokensSet) {
      return this._cachedTokensSet;
    }
    this._cachedOverridesStr = overridesStr;
    if (!overridesStr) {
      this._cachedTokensSet = new Set();
    } else {
      this._cachedTokensSet = new Set(overridesStr.split(',').map(s => s.trim()).filter(Boolean));
    }
    return this._cachedTokensSet;
  }

  /**
   * Checks if an individual bus departure is scheduled to trigger a verbal TTS announcement.
   * Employs O(1) Set lookup from input_text.vgn_bus_alert_overrides.
   */
  _buildOverrideKey(watch, timeStr, dep = null) {
    const line = String(watch.line || '');
    const rawDir = `${watch.direction || ''} ${dep?.direction || ''}`.trim().toLowerCase();
    const dirSlug = rawDir.includes('amberg')
      ? 'amberg'
      : rawDir.includes('sulzbach')
        ? 'sulzbach'
        : rawDir
          ? (rawDir.split(/[\s\-–/.,]+/).filter(Boolean)[0] || '')
          : '';
    return {
      legacyKey: `${line}@${timeStr}`,
      dirKey: dirSlug ? `${line}@${timeStr}@${dirSlug}` : `${line}@${timeStr}`
    };
  }

  _isDepartureAlertActive(watch, dep) {
    if (dep?.isCancelled) return false;
    const alertSwitchEntity = watch.alerts_enabled_switch;
    const isAlertsEnabled = alertSwitchEntity
      ? (this.hass?.states[alertSwitchEntity]?.state === 'on')
      : false;

    const depDate = dep.planned || dep.realtime;
    if (!depDate) return false;
    const depHour = depDate.getHours();
    const depDay = depDate.getDay();
    const isWeekday = depDay >= 1 && depDay <= 5;

    let baseActive = isAlertsEnabled;
    if (baseActive) {
      if (watch.alert_weekdays === true && !isWeekday) {
        baseActive = false;
      }
      if (Array.isArray(watch.alert_hours) && watch.alert_hours.length === 2) {
        const [startH, endH] = watch.alert_hours;
        if (depHour < startH || depHour >= endH) {
          baseActive = false;
        }
      }
    }

    const tokens = this._getOverrideTokens();
    if (tokens.size > 0) {
      const timeStr = this._formatTime(depDate);
      const { legacyKey, dirKey } = this._buildOverrideKey(watch, timeStr, dep);

      if (tokens.has(`-${dirKey}`) || tokens.has(`-${legacyKey}`)) {
        return false;
      }
      if (tokens.has(`+${dirKey}`) || tokens.has(`+${legacyKey}`)) {
        return true;
      }
    }
    return baseActive;
  }

  /**
   * Toggles verbal alert active state for an individual bus run and persists direction-aware key.
   */
  _toggleDepartureAlert(watch, dep) {
    if (!this.hass || dep?.isCancelled) return;
    const depDate = dep.planned || dep.realtime;
    if (!depDate) return;
    const timeStr = this._formatTime(depDate);
    const { legacyKey, dirKey } = this._buildOverrideKey(watch, timeStr, dep);
    const currentlyActive = this._isDepartureAlertActive(watch, dep);

    const overridesHelper = this.config.alert_overrides_helper || 'input_text.vgn_bus_alert_overrides';
    const currentVal = this.hass?.states[overridesHelper]?.state || '';
    let items = currentVal.split(',').map(s => s.trim()).filter(Boolean);

    items = items.filter(k =>
      k !== `+${dirKey}` && k !== `-${dirKey}` &&
      k !== `+${legacyKey}` && k !== `-${legacyKey}`
    );

    items.push(currentlyActive ? `-${dirKey}` : `+${dirKey}`);
    while (items.length > 1 && items.join(',').length > 255) {
      items.shift();
    }

    const newVal = items.join(',').slice(0, 255);
    this._cachedOverridesStr = newVal;
    this._cachedTokensSet = new Set(items);

    this.hass.callService('input_text', 'set_value', {
      entity_id: overridesHelper,
      value: newVal
    });
    this.requestUpdate();
  }

  _toggleAlerts(entityId) {
    if (!this.hass || !entityId) return;
    this.hass.callService('input_boolean', 'toggle', { entity_id: entityId });
  }

  _formatMinutes(min) {
    if (min === null || min === undefined) return '—';
    if (min <= 0) return this._localize('now') || 'Now';
    return `${min} min`;
  }

  _formatTime(date) {
    return _fmtTimeHM(date);
  }

  _formatDays(days) {
    if (!days) return '';
    const list = Array.isArray(days) ? days : String(days).split(',').map(s => s.trim());
    if (list.length === 0) return '';
    const map = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' };
    const formatted = list.map(d => map[d.toLowerCase()] || d).join(', ');
    return `${formatted} `;
  }

  _setHubDirection(dir) {
    if (dir === this._hubDir) return;
    this._hubDir = dir;
    if (this.hass && this.config?.direction_entity && this.hass.states?.[this.config.direction_entity]) {
      const opt = dir === "back" ? "To Home" : "To Amberg";
      const domain = this.config.direction_entity.startsWith("select.") ? "select" : "input_select";
      this.hass.callService(domain, "select_option", {
        entity_id: this.config.direction_entity,
        option: opt
      });
    }
    if (this.config?.calendar_entity && this._rawCalendarEvents?.length > 0) {
      this._processCalendarWatches(this._rawCalendarEvents);
    } else if (this.hass) {
      this._fetchDepartures();
    }
    this.requestUpdate();
  }

  _toggleHoliday() {
    if (!this.hass || !this.config?.holiday_entity) return;
    this.hass.callService("input_boolean", "toggle", {
      entity_id: this.config.holiday_entity
    });
  }

  _fmtRelOffset(offsetMin) {
    if (offsetMin === 0) return "NOW";
    const abs = Math.abs(offsetMin);
    const sign = offsetMin < 0 ? "-" : "+";
    if (abs < 60) return `${sign}${abs}m`;
    const h = Math.floor(abs / 60);
    const m = abs % 60;
    return m === 0 ? `${sign}${h}h` : `${sign}${h}h ${String(m).padStart(2, "0")}m`;
  }

  _fmtHeroCountdown(offsetMin) {
    if (offsetMin <= 0) return "NOW";
    if (offsetMin < 60) return `${offsetMin} min`;
    const h = Math.floor(offsetMin / 60);
    const m = offsetMin % 60;
    return m === 0 ? `${h}h` : `${h}h ${m}m`;
  }

  _renderHubRailTrack(watch, wIdx, topPct, colorCls, isHoliday) {
    const line = String(watch.line || "");
    const wKey = this._watchKey(watch, wIdx);
    const pastList = (this._pastDepartures && (this._pastDepartures[wKey] || this._pastDepartures[line])) || [];
    const upList = (this._departures && (this._departures[wKey] || this._departures[line])) || [];
    const allRuns = [...pastList, ...upList];
    const firstActive = upList.find(d => !d.isCancelled) || null;
    const winPast = -60;
    const winSpan = 240; // -1h .. +3h

    return allRuns.map(dep => {
      const depDate = dep.planned || dep.realtime;
      const timeStr = this._formatTime(depDate);
      const off = dep.minutesUntil;
      if (off < -65 || off > 185) return html``;
      const leftPct = Math.max(4, Math.min(97.5, ((off - winPast) / winSpan) * 100));
      const isNext = firstActive && dep === firstActive;
      const alertOn = !dep.isPast && !dep.isCancelled && !isHoliday && this._isDepartureAlertActive(watch, dep);
      const urgent = isNext && off <= 10;
      const critical = isNext && off <= 4;
      const cls = dep.isCancelled
        ? "critical"
        : dep.isPast
          ? "past"
          : critical
            ? "critical bus-anim-pulse"
            : urgent
              ? "urgent"
              : `${colorCls}${isNext ? " next" : ""}`;
      const mutedCls = (!dep.isPast && !dep.isCancelled && !alertOn) ? "muted-run" : "";
      const tip = `Line ${line} · ${timeStr} (${dep.isCancelled ? "Cancelled" : this._fmtRelOffset(off)})${dep.delay > 0 ? ` +${dep.delay}m` : ""}${dep.isPast ? "" : " — click to toggle alert"}`;
      return html`
        <button type="button"
                class="bus-pip ${cls} ${mutedCls}"
                style="left: ${leftPct.toFixed(2)}%; top: ${topPct}%; ${dep.isCancelled ? 'text-decoration: line-through;' : ''}"
                title="${tip}"
                @click="${() => { if (!dep.isPast && !dep.isCancelled) this._toggleDepartureAlert(watch, dep); }}">
          ${timeStr}
        </button>
      `;
    });
  }

  _renderHubLineBoard(watch, wIdx, nowClock, isHoliday) {
    const line = String(watch.line || "");
    const wKey = this._watchKey(watch, wIdx);
    const isOrange = line === "486" || String(watch.color || "").toLowerCase() === "#fb923c" || wIdx === 1;
    const accentCls = isOrange ? "b-amber" : "b-sky";
    const pillCls = isOrange ? "pill-orange" : "pill-sky";
    const pastRuns = (this._pastDepartures && (this._pastDepartures[wKey] || this._pastDepartures[line])) || [];
    const upcomingRuns = (this._departures && (this._departures[wKey] || this._departures[line])) || [];
    const activeUpcoming = upcomingRuns.filter(r => !r.isCancelled);
    const nextRun = activeUpcoming[0] || null;
    const featuredRun = nextRun || upcomingRuns[0] || null;
    const laterRuns = upcomingRuns.filter(r => r !== featuredRun);

    const alertSwitchEntity = watch.alerts_enabled_switch;
    const switchOn = alertSwitchEntity ? (this.hass?.states?.[alertSwitchEntity]?.state === "on") : false;
    const masterOn = switchOn && !isHoliday;

    const isUrgent = Boolean(nextRun && nextRun.minutesUntil <= 10);
    const isCritical = Boolean(nextRun && nextRun.minutesUntil <= 4);
    const heroCls = isCritical ? "critical" : isUrgent ? "urgent" : isOrange ? "orange" : "";
    const barCls = isCritical ? "danger" : isUrgent ? "amber" : isOrange ? "orange" : "";
    const approachPct = nextRun ? Math.max(8, Math.min(100, Math.round((1 - nextRun.minutesUntil / 45) * 100))) : 0;

    const defaultDest = this._hubDir === "back"
      ? (watch.title || "Home Stop")
      : (watch.title || (line === "486" ? "Amberg Schulzentrum" : "Amberg Bahnhof"));
    const boardDest = watch.title || featuredRun?.direction || pastRuns[pastRuns.length - 1]?.direction || defaultDest;

    return html`
      <section class="bus-ss-card ${accentCls}">
        <div class="bus-card-head">
          <div class="bus-card-title">
            <span class="bus-pill ${pillCls}" style="font-size: 13px; padding: 2px 9px;">${line}</span>
            <span>${boardDest}</span>
          </div>
          ${alertSwitchEntity ? html`
            <button type="button"
                    class="bus-btn ${masterOn ? 'btn-ok' : ''}"
                    style="padding: 4px 9px; font-size: 11px;"
                    @click="${() => this._toggleAlerts(alertSwitchEntity)}">
              <ha-icon icon="${masterOn ? 'mdi:bell-outline' : 'mdi:bell-off-outline'}"></ha-icon>
              <span>${isHoliday ? "Paused" : switchOn ? "Alerts On" : "Muted"}</span>
            </button>
          ` : ''}
        </div>

        ${nextRun ? html`
          <div class="bus-hero ${heroCls}">
            <div class="bus-row-between">
              <div class="bus-row" style="gap: 12px;">
                <span class="bus-medallion ${isCritical ? 'm-danger bus-anim-pulse' : isUrgent ? 'm-amber' : isOrange ? 'm-orange' : 'm-sky'}">
                  <ha-icon icon="mdi:bus"></ha-icon>
                </span>
                <div>
                  <div class="bus-xs bus-mono bus-muted" style="text-transform: uppercase; letter-spacing: 0.06em;">Next departure</div>
                  <div class="bus-hero-eta">${this._fmtHeroCountdown(nextRun.minutesUntil)}</div>
                </div>
              </div>
              <div style="text-align: right; display: flex; flex-direction: column; align-items: flex-end; gap: 4px;">
                <div class="bus-row" style="gap: 6px;">
                  <span class="bus-mono bus-bold bus-bright" style="font-size: 20px;">${this._formatTime(nextRun.planned)}</span>
                  ${nextRun.delay > 0
                    ? html`<span class="bus-pill pill-orange">+${nextRun.delay}m</span>`
                    : html`<span class="bus-pill pill-ok">On time</span>`}
                </div>
                <span class="bus-xs bus-mono bus-muted">${isCritical ? "Leave now" : isUrgent ? "Walk soon" : "Approaching"}</span>
              </div>
            </div>
            <div class="bus-prog-track">
              <div class="bus-prog-fill ${barCls}" style="width: ${approachPct}%;"></div>
            </div>
          </div>
        ` : html`
          <div class="bus-hero off">
            <div class="bus-row" style="gap: 10px;">
              <span class="bus-medallion sm ${isOrange ? 'm-orange' : 'm-sky'}"><ha-icon icon="mdi:bus-clock"></ha-icon></span>
              <div>
                <div class="bus-bold bus-bright bus-sm">No departures in next 3h</div>
                <div class="bus-xs bus-muted">${this._loading && !this._lastUpdated ? "Loading schedule..." : "Outside active service window"}</div>
              </div>
            </div>
          </div>
        `}

        <div class="bus-col" style="gap: 4px; flex-shrink: 0;">
          <div class="bus-section-lbl">
            <span>Past 1h · Departed</span>
            <span class="bus-mono">${pastRuns.length} run${pastRuns.length === 1 ? "" : "s"}</span>
          </div>
          ${pastRuns.length > 0 ? html`
            <div class="bus-g2">
              ${pastRuns.slice(-4).map(r => html`
                <div class="bus-past-chip">
                  <span class="bus-mono bus-bold bus-sm bus-muted" style="text-decoration: line-through;">${this._formatTime(r.planned)}</span>
                  <span class="bus-xs bus-mono bus-soft">${this._fmtRelOffset(r.minutesUntil)}</span>
                </div>
              `)}
            </div>
          ` : html`
            <div class="bus-past-chip" style="opacity: 0.45;">
              <span class="bus-xs bus-mono bus-soft">No runs departed in past 1h</span>
            </div>
          `}
        </div>

        <div class="bus-now-divider">
          <span class="bus-now-line"></span>
          <span class="bus-now-pill">
            <span class="bus-now-dot"></span>
            <span>NOW · ${nowClock}</span>
          </span>
          <span class="bus-now-line"></span>
        </div>

        <div class="bus-col grow">
          <div class="bus-section-lbl">
            <span>Next 3h · Upcoming</span>
            <span class="bus-mono">${upcomingRuns.length} run${upcomingRuns.length === 1 ? "" : "s"}</span>
          </div>

          ${featuredRun ? (() => {
            const alertActive = !featuredRun.isCancelled && !isHoliday && this._isDepartureAlertActive(watch, featuredRun);
            const muted = !alertActive;
            return html`
              <button type="button"
                      class="bus-run-card featured ${isOrange ? 'orange' : ''} ${muted ? 'muted-run' : ''}"
                      title="Toggle alert for ${line} at ${this._formatTime(featuredRun.planned)}"
                      @click="${() => this._toggleDepartureAlert(watch, featuredRun)}">
                <div class="bus-row" style="gap: 8px;">
                  <span class="bus-mono bus-bold bus-bright" style="font-size: 17px; ${featuredRun.isCancelled ? 'text-decoration: line-through;' : ''}">${this._formatTime(featuredRun.planned)}</span>
                  ${featuredRun.isCancelled
                    ? html`<span class="bus-pill pill-danger">Cancelled</span>`
                    : featuredRun.delay > 0
                      ? html`<span class="bus-pill pill-orange">+${featuredRun.delay}m</span>`
                      : html`<span class="bus-ontime-dot" title="On time"></span>`}
                </div>
                <div class="bus-row" style="gap: 8px;">
                  <span class="bus-pill ${featuredRun.isCancelled ? 'pill-danger' : isCritical ? 'pill-danger' : isUrgent ? 'pill-amber' : pillCls}" style="font-size: 12px;">
                    ${featuredRun.isCancelled ? "—" : this._fmtRelOffset(featuredRun.minutesUntil)}
                  </span>
                  <span class="bus-pill ${muted ? 'pill-danger' : 'pill-ok'}" style="padding: 3px 6px;">
                    <ha-icon icon="${muted ? 'mdi:bell-off-outline' : 'mdi:bell-outline'}"></ha-icon>
                  </span>
                </div>
              </button>
            `;
          })() : ''}

          <div class="bus-g2 bus-runs-scroll">
            ${laterRuns.map(r => {
              const alertActive = !r.isCancelled && !isHoliday && this._isDepartureAlertActive(watch, r);
              const muted = !alertActive;
              return html`
                <button type="button"
                        class="bus-run-card ${muted ? 'muted-run' : ''}"
                        title="${r.isCancelled ? 'Cancelled run' : `Toggle alert for ${line} at ${this._formatTime(r.planned)}`}"
                        @click="${() => this._toggleDepartureAlert(watch, r)}">
                  <div class="bus-row" style="gap: 6px; min-width: 0;">
                    <span class="bus-mono bus-bold ${r.isCancelled ? 'bus-muted' : 'bus-bright'}" style="font-size: 14.5px; ${r.isCancelled ? 'text-decoration: line-through;' : ''}">${this._formatTime(r.planned)}</span>
                    ${r.isCancelled
                      ? html`<span class="bus-pill pill-danger" style="font-size: 9px; padding: 1px 5px;">Cancelled</span>`
                      : r.delay > 0
                        ? html`<span class="bus-pill pill-orange" style="font-size: 9.5px; padding: 1px 5px;">+${r.delay}m</span>`
                        : html`<span class="bus-ontime-dot" title="On time"></span>`}
                  </div>
                  <div class="bus-row" style="gap: 6px;">
                    <span class="bus-xs bus-mono bus-muted">${r.isCancelled ? "—" : this._fmtRelOffset(r.minutesUntil)}</span>
                    <span style="color: ${r.isCancelled || muted ? '#fecaca' : '#a7f3d0'}; display: inline-flex; --mdc-icon-size: 13px;">
                      <ha-icon icon="${muted || r.isCancelled ? 'mdi:bell-off-outline' : 'mdi:bell-outline'}"></ha-icon>
                    </span>
                  </div>
                </button>
              `;
            })}
          </div>
        </div>
      </section>
    `;
  }

  _renderHub() {
    const watches = this._getActiveWatches();
    const dirAmberg = this._hubDir !== "back";
    const isHoliday = Boolean(this.config.holiday_entity && this.hass?.states?.[this.config.holiday_entity]?.state === "on");

    const now = new Date();
    const fmtAt = (deltaMin) => _fmtTimeHM(new Date(now.getTime() + deltaMin * 60000));
    const nowClock = _fmtTimeHM(now);
    const minus1h = fmtAt(-60);
    const plus1h = fmtAt(60);
    const plus2h = fmtAt(120);
    const plus3h = fmtAt(180);

    const w0 = watches[0] || { line: "456" };
    const w1 = watches[1] || null;
    const isHouseHolidayEntity = String(this.config.holiday_entity || "").includes("house_holiday_mode");
    const holidayBannerText = isHouseHolidayEntity
      ? "Holiday — Alerts & Live Poll Paused"
      : "Holiday — Floor Alerts Muted";

    return html`
      ${this.renderStyle('vgn-departure-card.css')}
      <div class="bus-hub-stage">
        <!-- 1. Compact Top Control Bar -->
        <div class="bus-ss-card bus-top-bar">
          <div class="bus-row" style="gap: 9px; flex-wrap: wrap;">
            <span class="bus-medallion sm m-sky">
              <ha-icon icon="mdi:bus"></ha-icon>
            </span>

            <div class="bus-segmented">
              <button type="button" class="${dirAmberg ? 'active' : ''}" @click="${() => this._setHubDirection('amberg')}">To Amberg</button>
              <button type="button" class="${!dirAmberg ? 'active' : ''}" @click="${() => this._setHubDirection('back')}">Back Home</button>
            </div>

            <span class="bus-pill pill-sky">
              <ha-icon icon="mdi:clock-outline"></ha-icon>
              <span>-1h · ${nowClock} · +3h</span>
            </span>

            ${isHoliday
              ? html`<span class="bus-pill pill-orange"><ha-icon icon="mdi:bag-suitcase"></ha-icon><span>${holidayBannerText}</span></span>`
              : html`<span class="bus-pill pill-ok"><ha-icon icon="mdi:check"></ha-icon><span>Live Schedule</span></span>`}
          </div>

          <div class="bus-row" style="gap: 7px;">
            ${this.config.holiday_entity ? html`
              <button type="button" class="bus-btn ${isHoliday ? 'btn-amber' : ''}" @click="${() => this._toggleHoliday()}">
                <ha-icon icon="mdi:bag-suitcase-outline"></ha-icon>
                <span>Holiday</span>
              </button>
            ` : ''}
            <button type="button" class="bus-btn btn-primary" ?disabled="${this._loading}" @click="${() => this._fetchDepartures(true)}">
              <ha-icon class="${this._loading ? 'spin' : ''}" icon="mdi:refresh"></ha-icon>
              <span>Refresh</span>
            </button>
          </div>
        </div>

        <!-- 2. Full-Width 4-Hour Dual-Track Rolling Timeline Rail -->
        <section class="bus-ss-card b-sky bus-rail-card">
          <div class="bus-row-between">
            <div class="bus-card-title" style="font-size: 12px;">
              <ha-icon icon="mdi:clock-outline"></ha-icon>
              <span>Rolling Window · ${minus1h} – ${plus3h}</span>
            </div>
            <div class="bus-row" style="gap: 8px;">
              <span class="bus-pill pill-sky" style="font-size: 10px; padding: 1px 6px;">${w0.line}</span>
              ${w1 ? html`<span class="bus-pill pill-orange" style="font-size: 10px; padding: 1px 6px;">${w1.line}</span>` : ''}
              <span class="bus-xs bus-mono bus-soft">Dimmed = Past 1h · Click pip to toggle bell</span>
            </div>
          </div>

          <div class="bus-rail-wrap">
            <div class="bus-rail-past"></div>
            <div class="bus-rail-tick" style="left: 50%;"></div>
            <div class="bus-rail-tick" style="left: 75%;"></div>
            <div class="bus-rail-now"></div>

            <span class="bus-rail-axis-lbl" style="left: 8px;">-1h<span class="bus-axis-hm"> · ${minus1h}</span></span>
            <span class="bus-rail-axis-lbl now" style="left: 25%;">NOW · ${nowClock}</span>
            <span class="bus-rail-axis-lbl" style="left: 50%; transform: translateX(-50%);">+1h<span class="bus-axis-hm"> · ${plus1h}</span></span>
            <span class="bus-rail-axis-lbl" style="left: 75%; transform: translateX(-50%);">+2h<span class="bus-axis-hm"> · ${plus2h}</span></span>
            <span class="bus-rail-axis-lbl" style="right: 8px;">+3h<span class="bus-axis-hm"> · ${plus3h}</span></span>

            <span class="bus-track-badge sky">${w0.line}</span>
            <div class="bus-track-line" style="top: 46%;"></div>
            ${this._renderHubRailTrack(w0, 0, 46, "sky", isHoliday)}

            ${w1 ? html`
              <span class="bus-track-badge orange">${w1.line}</span>
              <div class="bus-track-line" style="top: 77%;"></div>
              ${this._renderHubRailTrack(w1, 1, 77, "orange", isHoliday)}
            ` : ''}
          </div>
        </section>

        <!-- 3. Side-by-Side Line Boards (456 Left | 486 Right) -->
        <div class="bus-boards-grid">
          ${watches.slice(0, 2).map((w, idx) => this._renderHubLineBoard(w, idx, nowClock, isHoliday))}
        </div>
      </div>
    `;
  }

  render() {
    if (!this.config) return html``;
    if (this.config.mode === "hub") return this._renderHub();

    const inWindow = this._isInTimeWindow();
    const watches = this.config.watches || [];
    const lastUpdatedStr = this._lastUpdated
      ? this._formatTime(this._lastUpdated)
      : '—';

    const isFlat = this.config.flat === true;
    return html`
      ${this.renderStyle('vgn-departure-card.css')}
      <ha-card class="vgn-card ${inWindow ? 'in-window' : 'out-window'} ${isFlat ? 'is-flat' : ''}">
        <div class="vgn-header">
          <div class="vgn-header-left">
            <ha-icon icon="mdi:bus-clock" class="vgn-bus-icon"></ha-icon>
            <div class="vgn-header-info">
              <div class="vgn-stop-name">${this.config.stop_name}</div>
              <div class="vgn-window-label">
                ${this.config.rolling_hours > 0
                  ? `${this._formatDays(this.config.days)}${(this._localize('next_hours') || 'Next {hours}h').replace('{hours}', this.config.rolling_hours)}`
                  : `${this._formatDays(this.config.days)}${this.config.time_from} – ${this.config.time_to}`
                }
                ${!inWindow ? html`<span class="vgn-outside-badge">${this._localize('outside_window') || 'Outside window'}</span>` : ''}
              </div>
            </div>
          </div>
          <div class="vgn-header-right">
            ${this._loading ? html`<ha-icon icon="mdi:loading" class="vgn-loading-icon spin"></ha-icon>` : ''}
            <div class="vgn-updated">${this._localize('updated') || 'Updated'}: ${lastUpdatedStr}</div>
          </div>
        </div>

        ${this._error ? html`
          <div class="vgn-error">
            <ha-icon icon="mdi:alert-circle-outline"></ha-icon>
            ${this._error}
          </div>
        ` : ''}

        <div class="vgn-watches">
          ${watches.map((watch, wIdx) => this._renderWatch(watch, wIdx))}
        </div>

        <div class="vgn-footer">
          <button
            class="vgn-refresh-btn ${this._loading ? 'loading' : ''}"
            ?disabled="${this._loading}"
            @click="${() => this._fetchDepartures(true)}"
          >
            <ha-icon icon="${this._loading ? 'mdi:loading' : 'mdi:refresh'}" class="${this._loading ? 'spin' : ''}"></ha-icon>
            ${this._loading
              ? (this._localize('refreshing') || 'Refreshing...')
              : (this._localize('refresh') || 'Refresh')}
          </button>
        </div>
      </ha-card>
    `;
  }

  _renderWatch(watch, wIdx = 0) {
    const line = watch.line;
    const wKey = this._watchKey(watch, wIdx);
    const hasAlertConfig = watch.alert_minutes !== undefined && watch.alert_minutes !== null && watch.alert_minutes !== false && watch.alert_minutes !== 0;
    const alertMin = hasAlertConfig ? watch.alert_minutes : 0;
    const alertSwitchEntity = watch.alerts_enabled_switch;
    const isAlertsEnabled = alertSwitchEntity
      ? (this.hass?.states[alertSwitchEntity]?.state === 'on')
      : false;
    const pastDepartures = (this._pastDepartures && (this._pastDepartures[wKey] || this._pastDepartures[line])) || [];
    const departures = (this._departures && (this._departures[wKey] || this._departures[line])) || [];
    const activeDepartures = departures.filter(d => !d.isCancelled);
    const nextRun = activeDepartures[0] || departures[0] || null;
    const nextMin = this._nextDepartures && (this._nextDepartures[wKey] !== undefined ? this._nextDepartures[wKey] : this._nextDepartures[line]);
    const isAlert = hasAlertConfig && isAlertsEnabled && nextMin !== null && nextMin !== undefined && nextMin <= alertMin;
    const isEmpty = departures.length === 0 && pastDepartures.length === 0;
    const pastHrs = Number(this.config?.rolling_past_hours) || 0;
    const futureHrs = Number(this.config?.rolling_hours) || 3;
    const spanMin = (pastHrs + futureHrs) * 60 || 180;
    const nowPct = Math.round(((pastHrs * 60) / spanMin) * 100);
    const approachPct = nextMin !== null && nextMin !== undefined ? Math.max(8, Math.min(100, Math.round((1 - nextMin / 45) * 100))) : 0;

    return html`
      <div class="vgn-watch ${isAlert ? 'alert' : ''} ${isEmpty ? 'empty' : ''}">
        <div class="vgn-watch-header">
          <div class="vgn-line-badge" style="background: ${this._lineColor(line, watch)}">
            ${line}
          </div>
          <div class="vgn-watch-info">
            <div class="vgn-watch-direction">
              <ha-icon icon="${this._modeIcon(line, watch.mode, watch.icon)}"></ha-icon>
              ${watch.direction || '—'}
            </div>
          </div>
          ${alertSwitchEntity ? html`
            <button class="vgn-alert-toggle-btn ${isAlertsEnabled ? 'enabled' : 'muted'}"
              @click="${(e) => { e.stopPropagation(); this._toggleAlerts(alertSwitchEntity); }}"
              title="${isAlertsEnabled ? (this._localize('alerts_enabled_title') || 'Voice alerts enabled') : (this._localize('alerts_muted_title') || 'Voice alerts muted')}">
              <ha-icon icon="${isAlertsEnabled ? 'mdi:volume-high' : 'mdi:volume-off'}"></ha-icon>
            </button>
          ` : ''}
          <div class="vgn-next-time ${isAlert ? 'alert-pulse' : ''}">
            ${activeDepartures.length === 0
              ? html`<span class="vgn-no-service">—</span>`
              : html`
                <span class="vgn-minutes ${nextMin <= 0 ? 'now' : nextMin <= alertMin ? 'urgent' : ''}">${this._formatMinutes(nextMin)}</span>
              `
            }
          </div>
        </div>

        ${nextRun ? html`
          <div class="vgn-hero ${!nextRun.isCancelled && nextMin <= 4 ? 'critical' : !nextRun.isCancelled && nextMin <= 10 ? 'urgent' : ''}">
            <div class="vgn-hero-top">
              <span class="vgn-hero-time">${this._formatTime(nextRun.planned)}</span>
              <span class="vgn-hero-eta">${nextRun.isCancelled ? '—' : this._formatMinutes(nextRun.minutesUntil)}</span>
              ${nextRun.isCancelled
                ? html`<span class="vgn-cancelled-badge">Cancelled</span>`
                : nextRun.delay > 0
                  ? html`<span class="vgn-dep-delay">+${nextRun.delay}m</span>`
                  : html`<span class="vgn-ontime-dot" title="On time"></span>`}
            </div>
            <div class="vgn-progress-track"><div class="vgn-progress-fill" style="width:${nextRun.isCancelled ? 0 : approachPct}%"></div></div>
          </div>
        ` : ''}

        ${pastHrs > 0 ? html`
          <div class="vgn-rail">
            <div class="vgn-rail-past" style="width:${nowPct}%"></div>
            <div class="vgn-rail-tick" style="left:${nowPct + (100 - nowPct) / 3}%"></div>
            <div class="vgn-rail-tick" style="left:${nowPct + ((100 - nowPct) * 2) / 3}%"></div>
            <div class="vgn-rail-now" style="left:${nowPct}%"></div>
            <span class="vgn-rail-lbl" style="left:6px;">-${pastHrs}h</span>
            <span class="vgn-rail-lbl now" style="left:${nowPct}%;">NOW</span>
            <span class="vgn-rail-lbl" style="left:${(nowPct + (100 - nowPct) / 3).toFixed(1)}%;transform:translateX(-50%);">+${Math.round(futureHrs / 3)}h</span>
            <span class="vgn-rail-lbl" style="left:${(nowPct + ((100 - nowPct) * 2) / 3).toFixed(1)}%;transform:translateX(-50%);">+${Math.round((futureHrs * 2) / 3)}h</span>
            <span class="vgn-rail-lbl" style="right:6px;">+${futureHrs}h</span>
            ${[...pastDepartures, ...departures].slice(0, 10).map(d => {
              const pos = Math.max(5, Math.min(95, ((d.minutesUntil + pastHrs * 60) / spanMin) * 100));
              const isNext = nextRun && d.planned && nextRun.planned && d.planned.getTime() === nextRun.planned.getTime();
              const alertOn = !d.isPast && !d.isCancelled && this._isDepartureAlertActive(watch, d);
              return html`<button type="button"
                class="vgn-rail-pip ${d.isPast ? 'past' : d.isCancelled ? 'cancelled' : isNext ? 'next' : ''} ${!d.isPast && !d.isCancelled && !alertOn ? 'muted' : ''}"
                style="left:${pos.toFixed(1)}%"
                @click="${() => !d.isPast && !d.isCancelled && this._toggleDepartureAlert(watch, d)}"
                title="${this._formatTime(d.planned)}${d.delay > 0 ? ` +${d.delay}m` : ''}">${this._formatTime(d.planned)}</button>`;
            })}
          </div>
        ` : ''}

        ${pastDepartures.length > 0 ? html`
          <div class="vgn-past-strip">
            ${pastDepartures.map(p => html`
              <span class="vgn-past-chip">${this._formatTime(p.planned)}</span>
            `)}
          </div>
        ` : ''}

        ${pastHrs > 0 || pastDepartures.length > 0 ? html`<div class="vgn-now-divider"><span>NOW</span></div>` : ''}

        ${departures.length > 0 ? html`
          <div class="vgn-departures">
            ${departures.slice(0, watch.max_departures || this.config?.max_departures || 12).map((dep, i) => {
              const isAlertActive = this._isDepartureAlertActive(watch, dep);
              const alertTooltip = dep.isCancelled
                ? 'Cancelled'
                : isAlertActive
                  ? (this._localize('alert_enabled') || 'Voice alert active (click to mute)')
                  : (this._localize('alert_disabled') || 'Voice alert disabled (click to activate)');

              return html`
                <div class="vgn-dep-row ${i === 0 ? 'first' : ''} ${dep.isCancelled ? 'cancelled' : ''} ${isAlertActive ? 'alert-active' : ''}"
                  @click="${() => this._toggleDepartureAlert(watch, dep)}"
                  title="${alertTooltip}">
                  <div class="vgn-dep-time">
                    <span class="vgn-dep-planned">${this._formatTime(dep.planned)}</span>
                    ${dep.isCancelled ? html`<span class="vgn-cancelled-badge">Cancelled</span>` : ''}
                    ${!dep.isCancelled && dep.delay > 0 ? html`<span class="vgn-dep-delay">+${dep.delay}</span>` : ''}
                    ${!dep.isCancelled && dep.delay < 0 ? html`<span class="vgn-dep-early">${dep.delay}</span>` : ''}
                  </div>
                  <div class="vgn-dep-destination" title="${dep.direction || watch.direction || ''}">
                    ${dep.direction || watch.direction || '—'}
                  </div>
                  <div class="vgn-dep-until ${dep.minutesUntil <= alertMin ? 'urgent' : ''}">
                    ${dep.isCancelled ? '—' : this._formatMinutes(dep.minutesUntil)}
                  </div>
                  <div
                    class="vgn-row-alert-btn ${isAlertActive && !dep.isCancelled ? 'active' : 'muted'}"
                    title="${alertTooltip}">
                    <ha-icon icon="${isAlertActive && !dep.isCancelled ? 'mdi:volume-high' : 'mdi:volume-off'}"></ha-icon>
                  </div>
                </div>
              `;
            })}
          </div>
        ` : html`
          <div class="vgn-no-departures">
            ${this._loading && !this._lastUpdated
              ? (this._localize('loading') || 'Loading...')
              : (this._goneForDay && (this._goneForDay[wKey] || this._goneForDay[line])
                  ? (this._localize('gone_for_day') || 'All departures completed for today')
                  : (this._localize('no_departures') || 'No departures found'))}
          </div>
        `}
      </div>
    `;
  }

  _modeIcon(line, mode, watchIcon) {
    if (watchIcon) return watchIcon;
    const l = String(line || '').toUpperCase();
    const m = String(mode || '').toLowerCase();
    if (l.startsWith('U') || m === 'ubahn') return 'mdi:subway';
    if (l.startsWith('S') || m === 'sbahn') return 'mdi:train-variant';
    if (l.startsWith('RE') || l.startsWith('RB') || l.startsWith('IC') || l.startsWith('ICE') || m === 'train' || m === 'regionalzug') return 'mdi:train';
    if (l.startsWith('TRAM') || m === 'tram') return 'mdi:tram';
    return 'mdi:bus';
  }

  _lineColor(line, watch) {
    if (watch?.color) return watch.color;
    const l = String(line || '').toUpperCase();
    const networkColors = {
      'U1': '#d01e38',
      'U2': '#cd126b',
      'U3': '#00893b'
    };
    if (networkColors[l]) return networkColors[l];
    if (l.startsWith('U')) return '#00509a';
    if (l.startsWith('S')) return '#008e4e';
    if (l.startsWith('RE') || l.startsWith('RB') || l.startsWith('IC') || l.startsWith('ICE')) return '#991b1b';
    if (l.startsWith('TRAM')) return '#dc2626';
    return '#0284c7';
  }
}

if (!customElements.get("vgn-departure-card")) {
  customElements.define("vgn-departure-card", VGNDepartureCard);
}
window.customCards = window.customCards || [];
window.customCards.push({
  type: "vgn-departure-card",
  name: "VGN Departure Card",
  description: "Zeigt Abfahrten aus dem lokalen Kalender (oder VGN API) und ermöglicht sprachgesteuerte Benachrichtigungen pro Buslinie und Einzelfahrt.",
  preview: true
});

export {
  IN_FLIGHT_FETCHES,
  CALENDAR_CACHE,
  CALENDAR_IN_FLIGHT,
  DEPARTURES_CACHE,
  _fmtDate,
  _fmtTime,
  _fmtTimeHM,
  fetchStopDeparturesShared,
  VGNDepartureCard
};

