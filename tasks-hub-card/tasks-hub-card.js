import { HAControlBase, html } from "../ha-control-base.js?v=0.8.1";

const VERSION = new URL(import.meta.url).searchParams.get("v") || "1.0.2";

const SHORT_DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const SHORT_MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONDAY_DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function todayMidnight() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

function addDays(baseMidnight, offsetDays) {
  const d = new Date(baseMidnight.getTime());
  d.setDate(d.getDate() + offsetDays);
  return d;
}

function formatIsoDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatDayMonth(d) {
  return `${d.getDate()} ${SHORT_MON[d.getMonth()]}`;
}

function formatShortDate(d) {
  return `${SHORT_DOW[d.getDay()]}, ${d.getDate()} ${SHORT_MON[d.getMonth()]} ${d.getFullYear()}`;
}

function formatHHMM(dt) {
  return `${String(dt.getHours()).padStart(2, "0")}:${String(dt.getMinutes()).padStart(2, "0")}`;
}

function parseDayOffset(dateStr, baseToday) {
  if (!dateStr) return null;
  const part = String(dateStr).substring(0, 10);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(part);
  if (!m) return null;
  const target = new Date(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10));
  return Math.round((target.getTime() - baseToday.getTime()) / 86400000);
}

function compileFilters(entry) {
  if (!entry || typeof entry !== "object") return [];
  const raw = [];
  if (Array.isArray(entry.filters)) raw.push(...entry.filters);
  if (entry.filter) raw.push({ pattern: entry.filter, case_sensitive: entry.case_sensitive });
  return raw
    .filter(f => f && f.pattern)
    .map(f => {
      try {
        return new RegExp(f.pattern, f.case_sensitive === false ? "i" : "");
      } catch (_) {
        return null;
      }
    })
    .filter(Boolean);
}

/**
 * TasksHubCard (custom:tasks-hub-card)
 * Unified Studio Slate Tasks & Calendar Schedule Hub matching studio_slate_demo_renders.html:
 * - Top Control Bar (Agenda / Week / Month, All / Family / Home, Overdue & Today pills, Refresh)
 * - 7-Day Schedule & Due Window Dual-Track Rail (EVT + TODO pips)
 * - 2-Column Agenda (Calendar Events UP NEXT + NOW divider | 4-Tier Urgency ToDo Checklist)
 * - Full-Width Week (7 columns) & Month (35-day rolling 5-week) Grids
 * - Built-in Replan / Delay Task Modal & Day Events/Tasks Modal
 */
class TasksHubCard extends HAControlBase {
  static get properties() {
    return {
      ...super.properties,
      config: {},
      _tasks: { state: true },
      _events: { state: true },
      _viewMode: { state: true },
      _sourceFilter: { state: true },
      _showCompleted: { state: true },
      _calOffsetWeeks: { state: true },
      _loading: { state: true },
      _modalMode: { state: true }, // null | 'day' | 'replan'
      _selectedDayOffset: { state: true },
      _replanTask: { state: true },
      _delayAmount: { state: true },
      _delayUnit: { state: true },
      _delayError: { state: true },
      _nowTick: { state: true }
    };
  }

  get translationPath() { return "/local/ha-controls/tasks-hub-card/translations"; }
  get translationVersion() { return VERSION; }

  static async getConfigElement() {
    if (!customElements.get("tasks-hub-card-editor")) {
      await import(`./tasks-hub-card-editor.js?v=${VERSION}`);
    }
    return document.createElement("tasks-hub-card-editor");
  }

  static getStubConfig() {
    return {
      max_days: 3,
      block_future_toggles: true,
      todo_entities: [{ entity: "todo.german_home" }],
      calendar_entities: [
        { entity: "calendar.csalad", name: "Family", role: "family" },
        { entity: "calendar.german_home", name: "Home", role: "home" }
      ]
    };
  }

  constructor() {
    super();
    this._tasks = [];
    this._events = [];
    this._viewMode = "agenda";
    this._sourceFilter = "all";
    this._showCompleted = false;
    this._calOffsetWeeks = 0;
    this._loading = false;
    this._modalMode = null;
    this._selectedDayOffset = 0;
    this._replanTask = null;
    this._delayAmount = 1;
    this._delayUnit = "days";
    this._delayError = "";
    this._nowTick = Date.now();
    this._clockTimer = null;
    this._debounceTimer = null;
    this._lastStamps = {};
    this._hasConnected = false;
    this._visListenerAttached = false;
    this._fetchedStartOffset = null;
    this._fetchedEndOffset = null;
    this._onVisibilityChange = () => {
      if (typeof document !== "undefined" && document.hidden) {
        this._clearClockTimer();
      } else {
        this._nowTick = Date.now();
        this._syncClockTimer();
      }
    };
  }

  _clearClockTimer() {
    if (this._clockTimer) {
      clearTimeout(this._clockTimer);
      this._clockTimer = null;
    }
  }

  _syncClockTimer() {
    this._clearClockTimer();
    if (!this.isConnected || (typeof document !== "undefined" && document.hidden)) return;
    const scheduleNext = () => {
      const delay = 60000 - (Date.now() % 60000) + 50;
      this._clockTimer = setTimeout(() => {
        this._clockTimer = null;
        if (!this.isConnected || (typeof document !== "undefined" && document.hidden)) return;
        this._nowTick = Date.now();
        scheduleNext();
      }, delay);
      if (typeof this._clockTimer?.unref === "function") {
        this._clockTimer.unref();
      }
    };
    scheduleNext();
  }

  connectedCallback() {
    super.connectedCallback();
    this._hasConnected = true;
    if (!this._visListenerAttached && typeof document !== "undefined") {
      document.addEventListener("visibilitychange", this._onVisibilityChange);
      this._visListenerAttached = true;
    }
    this._syncClockTimer();
    if (this.hass && this.config) {
      this._fetchAll();
    }
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this._clearClockTimer();
    if (this._visListenerAttached && typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", this._onVisibilityChange);
      this._visListenerAttached = false;
    }
    if (this._debounceTimer) {
      clearTimeout(this._debounceTimer);
      this._debounceTimer = null;
    }
  }

  _getWatchedEntities(config) {
    const cfg = config !== undefined ? config : this.config;
    if (this._isWatchedCacheValid(cfg)) return this._watchedEntities;
    const ents = new Set(super._getWatchedEntities(cfg) || []);
    const cObj = cfg || {};
    if (cObj.view_entity) ents.add(cObj.view_entity);
    for (const t of (cObj.todo_entities || [])) {
      const id = typeof t === "string" ? t : t?.entity;
      if (id) ents.add(id);
    }
    for (const c of (cObj.calendar_entities || [])) {
      const id = typeof c === "string" ? c : c?.entity;
      if (id) ents.add(id);
    }
    return this._cacheWatchedEntities(cfg, Array.from(ents));
  }

  setConfig(config) {
    if (!config || (!config.todo_entities && !config.calendar_entities)) {
      throw new Error("tasks-hub-card requires todo_entities and/or calendar_entities");
    }
    this._watchedEntities = null;
    this.config = {
      max_days: 3,
      calendar_days: 42,
      block_future_toggles: true,
      show_completed: false,
      default_view: "agenda",
      ...config
    };
    this._showCompleted = this.config.show_completed === true;
    this._viewMode = String(this.config.default_view || "agenda").toLowerCase();
    this._compiledTodo = (this.config.todo_entities || []).map(e => {
      const obj = typeof e === "string" ? { entity: e } : e;
      return { ...obj, regexes: compileFilters(obj) };
    });
    this._compiledCal = (this.config.calendar_entities || []).map((e, idx) => {
      const obj = typeof e === "string" ? { entity: e } : e;
      const role = obj.role || (idx === 0 ? "family" : "home");
      const name = obj.name || (role === "family" ? "Family" : "Home");
      return { ...obj, role, name, regexes: compileFilters(obj) };
    });
    this._lastStamps = {};
    this._fetchedStartOffset = null;
    this._fetchedEndOffset = null;
    if (this.hass) {
      this._syncViewFromEntity();
      this._fetchAll();
    }
  }

  _syncViewFromEntity() {
    if (!this.hass || !this.config?.view_entity) return;
    const st = this.hass.states?.[this.config.view_entity]?.state;
    if (!st) return;
    const norm = String(st).toLowerCase();
    if (["agenda", "week", "month"].includes(norm) && norm !== this._viewMode) {
      this._viewMode = norm;
    }
  }

  updated(changedProps) {
    super.updated(changedProps);
    if (!changedProps.has("hass") || !this.hass || !this.config) return;

    this._syncViewFromEntity();

    let needsFetch = Object.keys(this._lastStamps).length === 0;
    for (const entry of [...(this._compiledTodo || []), ...(this._compiledCal || [])]) {
      const st = this.hass.states?.[entry.entity];
      if (!st || ["unavailable", "unknown"].includes(st.state)) continue;
      if (this._lastStamps[entry.entity] !== st.last_updated) {
        this._lastStamps[entry.entity] = st.last_updated;
        needsFetch = true;
      }
    }

    if (needsFetch) {
      clearTimeout(this._debounceTimer);
      this._debounceTimer = setTimeout(() => this._fetchAll(), 180);
    }
  }

  async _fetchAll() {
    if (!this.hass || !this.config) return;
    if (this._hasConnected && !this.isConnected) return;
    this._loading = true;
    try {
      await Promise.all([this._fetchTodos(), this._fetchCalendars()]);
    } finally {
      this._loading = false;
    }
  }

  async _fetchTodos() {
    if (this._hasConnected && !this.isConnected) return;
    const baseToday = todayMidnight();
    const results = await Promise.all((this._compiledTodo || []).map(async (entry) => {
      if (!this.hass.states?.[entry.entity]) return [];
      try {
        let items = null;
        try {
          const res = await this.hass.callWS({ type: "todo/item/list", entity_id: entry.entity });
          items = res?.items || [];
        } catch (wsErr) {
          if (this.hass.services?.todo?.get_items) {
            const fb = await this.hass.callService("todo", "get_items", { entity_id: entry.entity }, undefined, true, true);
            items = fb?.[entry.entity]?.items || [];
          } else {
            throw wsErr;
          }
        }
        return (items || [])
          .filter(it => !entry.regexes.some(rx => rx.test(it.summary || "")))
          .map(it => {
            const dueDays = parseDayOffset(it.due, baseToday);
            const done = it.status === "completed";
            const tier = dueDays === null
              ? "nodate"
              : dueDays < 0
                ? "overdue"
                : dueDays === 0
                  ? "today"
                  : dueDays === 1
                    ? "tomorrow"
                    : "upcoming";
            const dueLabel = dueDays === null
              ? "No date"
              : dueDays < 0
                ? `${dueDays}d overdue`
                : dueDays === 0
                  ? "Today"
                  : dueDays === 1
                    ? "Tomorrow"
                    : `In ${dueDays}d`;
            return {
              uid: it.uid || it.summary,
              summary: it.summary || "Untitled task",
              description: it.description || "",
              status: it.status,
              due: it.due || null,
              dueDays,
              done,
              tier,
              dueLabel,
              entity_id: entry.entity
            };
          });
      } catch (err) {
        console.warn(`[TasksHubCard] Failed fetching todo ${entry.entity}:`, err);
        return [];
      }
    }));

    const merged = results.flat();
    merged.sort((a, b) => {
      if (a.done !== b.done) return a.done ? 1 : -1;
      if (a.dueDays === null && b.dueDays === null) return a.summary.localeCompare(b.summary);
      if (a.dueDays === null) return 1;
      if (b.dueDays === null) return -1;
      return a.dueDays - b.dueDays;
    });
    this._tasks = merged;
  }

  async _fetchCalendars() {
    if (this._hasConnected && !this.isConnected) return;
    if (typeof this.hass.callApi !== "function") {
      this._events = [];
      return;
    }
    const baseToday = todayMidnight();
    const todayDowMon0 = (baseToday.getDay() + 6) % 7;
    const viewedStart = -todayDowMon0 + (this._calOffsetWeeks || 0) * 7;
    const viewedEnd = viewedStart + 35;
    const startOff = Math.min(-7, viewedStart - 7);
    const endOff = Math.max(Number(this.config.calendar_days) || 42, viewedEnd + 7);
    const startDt = addDays(baseToday, startOff);
    const endDt = addDays(baseToday, endOff);
    endDt.setHours(23, 59, 59, 999);
    const startIso = startDt.toISOString();
    const endIso = endDt.toISOString();
    const nowMs = this._nowTick || Date.now();

    const lists = await Promise.all((this._compiledCal || []).map(async (entry) => {
      if (!this.hass.states?.[entry.entity]) return [];
      try {
        const raw = await this.hass.callApi("GET", `calendars/${entry.entity}?start=${encodeURIComponent(startIso)}&end=${encodeURIComponent(endIso)}`);
        if (!Array.isArray(raw)) return [];
        const expanded = [];
        for (const ev of raw) {
          const title = ev.summary || "Event";
          if (entry.regexes.some(rx => rx.test(title))) continue;
          const desc = ev.location || ev.description || entry.name;
          if (ev.start?.date) {
            const sOff = parseDayOffset(ev.start.date, baseToday);
            const eOffRaw = ev.end?.date ? parseDayOffset(ev.end.date, baseToday) : (sOff !== null ? sOff + 1 : null);
            if (sOff === null) continue;
            const lastOff = eOffRaw !== null ? Math.max(sOff, eOffRaw - 1) : sOff;
            for (let off = sOff; off <= lastOff; off++) {
              const dayEndMs = addDays(baseToday, off + 1).getTime();
              expanded.push({
                id: `${entry.entity}:${title}:${ev.start.date}:${off}`,
                entity_id: entry.entity,
                sourceName: entry.name,
                role: entry.role,
                title,
                desc,
                dayOffset: off,
                sortMs: addDays(baseToday, off).getTime(),
                endMs: dayEndMs,
                time: "All day",
                isAllDay: true,
                finished: dayEndMs <= nowMs
              });
            }
          } else if (ev.start?.dateTime) {
            const sdt = new Date(ev.start.dateTime);
            const edt = ev.end?.dateTime ? new Date(ev.end.dateTime) : sdt;
            if (isNaN(sdt.getTime())) continue;
            const sMid = new Date(sdt.getFullYear(), sdt.getMonth(), sdt.getDate());
            const off = Math.round((sMid.getTime() - baseToday.getTime()) / 86400000);
            const endTimeMs = edt.getTime();
            expanded.push({
              id: `${entry.entity}:${title}:${ev.start.dateTime}`,
              entity_id: entry.entity,
              sourceName: entry.name,
              role: entry.role,
              title,
              desc,
              dayOffset: off,
              sortMs: sdt.getTime(),
              endMs: endTimeMs,
              time: formatHHMM(sdt),
              isAllDay: false,
              finished: endTimeMs < nowMs
            });
          }
        }
        return expanded;
      } catch (err) {
        console.warn(`[TasksHubCard] Failed fetching calendar ${entry.entity}:`, err);
        return [];
      }
    }));

    this._fetchedStartOffset = startOff;
    this._fetchedEndOffset = endOff;
    const allEvents = lists.flat();
    allEvents.sort((a, b) => a.sortMs - b.sortMs);
    this._events = allEvents;
  }

  _isEventFinished(ev, nowMs) {
    if (!ev) return false;
    if (Number.isFinite(ev.endMs)) {
      return ev.isAllDay ? ev.endMs <= nowMs : ev.endMs < nowMs;
    }
    return Boolean(ev.finished);
  }

  _setCalOffsetWeeks(nextOffsetWeeks) {
    this._calOffsetWeeks = nextOffsetWeeks;
    if (!this.hass || !this.config) return;
    const baseToday = todayMidnight();
    const todayDowMon0 = (baseToday.getDay() + 6) % 7;
    const viewStart = -todayDowMon0 + nextOffsetWeeks * 7;
    const viewEnd = viewStart + (this._viewMode === "week" ? 6 : 34);
    if (
      this._fetchedStartOffset === null ||
      this._fetchedEndOffset === null ||
      viewStart < this._fetchedStartOffset ||
      viewEnd > this._fetchedEndOffset
    ) {
      this._fetchCalendars();
    }
  }

  _setViewMode(mode) {
    this._viewMode = mode;
    if (mode === "agenda") this._calOffsetWeeks = 0;
    if (this.hass && this.config?.view_entity && this.hass.states?.[this.config.view_entity]) {
      const opt = mode.charAt(0).toUpperCase() + mode.slice(1);
      const domain = this.config.view_entity.startsWith("select.") ? "select" : "input_select";
      this.hass.callService(domain, "select_option", {
        entity_id: this.config.view_entity,
        option: opt
      });
    }
  }

  async _refreshAll() {
    if (!this.hass || this._loading) return;
    this._loading = true;
    try {
      const todoIds = (this._compiledTodo || []).map(e => e.entity).filter(Boolean);
      if (todoIds.length > 0) {
        try {
          await this.hass.callService("homeassistant", "reload_config_entry", { entity_id: todoIds });
        } catch (_) { /* optional reload */ }
      }
      await Promise.all([this._fetchTodos(), this._fetchCalendars()]);
    } finally {
      this._loading = false;
    }
  }

  async _toggleTask(task) {
    if (!this.hass || !task) return;
    const isFuture = task.dueDays !== null && task.dueDays > 0;
    const blockFuture = this.config?.block_future_toggles !== false;
    if (!task.done && isFuture && blockFuture) return;

    const nextStatus = task.done ? "needs_action" : "completed";
    task.done = !task.done;
    task.status = nextStatus;
    this.requestUpdate();

    try {
      await this.hass.callService("todo", "update_item", {
        entity_id: task.entity_id,
        item: task.uid,
        status: nextStatus
      });
      await this._fetchTodos();
    } catch (err) {
      console.error("[TasksHubCard] Failed toggling task:", err);
      await this._fetchTodos();
    }
  }

  async _clearCompleted() {
    if (!this.hass || this._loading) return;
    const todoIds = (this._compiledTodo || []).map(e => e.entity).filter(Boolean);
    if (!todoIds.length) return;
    this._loading = true;
    try {
      await this.hass.callService("todo", "remove_completed_items", { entity_id: todoIds });
      await this._fetchTodos();
    } finally {
      this._loading = false;
    }
  }

  _openDayModal(dayOffset) {
    this._selectedDayOffset = dayOffset;
    this._modalMode = "day";
  }

  _openReplanModal(task) {
    this._replanTask = task;
    this._delayAmount = 1;
    this._delayUnit = "days";
    this._delayError = "";
    this._modalMode = "replan";
  }

  _computeReplanTarget() {
    const baseToday = todayMidnight();
    const task = this._replanTask;
    const base = (task && task.dueDays !== null && task.dueDays > 0)
      ? addDays(baseToday, task.dueDays)
      : baseToday;
    const target = new Date(base.getTime());
    const count = Math.max(1, parseInt(this._delayAmount, 10) || 1);
    if (this._delayUnit === "weeks") target.setDate(target.getDate() + count * 7);
    else if (this._delayUnit === "months") target.setMonth(target.getMonth() + count);
    else target.setDate(target.getDate() + count);
    const newDueDays = Math.round((target.getTime() - baseToday.getTime()) / 86400000);
    return { date: target, iso: formatIsoDate(target), newDueDays };
  }

  async _saveReplan() {
    if (!this.hass || !this._replanTask) return;
    const { iso } = this._computeReplanTarget();
    const payload = {
      entity_id: this._replanTask.entity_id,
      item: this._replanTask.uid
    };
    if (this._replanTask.due && String(this._replanTask.due).includes("T")) {
      payload.due_datetime = `${iso}T${String(this._replanTask.due).split("T")[1]}`;
    } else {
      payload.due_date = iso;
    }
    try {
      await this.hass.callService("todo", "update_item", payload);
      this._modalMode = null;
      this._replanTask = null;
      await this._fetchTodos();
    } catch (err) {
      this._delayError = err?.message || "Failed to postpone task";
    }
  }

  async _clearTaskDueDate() {
    if (!this.hass || !this._replanTask) return;
    try {
      await this.hass.callService("todo", "update_item", {
        entity_id: this._replanTask.entity_id,
        item: this._replanTask.uid,
        due_date: null
      });
      this._modalMode = null;
      this._replanTask = null;
      await this._fetchTodos();
    } catch (err) {
      this._delayError = err?.message || "Failed to clear due date";
    }
  }

  _dayPct(dayOffset) {
    if (dayOffset < 0) return 9;
    return Math.min(96, 18 + (dayOffset / 7) * 78);
  }

  _renderTaskCard(t, blockFuture) {
    const isFuture = t.dueDays !== null && t.dueDays > 0;
    const isLocked = !t.done && isFuture && blockFuture;
    const pCls = t.tier === "overdue"
      ? "pill-overdue"
      : t.tier === "today"
        ? "pill-danger"
        : t.tier === "tomorrow"
          ? "pill-amber"
          : t.tier === "nodate"
            ? "pill-soft"
            : "pill-ok";

    return html`
      <div class="task-card ${t.tier} ${t.done ? 'done' : ''}">
        <div class="item-main">
          <button type="button"
                  class="task-check ${t.done ? 'checked' : isLocked ? 'locked' : ''}"
                  title="${isLocked ? 'Locked until due date' : t.done ? 'Reopen task' : 'Mark complete'}"
                  @click="${() => this._toggleTask(t)}">
            <ha-icon icon="${t.done ? 'mdi:check' : isLocked ? 'mdi:lock-outline' : 'mdi:check'}"></ha-icon>
          </button>
          <div class="item-text">
            <span class="item-title">${t.summary}</span>
            ${t.description ? html`<span class="item-desc">${t.description}</span>` : ''}
          </div>
        </div>
        <div class="row" style="gap: 5px; flex-shrink: 0;">
          <span class="pill ${pCls}">${t.dueLabel}</span>
          ${!t.done ? html`
            <button type="button" class="btn sm" @click="${() => this._openReplanModal(t)}">
              <ha-icon icon="mdi:clock-outline"></ha-icon>
              <span>Replan</span>
            </button>
          ` : ''}
        </div>
      </div>
    `;
  }

  _renderModal(baseToday, filtEvents, tasks, blockFuture) {
    if (!this._modalMode) return html``;

    if (this._modalMode === "replan" && this._replanTask) {
      const task = this._replanTask;
      const target = this._computeReplanTarget();
      const curText = task.dueDays !== null
        ? formatShortDate(addDays(baseToday, task.dueDays))
        : "No due date set";

      return html`
        <div class="modal-scrim" @click="${(e) => { if (e.target === e.currentTarget) this._modalMode = null; }}">
          <div class="modal-panel">
            <div class="card-head">
              <div class="card-title">
                <ha-icon icon="mdi:calendar-clock"></ha-icon>
                <span>Replan / Postpone Task</span>
              </div>
              <button type="button" class="btn sm" @click="${() => { this._modalMode = null; }}">✕</button>
            </div>

            <div>
              <div class="bold bright" style="font-size: 15px;">${task.summary}</div>
              <div class="xs muted" style="margin-top: 3px;">Current due: <strong>${curText}</strong></div>
            </div>

            <div class="section-kicker"><span>Quick Postpone</span></div>
            <div class="presets-grid">
              ${[
                [1, "days", "+1 Day"],
                [2, "days", "+2 Days"],
                [3, "days", "+3 Days"],
                [1, "weeks", "+1 Week"],
                [2, "weeks", "+2 Weeks"],
                [1, "months", "+1 Month"]
              ].map(([amt, unit, lbl]) => html`
                <button type="button"
                        class="btn ${this._delayAmount === amt && this._delayUnit === unit ? 'btn-primary' : ''}"
                        @click="${() => { this._delayAmount = amt; this._delayUnit = unit; }}">
                  ${lbl}
                </button>
              `)}
            </div>

            <div class="section-kicker"><span>Custom Delay</span></div>
            <div class="stepper-row">
              <div class="stepper-box">
                <button type="button" ?disabled="${this._delayAmount <= 1}" @click="${() => { if (this._delayAmount > 1) this._delayAmount--; }}">−</button>
                <span>${this._delayAmount}</span>
                <button type="button" @click="${() => { this._delayAmount++; }}">+</button>
              </div>
              <div class="segmented" style="flex: 1; display: flex;">
                ${[["days", "Days"], ["weeks", "Weeks"], ["months", "Months"]].map(([u, lbl]) => html`
                  <button type="button" style="flex: 1;" class="${this._delayUnit === u ? 'active' : ''}" @click="${() => { this._delayUnit = u; }}">${lbl}</button>
                `)}
              </div>
            </div>

            <div class="hero-spot sky" style="padding: 10px 12px;">
              <div class="row-between">
                <div>
                  <div class="xs muted">New Due Date</div>
                  <div class="bold bright" style="font-size: 16px;">${formatShortDate(target.date)}</div>
                </div>
                <span class="pill pill-sky">${target.newDueDays === 0 ? "Today" : `+${target.newDueDays}d`}</span>
              </div>
            </div>

            ${this._delayError ? html`<div class="pill pill-danger">${this._delayError}</div>` : ''}

            <div class="row-between">
              <div>
                ${task.due ? html`<button type="button" class="btn btn-danger" @click="${() => this._clearTaskDueDate()}">Clear Date</button>` : ''}
              </div>
              <div class="row">
                <button type="button" class="btn" @click="${() => { this._modalMode = null; }}">Cancel</button>
                <button type="button" class="btn btn-ok" @click="${() => this._saveReplan()}">
                  <ha-icon icon="mdi:check"></ha-icon>
                  <span>Postpone Task</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      `;
    }

    // Day Inspector Modal ('day')
    const off = this._selectedDayOffset;
    const isOverdueBucket = off === "overdue";
    const headingText = isOverdueBucket
      ? "Overdue ToDo Tasks"
      : `${formatShortDate(addDays(baseToday, off))} · Events & Tasks`;
    const dayEvents = isOverdueBucket ? [] : filtEvents.filter(e => e.dayOffset === off);
    const dayTasks = isOverdueBucket
      ? tasks.filter(t => !t.done && t.dueDays !== null && t.dueDays < 0)
      : tasks.filter(t => t.dueDays === off);

    return html`
      <div class="modal-scrim" @click="${(e) => { if (e.target === e.currentTarget) this._modalMode = null; }}">
        <div class="modal-panel">
          <div class="card-head">
            <div class="card-title">
              <ha-icon icon="mdi:calendar"></ha-icon>
              <span>${headingText}</span>
            </div>
            <button type="button" class="btn sm" @click="${() => { this._modalMode = null; }}">✕</button>
          </div>

          ${!isOverdueBucket ? html`
            <div class="section-kicker"><span>Calendar Events</span><span>${dayEvents.length}</span></div>
            ${dayEvents.length ? dayEvents.map(e => html`
              <div class="chip-row ${e.role === 'family' ? 'ok' : 'sky'}" style="cursor: default;">
                <div class="item-main">
                  <span class="status-dot ${e.role === 'family' ? 'ok' : 'sky'}"></span>
                  <div class="item-text">
                    <span class="item-title">${e.title}</span>
                    <span class="item-desc">${e.desc}</span>
                  </div>
                </div>
                <div class="row">
                  <span class="pill ${e.role === 'family' ? 'pill-ok' : 'pill-sky'}">${e.sourceName}</span>
                  <span class="mono bold sm">${e.time}</span>
                </div>
              </div>
            `) : html`<div class="past-chip" style="opacity: 0.75;"><span>No events scheduled</span></div>`}
          ` : ''}

          <div class="section-kicker" style="margin-top: 4px;"><span>ToDo Tasks Due</span><span>${dayTasks.length}</span></div>
          ${dayTasks.length
            ? dayTasks.map(t => this._renderTaskCard(t, blockFuture))
            : html`<div class="past-chip" style="opacity: 0.75;"><span>No tasks due</span></div>`}
        </div>
      </div>
    `;
  }

  render() {
    if (!this.hass || !this.config) return html``;

    const baseToday = todayMidnight();
    const nowMs = this._nowTick || Date.now();
    const nowDate = new Date(nowMs);
    const nowHHMM = formatHHMM(nowDate);
    const parsedMaxDays = parseInt(this.config.max_days, 10);
    const maxDays = Number.isFinite(parsedMaxDays) ? parsedMaxDays : 3;
    const blockFuture = this.config.block_future_toggles !== false;

    const tasks = this._tasks || [];
    const allEvents = this._events || [];
    const filtEvents = this._sourceFilter === "all"
      ? allEvents
      : allEvents.filter(e => e.entity_id === this._sourceFilter);

    // Urgency Counters
    const overdueCnt = tasks.filter(t => !t.done && t.dueDays !== null && t.dueDays < 0).length;
    const todayCnt = tasks.filter(t => !t.done && t.dueDays === 0).length;
    const soonCnt = tasks.filter(t => !t.done && t.dueDays !== null && t.dueDays > 0 && t.dueDays <= maxDays).length;
    const doneCnt = tasks.filter(t => t.done).length;
    const openCnt = tasks.filter(t => !t.done && (t.dueDays === null || t.dueDays <= maxDays)).length;

    const agendaTasks = tasks.filter(t => {
      if (t.done) return this._showCompleted;
      return t.dueDays === null || t.dueDays <= maxDays;
    });
    const gridTasks = this._showCompleted ? tasks : tasks.filter(t => !t.done);

    // Agenda Calendar Splits (0..7 days)
    const windowEvents = filtEvents.filter(e => e.dayOffset >= 0 && e.dayOffset <= 7);
    const finishedToday = windowEvents.filter(e => e.dayOffset === 0 && this._isEventFinished(e, nowMs));
    const upcomingEvents = windowEvents.filter(e => !this._isEventFinished(e, nowMs));
    const nextEvent = upcomingEvents[0] || null;
    const laterEvents = upcomingEvents.slice(1);

    // Rail Pips (grouped by dayOffset so same-day pips never overlap)
    const evtByDay = new Map();
    for (const ev of upcomingEvents) {
      if (!evtByDay.has(ev.dayOffset)) evtByDay.set(ev.dayOffset, []);
      evtByDay.get(ev.dayOffset).push(ev);
    }
    const evtPips = Array.from(evtByDay.entries()).slice(0, 6).map(([off, list]) => {
      const first = list[0];
      const lbl = off === 0
        ? (list.length > 1 ? `${first.time} +${list.length - 1}` : first.time)
        : (list.length > 1 ? `${formatDayMonth(addDays(baseToday, off))} · ${list.length}` : formatDayMonth(addDays(baseToday, off)));
      return {
        off,
        cls: first.role === "family" ? "ok" : "sky",
        left: this._dayPct(off),
        label: lbl,
        title: list.map(x => `${x.time} · ${x.title}`).join("\n")
      };
    });

    const todoBuckets = new Map();
    for (const t of tasks) {
      if (t.done || t.dueDays === null || t.dueDays > 7) continue;
      const key = t.dueDays < 0 ? -1 : t.dueDays;
      todoBuckets.set(key, (todoBuckets.get(key) || 0) + 1);
    }
    const todoPips = Array.from(todoBuckets.entries()).map(([off, cnt]) => ({
      off,
      modalTarget: off < 0 ? "overdue" : off,
      left: this._dayPct(off),
      cls: off <= 0 ? "danger" : off === 1 ? "amber" : "ok",
      label: `${cnt} due`
    }));

    // Monday-aligned Week / Month offsets
    const todayDowMon0 = (baseToday.getDay() + 6) % 7; // Mon=0 .. Sun=6
    const startOffset = -todayDowMon0 + this._calOffsetWeeks * 7;
    const weekOffsets = Array.from({ length: 7 }, (_, i) => startOffset + i);
    const monthOffsets = Array.from({ length: 35 }, (_, i) => startOffset + i);
    const navStep = this._viewMode === "week" ? 1 : 4;
    const rangeLabel = this._viewMode === "week"
      ? `${formatDayMonth(addDays(baseToday, weekOffsets[0]))} – ${formatDayMonth(addDays(baseToday, weekOffsets[6]))}`
      : `${formatDayMonth(addDays(baseToday, monthOffsets[0]))} – ${formatDayMonth(addDays(baseToday, monthOffsets[34]))}`;

    return html`
      ${this.renderStyle("tasks-hub-card.css")}
      <div class="hub-stage">
        <!-- 1. TOP CONTROL BAR -->
        <div class="ss-card top-bar">
          <div class="row" style="flex-wrap: wrap;">
            <span class="medallion ${overdueCnt > 0 || openCnt >= 5 ? 'm-danger anim-pulse' : ''}">
              <ha-icon icon="mdi:calendar-month-outline"></ha-icon>
            </span>

            <div class="segmented">
              <button type="button" class="${this._viewMode === 'agenda' ? 'active' : ''}" @click="${() => this._setViewMode('agenda')}">Agenda</button>
              <button type="button" class="${this._viewMode === 'week' ? 'active' : ''}" @click="${() => this._setViewMode('week')}">Week</button>
              <button type="button" class="${this._viewMode === 'month' ? 'active' : ''}" @click="${() => this._setViewMode('month')}">Month</button>
            </div>

            ${(this._compiledCal || []).length > 1 ? html`
              <div class="segmented">
                <button type="button" class="${this._sourceFilter === 'all' ? 'active' : ''}" @click="${() => { this._sourceFilter = 'all'; }}">All</button>
                ${this._compiledCal.map(cal => html`
                  <button type="button" class="${this._sourceFilter === cal.entity ? 'active' : ''}" @click="${() => { this._sourceFilter = cal.entity; }}">${cal.name}</button>
                `)}
              </div>
            ` : ''}

            ${this._viewMode !== "agenda" ? html`
              <div class="segmented">
                <button type="button" @click="${() => this._setCalOffsetWeeks(this._calOffsetWeeks - navStep)}">‹ Prev</button>
                <button type="button" @click="${() => this._setCalOffsetWeeks(0)}">Today</button>
                <button type="button" @click="${() => this._setCalOffsetWeeks(this._calOffsetWeeks + navStep)}">Next ›</button>
              </div>
              <span class="xs mono muted">${rangeLabel}</span>
            ` : ''}
          </div>

          <div class="row">
            ${overdueCnt > 0 ? html`<span class="pill pill-overdue">${overdueCnt} Overdue</span>` : ''}
            ${todayCnt > 0
              ? html`<span class="pill pill-danger">${todayCnt} Today</span>`
              : html`<span class="pill pill-ok">Today Clear</span>`}
            <button type="button" class="btn btn-primary" ?disabled="${this._loading}" @click="${() => this._refreshAll()}">
              <ha-icon class="${this._loading ? 'anim-spin' : ''}" icon="mdi:refresh"></ha-icon>
              <span>Refresh</span>
            </button>
          </div>
        </div>

        <!-- 2. 7-DAY SCHEDULE & DUE WINDOW TIMELINE RAIL -->
        <section class="ss-card b-sky rail-card">
          <div class="row-between">
            <div class="card-title" style="font-size: 12px;">
              <ha-icon icon="mdi:clock-outline"></ha-icon>
              <span>7-Day Schedule &amp; Due Window</span>
            </div>
            <div class="row">
              ${(this._compiledCal || []).map(cal => html`
                <span class="pill ${cal.role === 'family' ? 'pill-ok' : 'pill-sky'}" style="font-size: 10px; padding: 1px 6px;">${cal.name}</span>
              `)}
              <span class="xs mono soft">Click any pip or day for details</span>
            </div>
          </div>

          <div class="rail-wrap">
            <div class="rail-past"></div>
            ${[1, 2, 3, 4, 5, 6].map(d => html`<div class="rail-tick" style="left: ${this._dayPct(d).toFixed(1)}%;"></div>`)}
            <div class="rail-now"></div>

            <span class="rail-lbl" style="left: 8px;">Overdue</span>
            <span class="rail-lbl now" style="left: 18%;">TODAY · ${baseToday.getDate()}</span>
            ${[2, 4, 6].map(d => {
              const dt = addDays(baseToday, d);
              return html`<span class="rail-lbl" style="left: ${this._dayPct(d).toFixed(1)}%; transform: translateX(-50%);">${SHORT_DOW[dt.getDay()]} ${dt.getDate()}</span>`;
            })}

            <span class="track-badge evt">EVT</span>
            <div class="track-line" style="top: 46%;"></div>
            ${evtPips.map(p => html`
              <button type="button"
                      class="rail-pip ${p.cls}"
                      style="left: ${p.left.toFixed(1)}%; top: 46%;"
                      title="${p.title}"
                      @click="${() => this._openDayModal(p.off)}">
                ${p.label}
              </button>
            `)}

            <span class="track-badge todo">TODO</span>
            <div class="track-line" style="top: 77%;"></div>
            ${todoPips.map(p => html`
              <button type="button"
                      class="rail-pip ${p.cls}"
                      style="left: ${p.left.toFixed(1)}%; top: 77%;"
                      @click="${() => this._openDayModal(p.modalTarget)}">
                ${p.label}
              </button>
            `)}
          </div>
        </section>

        <!-- 3. BODY: AGENDA / WEEK / MONTH -->
        ${this._viewMode === "agenda" ? html`
          <div class="agenda-grid">
            <!-- LEFT: CALENDAR EVENTS -->
            <section class="ss-card b-ok">
              <div class="card-head">
                <div class="card-title">
                  <ha-icon icon="mdi:calendar-blank-outline"></ha-icon>
                  <span>Calendar Events</span>
                </div>
                <span class="pill pill-ok">Next 7 Days</span>
              </div>

              ${nextEvent ? html`
                <div class="hero-spot clickable ${nextEvent.role === 'family' ? 'ok' : 'sky'}" @click="${() => this._openDayModal(nextEvent.dayOffset)}">
                  <div class="row-between">
                    <div class="row" style="gap: 10px;">
                      <span class="medallion lg ${nextEvent.role === 'family' ? 'm-ok' : ''}">
                        <ha-icon icon="mdi:clock-outline"></ha-icon>
                      </span>
                      <div class="item-text">
                        <span class="up-next-kicker">UP NEXT · ${nextEvent.sourceName}</span>
                        <span class="up-next-title">${nextEvent.title}</span>
                        <span class="up-next-desc">${nextEvent.desc}</span>
                      </div>
                    </div>
                    <div style="text-align: right; flex-shrink: 0;">
                      <div class="up-next-time">${nextEvent.time}</div>
                      <span class="pill ${nextEvent.role === 'family' ? 'pill-ok' : 'pill-sky'}">
                        ${nextEvent.dayOffset === 0 ? "Today" : nextEvent.dayOffset === 1 ? "Tomorrow" : `In ${nextEvent.dayOffset}d`}
                      </span>
                    </div>
                  </div>
                </div>
              ` : html`
                <div class="hero-spot off">
                  <div class="row" style="gap: 10px;">
                    <span class="medallion"><ha-icon icon="mdi:calendar-check-outline"></ha-icon></span>
                    <div>
                      <div class="bold bright sm">No upcoming events</div>
                      <div class="xs muted">Next 7 days are clear${this._sourceFilter !== 'all' ? ' for selected calendar' : ''}</div>
                    </div>
                  </div>
                </div>
              `}

              ${finishedToday.map(e => html`
                <div class="past-chip">
                  <span class="past-chip-title">${e.time} · ${e.title}</span>
                  <span class="soft">Done</span>
                </div>
              `)}

              <div class="live-divider">
                <span class="live-divider-line"></span>
                <span class="live-divider-pill">
                  <span class="status-dot teal"></span>
                  <span>NOW · ${nowHHMM}</span>
                </span>
                <span class="live-divider-line"></span>
              </div>

              <div class="scroll-col">
                ${laterEvents.map(e => html`
                  <button type="button" class="chip-row ${e.role === 'family' ? 'ok' : 'sky'}" @click="${() => this._openDayModal(e.dayOffset)}">
                    <span class="item-main">
                      <span class="status-dot ${e.role === 'family' ? 'ok' : 'sky'}"></span>
                      <span class="item-text">
                        <span class="item-title">${e.title}</span>
                        <span class="item-desc">${e.desc}</span>
                      </span>
                    </span>
                    <span class="row" style="flex-shrink: 0;">
                      <span class="mono bold sm">${e.time}</span>
                      <span class="pill ${e.role === 'family' ? 'pill-ok' : 'pill-sky'}">
                        ${e.dayOffset === 0 ? "Today" : formatDayMonth(addDays(baseToday, e.dayOffset))}
                      </span>
                    </span>
                  </button>
                `)}
              </div>
            </section>

            <!-- RIGHT: TODO CHECKLIST -->
            <section class="ss-card ${overdueCnt > 0 || openCnt >= 5 ? 'b-danger' : 'b-amber'}">
              <div class="card-head">
                <div class="card-title">
                  <ha-icon icon="mdi:check"></ha-icon>
                  <span>ToDo Checklist</span>
                </div>
                <div class="row" style="gap: 5px;">
                  <button type="button" class="btn sm ${this._showCompleted ? 'btn-primary' : ''}" @click="${() => { this._showCompleted = !this._showCompleted; }}">
                    Show Done (${doneCnt})
                  </button>
                  ${doneCnt > 0 ? html`
                    <button type="button" class="btn sm btn-danger" @click="${() => this._clearCompleted()}">
                      <ha-icon icon="mdi:trash-can-outline"></ha-icon>
                      <span>Clear Done</span>
                    </button>
                  ` : ''}
                </div>
              </div>

              <div class="hero-spot ${overdueCnt > 0 ? 'danger' : todayCnt > 0 ? 'amber' : 'ok'}">
                <div class="row-between">
                  <div class="row" style="gap: 10px;">
                    <span class="mono bold bright" style="font-size: 26px; line-height: 1;">${openCnt}</span>
                    <div>
                      <div class="bold bright sm">Open within ${maxDays} days</div>
                      <div class="xs muted"><ha-icon icon="mdi:lock-outline" style="--mdc-icon-size: 11px; vertical-align: -1px; margin-right: 2px;"></ha-icon>Future tasks locked · Tap Replan to reschedule</div>
                    </div>
                  </div>
                  <div class="row" style="gap: 5px; flex-wrap: wrap; justify-content: flex-end;">
                    <span class="pill pill-overdue">${overdueCnt} Late</span>
                    <span class="pill pill-danger">${todayCnt} Today</span>
                    <span class="pill pill-amber">${soonCnt} Soon</span>
                  </div>
                </div>
              </div>

              <div class="scroll-col">
                ${agendaTasks.length
                  ? agendaTasks.map(t => this._renderTaskCard(t, blockFuture))
                  : html`
                    <div class="empty-state">
                      <ha-icon icon="mdi:check-circle-outline"></ha-icon>
                      <span>All clear within ${maxDays} days!</span>
                    </div>
                  `}
              </div>
            </section>
          </div>
        ` : this._viewMode === "week" ? html`
          <!-- WEEK VIEW (7 Tall Columns, Monday-first) -->
          <section class="ss-card b-sky grid-panel">
            <div class="week-grid">
              ${weekOffsets.map((off, idx) => {
                const isToday = off === 0;
                const isPast = off < 0;
                const dt = addDays(baseToday, off);
                const dEvents = filtEvents.filter(e => e.dayOffset === off);
                const dTasks = gridTasks.filter(t => t.dueDays === off);
                return html`
                  <button type="button" class="cal-cell week-cell ${isToday ? 'today' : isPast ? 'past' : ''}" @click="${() => this._openDayModal(off)}">
                    <div class="row-between" style="padding-bottom: 4px; border-bottom: 1px solid #1e293b;">
                      <div>
                        <div class="xs muted bold" style="text-transform: uppercase;">${MONDAY_DOW[idx]}</div>
                        <div class="mono bold" style="font-size: 13.5px; color: ${isToday ? '#bae6fd' : '#f8fafc'};">${formatDayMonth(dt)}</div>
                      </div>
                      ${isToday ? html`<span class="status-dot sky"></span>` : ''}
                    </div>
                    ${dEvents.map(e => html`
                      <div class="cal-chip wrap ${e.role === 'family' ? 'fam' : 'home'}">
                        <div class="mono bold" style="font-size: 9px;">${e.time}</div>
                        <div>${e.title}</div>
                      </div>
                    `)}
                    ${dTasks.map(t => html`
                      <div class="cal-chip wrap task-${t.tier === 'overdue' ? 'overdue' : t.tier === 'today' ? 'today' : 'soon'}">
                        • ${t.summary}
                      </div>
                    `)}
                  </button>
                `;
              })}
            </div>
          </section>
        ` : html`
          <!-- MONTH VIEW (35-Day 5-Week Rolling Grid, Monday-first) -->
          <section class="ss-card b-sky grid-panel">
            <div class="cal-grid">
              ${MONDAY_DOW.map(d => html`<div class="cal-dow">${d}</div>`)}
              ${monthOffsets.map(off => {
                const isToday = off === 0;
                const isPast = off < 0;
                const dt = addDays(baseToday, off);
                const disp = dt.getDate() === 1 ? `1 ${SHORT_MON[dt.getMonth()]}` : `${dt.getDate()}`;
                const dEvents = filtEvents.filter(e => e.dayOffset === off);
                const dTasks = gridTasks.filter(t => t.dueDays === off);
                return html`
                  <button type="button" class="cal-cell ${isToday ? 'today' : isPast ? 'past' : ''}" @click="${() => this._openDayModal(off)}">
                    <div class="row-between">
                      <span class="mono bold xs" style="color: ${isToday ? '#bae6fd' : '#f8fafc'};">${disp}</span>
                      ${isToday ? html`<span class="status-dot sky"></span>` : ''}
                    </div>
                    ${dEvents.slice(0, 2).map(e => html`
                      <div class="cal-chip ${e.role === 'family' ? 'fam' : 'home'}">${e.time === 'All day' ? '' : `${e.time} `}${e.title}</div>
                    `)}
                    ${dTasks.slice(0, 2).map(t => html`
                      <div class="cal-chip task-${t.tier === 'overdue' ? 'overdue' : t.tier === 'today' ? 'today' : 'soon'}">• ${t.summary}</div>
                    `)}
                  </button>
                `;
              })}
            </div>
          </section>
        `}
      </div>

      ${this._renderModal(baseToday, filtEvents, tasks, blockFuture)}
    `;
  }
}

if (!customElements.get("tasks-hub-card")) {
  customElements.define("tasks-hub-card", TasksHubCard);
}

window.customCards = window.customCards || [];
window.customCards.push({
  type: "tasks-hub-card",
  name: "Tasks Hub Card",
  description: "Unified Studio Slate Tasks & Calendar Hub with 7-day schedule rail, UP NEXT agenda, 4-tier urgency checklist, Week/Month grids, and Replan modal.",
  preview: true
});

export { TasksHubCard };
