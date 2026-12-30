import { HAControlBase, html } from "../ha-control-base.js?v=0.8.1";

const VERSION = new URL(import.meta.url).searchParams.get("v") || "1.0.2";

const APPLIANCE_HISTORY_TTL_MS = 60000;
export const APPLIANCE_HISTORY_CACHE = new Map();
const APPLIANCE_HISTORY_IN_FLIGHT = new Map();

const STATE_META = {
  detecting:       { key: "detecting", label: "Detecting",      color: "#a855f7", cls: "purple", active: true },
  running:         { key: "running",   label: "Running",        color: "#38bdf8", cls: "sky",    active: true },
  rinsing:         { key: "rinsing",   label: "Rinsing",        color: "#14b8a6", cls: "teal",   active: true },
  spinning:        { key: "spinning",  label: "Spinning",       color: "#60a5fa", cls: "blue",   active: true },
  drying:          { key: "drying",    label: "Drying",         color: "#fb923c", cls: "orange", active: true },
  steam_softening: { key: "steam",     label: "Steam Soften",   color: "#fb923c", cls: "orange", active: true },
  refreshing:      { key: "refresh",   label: "Refreshing",     color: "#fb923c", cls: "orange", active: true },
  cooling:         { key: "cooling",   label: "Cooling",        color: "#14b8a6", cls: "teal",   active: true },
  cool_down:       { key: "cooling",   label: "Cool Down",      color: "#14b8a6", cls: "teal",   active: true },
  wrinkle_care:    { key: "wrinkle",   label: "Wrinkle Care",   color: "#f59e0b", cls: "amber",  active: true },
  pause:           { key: "paused",    label: "Paused",         color: "#f59e0b", cls: "amber",  active: false, hold: true },
  paused:          { key: "paused",    label: "Paused",         color: "#f59e0b", cls: "amber",  active: false, hold: true },
  rinse_hold:      { key: "paused",    label: "Rinse Hold",     color: "#f59e0b", cls: "amber",  active: false, hold: true },
  reserved:        { key: "paused",    label: "Scheduled",      color: "#f59e0b", cls: "amber",  active: false, hold: true },
  end:             { key: "finished",  label: "Finished",       color: "#10b981", cls: "ok",     active: false, finish: true },
  finished:        { key: "finished",  label: "Finished",       color: "#10b981", cls: "ok",     active: false, finish: true },
  error:           { key: "error",     label: "Error",          color: "#ef4444", cls: "danger", active: false, error: true },
  fault:           { key: "error",     label: "Fault",          color: "#ef4444", cls: "danger", active: false, error: true },
  initial:         { key: "initial",   label: "Program Wake",   color: "#94a3b8", cls: "slate",  active: false, wake: true },
  power_off:       { key: "off",       label: "Power Off",      color: "#64748b", cls: "off",    active: false },
  off:             { key: "off",       label: "Off",            color: "#64748b", cls: "off",    active: false },
  sleep:           { key: "off",       label: "Sleep",          color: "#64748b", cls: "off",    active: false },
  idle:            { key: "off",       label: "Idle",           color: "#64748b", cls: "off",    active: false },
  standby:         { key: "off",       label: "Standby",        color: "#64748b", cls: "off",    active: false },
  unavailable:     { key: "offline",   label: "Offline",        color: "#475569", cls: "off",    active: false, offline: true },
  unknown:         { key: "offline",   label: "Offline",        color: "#475569", cls: "off",    active: false, offline: true }
};

function getStateMeta(rawState) {
  const norm = String(rawState || "").trim().toLowerCase();
  if (STATE_META[norm]) return STATE_META[norm];
  const pretty = norm ? norm.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase()) : "Unknown";
  return { key: norm || "other", label: pretty, color: "#38bdf8", cls: "sky", active: true };
}

function fmtClockHM(ms) {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function fmtClockHMS(ms) {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:${String(d.getSeconds()).padStart(2, "0")}`;
}

function fmtDuration(ms) {
  if (!Number.isFinite(ms) || ms < 1000) return "<1s";
  const totalSec = Math.round(ms / 1000);
  if (totalSec < 60) return `${totalSec}s`;
  const totalMin = Math.floor(totalSec / 60);
  const remSec = totalSec % 60;
  if (totalMin < 60) return remSec > 0 && totalMin < 10 ? `${totalMin}m ${remSec}s` : `${totalMin}m`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

export class ApplianceActivityCard extends HAControlBase {
  static get properties() {
    return {
      ...super.properties,
      config: {},
      _loading: { state: true },
      _transitions: { state: true },
      _cycles: { state: true },
      _selectedIdx: { state: true }
    };
  }

  static async getConfigElement() {
    if (!customElements.get("appliance-activity-card-editor")) {
      await import(`./appliance-activity-card-editor.js?v=${VERSION}`);
    }
    return document.createElement("appliance-activity-card-editor");
  }

  static getStubConfig() {
    return {
      entity: "sensor.front_load_washer_current_status",
      appliance_type: "washer",
      hours: 24
    };
  }

  get translationPath() {
    return "/local/ha-controls/appliance-activity-card/translations";
  }

  get translationVersion() {
    return VERSION;
  }

  constructor() {
    super();
    this._loading = false;
    this._transitions = [];
    this._cycles = [];
    this._selectedIdx = -1;
    this._lastEntitySig = "";
    this._lastFetchAt = 0;
    this._fetchInFlight = false;
    this._hasConnected = false;
  }

  setConfig(config) {
    if (!config || !config.entity) {
      throw new Error("appliance-activity-card requires an 'entity'");
    }
    this._watchedEntities = null;
    const isDryer = config.appliance_type
      ? String(config.appliance_type).toLowerCase() === "dryer"
      : String(config.entity).toLowerCase().includes("dryer");
    this.config = {
      hours: 24,
      todo_entity: "todo.german_home",
      unload_task_name: isDryer ? "Unload Dryer" : "Unload Washer",
      ...config,
      appliance_type: isDryer ? "dryer" : "washer"
    };
    this._lastEntitySig = "";
  }

  _getWatchedEntities(config) {
    const cfg = config !== undefined ? config : this.config;
    if (this._isWatchedCacheValid(cfg)) return this._watchedEntities;
    const ents = new Set(super._getWatchedEntities(cfg) || []);
    [
      cfg?.entity,
      cfg?.power_entity,
      cfg?.energy_entity,
      cfg?.eta_entity,
      cfg?.finished_ago_entity,
      cfg?.needs_unload_entity,
      cfg?.damp_entity,
      cfg?.todo_entity
    ].forEach(e => { if (e) ents.add(e); });
    return this._cacheWatchedEntities(cfg, Array.from(ents));
  }

  connectedCallback() {
    super.connectedCallback();
    this._hasConnected = true;
    if (this.hass && this.config?.entity) {
      this._fetchHistory(false);
    }
  }

  updated(changedProps) {
    super.updated(changedProps);
    if (!this.hass || !this.config?.entity) return;
    if (!changedProps.has("hass") && !changedProps.has("config")) return;
    const st = this.hass.states?.[this.config.entity];
    const sig = `${this.config.entity}:${st?.state ?? ""}:${st?.last_changed ?? ""}`;
    if (sig !== this._lastEntitySig) {
      this._fetchHistory(false);
    }
  }

  _parsePointMs(pt) {
    if (!pt) return NaN;
    if (pt.last_changed || pt.last_updated) return new Date(pt.last_changed || pt.last_updated).getTime();
    if (typeof pt.lc === "number") return pt.lc * 1000;
    if (typeof pt.lu === "number") return pt.lu * 1000;
    return NaN;
  }

  /**
   * Parses raw Recorder history points into clean 24h state transitions and cycle runs,
   * collapsing idle Home Assistant restart blips (e.g. power_off -> unavailable -> power_off).
   */
  _processHistorySeries(rawSeries, windowStartMs, nowMs) {
    const cleaned = [];
    if (Array.isArray(rawSeries)) {
      for (let i = 0; i < rawSeries.length; i++) {
        const rawSt = String(rawSeries[i]?.state ?? "").trim().toLowerCase();
        if (!rawSt) continue;
        const tsMs = this._parsePointMs(rawSeries[i]);
        if (isNaN(tsMs) || tsMs > nowMs + 60000) continue;
        cleaned.push({ rawState: rawSt, tsMs });
      }
    }
    cleaned.sort((a, b) => a.tsMs - b.tsMs);

    // Collapse idle unavailable/unknown blips when preceding and following real state match
    const collapsed = [];
    for (let i = 0; i < cleaned.length; i++) {
      const cur = cleaned[i];
      const meta = getStateMeta(cur.rawState);
      if (meta.offline && collapsed.length > 0 && i + 1 < cleaned.length) {
        const prev = collapsed[collapsed.length - 1];
        const prevMeta = getStateMeta(prev.rawState);
        // Find next non-offline state
        let nextReal = null;
        for (let j = i + 1; j < cleaned.length; j++) {
          if (!getStateMeta(cleaned[j].rawState).offline) {
            nextReal = cleaned[j];
            break;
          }
        }
        if (!prevMeta.active && nextReal && nextReal.rawState === prev.rawState) {
          continue;
        }
      }
      if (collapsed.length > 0 && collapsed[collapsed.length - 1].rawState === cur.rawState) {
        continue;
      }
      collapsed.push(cur);
    }

    const windowSpan = Math.max(1, nowMs - windowStartMs);
    const leftFor = (ms) => {
      const clamped = Math.max(windowStartMs, Math.min(nowMs, ms));
      return 6 + ((clamped - windowStartMs) / windowSpan) * 89;
    };

    // Build visible state-change points within [windowStartMs, nowMs] (index >= 1 are actual state changes from collapsed[i - 1])
    const transitions = [];
    const startIdx = collapsed.length > 1 ? 1 : 0;
    for (let i = startIdx; i < collapsed.length; i++) {
      const cur = collapsed[i];
      const prev = i > 0 ? collapsed[i - 1] : null;
      const next = i + 1 < collapsed.length ? collapsed[i + 1] : null;
      if (cur.tsMs < windowStartMs) continue;

      const endMs = next ? Math.min(nowMs, next.tsMs) : nowMs;
      const durationMs = Math.max(0, endMs - cur.tsMs);
      const meta = getStateMeta(cur.rawState);
      const prevMeta = prev ? getStateMeta(prev.rawState) : null;
      transitions.push({
        idx: transitions.length,
        rawState: cur.rawState,
        meta,
        prevLabel: prevMeta ? prevMeta.label : "Start",
        tsMs: cur.tsMs,
        endMs,
        durationMs,
        left: leftFor(cur.tsMs),
        laneOffset: 0
      });
    }

    // Apply 3-lane vertical micro-stagger (0, -9px, +9px) when adjacent points sit < 2.3% apart horizontally
    const lanes = [0, -9, 9];
    let clusterStep = 0;
    for (let i = 1; i < transitions.length; i++) {
      if (Math.abs(transitions[i].left - transitions[i - 1].left) < 2.3) {
        clusterStep = (clusterStep + 1) % 3;
        transitions[i].laneOffset = lanes[clusterStep];
      } else {
        clusterStep = 0;
      }
    }

    // Build active cycle span bars (start of active phase -> end/power_off or NOW)
    const cycles = [];
    let openStart = null;
    for (let i = 0; i < collapsed.length; i++) {
      const pt = collapsed[i];
      const m = getStateMeta(pt.rawState);
      if (m.active && openStart === null) {
        openStart = Math.max(windowStartMs, pt.tsMs);
      } else if (!m.active && !m.hold && openStart !== null) {
        const endT = Math.max(openStart, Math.min(nowMs, pt.tsMs));
        if (endT > windowStartMs && (endT - openStart) >= 30000) {
          cycles.push({
            startMs: openStart,
            endMs: endT,
            durationMs: endT - openStart,
            left: leftFor(openStart),
            width: Math.max(1.6, leftFor(endT) - leftFor(openStart)),
            isActive: false
          });
        }
        openStart = null;
      }
    }
    if (openStart !== null) {
      cycles.push({
        startMs: openStart,
        endMs: nowMs,
        durationMs: Math.max(0, nowMs - openStart),
        left: leftFor(openStart),
        width: Math.max(1.8, leftFor(nowMs) - leftFor(openStart)),
        isActive: true
      });
    }

    return { transitions, cycles };
  }

  _applyHistorySeries(series, windowStartMs, nowMs) {
    const { transitions, cycles } = this._processHistorySeries(series, windowStartMs, nowMs);
    this._transitions = transitions;
    this._cycles = cycles;
    let bestIdx = transitions.length - 1;
    for (let i = transitions.length - 1; i >= 0; i--) {
      if (transitions[i].meta.finish || transitions[i].meta.active || transitions[i].meta.error) {
        bestIdx = i;
        break;
      }
    }
    this._selectedIdx = bestIdx;
  }

  async _fetchHistory(manual = false) {
    if (!this.hass || !this.config?.entity || this._fetchInFlight) return;
    if (this._hasConnected && !this.isConnected) return;
    const st = this.hass.states?.[this.config.entity];
    this._lastEntitySig = `${this.config.entity}:${st?.state ?? ""}:${st?.last_changed ?? ""}`;
    this._lastFetchAt = Date.now();

    const hours = Math.max(1, Number(this.config.hours) || 24);
    const nowMs = Date.now();
    const windowStartMs = nowMs - hours * 3600000;

    if (typeof this.hass.callApi !== "function") {
      // Fallback to single live point when callApi is unavailable
      if (st && st.last_changed) {
        const { transitions, cycles } = this._processHistorySeries([
          { state: st.state, last_changed: st.last_changed }
        ], windowStartMs, nowMs);
        this._transitions = transitions;
        this._cycles = cycles;
        this._selectedIdx = transitions.length - 1;
      }
      return;
    }

    const cacheKey = `${this.config.entity}|${st?.last_changed || ""}`;
    const cacheable = Boolean(st?.last_changed);
    if (manual) {
      APPLIANCE_HISTORY_CACHE.delete(cacheKey);
    } else if (cacheable) {
      const cached = APPLIANCE_HISTORY_CACHE.get(cacheKey);
      if (cached && cached.hours >= hours && (nowMs - cached.timestamp) < APPLIANCE_HISTORY_TTL_MS) {
        this._applyHistorySeries(cached.series, windowStartMs, nowMs);
        return;
      }
    }

    this._fetchInFlight = true;
    if (manual) this._loading = true;
    try {
      let fetchPromise = !manual && cacheable ? APPLIANCE_HISTORY_IN_FLIGHT.get(cacheKey) : null;
      if (!fetchPromise) {
        const startIso = new Date(windowStartMs).toISOString();
        fetchPromise = this.hass.callApi(
          "GET",
          `history/period/${encodeURIComponent(startIso)}?filter_entity_id=${encodeURIComponent(this.config.entity)}&minimal_response&no_attributes`
        ).then((resp) => {
          const series = Array.isArray(resp) && Array.isArray(resp[0]) ? resp[0] : [];
          if (cacheable) {
            APPLIANCE_HISTORY_CACHE.set(cacheKey, { series, hours, timestamp: Date.now() });
          }
          return series;
        }).finally(() => {
          APPLIANCE_HISTORY_IN_FLIGHT.delete(cacheKey);
        });
        if (cacheable && !manual) {
          APPLIANCE_HISTORY_IN_FLIGHT.set(cacheKey, fetchPromise);
        }
      }
      const series = await fetchPromise;
      if (this._hasConnected && !this.isConnected) return;
      this._applyHistorySeries(series, windowStartMs, nowMs);
    } catch {
      // Keep existing rendered transitions on transient network error
    } finally {
      this._fetchInFlight = false;
      this._loading = false;
    }
  }

  _markUnloaded() {
    if (!this.hass?.callService) return;
    this.hass.callService("script", "todo_close_task", {
      search_term: this.config.unload_task_name || (this.config.appliance_type === "dryer" ? "Unload Dryer" : "Unload Washer"),
      target_list: this.config.todo_entity || "todo.german_home"
    });
  }

  _openNativeMoreInfo() {
    if (!this.config?.entity) return;
    this.dispatchEvent(new CustomEvent("close-grid-popup", { bubbles: true, composed: true }));
    this.dispatchEvent(new CustomEvent("hass-more-info", {
      detail: { entityId: this.config.entity },
      bubbles: true,
      composed: true
    }));
  }

  _getLegendItems() {
    const isDryer = this.config?.appliance_type === "dryer";
    const baseKeys = isDryer
      ? ["detecting", "running", "cooling", "wrinkle_care", "end", "power_off", "error"]
      : ["detecting", "running", "rinsing", "spinning", "pause", "end", "power_off", "error"];
    const seen = new Set();
    const list = [];
    for (const k of baseKeys) {
      const m = getStateMeta(k);
      if (!seen.has(m.label)) {
        seen.add(m.label);
        list.push(m);
      }
    }
    for (const tr of (this._transitions || [])) {
      if (!seen.has(tr.meta.label)) {
        seen.add(tr.meta.label);
        list.push(tr.meta);
      }
    }
    return list;
  }

  render() {
    if (!this.config || !this.hass) return html``;
    const states = this.hass.states || {};
    const isDryer = this.config.appliance_type === "dryer";
    const curRaw = states[this.config.entity]?.state || "unknown";
    const curMeta = getStateMeta(curRaw);

    const needsUnload = curMeta.finish || (this.config.needs_unload_entity && states[this.config.needs_unload_entity]?.state === "on");
    const isDamp = Boolean(this.config.damp_entity && states[this.config.damp_entity]?.state === "on");
    const etaVal = this.config.eta_entity ? states[this.config.eta_entity]?.state : null;
    const hasEta = curMeta.active && etaVal && !["unknown", "unavailable", ""].includes(etaVal);
    const finAgo = this.config.finished_ago_entity ? states[this.config.finished_ago_entity]?.state : null;
    const hasFinAgo = !curMeta.active && finAgo && !["unknown", "unavailable", ""].includes(finAgo);

    const pwrVal = this.config.power_entity ? parseFloat(states[this.config.power_entity]?.state) : NaN;
    const kwhVal = this.config.energy_entity ? parseFloat(states[this.config.energy_entity]?.state) : NaN;

    const accentCls = curMeta.error
      ? "danger"
      : (isDamp || curMeta.hold)
        ? "amber"
        : needsUnload
          ? "ok"
          : curMeta.active
            ? "sky"
            : "off";

    const hours = Math.max(1, Number(this.config.hours) || 24);
    const nowMs = Date.now();
    const fmtAxisRel = (hrs) => {
      if (hrs < 1) return `-${Math.max(1, Math.round(hrs * 60))}m`;
      const rounded = hours < 4 ? Math.round(hrs * 10) / 10 : Math.round(hrs);
      return `-${rounded}h`;
    };
    const axisStops = [
      { pct: 6,     lbl: fmtAxisRel(hours),        hm: fmtClockHM(nowMs - hours * 3600000) },
      { pct: 28.25, lbl: fmtAxisRel(hours * 0.75), hm: fmtClockHM(nowMs - hours * 0.75 * 3600000) },
      { pct: 50.5,  lbl: fmtAxisRel(hours * 0.5),  hm: fmtClockHM(nowMs - hours * 0.5 * 3600000) },
      { pct: 72.75, lbl: fmtAxisRel(hours * 0.25), hm: fmtClockHM(nowMs - hours * 0.25 * 3600000) }
    ];

    const transitions = this._transitions || [];
    const cycles = this._cycles || [];
    const sel = (this._selectedIdx >= 0 && this._selectedIdx < transitions.length)
      ? transitions[this._selectedIdx]
      : (transitions.length > 0 ? transitions[transitions.length - 1] : null);
    const logRows = [...transitions].reverse();

    return html`
      ${this.renderStyle("appliance-activity-card.css")}
      <div class="aa-root">
        <!-- 1. Top Live Telemetry & Quick Action Strip -->
        <div class="aa-card b-${accentCls} aa-topbar">
          <div class="aa-row">
            <span class="aa-medallion ${accentCls}">
              <ha-icon icon="${isDryer ? 'mdi:tumble-dryer' : 'mdi:washing-machine'}"></ha-icon>
            </span>

            <span class="aa-pill ${accentCls === 'off' ? '' : accentCls}">
              ${curMeta.label}
            </span>

            ${hasEta ? html`<span class="aa-pill sky"><ha-icon icon="mdi:clock-end"></ha-icon><span>ETA ${etaVal}</span></span>` : ""}
            ${hasFinAgo ? html`<span class="aa-pill ${needsUnload ? (isDamp ? 'amber' : 'ok') : ''}"><ha-icon icon="mdi:clock-check-outline"></ha-icon><span>${finAgo}</span></span>` : ""}

            ${Number.isFinite(pwrVal) || Number.isFinite(kwhVal) ? html`
              <span class="aa-pill ${pwrVal > 2 ? 'sky' : ''}">
                <ha-icon icon="mdi:flash-outline"></ha-icon>
                <span>${Number.isFinite(pwrVal) && pwrVal > 2 ? `${Math.round(pwrVal)} W` : ""}${Number.isFinite(pwrVal) && pwrVal > 2 && Number.isFinite(kwhVal) ? " · " : ""}${Number.isFinite(kwhVal) ? `${kwhVal.toFixed(1)} kWh` : ""}</span>
              </span>
            ` : ""}

            ${needsUnload ? html`
              <span class="aa-pill ${isDamp ? 'amber' : 'ok'}">${isDamp ? "Damp — Needs Unload" : "Ready to Unload"}</span>
            ` : ""}
          </div>

          <div class="aa-row">
            ${needsUnload ? html`
              <button type="button" class="aa-btn btn-ok" @click="${() => this._markUnloaded()}">
                <ha-icon icon="mdi:check-circle-outline"></ha-icon>
                <span>Mark Unloaded</span>
              </button>
            ` : ""}
            <button type="button" class="aa-btn" ?disabled="${this._loading}" @click="${() => this._fetchHistory(true)}">
              <ha-icon class="${this._loading ? 'aa-spin' : ''}" icon="mdi:refresh"></ha-icon>
              <span>Refresh</span>
            </button>
            <button type="button" class="aa-btn" @click="${() => this._openNativeMoreInfo()}">
              <ha-icon icon="mdi:information-outline"></ha-icon>
              <span>Device Info</span>
            </button>
          </div>
        </div>

        <!-- 2. 24-Hour Schedule-Style Dual-Track Activity Timeline Rail -->
        <section class="aa-card b-sky">
          <div class="aa-row-between">
            <span class="aa-section-title">
              <ha-icon icon="mdi:timeline-clock-outline"></ha-icon>
              <span>Last ${hours}h Activity Timeline · State Transitions</span>
            </span>
            <div class="aa-row">
              <span class="aa-pill sky">${cycles.length} Cycle${cycles.length === 1 ? "" : "s"}</span>
              <span class="aa-pill purple">${transitions.length} State Change${transitions.length === 1 ? "" : "s"}</span>
            </div>
          </div>

          <div class="aa-rail-wrap">
            <div class="aa-rail-past"></div>
            ${axisStops.slice(1).map(s => html`<div class="aa-rail-tick" style="left: ${s.pct}%;"></div>`)}
            <div class="aa-rail-now"></div>

            ${axisStops.map((s, idx) => html`
              <span class="aa-axis-lbl" style="left: ${s.pct}%; ${idx > 0 ? 'transform: translateX(-50%);' : ''}">
                ${s.lbl}<span class="aa-axis-hm"> · ${s.hm}</span>
              </span>
            `)}
            <span class="aa-axis-lbl now" style="left: 95%;">NOW · ${fmtClockHM(nowMs)}</span>

            <!-- Track 1: Active Cycle Duration Bars -->
            <span class="aa-track-badge run">RUN</span>
            <div class="aa-track-line" style="top: 41%;"></div>
            ${cycles.map(c => html`
              <div class="aa-run-bar ${c.isActive ? 'active' : ''}"
                   style="left: ${c.left.toFixed(2)}%; width: ${c.width.toFixed(2)}%;"
                   title="${fmtClockHM(c.startMs)} – ${c.isActive ? 'NOW' : fmtClockHM(c.endMs)} (${fmtDuration(c.durationMs)})"
                   @click="${() => {
                     const match = transitions.find(t => Math.abs(t.tsMs - c.startMs) < 120000);
                     if (match) this._selectedIdx = match.idx;
                   }}">
                ${c.width >= 7 ? fmtDuration(c.durationMs) : ""}
              </div>
            `)}

            <!-- Track 2: Color-Coded State Change Marker Points -->
            <span class="aa-track-badge pts">STATE</span>
            <div class="aa-track-line" style="top: 74%;"></div>
            ${transitions.map(tr => html`
              <button type="button"
                      class="aa-point ${sel && sel.idx === tr.idx ? 'selected' : ''}"
                      style="left: ${tr.left.toFixed(2)}%; top: calc(74% + ${tr.laneOffset}px); --pt-color: ${tr.meta.color};"
                      title="${fmtClockHMS(tr.tsMs)} · ${tr.prevLabel} → ${tr.meta.label} (${fmtDuration(tr.durationMs)})"
                      @click="${() => { this._selectedIdx = tr.idx; }}">
              </button>
            `)}
          </div>

          <!-- Color Legend -->
          <div class="aa-legend" aria-label="State transition color legend">
            ${this._getLegendItems().map(m => html`
              <span class="aa-leg-item">
                <span class="aa-dot" style="--dot-color: ${m.color};"></span>
                <span>${m.label}</span>
              </span>
            `)}
          </div>

          <!-- Selected Point Spotlight -->
          ${sel ? html`
            <div class="aa-spotlight">
              <div class="aa-row">
                <span class="aa-dot" style="--dot-color: ${sel.meta.color}; width: 10px; height: 10px;"></span>
                <span class="aa-bold aa-bright aa-sm">${sel.meta.label}</span>
                <span class="aa-xs aa-muted">(${sel.prevLabel} → ${sel.meta.label})</span>
              </div>
              <div class="aa-row">
                <span class="aa-pill ${sel.meta.cls === 'off' || sel.meta.cls === 'slate' ? '' : sel.meta.cls}">
                  ${fmtClockHMS(sel.tsMs)}
                </span>
                <span class="aa-pill">Duration · ${fmtDuration(sel.durationMs)}</span>
              </div>
            </div>
          ` : ""}
        </section>

        <!-- 3. Chronological 24h State-Change Log -->
        <section class="aa-card">
          <div class="aa-row-between">
            <span class="aa-section-title">
              <ha-icon icon="mdi:format-list-bulleted"></ha-icon>
              <span>State Change History · Newest First</span>
            </span>
            <span class="aa-xs aa-mono aa-soft">Tap any point or row to highlight</span>
          </div>

          ${logRows.length > 0 ? html`
            <div class="aa-log-list">
              ${logRows.map(tr => html`
                <button type="button"
                        class="aa-log-row ${sel && sel.idx === tr.idx ? 'selected' : ''}"
                        style="--row-color: ${tr.meta.color};"
                        @click="${() => { this._selectedIdx = tr.idx; }}">
                  <div class="aa-row">
                    <span class="aa-dot" style="--dot-color: ${tr.meta.color};"></span>
                    <span class="aa-bold aa-bright aa-sm">${tr.meta.label}</span>
                    <span class="aa-xs aa-soft">← ${tr.prevLabel}</span>
                  </div>
                  <div class="aa-row">
                    <span class="aa-xs aa-mono aa-muted">${fmtDuration(tr.durationMs)}</span>
                    <span class="aa-pill" style="padding: 2px 7px; font-size: 10px;">${fmtClockHMS(tr.tsMs)}</span>
                  </div>
                </button>
              `)}
            </div>
          ` : html`
            <div class="aa-empty">
              ${this._loading ? "Loading 24-hour activity history…" : "No state transitions recorded in the last 24 hours."}
            </div>
          `}
        </section>
      </div>
    `;
  }
}

if (!customElements.get("appliance-activity-card")) {
  customElements.define("appliance-activity-card", ApplianceActivityCard);
}

window.customCards = window.customCards || [];
window.customCards.push({
  type: "appliance-activity-card",
  name: "Appliance Activity Card",
  description: "Studio Slate 24-hour appliance state-change timeline and cycle log.",
  preview: true
});
