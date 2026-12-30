import { HAControlBase, html } from "../ha-control-base.js?v=0.8.1";

const VERSION = new URL(import.meta.url).searchParams.get('v') || '2.1.2';

/**
 * VGNDepartureCardEditor
 * Visual config editor for the VGN Departure Card.
 * Allows configuration of local calendar, stop DHID, time window, poll interval and watch entries.
 *
 * @extends HAControlBase
 */
class VGNDepartureCardEditor extends HAControlBase {
  static get properties() {
    return { ...super.properties, config: {}, _config: {} };
  }

  get translationPath() { return "/local/ha-controls/vgn-departure-card/translations"; }
  get translationVersion() { return VERSION; }

  setConfig(config) {
    this.config = config;
    this._config = config;
    const knownKeys = [
      'mode', 'flat', 'direction_entity', 'holiday_entity', 'outbound_watches', 'return_watches',
      'calendar_entity', 'alert_overrides_helper', 'stop_dhid', 'stop_name', 'time_from', 'time_to',
      'days', 'poll_interval', 'max_departures', 'rolling_hours', 'rolling_past_hours',
      'write_legacy_helpers', 'watches', 'debug', 'disable_timer', 'refresh_script', 'near_poll_window_min'
    ];
    this._unrecognizedKeys = this._validateConfigKeys(config, knownKeys);
  }

  _cleanConfig() {
    const src = this._config || this.config;
    if (!src) return;
    const cleaned = { type: src.type };
    for (const key of [
      'mode', 'flat', 'direction_entity', 'holiday_entity', 'outbound_watches', 'return_watches',
      'calendar_entity', 'alert_overrides_helper', 'stop_dhid', 'stop_name', 'time_from', 'time_to',
      'days', 'poll_interval', 'max_departures', 'rolling_hours', 'rolling_past_hours',
      'write_legacy_helpers', 'watches', 'debug', 'disable_timer', 'refresh_script', 'near_poll_window_min'
    ]) {
      if (src[key] !== undefined) cleaned[key] = src[key];
    }
    this._preserveStandardKeys(src, cleaned);
    this._config = cleaned;
    this.config = cleaned;
    this.dispatchEvent(new CustomEvent('config-changed', {
      detail: { config: cleaned },
      bubbles: true,
      composed: true
    }));
  }

  _valueChanged(path, value) {
    const baseCfg = this.config || this._config;
    if (!baseCfg) return;
    const newConfig = { ...baseCfg };

    if (path === 'watches' || path === 'outbound_watches' || path === 'return_watches') {
      newConfig[path] = value;
    } else if (value === '' && (path === 'mode' || path === 'direction_entity' || path === 'holiday_entity')) {
      delete newConfig[path];
    } else {
      newConfig[path] = value;
    }
    this.config = newConfig;
    this._config = newConfig;

    this.dispatchEvent(new CustomEvent('config-changed', {
      detail: { config: newConfig },
      bubbles: true,
      composed: true
    }));
  }

  _watchChanged(idx, field, value) {
    const watches = [...(this.config.watches || [])];
    watches[idx] = { ...watches[idx], [field]: value };
    this._valueChanged('watches', watches);
  }

  _addWatch() {
    const watches = [...(this.config.watches || []), {
      line: '',
      direction: '',
      stop_dhid: '',
      helper: '',
      alert_minutes: 10
    }];
    this._valueChanged('watches', watches);
  }

  _removeWatch(idx) {
    const watches = (this.config.watches || []).filter((_, i) => i !== idx);
    this._valueChanged('watches', watches);
  }

  _getInputNumberEntities() {
    if (!this.hass) return [];
    return Object.keys(this.hass.states).filter(id => id.startsWith('input_number.')).sort();
  }

  _getInputBooleanEntities() {
    if (!this.hass) return [];
    return Object.keys(this.hass.states).filter(id => id.startsWith('input_boolean.')).sort();
  }

  _getCalendarEntities() {
    if (!this.hass) return [];
    return Object.keys(this.hass.states).filter(id => id.startsWith('calendar.')).sort();
  }

  _getInputTextEntities() {
    if (!this.hass) return [];
    return Object.keys(this.hass.states).filter(id => id.startsWith('input_text.')).sort();
  }

  _getScriptEntities() {
    if (!this.hass) return [];
    return Object.keys(this.hass.states).filter(id => id.startsWith('script.')).sort();
  }

  _getInputSelectEntities() {
    if (!this.hass) return [];
    return Object.keys(this.hass.states)
      .filter(id => id.startsWith('input_select.') || id.startsWith('select.'))
      .sort();
  }

  _watchListChanged(listKey, idx, field, value) {
    const src = this.config || this._config || {};
    const list = [...(src[listKey] || [])];
    list[idx] = { ...list[idx], [field]: value };
    this._valueChanged(listKey, list);
  }

  _addWatchToList(listKey) {
    const src = this.config || this._config || {};
    const list = [...(src[listKey] || []), {
      line: '',
      direction: '',
      stop_dhid: '',
      helper: '',
      alert_minutes: 10
    }];
    this._valueChanged(listKey, list);
  }

  _removeWatchFromList(listKey, idx) {
    const src = this.config || this._config || {};
    const list = (src[listKey] || []).filter((_, i) => i !== idx);
    this._valueChanged(listKey, list);
  }

  render() {
    const cfg = this.config || this._config;
    if (!cfg) return html``;
    const watches = cfg.watches || [];
    const outboundWatches = cfg.outbound_watches || [];
    const returnWatches = cfg.return_watches || [];
    const isHubMode = cfg.mode === 'hub';
    const inputNumbers = this._getInputNumberEntities();
    const inputBooleans = this._getInputBooleanEntities();
    const inputSelects = this._getInputSelectEntities();
    const calendarEntities = this._getCalendarEntities();
    const inputTextEntities = this._getInputTextEntities();
    const scriptEntities = this._getScriptEntities();

    return html`
      ${this.renderStyle('vgn-departure-card-editor.css')}
      ${this.renderConfigValidationWarning()}

      <div class="vgn-editor">
        <!-- Studio Slate Mode & Hub Bindings -->
        <div class="vgn-editor-section">
          <div class="vgn-editor-section-title">
            <ha-icon icon="mdi:view-dashboard-outline"></ha-icon>
            Ansichtsmodus &amp; Studio Slate Hub
          </div>

          <div class="vgn-editor-row">
            <ha-select
              label="Darstellungsmodus"
              .value="${cfg.mode || ''}"
              .options=${[
                { value: "", label: "Standard Karte" },
                { value: "hub", label: "Studio Slate Bus Hub (Dual-Track Rail)" }
              ]}
              @selected="${e => {
                const val = e.detail?.value ?? e.target?.value;
                if (val !== undefined && val !== (cfg.mode || '')) {
                  this._valueChanged('mode', val);
                }
              }}"
              @closed="${e => e.stopPropagation()}"
            ></ha-select>

            <ha-switch
              .checked="${cfg.flat === true}"
              @change="${e => this._valueChanged('flat', e.target.checked)}"
            >Flat Mode (Rahmenlos)</ha-switch>
          </div>

          ${isHubMode ? html`
            <div class="vgn-editor-row">
              <ha-select
                label="Richtungs-Entität (direction_entity)"
                .value="${cfg.direction_entity || ''}"
                .options=${[
                  { value: "", label: "— keine —" },
                  ...inputSelects.map(id => ({ value: id, label: id }))
                ]}
                @selected="${e => {
                  const val = e.detail?.value ?? e.target?.value;
                  if (val !== undefined && val !== (cfg.direction_entity || '')) {
                    this._valueChanged('direction_entity', val);
                  }
                }}"
                @closed="${e => e.stopPropagation()}"
              ></ha-select>

              <ha-select
                label="Urlaubsmodus-Schalter (holiday_entity)"
                .value="${cfg.holiday_entity || ''}"
                .options=${[
                  { value: "", label: "— keiner —" },
                  ...inputBooleans.map(id => ({ value: id, label: id }))
                ]}
                @selected="${e => {
                  const val = e.detail?.value ?? e.target?.value;
                  if (val !== undefined && val !== (cfg.holiday_entity || '')) {
                    this._valueChanged('holiday_entity', val);
                  }
                }}"
                @closed="${e => e.stopPropagation()}"
              ></ha-select>
            </div>
          ` : ''}
        </div>

        <!-- Calendar & Source Configuration -->
        <div class="vgn-editor-section">
          <div class="vgn-editor-section-title">
            <ha-icon icon="mdi:calendar-clock"></ha-icon>
            Kalender & Datenquelle
          </div>

          <div class="vgn-editor-select">
            <label>Lokale Kalender-Entität</label>
            <select
              .value="${this.config.calendar_entity !== undefined ? this.config.calendar_entity : 'calendar.bus_scedule'}"
              @change="${e => this._valueChanged('calendar_entity', e.target.value)}"
            >
              <option value="">-- Keine (Online REST API) --</option>
              ${calendarEntities.map(id => html`
                <option value="${id}" ?selected="${(this.config.calendar_entity || 'calendar.bus_scedule') === id}">${id}</option>
              `)}
            </select>
          </div>

          <div class="vgn-editor-select">
            <label>Aktualisierungs-Skript (Refresh-Button)</label>
            <select
              .value="${this.config.refresh_script !== undefined ? this.config.refresh_script : 'script.vgn_bus_sync_calendar'}"
              @change="${e => this._valueChanged('refresh_script', e.target.value)}"
            >
              <option value="">-- Kein Skript (nur Kalender lesen) --</option>
              ${scriptEntities.map(id => html`
                <option value="${id}" ?selected="${(this.config.refresh_script !== undefined ? this.config.refresh_script : 'script.vgn_bus_sync_calendar') === id}">${id}</option>
              `)}
            </select>
          </div>

          <div class="vgn-editor-select">
            <label>Sprachwarnungen-Override Helfer</label>
            <select
              .value="${this.config.alert_overrides_helper || 'input_text.vgn_bus_alert_overrides'}"
              @change="${e => this._valueChanged('alert_overrides_helper', e.target.value)}"
            >
              <option value="">-- Keiner --</option>
              ${inputTextEntities.map(id => html`
                <option value="${id}" ?selected="${(this.config.alert_overrides_helper || 'input_text.vgn_bus_alert_overrides') === id}">${id}</option>
              `)}
            </select>
          </div>

          <div class="vgn-editor-select">
            <label>Tablet-Stromsparmodus (Keine Timer)</label>
            <select
              .value="${String(this.config.disable_timer !== undefined ? this.config.disable_timer : true)}"
              @change="${e => this._valueChanged('disable_timer', e.target.value === 'true')}"
            >
              <option value="true" ?selected="${(this.config.disable_timer !== undefined ? this.config.disable_timer : true) === true}">Aktiviert (Empfohlen – 0 Hintergrund-Timer, spart Akku)</option>
              <option value="false" ?selected="${(this.config.disable_timer !== undefined ? this.config.disable_timer : true) === false}">Deaktiviert (30-Sekunden Countdown-Timer aktiv)</option>
            </select>
          </div>
        </div>

        <!-- Stop Configuration -->
        <div class="vgn-editor-section">
          <div class="vgn-editor-section-title">
            <ha-icon icon="mdi:map-marker-radius"></ha-icon>
            Haltestelle / Titel
          </div>

          <ha-input
            label="Anzeigename der Karte / Haltestelle"
            .value="${this.config.stop_name || ''}"
            @change="${e => this._valueChanged('stop_name', e.target.value)}"
          ></ha-input>

          <ha-input
            label="Haltestellen-DHID (optional bei Kalendernutzung)"
            .value="${this.config.stop_dhid || ''}"
            @change="${e => this._valueChanged('stop_dhid', e.target.value)}"
            hint="Globale Haltestellennummer im Format de:XXXXX:XXXXX"
          ></ha-input>
        </div>

        <!-- Time Window -->
        <div class="vgn-editor-section">
          <div class="vgn-editor-section-title">
            <ha-icon icon="mdi:clock-outline"></ha-icon>
            Überwachungszeitraum
          </div>

          <div class="vgn-editor-row">
            <ha-input
              label="Von (HH:MM)"
              .value="${this.config.time_from || '06:00'}"
              @change="${e => this._valueChanged('time_from', e.target.value)}"
              pattern="[0-2][0-9]:[0-5][0-9]"
            ></ha-input>

            <ha-input
              label="Bis (HH:MM)"
              .value="${this.config.time_to || '08:30'}"
              @change="${e => this._valueChanged('time_to', e.target.value)}"
              pattern="[0-2][0-9]:[0-5][0-9]"
            ></ha-input>
          </div>

          <div class="vgn-editor-row">
            <ha-input
              label="Rolling Past Window (hours, e.g. 1)"
              type="number"
              min="0"
              max="12"
              step="0.5"
              .value="${this.config.rolling_past_hours || ''}"
              @change="${e => this._valueChanged('rolling_past_hours', parseFloat(e.target.value) || 0)}"
            ></ha-input>

            <ha-input
              label="Gleitendes Fenster in Stunden (z.B. 3, optional)"
              type="number"
              min="0"
              max="24"
              step="0.5"
              .value="${this.config.rolling_hours || ''}"
              @change="${e => this._valueChanged('rolling_hours', parseFloat(e.target.value) || 0)}"
              hint="Zeigt z.B. Abfahrten der nächsten 3 Std. ab Jetzt (überschreibt Von/Bis)"
            ></ha-input>
          </div>

          <ha-input
            label="Wochentage (z.B. tue, wed, thu, fri)"
            .value="${Array.isArray(this.config.days) ? this.config.days.join(', ') : (this.config.days || '')}"
            @change="${e => this._valueChanged('days', e.target.value.split(',').map(s => s.trim()).filter(Boolean))}"
            hint="Kommaseparierte Tage: mon, tue, wed, thu, fri, sat, sun"
          ></ha-input>

          <div class="vgn-editor-row">
            <ha-input
              label="Abfrageintervall (Sekunden)"
              type="number"
              min="10"
              max="600"
              .value="${String(this.config.poll_interval || 60)}"
              @change="${e => this._valueChanged('poll_interval', parseInt(e.target.value) || 60)}"
            ></ha-input>

            <ha-input
              label="Live-Echtzeit-Fenster (Minuten)"
              type="number"
              min="5"
              max="60"
              .value="${String(this.config.near_poll_window_min !== undefined ? this.config.near_poll_window_min : 25)}"
              @change="${e => this._valueChanged('near_poll_window_min', parseInt(e.target.value) || 25)}"
              hint="Echtzeitprüfung kurz vor Abfahrt (z.B. 25 min)"
            ></ha-input>

            <ha-input
              label="Max. Abfahrten (z.B. 10)"
              type="number"
              min="1"
              max="30"
              .value="${String(this.config.max_departures || 10)}"
              @change="${e => this._valueChanged('max_departures', parseInt(e.target.value) || 10)}"
              hint="Maximale Anzahl angezeigter Abfahrtszeilen"
            ></ha-input>
          </div>
        </div>

        <!-- Watch Entries -->
        <div class="vgn-editor-section">
          <div class="vgn-editor-section-title">
            <ha-icon icon="mdi:bus-multiple"></ha-icon>
            Überwachte Linien
          </div>

          ${watches.map((watch, idx) => html`
            <div class="vgn-watch-editor">
              <div class="vgn-watch-editor-header">
                <div class="vgn-watch-editor-title">Linie ${idx + 1}</div>
                <ha-icon-button
                  .label="Entfernen"
                  @click="${() => this._removeWatch(idx)}"
                >
                  <ha-icon icon="mdi:delete-outline"></ha-icon>
                </ha-icon-button>
              </div>

              <div class="vgn-editor-row">
                <ha-input
                  label="Liniennummer (z.B. 486, RE30, S1, U2)"
                  .value="${watch.line || ''}"
                  @change="${e => this._watchChanged(idx, 'line', e.target.value)}"
                ></ha-input>

                <ha-input
                  label="Richtung (Teilname)"
                  .value="${watch.direction || ''}"
                  @change="${e => this._watchChanged(idx, 'direction', e.target.value)}"
                ></ha-input>
              </div>

              <div class="vgn-editor-row">
                <ha-select
                  label="Verkehrsmittel"
                  .value="${watch.mode || 'all'}"
                  .options=${[
                    { value: "all", label: "Alle / Auto" },
                    { value: "bus", label: "Bus (mdi:bus)" },
                    { value: "tram", label: "Tram (mdi:tram)" },
                    { value: "ubahn", label: "U-Bahn (mdi:subway)" },
                    { value: "sbahn", label: "S-Bahn (mdi:train-variant)" },
                    { value: "train", label: "Regionalzug (mdi:train)" }
                  ]}
                  @selected="${e => {
                    const val = e.detail?.value ?? e.target?.value;
                    if (val !== undefined && val !== (watch.mode || 'all')) {
                      this._watchChanged(idx, 'mode', val);
                    }
                  }}"
                  @closed="${e => e.stopPropagation()}"
                ></ha-select>

                <ha-input
                  label="Icon (optional, z.B. mdi:train)"
                  .value="${watch.icon || ''}"
                  @change="${e => this._watchChanged(idx, 'icon', e.target.value)}"
                ></ha-input>
              </div>

              <ha-input
                label="Haltestelle DHID (optional)"
                .value="${watch.stop_dhid || ''}"
                @change="${e => this._watchChanged(idx, 'stop_dhid', e.target.value)}"
                hint="Optionale abweichende Haltestelle für diese Linie (z.B. de:09371:18002)"
              ></ha-input>

              <ha-select
                label="input_number Helfer (optional)"
                .value="${watch.helper || ''}"
                .options=${[
                  { value: "", label: "— kein Helfer —" },
                  ...inputNumbers.map(id => ({ value: id, label: id }))
                ]}
                @selected="${e => {
                  const val = e.detail?.value ?? e.target?.value;
                  if (val !== undefined && val !== (watch.helper || '')) {
                    this._watchChanged(idx, 'helper', val);
                  }
                }}"
                @closed="${e => e.stopPropagation()}"
              ></ha-select>

              <ha-select
                label="Sprachwarnungs-Schalter (input_boolean, optional)"
                .value="${watch.alerts_enabled_switch || ''}"
                .options=${[
                  { value: "", label: "— kein Schalter —" },
                  ...inputBooleans.map(id => ({ value: id, label: id }))
                ]}
                @selected="${e => {
                  const val = e.detail?.value ?? e.target?.value;
                  if (val !== undefined && val !== (watch.alerts_enabled_switch || '')) {
                    this._watchChanged(idx, 'alerts_enabled_switch', val);
                  }
                }}"
                @closed="${e => e.stopPropagation()}"
              ></ha-select>

              <ha-input
                label="Alarm-Schwelle (Minuten)"
                type="number"
                min="1"
                max="120"
                .value="${String(watch.alert_minutes ?? 10)}"
                @change="${e => this._watchChanged(idx, 'alert_minutes', parseInt(e.target.value) || 10)}"
                hint="Karte leuchtet auf wenn weniger als X Minuten"
              ></ha-input>
            </div>
          `)}

          <button class="vgn-add-watch-btn" @click="${() => this._addWatch()}">
            <ha-icon icon="mdi:plus-circle-outline"></ha-icon>
            Linie hinzufügen
          </button>
        </div>

        ${isHubMode ? html`
          <div class="vgn-editor-section">
            <div class="vgn-editor-section-title">
              <ha-icon icon="mdi:swap-horizontal"></ha-icon>
              Hub-Linien (outbound_watches / return_watches)
            </div>
            ${[['outbound_watches', 'Hinfahrt (To Amberg)', outboundWatches], ['return_watches', 'Rückfahrt (Back Home)', returnWatches]].map(([listKey, listTitle, listItems]) => html`
              <div style="margin-bottom: 10px;">
                <div style="font-weight: 700; font-size: 12px; margin-bottom: 6px;">${listTitle}</div>
                ${listItems.map((w, idx) => html`
                  <div class="vgn-watch-editor">
                    <div class="vgn-watch-editor-header">
                      <div class="vgn-watch-editor-title">${listTitle} #${idx + 1}</div>
                      <ha-icon-button .label="Entfernen" @click="${() => this._removeWatchFromList(listKey, idx)}">
                        <ha-icon icon="mdi:delete-outline"></ha-icon>
                      </ha-icon-button>
                    </div>
                    <div class="vgn-editor-row">
                      <ha-input
                        label="Linie"
                        .value="${w.line || ''}"
                        @change="${e => this._watchListChanged(listKey, idx, 'line', e.target.value)}"
                      ></ha-input>
                      <ha-input
                        label="Richtung"
                        .value="${w.direction || ''}"
                        @change="${e => this._watchListChanged(listKey, idx, 'direction', e.target.value)}"
                      ></ha-input>
                    </div>
                  </div>
                `)}
                <button class="vgn-add-watch-btn" @click="${() => this._addWatchToList(listKey)}">
                  <ha-icon icon="mdi:plus-circle-outline"></ha-icon>
                  ${listTitle} hinzufügen
                </button>
              </div>
            `)}
          </div>
        ` : ''}

        <!-- YAML hint for helpers -->
        <div class="vgn-editor-section vgn-yaml-hint">
          <div class="vgn-editor-section-title">
            <ha-icon icon="mdi:information-outline"></ha-icon>
            HA Helfer (YAML-Referenz)
          </div>
          <div class="vgn-yaml-block">
            <pre>input_number:
  transit_line1_minutes:
    name: "Linie 1 – Minuten"
    min: -1
    max: 120
    step: 1
    icon: mdi:bus-clock
  transit_line2_minutes:
    name: "Linie 2 – Minuten"
    min: -1
    max: 120
    step: 1
    icon: mdi:bus-clock</pre>
          </div>
        </div>

        <div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 12px;">
          <ha-button appearance="outlined" @click="${() => this._cleanConfig()}">
            <ha-icon icon="mdi:broom" slot="icon"></ha-icon>
            Clean
          </ha-button>
        </div>
      </div>
    `;
  }
}

if (!customElements.get("vgn-departure-card-editor")) {
  customElements.define("vgn-departure-card-editor", VGNDepartureCardEditor);
}
