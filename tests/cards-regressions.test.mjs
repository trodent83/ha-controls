import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";

const registry = new Map();
const docListeners = new Map();

function installMockBrowser() {
  class MockLitElement {
    static get properties() { return {}; }
    constructor() {
      this.style = { setProperty: () => {}, removeProperty: () => {} };
      this.classList = { add: () => {}, remove: () => {}, contains: () => false };
      this.isConnected = true;
      this.shadowRoot = null;
      this._events = [];
    }
    connectedCallback() {}
    disconnectedCallback() {}
    updated() {}
    requestUpdate() {}
    dispatchEvent(ev) {
      this._events.push(ev);
      return true;
    }
    addEventListener() {}
    removeEventListener() {}
  }
  MockLitElement.prototype.html = (strings, ...values) => ({ strings, values });
  MockLitElement.prototype.css = (strings, ...values) => strings.join("");

  globalThis.window = {
    LitElement: MockLitElement,
    innerWidth: 1280,
    innerHeight: 800,
    location: { pathname: "/eg-dashboard/10", search: "" },
    history: { pushState: () => {} },
    customCards: [],
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => true
  };
  globalThis.customElements = {
    get: (tag) => registry.get(tag),
    define: (tag, cls) => registry.set(tag, cls)
  };
  globalThis.document = {
    hidden: false,
    visibilityState: "visible",
    documentElement: { style: { setProperty: () => {} } },
    addEventListener: (ev, fn) => {
      if (!docListeners.has(ev)) docListeners.set(ev, new Set());
      docListeners.get(ev).add(fn);
    },
    removeEventListener: (ev, fn) => docListeners.get(ev)?.delete(fn),
    createElement: () => ({ style: {} })
  };
  globalThis.CustomEvent = class CustomEvent {
    constructor(type, init = {}) { this.type = type; Object.assign(this, init); }
  };
}

installMockBrowser();
await import("../navigation-bar-card/navigation-bar-card.js");
await import("../feature-renderer-card/timer-card-feature.js");
await import("../feature-renderer-card/icon-card-feature.js");
await import("../universal-select-card/universal-select-card.js");
await import("../multi-state-card/multi-state-card.js");
await import("../weather-grid-card/weather-grid-card.js");
await import("../radiator-control-card/radiator-control-card.js");
await import("../floorplan-svg-card/floorplan-svg-card.js");
await import("../vacuum-select-card/vacuum-select-card.js");
await import("../task-list-card/task-list-card.js");
await import("../calendar-list-card/calendar-list-card.js");
await import("../room-status-card/room-status-card.js");
await import("../multi-property-card/multi-property-card.js");
await import("../feature-renderer-card/state-value-feature.js");
await import("../tasks-hub-card/tasks-hub-card.js");
await import("../appliance-activity-card/appliance-activity-card.js");

describe("HA Controls Regression Suite", () => {
  beforeEach(() => {
    docListeners.clear();
  });

  it("NavigationBarCard: normalizes paths strictly (no prefix collision) and skips non-todo/calendar async fetches", async () => {
    const NavCard = registry.get("navigation-bar-card");
    const card = new NavCard();
    let wsCalls = 0;
    card.hass = {
      callWS: async () => { wsCalls++; return { items: [] }; },
      states: {
        "input_number.vgn_bus_486_minutes": { state: "12", last_updated: "2026-12-15T06:00:00Z" },
        "sensor.xsense_safety_issues": { state: "0", last_updated: "2026-12-15T06:00:00Z" }
      }
    };
    card.setConfig({
      items: [
        { content: "Tasks", navigation_path: "/eg-dashboard/1" },
        { content: "Other", navigation_path: "/eg-dashboard/10" },
        {
          content: "To Amberg",
          navigation_path: "/eg-dashboard/bus-amberg",
          entity: "input_number.vgn_bus_486_minutes",
          show_counter: true,
          thresholds: [
            { value: 21, color: "" },
            { value: 6, color: "#4caf50" },
            { value: 1, color: "#ff9800" }
          ]
        }
      ]
    });

    await card._updateFilteredCounts();
    assert.equal(wsCalls, 0, "Should not query WS for numeric counter entities");
    assert.equal(card._checkThresholdMatch(12, 21), false);
    assert.equal(card._checkThresholdMatch(12, 6), true);

    const rendered = card.render();
    const itemTemplates = rendered.values[2];
    // Item 0 (/eg-dashboard/1) must NOT match window.location.pathname (/eg-dashboard/10)
    assert.doesNotMatch(itemTemplates[0].values[0], /active/);
    assert.match(itemTemplates[1].values[0], /active/);
  });

  it("TimerCardFeature: formats >= 24h durations without rolling over at 24h", () => {
    const TimerFeature = registry.get("timer-card-feature");
    const el = new TimerFeature();
    const finishesAt = new Date(Date.now() + 90065 * 1000).toISOString(); // ~25h 01m 05s
    el.hass = {
      states: {
        "timer.long_run": {
          entity_id: "timer.long_run",
          state: "active",
          attributes: { finishes_at: finishesAt }
        }
      }
    };
    el.setConfig({ entity: "timer.long_run" });
    const rendered = el.render();
    assert.match(String(rendered.values[2]), /^1d 01:0[01]:/);
  });

  it("UniversalSelectCard: selects service domain from entityId (select.* vs input_select.*) and clears timers on disconnect", () => {
    const SelectCard = registry.get("universal-select-card");
    const card = new SelectCard();
    const calls = [];
    card.hass = {
      callService: (domain, service, data) => calls.push({ domain, service, data }),
      states: {
        "select.fan_speed": { state: "Low", attributes: { options: ["Low", "High"] } },
        "input_select.washroom_control": { state: "None", attributes: { options: ["None", "Heating"] } }
      }
    };
    card.setConfig({ entity: "select.fan_speed" });
    card._selectOption("High");
    card.setConfig({ entity: "input_select.washroom_control" });
    card._selectOption("Heating");

    assert.deepEqual(calls[0], { domain: "select", service: "select_option", data: { entity_id: "select.fan_speed", option: "High" } });
    assert.deepEqual(calls[1], { domain: "input_select", service: "select_option", data: { entity_id: "input_select.washroom_control", option: "Heating" } });

    card._longPressTimer = setTimeout(() => {}, 10000);
    card.disconnectedCallback();
    assert.equal(card._longPressTimer, null);
  });

  it("MultiStateCard: blocks tap/hold execution when disabled_expression evaluates true", () => {
    const MultiCard = registry.get("multi-state-card");
    const card = new MultiCard();
    let called = false;
    card.hass = {
      callService: () => { called = true; },
      states: { "sensor.main_door_combined_state": { state: "Open", attributes: {} } }
    };
    card.setConfig({
      entities: [
        {
          entity: "sensor.main_door_combined_state",
          disabled_expression: "state !== 'Locked' && state !== 'Closed'",
          tap_action: { action: "perform-action", perform_action: "script.door_toggle_lock" },
          features: []
        }
      ]
    });
    card._runAction(card.config.entities[0], "tap", true);
    assert.equal(called, false);
  });

  it("WeatherGridCard: filters local YYYY-MM-DD hours cleanly in dialog and rejects stale async subscription tokens", async () => {
    const WeatherDialog = registry.get("weather-grid-card-dialog");
    const dialog = new WeatherDialog();
    const sameDayMidnight = new Date(2026, 11, 5, 0, 15, 0);
    const sameDayNoon = new Date(2026, 11, 5, 12, 0, 0);
    const prevDayNoon = new Date(2026, 11, 4, 12, 0, 0);
    dialog.hass = {
      language: "en",
      config: { unit_system: { temperature: "°C" } },
      states: { "weather.forecast_home": { state: "sunny", attributes: {} } }
    };
    dialog.config = { entity: "weather.forecast_home" };
    dialog.day = { datetime: sameDayMidnight.toISOString(), condition: "sunny", temperature: 10 };
    dialog.hourlyForecast = [
      { datetime: prevDayNoon.toISOString(), condition: "cloudy", temperature: 4 },
      { datetime: sameDayNoon.toISOString(), condition: "sunny", temperature: 12 }
    ];
    const renderedDialog = dialog.render();
    assert.ok(renderedDialog, "Dialog should render matched local hours cleanly");

    const WeatherCard = registry.get("weather-grid-card");
    const card = new WeatherCard();

    let unsubCalled = false;
    let resolveSub;
    card.hass = {
      connection: {
        subscribeMessage: () => new Promise((res) => { resolveSub = res; })
      },
      states: { "weather.forecast_home": { state: "sunny", attributes: {} } }
    };
    card.setConfig({ entity: "weather.forecast_home" });

    const subPromise = card._subscribeForecasts();
    // Disconnect/unsubscribe while subscribeMessage is still in flight
    card._unsubscribeForecasts();
    const unsubFn = () => { unsubCalled = true; };
    resolveSub(unsubFn);
    await subPromise;
    assert.equal(unsubCalled, true, "Stale subscription callback must immediately unsubscribe when _subToken advanced");
  });

  it("RadiatorControlCard: cleans up _holdTimer and visibility listeners on disconnect", () => {
    const RadCard = registry.get("radiator-control-card");
    const card = new RadCard();
    card._holdTimer = setTimeout(() => {}, 10000);
    card.disconnectedCallback();
    assert.equal(card._holdTimer, null);
  });

  it("NavigationBarCard: supports disabled items, attribute counters, popup actions, and right-side action pills", () => {
    const NavCard = registry.get("navigation-bar-card");
    const card = new NavCard();
    const dispatched = [];
    const calls = [];
    card.dispatchEvent = (ev) => { dispatched.push(ev); return true; };
    card.hass = {
      callService: (domain, service, data, target) => calls.push({ domain, service, data, target }),
      states: {
        "sensor.vgn_live_status": { state: "ok", attributes: { next_min: 7 }, last_updated: "2026-12-22T07:00:00Z" },
        "input_select.eg_tablet_audio_mode": { state: "Auto", attributes: {} }
      }
    };
    card.setConfig({
      items: [
        { content: "Intercom", icon: "mdi:phone", navigation_path: "/eg-dashboard/intercom", disabled: true },
        { content: "Bus", icon: "mdi:bus", navigation_path: "/eg-dashboard/bus", entity: "sensor.vgn_live_status", attribute: "next_min", show_counter: true },
        { content: "Cam", icon: "mdi:video", popup: { action: "fire-dom-event", browser_mod: { service: "browser_mod.popup" } } }
      ],
      actions: [
        {
          label: "Quiet",
          icon: "mdi:weather-night",
          color: "#a855f7",
          tap_action: { action: "perform-action", perform_action: "schedule.toggle", target: { entity_id: "schedule.quite_time" } }
        }
      ]
    });

    // Disabled item must block navigation/actions
    card._handleItemClick(card.config.items[0]);
    assert.equal(dispatched.length, 0, "Disabled nav item must not dispatch events");

    // Popup item must dispatch ll-custom without navigating
    card._handleItemClick(card.config.items[2]);
    assert.equal(dispatched.length, 1);
    assert.equal(dispatched[0].type, "ll-custom");

    // Render checks: disabled class, attribute counter value 7, and right-side actions rendered in values[3]
    const rendered = card.render();
    const itemTemplates = rendered.values[2];
    assert.match(String(itemTemplates[0].values[1]), /disabled/);
    assert.match(JSON.stringify(itemTemplates[1]), /nav-counter/);
    assert.match(JSON.stringify(itemTemplates[1]), /\b7\b/);
    assert.ok(rendered.values[3], "Right-side actions container should render");

    // Trigger action pill service call
    card._handleActionConfig(card.config.actions[0].tap_action, card.config.actions[0].entity);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].domain, "schedule");
    assert.equal(calls[0].service, "toggle");
  });

  it("NavigationBarCard: action pill hold_action dispatches ll-custom on contextmenu, suppresses click after hold, and cleans up timer", () => {
    const NavCard = registry.get("navigation-bar-card");
    const card = new NavCard();
    const dispatched = [];
    const calls = [];
    card.dispatchEvent = (ev) => { dispatched.push(ev); return true; };
    card.hass = {
      callService: (domain, service, data, target) => calls.push({ domain, service, data, target }),
      states: {
        "input_select.eg_tablet_audio_mode": { state: "Auto", attributes: {} }
      }
    };
    const act = {
      entity: "input_select.eg_tablet_audio_mode",
      label: "EG · Auto",
      tap_action: { action: "perform-action", perform_action: "script.cycle_tablet_audio_mode", data: { floor: "eg" } },
      hold_action: { action: "fire-dom-event", group_popup: { heading: "EG Audio & Quiet Hours", body: {} } }
    };
    card.setConfig({ items: [], actions: [act] });

    // contextmenu fires hold_action (ll-custom) and calls preventDefault
    let prevented = false;
    card._handleActionContextMenu({ preventDefault: () => { prevented = true; } }, act, false);
    assert.equal(prevented, true);
    assert.equal(dispatched.length, 1);
    assert.equal(dispatched[0].type, "ll-custom");

    // Once hold fires, subsequent click must be suppressed without calling tap_action
    card._actionHoldFired = true;
    card._handleActionClick(act, act.tap_action, false);
    assert.equal(calls.length, 0);
    assert.equal(card._actionHoldFired, false);

    // Next normal click calls tap_action
    card._handleActionClick(act, act.tap_action, false);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].domain, "script");
    assert.equal(calls[0].service, "cycle_tablet_audio_mode");

    // disconnectedCallback clears pending _actionHoldTimer
    card._actionHoldTimer = setTimeout(() => {}, 10000);
    card.disconnectedCallback();
    assert.equal(card._actionHoldTimer, null);
  });

  it("RadiatorControlCard: watches and controls heat_level, child_lock, power, and tank_full entities", () => {
    const RadCard = registry.get("radiator-control-card");
    const card = new RadCard();
    const calls = [];
    card.hass = {
      callService: (domain, service, data) => calls.push({ domain, service, data }),
      states: {
        "climate.kesser_oil_radiator": { state: "heat", attributes: { temperature: 21, min_temp: 12, max_temp: 28, target_temp_step: 0.5 } },
        "sensor.sonoff_snzb_02d_temperature": { state: "19.5", attributes: {} },
        "input_select.washroom_control": { state: "Heating", attributes: { options: ["None", "Heating", "Dehumidify"] } },
        "select.kesser_oil_radiator_temperature_level": { state: "medium", attributes: { options: ["low", "medium", "high"] } },
        "switch.kesser_oil_radiator_child_lock": { state: "on", attributes: {} },
        "sensor.dehumidifier_power_control_power": { state: "286", attributes: {} },
        "input_boolean.dehumidifier_tank_full": { state: "on", attributes: {} }
      }
    };
    card.setConfig({
      name: "Drying Climate",
      climate_entity: "climate.kesser_oil_radiator",
      sensor_entity: "sensor.sonoff_snzb_02d_temperature",
      select_entity: "input_select.washroom_control",
      heat_level_entity: "select.kesser_oil_radiator_temperature_level",
      child_lock_entity: "switch.kesser_oil_radiator_child_lock",
      power_entity: "sensor.dehumidifier_power_control_power",
      tank_full_entity: "input_boolean.dehumidifier_tank_full"
    });

    const watched = card._getWatchedEntities(card.config);
    for (const ent of [
      "select.kesser_oil_radiator_temperature_level",
      "switch.kesser_oil_radiator_child_lock",
      "sensor.dehumidifier_power_control_power",
      "input_boolean.dehumidifier_tank_full"
    ]) {
      assert.ok(watched.includes(ent), `Expected watched entities to include ${ent}`);
    }

    card._selectHeatLevel("high");
    card._toggleChildLock();
    assert.deepEqual(calls[0], { domain: "select", service: "select_option", data: { entity_id: "select.kesser_oil_radiator_temperature_level", option: "high" } });
    assert.deepEqual(calls[1], { domain: "switch", service: "toggle", data: { entity_id: "switch.kesser_oil_radiator_child_lock" } });

    const renderedHeat = card.render();
    assert.ok(renderedHeat, "Heating mode with extras should render");
    card.hass.states["input_select.washroom_control"].state = "Dehumidify";
    const renderedDehum = card.render();
    assert.ok(renderedDehum, "Dehumidify mode with power & tank full should render");
  });

  it("FloorplanSvgCard: supports robot room selection, Select All/Clear, readonly lock, safety rain guard, and climate overlay", () => {
    const FpCard = registry.get("floorplan-svg-card");
    const card = new FpCard();
    const calls = [];
    card.hass = {
      callService: (domain, service, data) => calls.push({ domain, service, data }),
      states: {
        "input_text.eg_rooms_to_clean": { state: "[]" },
        "binary_sensor.eg_cleaning_robot_eg_robot_cleaning": { state: "off" },
        "input_number.eg_currently_cleaned": { state: "0" },
        "weather.forecast_home": { state: "rainy" },
        "binary_sensor.second_floor_livingroom": { state: "on" },
        "climate.room_living": { state: "heat", attributes: { current_temperature: 21.4, temperature: 21.5 } }
      }
    };
    card.setConfig({
      mode: "robot",
      floor: "EG",
      output_entity: "input_text.eg_rooms_to_clean",
      currently_cleaning_entity: "input_number.eg_currently_cleaned",
      readonly_entity: "binary_sensor.eg_cleaning_robot_eg_robot_cleaning",
      show_toggle: true,
      room_map: { living: 1, dining: 2, office: 3 }
    });

    card._toggleRoom("living");
    assert.deepEqual(calls[0], { domain: "input_text", service: "set_value", data: { entity_id: "input_text.eg_rooms_to_clean", value: "[1]" } });

    card._toggleAllRooms();
    assert.equal(calls.length, 2);

    // Readonly lock must block edits
    card.hass.states["binary_sensor.eg_cleaning_robot_eg_robot_cleaning"].state = "on";
    card._toggleRoom("dining");
    assert.equal(calls.length, 2, "Readonly robot state must block room toggling");

    // Safety mode + OG2 Rain Guard
    card.setConfig({ mode: "safety", floor: "OG2", weather_entity: "weather.forecast_home" });
    const safetyRender = card.render();
    assert.ok(safetyRender);
    const rainCheck = card._evalMarkerState({ id: "o2-win-kids", kind: "opening", roof: true, entity: "binary_sensor.second_floor_livingroom" }, true);
    assert.equal(rainCheck.level, "danger");

    // Climate mode
    card.setConfig({ mode: "climate", floor: "EG", climate_entities: { living: "climate.room_living" } });
    assert.ok(card.render());
  });

  it("VacuumSelectCard: honors vacuum_only flag", () => {
    const VacCard = registry.get("vacuum-select-card");
    const card = new VacCard();
    card.hass = {
      states: {
        "vacuum.ug_robot": { state: "docked", attributes: { selected_map: "UG", rooms: { UG: [{ id: 1, name: "Cellar 1" }] } } },
        "input_text.ug_rooms": { state: "[]" }
      }
    };
    card.setConfig({ vacuum_entity: "vacuum.ug_robot", output_entity: "input_text.ug_rooms", vacuum_only: true });
    const rendered = card.render();
    assert.ok(rendered);
    assert.equal(card.config.vacuum_only, true);
  });

  it("Audit Fixes: SVG namespace wrappers, unbound safety markers, unmapped room guard, and tank reset action", () => {
    const FpCard = registry.get("floorplan-svg-card");
    const fp = new FpCard();
    const calls = [];
    fp.hass = {
      callService: (domain, service, data) => calls.push({ domain, service, data }),
      states: {
        "input_text.og1_rooms_to_clean": { state: "[]" },
        "input_number.og1_currently_cleaned": { state: "0.0" },
        "sensor.xsense_safety_issues": { state: "1", attributes: { severity: "alarm", active_alarms: ["OG1 Smoke"] } }
      }
    };
    // Lowercase floor must normalize cleanly; unmapped 'bath' must be non-cleanable
    fp.setConfig({
      mode: "robot",
      floor: "og1",
      output_entity: "input_text.og1_rooms_to_clean",
      currently_cleaning_entity: "input_number.og1_currently_cleaned",
      room_map: { bedroom: 1, living: 2, kitchen: 3, cleaning: 4, hall: 6, toilet: 7, guest: 9 }
    });
    assert.equal(fp.config.floor, "OG1");
    fp._toggleRoom("bath");
    assert.equal(calls.length, 0, "Unmapped OG1 bath must not write 'bath' into output_entity");
    fp._toggleRoom("alcove");
    assert.equal(calls.length, 1, "Tapping alcove linked to hall must toggle hall segment 6");
    assert.equal(calls[0].data.value, "[6]");

    // Every mapped room fragment must start with <svg overflow="visible"> for browser SVG namespace
    const svgOut = fp._renderSvg(fp.constructor ? { ...fp.config, ...{ label: "OG1", dock: { x: 254, y: 112, room: "Kids" }, rooms: [{ id: "living", name: "Living", x: 12, y: 12, w: 100, h: 80 }], markers: [] } } : null, false, []);
    assert.match(svgOut.values[1][0].strings[0], /<svg overflow="visible">/);

    // Unbound smoke marker must return 'muted' / 'Unassigned', NEVER 'ok'
    fp.setConfig({ mode: "safety", floor: "OG2" });
    const unboundSmoke = fp._evalMarkerState({ id: "o2-smoke-liv", kind: "smoke", label: "OG2 Living Smoke" }, false);
    assert.equal(unboundSmoke.level, "muted");
    assert.equal(unboundSmoke.text, "Unassigned");

    // Bound smoke marker must reflect live off/on states
    fp.setConfig({ mode: "safety", floor: "EG" });
    fp.hass.states["binary_sensor.smoke_alarm_sbs5015498072_00000001_smoke_status"] = { state: "off" };
    const boundOff = fp._evalMarkerState({ id: "eg-smoke-hal", kind: "smoke", label: "EG Hall Smoke", entity: "binary_sensor.smoke_alarm_sbs5015498072_00000001_smoke_status" }, false);
    assert.equal(boundOff.level, "ok");
    fp.hass.states["binary_sensor.smoke_alarm_sbs5015498072_00000001_smoke_status"] = { state: "on" };
    const boundOn = fp._evalMarkerState({ id: "eg-smoke-hal", kind: "smoke", label: "EG Hall Smoke", entity: "binary_sensor.smoke_alarm_sbs5015498072_00000001_smoke_status" }, false);
    assert.equal(boundOn.level, "danger");

    // X-Sense sibling health warnings must light up the map marker & floor tab in amber
    const sfx = "binary_sensor.smoke_alarm_sbs5015498072_00000001";
    fp.hass.states[`${sfx}_smoke_status`] = { state: "off" };
    fp.hass.states[`${sfx}_online_status`] = { state: "on" };
    fp.hass.states[`${sfx}_battery_status`] = { state: "on" };
    fp.hass.states[`${sfx}_smoke_fault_status`] = { state: "off" };
    fp.hass.states[`${sfx}_end_of_life`] = { state: "off" };
    const smokeMarker = { id: "eg-smoke-hal", kind: "smoke", label: "EG Hall Smoke", entity: `${sfx}_smoke_status` };
    assert.deepEqual(fp._evalMarkerState(smokeMarker, false), { active: true, level: "amber", text: "Low Battery" });
    fp.hass.states["sensor.xsense_safety_issues"] = { state: "0", attributes: { severity: "ok", active_alarms: [] } };
    assert.equal(fp._getFloorAlertLevel("EG", false), "amber");

    fp.hass.states[`${sfx}_smoke_fault_status`] = { state: "on" };
    assert.equal(fp._evalMarkerState(smokeMarker, false).text, "Fault");
    fp.hass.states[`${sfx}_end_of_life`] = { state: "on" };
    assert.equal(fp._evalMarkerState(smokeMarker, false).text, "End of Life");
    fp.hass.states[`${sfx}_online_status`] = { state: "off" };
    assert.equal(fp._evalMarkerState(smokeMarker, false).text, "Offline");

    // Climate markers (EG Living + EG Stairs) render as pills with zone severity, never triggering floor safety dots
    fp.hass.states["sensor.eg_temparature_sensor_temperature"] = { state: "21.4" };
    fp.hass.states["sensor.eg_temparature_sensor_humidity"] = { state: "42" };
    fp.hass.states["sensor.stairwell_temperature_sensor_temperature"] = { state: "12.4" };
    fp.hass.states["sensor.stairwell_temperature_sensor_humidity"] = { state: "62.3" };
    const egClimOk = fp._evalMarkerState({ id: "eg-clim", kind: "climate", zone: "living", tempEntity: "sensor.eg_temparature_sensor_temperature", humEntity: "sensor.eg_temparature_sensor_humidity" }, false);
    assert.equal(egClimOk.level, "sky");
    assert.equal(egClimOk.text, "21.4° · 42%");
    const egStairsWarn = fp._evalMarkerState({ id: "eg-clim-st", kind: "climate", zone: "stairs", tempEntity: "sensor.stairwell_temperature_sensor_temperature", humEntity: "sensor.stairwell_temperature_sensor_humidity" }, false);
    assert.equal(egStairsWarn.level, "amber");
    assert.equal(egStairsWarn.active, false);
    assert.equal(egStairsWarn.text, "12.4° · 62%");
    const climSvg = fp._renderSvg({
      label: "EG", dock: { x: 254, y: 112, room: "Office" }, rooms: [],
      markers: [{ id: "eg-clim-st", kind: "climate", zone: "stairs", x: 349, y: 256, tempEntity: "sensor.stairwell_temperature_sensor_temperature", humEntity: "sensor.stairwell_temperature_sensor_humidity" }]
    }, false, [{ id: "eg-clim-st", kind: "climate", zone: "stairs", x: 349, y: 256, tempEntity: "sensor.stairwell_temperature_sensor_temperature", humEntity: "sensor.stairwell_temperature_sensor_humidity" }]);
    assert.match(climSvg.values[3][0].strings.join(""), /<rect/);

    // Type-coded healthy visuals + warning/alarm/unassigned overrides
    assert.deepEqual(fp._getMarkerVisual({ kind: "smoke" }, { level: "ok" }), { color: "#10b981", shape: "circle", glyph: "S", dashed: false });
    assert.deepEqual(fp._getMarkerVisual({ kind: "co" }, { level: "ok" }), { color: "#a855f7", shape: "diamond", glyph: "CO", dashed: false });
    assert.deepEqual(fp._getMarkerVisual({ kind: "leak" }, { level: "ok" }), { color: "#06b6d4", shape: "circle", glyph: "W", dashed: false });
    assert.deepEqual(fp._getMarkerVisual({ kind: "opening", roof: false }, { level: "ok" }), { color: "#3b82f6", shape: "square", glyph: "D", dashed: false });
    assert.deepEqual(fp._getMarkerVisual({ kind: "opening", roof: true }, { level: "ok" }), { color: "#3b82f6", shape: "square", glyph: "R", dashed: false });
    assert.deepEqual(fp._getMarkerVisual({ kind: "smoke" }, { level: "amber" }), { color: "#f59e0b", shape: "circle", glyph: "S", dashed: false });
    assert.deepEqual(fp._getMarkerVisual({ kind: "co" }, { level: "danger" }), { color: "#ef4444", shape: "diamond", glyph: "CO", dashed: false });
    assert.deepEqual(fp._getMarkerVisual({ kind: "smoke" }, { level: "muted" }), { color: "#64748b", shape: "circle", glyph: "S", dashed: true });

    // RadiatorControlCard _markTankEmptied calls script.dehumidifier_mark_emptied
    const RadCard = registry.get("radiator-control-card");
    const rad = new RadCard();
    const radCalls = [];
    rad.hass = {
      callService: (d, s, data) => radCalls.push({ d, s, data }),
      states: {
        "climate.kesser_oil_radiator": { state: "off", attributes: { temperature: 20 } },
        "input_boolean.dehumidifier_tank_full": { state: "on" },
        "script.dehumidifier_mark_emptied": { state: "off" }
      }
    };
    rad.setConfig({ climate_entity: "climate.kesser_oil_radiator", tank_full_entity: "input_boolean.dehumidifier_tank_full" });
    rad._markTankEmptied();
    assert.equal(radCalls.length, 1);
    assert.equal(radCalls[0].d, "script");
    assert.equal(radCalls[0].s, "dehumidifier_mark_emptied");
  });

  it("IconCardFeature: omits inline --mdc-icon-size when size is unset so parent badges can inherit size", () => {
    const IconFeature = registry.get("icon-card-feature");
    const feat = new IconFeature();
    feat.hass = {
      states: {
        "sensor.main_door_battery": { state: "82", attributes: {} }
      }
    };

    // Unset size -> must NOT emit inline --mdc-icon-size
    feat.setConfig({ type: "custom:icon-card-feature", icon: "mdi:battery", entity: "sensor.main_door_battery" });
    const tplUnset = feat.render();
    assert.doesNotMatch(String(tplUnset.values[2]), /--mdc-icon-size/);

    // Empty string size -> must NOT emit inline --mdc-icon-size
    feat.setConfig({ type: "custom:icon-card-feature", icon: "mdi:battery", entity: "sensor.main_door_battery", size: "  " });
    const tplEmpty = feat.render();
    assert.doesNotMatch(String(tplEmpty.values[2]), /--mdc-icon-size/);

    // Explicit string size -> emits exact value
    feat.setConfig({ type: "custom:icon-card-feature", icon: "mdi:battery", entity: "sensor.main_door_battery", size: "20px" });
    const tplPx = feat.render();
    assert.match(String(tplPx.values[2]), /--mdc-icon-size:\s*20px;/);

    // Explicit numeric size -> appends px
    feat.setConfig({ type: "custom:icon-card-feature", icon: "mdi:battery", entity: "sensor.main_door_battery", size: 20 });
    const tplNum = feat.render();
    assert.match(String(tplNum.values[2]), /--mdc-icon-size:\s*20px;/);
  });

  it("FloorplanSvgCard: renders 420x320 architectural viewBox with inline room SVG icons even when show_names is false", async () => {
    const { FLOOR_PLANS } = await import("../floorplan-svg-card/floorplan-svg-card.js");
    const FpCard = registry.get("floorplan-svg-card");
    const card = new FpCard();
    card.hass = { states: {} };
    card.setConfig({ mode: "robot", floor: "EG", show_names: false });
    const canvasSvg = card._renderSvg(FLOOR_PLANS.EG, false, []);
    assert.match(canvasSvg.strings.join(""), /viewBox="0 0 420 320"/);
    const roomFragments = canvasSvg.values[1];
    assert.ok(roomFragments.length >= 10, "EG should render all architectural room fragments");
    const livingFrag = roomFragments[0];
    const serialized = JSON.stringify(livingFrag);
    assert.match(serialized, /M4 11V7a2 2 0 0 1 2-2h12/);
    assert.match(serialized, /"inline"/);

    // Ensure all 17 X-Sense bindings remain intact across FLOOR_PLANS
    card.setConfig({ mode: "safety", floor: "EG", show_floor_switcher: true });
    const watched = card._getWatchedEntities(card.config);
    const smokeAndCo = watched.filter(e => /_(smoke|co)_status$/.test(e) && !e.includes("fault"));
    assert.equal(smokeAndCo.length, 17, `Expected 17 X-Sense alarm entities across floors, got ${smokeAndCo.length}`);
  });

  it("NavigationBarCard: action pill formats value_attribute + value_suffix and lets threshold label override on rain", () => {
    const NavCard = registry.get("navigation-bar-card");
    const card = new NavCard();
    card.hass = {
      states: {
        "weather.forecast_home": { state: "partlycloudy", attributes: { temperature: 4.4 } }
      }
    };
    card.setConfig({
      items: [],
      actions: [
        {
          entity: "weather.forecast_home",
          icon: "mdi:weather-partly-cloudy",
          color: "#38bdf8",
          value_attribute: "temperature",
          value_suffix: "°",
          thresholds: [
            { value: "rainy", label: "Rain", icon: "mdi:weather-rainy", color: "#ef4444", animation: "blink" }
          ]
        }
      ]
    });
    const dryRender = card.render();
    assert.match(JSON.stringify(dryRender.values[3]), /"4°"/);

    card.hass.states["weather.forecast_home"].state = "rainy";
    const rainRender = card.render();
    assert.match(JSON.stringify(rainRender.values[3]), /"Rain"/);
    assert.match(JSON.stringify(rainRender.values[3]), /"blink"/);
  });

  it("TaskListCard: _toggleShowCompleted flips visibility dynamically without mutating config.show_completed", () => {
    const TaskCard = registry.get("task-list-card");
    const card = new TaskCard();
    card.hass = { states: { "todo.german_home": { state: "1", last_updated: "2026-12-29T12:00:00Z" } } };
    card.config = { title: "ToDo", entities: ["todo.german_home"], show_completed: false, show_no_due_date: true };
    card._showCompletedOverride = null;
    const mockTask = { status: "completed", isCompleted: true, due: null, config: card.config, get isVisible() { return this.config.show_completed !== false; } };
    card._groups = [{ date: "no-date", tasks: [mockTask], get isVisible() { return this.tasks.some(t => t.isVisible); } }];

    assert.equal(card._getEffectiveConfig().show_completed, false);
    card._toggleShowCompleted();
    assert.equal(card._getEffectiveConfig().show_completed, true);
    assert.equal(card.config.show_completed, false, "Original YAML config must not be mutated");
    assert.equal(mockTask.config.show_completed, true);
    card._toggleShowCompleted();
    assert.equal(card._getEffectiveConfig().show_completed, false);
  });

  it("MultiStateCard: supports flat, columns, horizontal, semantic tile colors, corner badges, and divider_mode", () => {
    const MultiCard = registry.get("multi-state-card");
    const card = new MultiCard();
    card.hass = {
      states: {
        "sensor.main_door_combined_state": { state: "Locked", attributes: {} },
        "sensor.main_door_battery": { state: "82", attributes: {} },
        "sensor.eg_robot_display_state": { state: "Docked", attributes: {} }
      }
    };
    card.setConfig({
      flat: true,
      columns: 2,
      horizontal: true,
      entities: [
        {
          entity: "sensor.main_door_combined_state",
          corner_badge_entity: "sensor.main_door_battery",
          corner_badge_suffix: "%",
          corner_badge_color: "ok",
          state_tile_colors: { locked: "ok", open: "danger" },
          features: []
        }
      ]
    });
    assert.deepEqual(card._getWatchedEntities(card.config).sort(), [
      "sensor.main_door_battery",
      "sensor.main_door_combined_state"
    ]);
    const json = JSON.stringify(card.render());
    assert.match(json, /is-flat/);
    assert.match(json, /layout-grid/);
    assert.match(json, /repeat\(2, minmax\(0, 1fr\)\)/);
    assert.match(json, /is-horizontal/);
    assert.match(json, /t-ok/);
    assert.match(json, /corner-pill/);
    assert.match(json, /82%/);

    // divider_mode
    card.setConfig({
      flat: true,
      divider_mode: true,
      entities: [{ entity: "sensor.eg_robot_display_state", state_tile_colors: { docked: "teal" }, features: [] }]
    });
    const divJson = JSON.stringify(card.render());
    assert.match(divJson, /live-divider/);
    assert.match(divJson, /d-teal/);
  });

  it("WeatherGridCard: hero_rail renders clock hero and -1h..+12h weather rail and cleans up clock timer", () => {
    const WeatherCard = registry.get("weather-grid-card");
    const card = new WeatherCard();
    card.hass = {
      language: "en",
      states: { "weather.forecast_home": { state: "rainy", attributes: { temperature: 8.4 } } }
    };
    card.setConfig({ entity: "weather.forecast_home", mode: "hero_rail", show_clock: true, flat: true, floor_label: "EG" });
    card._hourlyForecast = [
      { datetime: new Date(Date.now() + 2 * 3600000).toISOString(), condition: "rainy", temperature: 7 },
      { datetime: new Date(Date.now() + 5 * 3600000).toISOString(), condition: "cloudy", temperature: 6 }
    ];
    const json = JSON.stringify(card.render());
    assert.match(json, /clock-hero/);
    assert.match(json, /Rain Guard Active/);
    assert.match(json, /rail-wrap/);
    assert.match(json, /· EG/);

    assert.ok(card._clockTimer, "hero_rail should initialize _clockTimer when connected");
    card.disconnectedCallback();
    assert.equal(card._clockTimer, null);
  });

  it("FloorplanSvgCard: renders battery pill and live pulsing active robot dot when cleaning", async () => {
    const { FLOOR_PLANS } = await import("../floorplan-svg-card/floorplan-svg-card.js");
    const FpCard = registry.get("floorplan-svg-card");
    const card = new FpCard();
    card.hass = {
      states: {
        "sensor.eg_cleaning_robot_battery_level": { state: "76" },
        "input_number.eg_currently_cleaned": { state: "2" }
      }
    };
    card.setConfig({
      mode: "robot",
      floor: "EG",
      flat: true,
      battery_entity: "sensor.eg_cleaning_robot_battery_level",
      currently_cleaning_entity: "input_number.eg_currently_cleaned",
      room_map: { living: 2, office: 3 }
    });
    const renderJson = JSON.stringify(card.render());
    assert.match(renderJson, /is-flat/);
    assert.match(renderJson, /76/);
    const svgJson = JSON.stringify(card._renderSvg(FLOOR_PLANS.EG, false, []));
    assert.match(svgJson, /fp-radar/);
    assert.match(svgJson, /#10b981/);
  });

  it("NavigationBarCard: renders floor_badge when configured", () => {
    const NavCard = registry.get("navigation-bar-card");
    const card = new NavCard();
    card.hass = { states: {} };
    card.setConfig({ floor_badge: "EG", items: [] });
    assert.match(JSON.stringify(card.render()), /nav-floor-badge/);
    assert.match(JSON.stringify(card.render()), /"EG"/);
  });

  it("CalendarListCard: _sourceFilter filters rendered events by calendar entity and renders filter pills", () => {
    const CalCard = registry.get("calendar-list-card");
    const card = new CalCard();
    card.hass = { states: {} };
    card.config = {
      title: "Calendar",
      entities: [
        { entity: "calendar.csalad", name: "Family", color: "#4caf50" },
        { entity: "calendar.german_home", name: "Home", color: "#03a9f4" }
      ]
    };
    const now = new Date();
    card._events = [
      { entity_id: "calendar.csalad", summary: "Dentist", start: now, end: now, isAllDay: false },
      { entity_id: "calendar.german_home", summary: "Bin Pickup", start: now, end: now, isAllDay: false }
    ];
    card._sourceFilter = "all";
    const allJson = JSON.stringify(card.render());
    assert.match(allJson, /source-filter-seg/);
    assert.match(allJson, /Dentist/);
    assert.match(allJson, /Bin Pickup/);

    card._sourceFilter = "calendar.csalad";
    const famJson = JSON.stringify(card.render());
    assert.match(famJson, /Dentist/);
    assert.doesNotMatch(famJson, /Bin Pickup/);
  });

  it("Studio Slate Pass 2: MultiStateCard expression entity watcher, RoomStatusCard divider/icon_color, and MultiPropertyCard flat mode", () => {
    const MultiCard = registry.get("multi-state-card");
    const msc = new MultiCard();
    const watched = msc._getWatchedEntities({
      entities: [
        {
          entity: "sensor.front_load_washer_current_status",
          corner_badge_expression: "parseFloat(hass.states['sensor.eg_washmachine_power_monitor_power']?.state) > 2 ? '10 W' : hass.states['sensor.eg_washmachine_power_monitor_summation_delivered']?.state",
          features: [{ type: "custom:state-value-feature", entity: "sensor.washer_eta" }]
        }
      ]
    });
    assert.ok(watched.includes("sensor.eg_washmachine_power_monitor_power"));
    assert.ok(watched.includes("sensor.eg_washmachine_power_monitor_summation_delivered"));
    assert.ok(watched.includes("sensor.washer_eta"));

    const RoomCard = registry.get("room-status-card");
    const rsc = new RoomCard();
    rsc.hass = { states: {} };
    rsc.setConfig({ name: "Washroom", icon: "mdi:washing-machine", divider: true, icon_color: "#14b8a6", badges: [] });
    const rscJson = JSON.stringify(rsc.render());
    assert.match(rscJson, /has-divider/);
    assert.match(rscJson, /--room-icon-color:\s*#14b8a6/);

    const PropCard = registry.get("multi-property-card");
    const mpc = new PropCard();
    mpc.hass = { states: { "sensor.test_energy": { state: "12.4", attributes: { unit_of_measurement: "kWh" } } } };
    mpc.setConfig({ flat: true, entities: [{ entity: "sensor.test_energy", name: "Energy" }] });
    assert.match(JSON.stringify(mpc.render()), /is-flat/);
  });

  it("Studio Slate Pass 3: compact RadiatorControlCard hides inactive radiator dials, Nav floor_links/counter_suffix, UniversalSelect tiles, and StateValueFeature value_expression", () => {
    const RadCard = registry.get("radiator-control-card");
    const rad = new RadCard();
    rad.hass = {
      states: {
        "climate.kesser_oil_radiator": { state: "off", attributes: { temperature: 23.0 } },
        "input_select.washroom_control": { state: "None", attributes: { options: ["None", "Heating", "Dehumidify"] } },
        "switch.dehumidifier_power_control": { state: "off", attributes: {} },
        "select.kesser_oil_radiator_temperature_level": { state: "medium", attributes: { options: ["low", "medium", "high"] } },
        "switch.kesser_oil_radiator_child_lock": { state: "off", attributes: {} }
      }
    };
    rad.setConfig({
      compact: true,
      name: "Drying Climate",
      climate_entity: "climate.kesser_oil_radiator",
      select_entity: "input_select.washroom_control",
      heat_level_entity: "select.kesser_oil_radiator_temperature_level",
      child_lock_entity: "switch.kesser_oil_radiator_child_lock"
    });
    const idleCompact = JSON.stringify(rad.render());
    assert.match(idleCompact, /is-compact-tile/);
    assert.match(idleCompact, /"Off"/);
    assert.match(idleCompact, /"Heat"/);
    assert.match(idleCompact, /"Dehum"/);
    assert.doesNotMatch(idleCompact, /23\.0/, "Compact idle state must NOT display 23.0 target dial");
    assert.doesNotMatch(idleCompact, /heat-levels/, "Compact mode must NOT display extra flame/lock row");

    const NavCard = registry.get("navigation-bar-card");
    const nav = new NavCard();
    nav.hass = { states: { "sensor.vgn_live_status": { state: "ok", attributes: { next_min_amberg: 24 } } } };
    nav.setConfig({
      floor_badge: "EG",
      floor_links: [{ label: "EG", navigation_path: "/eg-dashboard/0" }, { label: "OG1", navigation_path: "/og-1-dashboard/0" }],
      items: [{ content: "", icon: "mdi:bus", navigation_path: "/eg-dashboard/bus-amberg", entity: "sensor.vgn_live_status", attribute: "next_min_amberg", show_counter: true, counter_suffix: "m" }]
    });
    const navJson = JSON.stringify(nav.render());
    assert.match(navJson, /nav-floor-seg/);
    assert.match(navJson, /"m"/);

    const SelectCard = registry.get("universal-select-card");
    const sel = new SelectCard();
    sel.hass = { states: { "input_select.eg_cleaning_type": { state: "Vacuum and Mop", attributes: { options: ["Vacuum", "Mop", "Vacuum and Mop", "Deep Clean"] } } } };
    sel.setConfig({ entity: "input_select.eg_cleaning_type", tiles: true, options_order: ["Vacuum", "Deep Clean", "Vacuum and Mop", "Mop"] });
    assert.match(JSON.stringify(sel.render()), /is-tiles/);

    const StateFeat = registry.get("state-value-feature");
    const sf = new StateFeat();
    sf.hass = { states: { "sensor.eg_temparature_sensor_temperature": { state: "21.44" } } };
    sf.setConfig({ entity: "sensor.eg_temparature_sensor_temperature", decimals: 1, suffix: "°" });
    assert.match(JSON.stringify(sf.render()), /21\.4/);
    sf.setConfig({ entity: "sensor.eg_temparature_sensor_temperature", value_expression: "'DOCKED · OFFICE'" });
    assert.match(JSON.stringify(sf.render()), /DOCKED · OFFICE/);
  });

  it("TasksHubCard renders 1:1 Studio Slate Top Bar, 7-Day Dual-Track Rail, UP NEXT + NOW Agenda, 4-Tier Urgency Tasks, Week/Month Grids, and Replan/Day Modals", async () => {
    const TasksHubCls = registry.get("tasks-hub-card");
    assert.ok(TasksHubCls, "Expected tasks-hub-card custom element to be registered");

    const now = new Date();
    const todayMid = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const isoForOffset = (off) => {
      const d = new Date(todayMid.getTime());
      d.setDate(d.getDate() + off);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    };

    const serviceCalls = [];
    const card = new TasksHubCls();
    card.hass = {
      states: {
        "input_select.eg_tasks_view": { state: "Agenda", attributes: { options: ["Agenda", "Week", "Month"] } },
        "todo.german_home": { state: "4", last_updated: "2026-12-29T18:00:00Z", attributes: {} },
        "calendar.csalad": { state: "off", last_updated: "2026-12-29T18:00:00Z", attributes: {} },
        "calendar.german_home": { state: "off", last_updated: "2026-12-29T18:00:00Z", attributes: {} }
      },
      callWS: async (msg) => {
        if (msg.type === "todo/item/list" && msg.entity_id === "todo.german_home") {
          return {
            items: [
              { uid: "t-overdue", summary: "Clean EG Robot Optical Sensors", description: "Below 15% threshold", status: "needs_action", due: isoForOffset(-1) },
              { uid: "t-today", summary: "Empty Dehumidifier Water Tank", description: "UG Drying", status: "needs_action", due: isoForOffset(0) },
              { uid: "t-tmrw", summary: "Replace Cyan Printer Toner", description: "EG Office", status: "needs_action", due: isoForOffset(1) },
              { uid: "t-soon", summary: "Water Living Room Plants", description: "EG & OG1", status: "needs_action", due: isoForOffset(2) },
              { uid: "t-done", summary: "Completed Task", status: "completed", due: isoForOffset(0) }
            ]
          };
        }
        return { items: [] };
      },
      callApi: async (_method, path) => {
        if (path.startsWith("calendars/calendar.csalad")) {
          return [
            { summary: "Praktikum Shift", start: { date: isoForOffset(1) }, end: { date: isoForOffset(2) } },
            { summary: "Family Dinner", location: "Dining Room", start: { dateTime: `${isoForOffset(2)}T18:30:00` }, end: { dateTime: `${isoForOffset(2)}T20:30:00` } }
          ];
        }
        if (path.startsWith("calendars/calendar.german_home")) {
          return [
            { summary: "EG Auto Cleaning", start: { dateTime: `${isoForOffset(1)}T08:00:00` }, end: { dateTime: `${isoForOffset(1)}T09:00:00` } },
            { summary: "Heating Service Check", location: "UG Heating Room", start: { dateTime: `${isoForOffset(1)}T10:00:00` }, end: { dateTime: `${isoForOffset(1)}T11:00:00` } }
          ];
        }
        return [];
      },
      callService: async (domain, service, data) => {
        serviceCalls.push({ domain, service, data });
      }
    };

    card.setConfig({
      view_entity: "input_select.eg_tasks_view",
      max_days: 3,
      block_future_toggles: true,
      todo_entities: [{ entity: "todo.german_home" }],
      calendar_entities: [
        { entity: "calendar.csalad", name: "Family", role: "family", filters: [{ pattern: "Praktikum", case_sensitive: false }] },
        { entity: "calendar.german_home", name: "Home", role: "home", filters: [{ pattern: "\\s+Auto\\s+Cleaning", case_sensitive: false }] }
      ]
    });

    await card._fetchAll();

    // Verify regex filters excluded Praktikum and EG Auto Cleaning
    assert.equal(card._events.length, 2);
    assert.equal(card._events[0].title, "Heating Service Check");
    assert.equal(card._events[1].title, "Family Dinner");

    // Verify Agenda render includes Top Bar, 7-Day Schedule Rail, UP NEXT, NOW divider, and 4-tier individual task cards
    const agendaOut = JSON.stringify(card.render());
    assert.match(agendaOut, /7-Day Schedule/);
    assert.match(agendaOut, /UP NEXT/);
    assert.match(agendaOut, /Heating Service Check/);
    assert.match(agendaOut, /NOW · /);
    assert.match(agendaOut, /Open within/);
    assert.match(agendaOut, /-1d overdue/);
    assert.match(agendaOut, /Tomorrow/);
    assert.match(agendaOut, /Replan/);

    // Verify future task toggle is locked when block_future_toggles: true
    const futureTask = card._tasks.find(t => t.uid === "t-tmrw");
    await card._toggleTask(futureTask);
    assert.equal(serviceCalls.filter(c => c.domain === "todo").length, 0, "Future task must be locked from premature completion");

    // Verify today task toggles cleanly
    const todayTask = card._tasks.find(t => t.uid === "t-today");
    await card._toggleTask(todayTask);
    assert.equal(serviceCalls.some(c => c.domain === "todo" && c.service === "update_item" && c.data.item === "t-today" && c.data.status === "completed"), true);

    // Verify Replan Modal postpones task due_date cleanly
    card._openReplanModal(futureTask);
    assert.equal(card._modalMode, "replan");
    card._delayAmount = 2;
    card._delayUnit = "days";
    assert.match(JSON.stringify(card.render()), /Replan \/ Postpone Task/);
    await card._saveReplan();
    assert.equal(card._modalMode, null);
    assert.equal(serviceCalls.some(c => c.domain === "todo" && c.service === "update_item" && c.data.item === "t-tmrw" && c.data.due_date === isoForOffset(3)), true);

    // Verify Day Modal opens for rail pips / day cells
    card._openDayModal(1);
    assert.equal(card._modalMode, "day");
    assert.match(JSON.stringify(card.render()), /Events & Tasks/);
    card._modalMode = null;

    // Verify Week & Month modes sync with input_select and render week-grid / cal-grid
    card._setViewMode("week");
    assert.equal(serviceCalls.some(c => c.domain === "input_select" && c.service === "select_option" && c.data.option === "Week"), true);
    assert.match(JSON.stringify(card.render()), /week-grid/);

    card._setViewMode("month");
    assert.match(JSON.stringify(card.render()), /cal-grid/);

    // Verify connectedCallback / disconnectedCallback timer cleanup
    card.connectedCallback();
    assert.ok(card._clockTimer);
    card.disconnectedCallback();
    assert.equal(card._clockTimer, null);
  });

  it("FloorplanSvgCard mode: 'safety_hub' renders Top Bar, 12h Activity Rail, dynamic Floor-Scoped Detail Card, Health & Network grid, and 1-per-line 17-sensor X-Sense Hub Popup", () => {
    const FpCls = registry.get("floorplan-svg-card");
    const fp = new FpCls();
    const recentIso = new Date(Date.now() - 35 * 60000).toISOString();
    const mockStates = {
      "weather.forecast_home": { state: "sunny", attributes: {} },
      "sensor.xsense_safety_issues": { state: "0", attributes: { severity: "ok" } },
      "switch.wi_fi_power_strip_socket_5": { state: "on", attributes: {} },
      "binary_sensor.main_door": { state: "off", last_changed: recentIso, attributes: {} },
      "sensor.main_door_battery": { state: "82", attributes: {} },
      "binary_sensor.washroom_side_door_sensor": { state: "off", last_changed: recentIso, attributes: {} },
      "sensor.washroom_side_door_sensor_battery": { state: "100", attributes: {} },
      "sensor.eg_temparature_sensor_temperature": { state: "22.1", attributes: {} },
      "sensor.eg_temparature_sensor_humidity": { state: "42", attributes: {} },
      "sensor.og_1_temperature_sensor_temperature": { state: "21.5", attributes: {} },
      "sensor.og_1_temperature_sensor_humidity": { state: "41", attributes: {} },
      "sensor.sonoff_snzb_02d_temperature": { state: "15.2", attributes: {} },
      "sensor.sonoff_snzb_02d_humidity": { state: "58", attributes: {} },
      "sensor.office_hp_color_laser_mfp_179fnw_status": { state: "Idle", attributes: {} },
      "sensor.office_hp_color_laser_mfp_179fnw_cyan_level": { state: "18", attributes: {} },
      "sensor.office_hp_color_laser_mfp_179fnw_magenta_level": { state: "64", attributes: {} },
      "sensor.office_hp_color_laser_mfp_179fnw_yellow_level": { state: "52", attributes: {} },
      "sensor.office_hp_color_laser_mfp_179fnw_black_level": { state: "79", attributes: {} }
    };
    for (const hex of ["01","02","03","04","05","06","07","08","09","0a","0b","0c","0f","10","11","12"]) {
      mockStates[`binary_sensor.smoke_alarm_sbs5015498072_000000${hex}_smoke_status`] = { state: "off", attributes: {} };
      mockStates[`binary_sensor.smoke_alarm_sbs5015498072_000000${hex}_online_status`] = { state: "on", attributes: {} };
    }
    mockStates["binary_sensor.carbon_monoxide_alarm_sbs5015498072_0000000d_co_status"] = { state: "off", attributes: {} };
    mockStates["binary_sensor.carbon_monoxide_alarm_sbs5015498072_0000000d_online_status"] = { state: "on", attributes: {} };
    fp.hass = { states: mockStates };
    fp.setConfig({
      mode: "safety_hub",
      floor: "EG",
      weather_entity: "weather.forecast_home",
      safety_entity: "sensor.xsense_safety_issues",
      sbs50_socket_entity: "switch.wi_fi_power_strip_socket_5"
    });

    const egJson = JSON.stringify(fp.render());
    assert.match(egJson, /Recent Activity/);
    assert.match(egJson, /17 X-Sense · OK/);
    assert.match(egJson, /Printer · EG Office/);
    assert.match(egJson, /Health &amp; Network|Health & Network/);

    // Switching floor dynamically updates the floor-scoped right card (Printer STRICTLY EG-only!)
    fp._switchFloor("OG2");
    const og2Json = JSON.stringify(fp.render());
    assert.match(og2Json, /OG2 Roof Windows/);
    assert.doesNotMatch(og2Json, /Printer · EG Office/);

    fp._switchFloor("UG");
    assert.match(JSON.stringify(fp.render()), /UG Utility/);

    // Opening X-Sense Hub Popup renders 1-per-line scrollable list of all 17 X-Sense devices + SBS50 base station
    fp._xsenseModalOpen = true;
    const modalJson = JSON.stringify(fp.render());
    assert.match(modalJson, /X-Sense Safety System · 17 Detectors/);
    assert.match(modalJson, /SBS50 Base Station/);
    assert.match(modalJson, /UG Hall CO/);
    assert.match(modalJson, /OG2 Stairs/);
  });

  it("NavigationBarCard: re-syncs active tab on cached view connectedCallback and shouldUpdate after detached route changes", () => {
    const NavCard = registry.get("navigation-bar-card");
    globalThis.window.location.pathname = "/eg-dashboard/0";
    const nav = new NavCard();
    nav.hass = { language: "en", states: { "sensor.xsense_safety_issues": { state: "0", attributes: {} } } };
    nav.setConfig({
      items: [
        { content: "Home", icon: "mdi:home", navigation_path: "/eg-dashboard/0" },
        { content: "Safety", icon: "mdi:shield-home", navigation_path: "/eg-dashboard/xsense", entity: "sensor.xsense_safety_issues", alert_tab: true, thresholds: [{ value: 1, color: "#ef4444" }] }
      ]
    });

    // Simulate navigating to Safety just before Home view is detached into hui-root cache
    globalThis.window.location.pathname = "/eg-dashboard/xsense";
    nav._onLocationChanged();
    nav.render();
    assert.equal(nav._currentPath, "/eg-dashboard/xsense");
    nav.disconnectedCallback();

    // While Home view is detached, user navigates back to /eg-dashboard/0 and Home view is re-attached
    globalThis.window.location.pathname = "/eg-dashboard/0";
    let updateRequested = false;
    nav.requestUpdate = () => { updateRequested = true; };
    nav.connectedCallback();
    assert.equal(updateRequested, true);
    assert.equal(nav._currentPath, "/eg-dashboard/0");

    // Also verify shouldUpdate catches silent pathname changes even on unchanged watched entities
    globalThis.window.location.pathname = "/eg-dashboard/xsense";
    assert.equal(nav.shouldUpdate(new Map([["hass", nav.hass]])), true);
    assert.equal(nav._currentPath, "/eg-dashboard/xsense");
  });

  it("FloorplanSvgCard mode: 'safety_hub' plots Washer and Dryer Start (▶) and Finish (✓) pips on the 12h Activity Timeline from Recorder history and helpers", async () => {
    const FloorplanCard = registry.get("floorplan-svg-card");
    const fp = new FloorplanCard();
    const nowMs = Date.now();
    const isoAgo = (mins) => new Date(nowMs - mins * 60000).toISOString();

    const mockStates = {
      "weather.forecast_home": { state: "cloudy", attributes: {} },
      "sensor.xsense_safety_issues": { state: "0", attributes: { severity: "ok" } },
      "switch.wi_fi_power_strip_socket_5": { state: "on", attributes: {} },
      "sensor.front_load_washer_current_status": { state: "power_off", last_changed: isoAgo(30), attributes: {} },
      "sensor.dryer_current_status": { state: "running", last_changed: isoAgo(20), attributes: {} },
      "input_text.washer_finished_time": { state: "", attributes: {} },
      "input_text.dryer_finished_time": { state: "", attributes: {} },
      "binary_sensor.washer_needs_unload": { state: "on", attributes: {} },
      "binary_sensor.dryer_needs_unload": { state: "off", attributes: {} },
      "binary_sensor.washer_damp_warning": { state: "off", attributes: {} },
      "binary_sensor.main_door": { state: "off", last_changed: isoAgo(10), attributes: {} }
    };
    for (const hex of ["01","02","03","04","05","06","07","08","09","0a","0b","0c","0f","10","11","12"]) {
      mockStates[`binary_sensor.smoke_alarm_sbs5015498072_000000${hex}_smoke_status`] = { state: "off", attributes: {} };
      mockStates[`binary_sensor.smoke_alarm_sbs5015498072_000000${hex}_online_status`] = { state: "on", attributes: {} };
    }
    mockStates["binary_sensor.carbon_monoxide_alarm_sbs5015498072_0000000d_co_status"] = { state: "off", attributes: {} };
    mockStates["binary_sensor.carbon_monoxide_alarm_sbs5015498072_0000000d_online_status"] = { state: "on", attributes: {} };

    fp.hass = {
      states: mockStates,
      callApi: async () => [
        // Washer cycle: initial -> detecting -> running -> spinning -> end -> power_off (must emit 1 Wash ▶ and 1 Wash ✓)
        [
          { entity_id: "sensor.front_load_washer_current_status", state: "initial", last_changed: isoAgo(95) },
          { entity_id: "sensor.front_load_washer_current_status", state: "detecting", last_changed: isoAgo(94) },
          { entity_id: "sensor.front_load_washer_current_status", state: "running", last_changed: isoAgo(92) },
          { entity_id: "sensor.front_load_washer_current_status", state: "spinning", last_changed: isoAgo(45) },
          { entity_id: "sensor.front_load_washer_current_status", state: "end", last_changed: isoAgo(31) },
          { entity_id: "sensor.front_load_washer_current_status", state: "power_off", last_changed: isoAgo(30) }
        ],
        // Dryer cycle currently running: power_off -> initial -> running (emits active sky Dry ▶)
        [
          { entity_id: "sensor.dryer_current_status", state: "power_off", last_changed: isoAgo(25) },
          { entity_id: "sensor.dryer_current_status", state: "initial", last_changed: isoAgo(21) },
          { entity_id: "sensor.dryer_current_status", state: "running", last_changed: isoAgo(20) }
        ],
        // Restart noise on main_door (unavailable -> off) must be ignored!
        [
          { entity_id: "binary_sensor.main_door", state: "unavailable", last_changed: isoAgo(11) },
          { entity_id: "binary_sensor.main_door", state: "off", last_changed: isoAgo(10) }
        ]
      ]
    };
    fp.setConfig({ mode: "safety_hub", floor: "EG" });
    await fp._maybeFetchTimelineHistory();

    const pips = fp._getRecentSafetyActivity(false);
    const labels = pips.map(p => p.label);
    assert.equal(labels.filter(l => l.includes("Wash ▶")).length, 1, `Expected 1 Wash start pip, got ${JSON.stringify(labels)}`);
    assert.equal(labels.filter(l => l.includes("Wash ✓")).length, 1, `Expected 1 Wash finish pip, got ${JSON.stringify(labels)}`);
    assert.equal(labels.filter(l => l.includes("Dry ▶")).length, 1, `Expected 1 Dry start pip, got ${JSON.stringify(labels)}`);
    assert.equal(labels.filter(l => l.includes("Main")).length, 0, "Restart unavailable->off noise must not emit a Main Door pip");

    const dryStart = pips.find(p => p.label.includes("Dry ▶"));
    assert.equal(dryStart.cls, "sky");
    assert.equal(dryStart.floor, "UG");
    const washFinish = pips.find(p => p.label.includes("Wash ✓"));
    assert.equal(washFinish.cls, "ok");
  });

  it("ApplianceActivityCard renders 24h schedule-style timeline with distinct colored points per state change, cycle duration bars, and restart-blip filtering", async () => {
    const ActivityCard = registry.get("appliance-activity-card");
    const card = new ActivityCard();
    const nowMs = Date.now();
    const isoAgo = (mins) => new Date(nowMs - mins * 60000).toISOString();
    const serviceCalls = [];

    card.hass = {
      callService: (domain, service, data) => serviceCalls.push({ domain, service, data }),
      states: {
        "sensor.front_load_washer_current_status": { state: "power_off", last_changed: isoAgo(30), attributes: {} },
        "sensor.eg_washmachine_power_monitor_power": { state: "0.0", attributes: {} },
        "sensor.eg_washmachine_power_monitor_summation_delivered": { state: "11.5", attributes: {} },
        "sensor.washer_finished_ago": { state: "13:42 · 30m ago", attributes: {} },
        "binary_sensor.washer_needs_unload": { state: "on", attributes: {} },
        "binary_sensor.washer_damp_warning": { state: "off", attributes: {} }
      },
      callApi: async () => [[
        { entity_id: "sensor.front_load_washer_current_status", state: "power_off", last_changed: isoAgo(1440) },
        { entity_id: "sensor.front_load_washer_current_status", state: "initial", last_changed: isoAgo(72) },
        { entity_id: "sensor.front_load_washer_current_status", state: "detecting", last_changed: isoAgo(71) },
        { entity_id: "sensor.front_load_washer_current_status", state: "running", last_changed: isoAgo(70) },
        { entity_id: "sensor.front_load_washer_current_status", state: "rinsing", last_changed: isoAgo(52) },
        { entity_id: "sensor.front_load_washer_current_status", state: "spinning", last_changed: isoAgo(39) },
        { entity_id: "sensor.front_load_washer_current_status", state: "end", last_changed: isoAgo(31) },
        { entity_id: "sensor.front_load_washer_current_status", state: "power_off", last_changed: isoAgo(30.5) },
        // Simulated HA restart blip while powered off -> must be collapsed!
        { entity_id: "sensor.front_load_washer_current_status", state: "unavailable", last_changed: isoAgo(15) },
        { entity_id: "sensor.front_load_washer_current_status", state: "power_off", last_changed: isoAgo(14) }
      ]]
    };
    card.setConfig({
      entity: "sensor.front_load_washer_current_status",
      appliance_type: "washer",
      hours: 24,
      power_entity: "sensor.eg_washmachine_power_monitor_power",
      energy_entity: "sensor.eg_washmachine_power_monitor_summation_delivered",
      finished_ago_entity: "sensor.washer_finished_ago",
      needs_unload_entity: "binary_sensor.washer_needs_unload",
      damp_entity: "binary_sensor.washer_damp_warning"
    });
    await card._fetchHistory(false);

    // 7 genuine transitions inside 24h (initial, detecting, running, rinsing, spinning, end, power_off); restart blip collapsed!
    assert.equal(card._transitions.length, 7);
    assert.equal(card._cycles.length, 1);
    const colors = new Set(card._transitions.map(t => t.meta.color));
    assert.equal(colors.size, 7, `Each of the 7 washer state types must have a distinct color, got ${JSON.stringify([...colors])}`);

    const renderedJson = JSON.stringify(card.render());
    assert.match(renderedJson, /Activity Timeline · State Transitions/);
    assert.match(renderedJson, /11\.5 kWh/);
    assert.match(renderedJson, /Mark Unloaded/);

    card._markUnloaded();
    assert.equal(serviceCalls.length, 1);
    assert.equal(serviceCalls[0].data.search_term, "Unload Washer");

    card._openNativeMoreInfo();
    assert.equal(card._events.some(e => e.type === "close-grid-popup"), true);
    assert.equal(card._events.some(e => e.type === "hass-more-info"), true);
  });

  it("MultiStateCard: 500ms pointerdown hold fires hold_action popup (e.g. Holiday -> Quiet Period Settings) and suppresses subsequent tap click", async () => {
    const MSCard = registry.get("multi-state-card");
    const msc = new MSCard();
    const entConf = {
      entity: "input_boolean.eg_holiday_marker",
      tap_action: { action: "perform-action", perform_action: "input_boolean.toggle" },
      hold_action: { action: "fire-dom-event", group_popup: { heading: "Quiet Period Settings", body: { type: "entities" } } }
    };
    msc.hass = { states: { "input_boolean.eg_holiday_marker": { state: "off", attributes: {} } } };
    msc.setConfig({ entities: [entConf] });

    msc._startHold(entConf, false);
    await new Promise(r => setTimeout(r, 540));

    assert.equal(msc._events.length, 1);
    assert.equal(msc._events[0].type, "ll-custom");
    assert.equal(msc._events[0].detail.group_popup.heading, "Quiet Period Settings");

    // Subsequent click on pointer release must be suppressed so Holiday does not toggle!
    msc._handleTileClick(entConf, false);
    assert.equal(msc._events.length, 1);

    // Normal short click after hold completes fires tap_action normally
    msc._handleTileClick(entConf, false);
    assert.equal(msc._events.length, 2);
    assert.equal(msc._events[1].type, "hass-action");
    assert.equal(msc._events[1].detail.action, "tap");
  });

  it("FloorplanSvgCard mode: 'door_camera' renders empty doorstep camera slot, controls script.door_toggle_lock, and enforces 2-tap confirm on Open Door (script.door_open_latch)", () => {
    const FloorplanCard = registry.get("floorplan-svg-card");
    const fp = new FloorplanCard();
    const calls = [];
    fp.hass = {
      callService: (domain, srv, data) => calls.push({ domain, srv, data }),
      states: {
        "sensor.main_door_combined_state": { state: "Locked", attributes: {} },
        "sensor.main_door_battery": { state: "80", attributes: {} }
      }
    };
    fp.setConfig({
      mode: "door_camera",
      door_entity: "sensor.main_door_combined_state",
      door_battery_entity: "sensor.main_door_battery",
      camera_entity: "camera.main_entrance",
      lock_script: "script.door_toggle_lock",
      open_script: "script.door_open_latch"
    });

    const lockedJson = JSON.stringify(fp.render());
    assert.match(lockedJson, /DOORSTEP CAMERA SLOT/);
    assert.match(lockedJson, /Unlock/);
    assert.match(lockedJson, /Open Door/);
    assert.match(lockedJson, /Talk/);

    // Tap 1 on Open Door arms 2-tap safety confirmation without calling script.door_open_latch yet
    fp._handleOpenDoorLatch();
    assert.equal(fp._unlatchConfirmArmed, true);
    assert.equal(calls.length, 0);
    assert.match(JSON.stringify(fp.render()), /Confirm Open/);

    // Tap 2 within 4s executes script.door_open_latch and disarms confirmation
    fp._handleOpenDoorLatch();
    assert.equal(fp._unlatchConfirmArmed, false);
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0], { domain: "script", srv: "turn_on", data: { entity_id: "script.door_open_latch" } });

    // When door is Closed, primary button label switches to Lock
    fp.hass.states["sensor.main_door_combined_state"].state = "Closed";
    const closedJson = JSON.stringify(fp.render());
    assert.match(closedJson, /"Lock"/);
    fp.disconnectedCallback();
  });

  it("RoomStatusCard v1.0.58: supports badge color_expression and tap_action fire-dom-event popup with fallback to hass-more-info", () => {
    const RSCard = registry.get("room-status-card");
    const card = new RSCard();
    card.hass = {
      language: "en",
      states: {
        "sensor.eg_temparature_sensor_temperature": { state: "24.6", attributes: {} },
        "input_number.eg_temp_alert_high": { state: "24.0", attributes: {} },
        "sensor.plain": { state: "21.0", attributes: {} }
      }
    };
    const popupBadge = {
      entity: "sensor.eg_temparature_sensor_temperature",
      color: "#10b981",
      color_expression: "parseFloat(state) > (parseFloat(hass.states['input_number.eg_temp_alert_high']?.state) || 24) ? '#ef4444' : '#10b981'",
      tap_action: {
        action: "fire-dom-event",
        group_popup: {
          heading: "EG Living · Climate Limits",
          body: { type: "custom:floorplan-svg-card", mode: "climate_limits", climate_zone: "eg", climate_focus: "temp" }
        }
      },
      features: []
    };
    const plainBadge = { entity: "sensor.plain", color: "#10b981", features: [] };
    card.setConfig({ name: "EG", badges: [popupBadge, plainBadge] });

    const renderedJson = JSON.stringify(card.render());
    assert.match(renderedJson, /#ef4444/);

    // Raising alert_high above 24.6 updates badge color to #10b981
    card.hass.states["input_number.eg_temp_alert_high"].state = "25.5";
    assert.match(JSON.stringify(card.render()), /#10b981/);

    // Tapping popupBadge fires ll-custom (not hass-more-info)
    card._handleBadgeTap({ stopPropagation() {} }, popupBadge, popupBadge.entity);
    assert.equal(card._events.length, 1);
    assert.equal(card._events[0].type, "ll-custom");
    assert.equal(card._events[0].detail.group_popup.heading, "EG Living · Climate Limits");

    // Tapping plainBadge without tap_action falls back to hass-more-info
    card._handleBadgeTap({ stopPropagation() {} }, plainBadge, plainBadge.entity);
    assert.equal(card._events.length, 2);
    assert.equal(card._events[1].type, "hass-more-info");
    assert.equal(card._events[1].detail.entityId, "sensor.plain");
  });

  it("FloorplanSvgCard v1.1.3 mode: 'climate_limits' switches between Temperature and Humidity sensors, clamps input_number steppers, and drives _evalFloorClimate live", () => {
    const FloorplanCard = registry.get("floorplan-svg-card");
    const fp = new FloorplanCard();
    const calls = [];
    const mockStates = {
      "sensor.sonoff_snzb_02d_temperature": { state: "14.2", attributes: {} },
      "sensor.sonoff_snzb_02d_humidity": { state: "61", attributes: {} },
      "input_number.washroom_temp_alert_low": { state: "10.0", attributes: { min: 2, max: 28 } },
      "input_number.washroom_temp_warn_low": { state: "15.0", attributes: { min: 4, max: 30 } },
      "input_number.washroom_temp_warn_high": { state: "22.5", attributes: { min: 10, max: 35 } },
      "input_number.washroom_temp_alert_high": { state: "25.0", attributes: { min: 12, max: 38 } },
      "input_number.washroom_hum_alert_low": { state: "30", attributes: { min: 10, max: 80 } },
      "input_number.washroom_hum_warn_low": { state: "35", attributes: { min: 15, max: 80 } },
      "input_number.washroom_hum_warn_high": { state: "58", attributes: { min: 25, max: 88 } },
      "input_number.washroom_hum_alert_high": { state: "65", attributes: { min: 30, max: 95 } },
      "input_number.washroom_auto_heat_on_temp": { state: "10.0", attributes: { min: 4, max: 22 } },
      "input_number.washroom_auto_heat_off_temp": { state: "18.0", attributes: { min: 10, max: 26 } },
      "input_number.washroom_auto_dehum_on_hum": { state: "60", attributes: { min: 40, max: 85 } },
      "input_number.washroom_auto_dehum_off_hum": { state: "45", attributes: { min: 30, max: 75 } }
    };
    fp.hass = {
      callService: (domain, service, data) => {
        calls.push({ domain, service, data });
        if (domain === "input_number" && service === "set_value" && mockStates[data.entity_id]) {
          mockStates[data.entity_id].state = String(data.value);
        }
      },
      states: mockStates
    };
    fp.setConfig({ mode: "climate_limits", climate_zone: "washroom", climate_focus: "temp" });

    // Initial render focuses Temperature (14.2°C < 15.0°C warn_low -> amber); automation triggers now live in dedicated Drying Climate popup
    const tempJson = JSON.stringify(fp.render());
    assert.match(tempJson, /Editing Temperature Limits/);
    assert.doesNotMatch(tempJson, /Auto-Heat Start/);
    assert.equal(fp._evalFloorClimate("washroom", 14.2, 50).tCls, "amber");

    // Lowering Comfort Min twice (15.0 -> 14.5 -> 14.0) turns 14.2°C into Comfort ('ok')!
    fp._adjustClimateThreshold("washroom", "temp", 1, -1);
    fp._adjustClimateThreshold("washroom", "temp", 1, -1);
    assert.equal(mockStates["input_number.washroom_temp_warn_low"].state, "14");
    assert.equal(fp._evalFloorClimate("washroom", 14.2, 50).tCls, "ok");

    // Clamping check: Alert Low (10.0) cannot exceed Comfort Min - 0.5 (13.5)
    for (let i = 0; i < 20; i++) fp._adjustClimateThreshold("washroom", "temp", 0, 1);
    assert.equal(mockStates["input_number.washroom_temp_alert_low"].state, "13.5");

    // Switching sensor focus in popup to Humidity exposes Humidity sensor color limits without duplicate Auto-Dehum triggers
    fp._climateFocus = "hum";
    const humJson = JSON.stringify(fp.render());
    assert.match(humJson, /Editing Humidity Limits/);
    assert.doesNotMatch(humJson, /Auto-Dehum Start/);
  });

  it("FloorplanSvgCard v1.1.5 mode: 'tablet_quiet' unifies floor Tablet Audio & Quiet settings with House Quiet Period in Studio Slate style (without Kiosk Display controls)", () => {
    const FloorplanCard = registry.get("floorplan-svg-card");
    const fp = new FloorplanCard();
    const calls = [];
    const mockStates = {
      "input_select.eg_tablet_audio_mode": { state: "Auto", attributes: {} },
      "binary_sensor.eg_tablet_quiet_active": { state: "off", attributes: {} },
      "input_boolean.eg_tablet_custom_quiet": { state: "off", attributes: {} },
      "input_datetime.eg_tablet_quiet_start": { state: "00:00:00", attributes: {} },
      "input_datetime.eg_tablet_quiet_end": { state: "00:00:00", attributes: {} },
      "input_select.og1_tablet_audio_mode": { state: "Silent", attributes: {} },
      "binary_sensor.og1_tablet_quiet_active": { state: "off", attributes: {} },
      "input_boolean.og1_tablet_custom_quiet": { state: "off", attributes: {} },
      "input_boolean.quiet_time_enabled": { state: "on", attributes: {} },
      "binary_sensor.quiet_time_active": { state: "off", attributes: {} },
      "input_datetime.quiet_time_start": { state: "22:00:00", attributes: {} },
      "input_datetime.quiet_time_end": { state: "07:00:00", attributes: {} }
    };
    fp.hass = {
      callService: (domain, service, data) => calls.push({ domain, service, data }),
      states: mockStates
    };
    fp.setConfig({ mode: "tablet_quiet", floor: "EG" });

    const renderedJson = JSON.stringify(fp.render());
    assert.match(renderedJson, /EG Corridor Tablet \(Tab 20 WiFi\)/);
    assert.doesNotMatch(renderedJson, /Kiosk Display/);
    assert.match(renderedJson, /House Quiet Period/);
    assert.match(renderedJson, /22:00/);
    assert.match(renderedJson, /07:00/);

    // Enabling Custom EG quiet hours while start/end are 00:00:00 seeds them from House Start/End (22:00 / 07:00)
    fp._setTabletCustomQuiet("eg", true);
    assert.equal(calls.length, 3);
    assert.deepEqual(calls[0], { domain: "input_datetime", service: "set_datetime", data: { entity_id: "input_datetime.eg_tablet_quiet_start", time: "22:00:00" } });
    assert.deepEqual(calls[1], { domain: "input_datetime", service: "set_datetime", data: { entity_id: "input_datetime.eg_tablet_quiet_end", time: "07:00:00" } });
    assert.deepEqual(calls[2], { domain: "input_boolean", service: "turn_on", data: { entity_id: "input_boolean.eg_tablet_custom_quiet" } });

    // Stepping House Quiet Start by +15m updates 22:00 -> 22:15
    fp._stepQuietTime("input_datetime.quiet_time_start", "22:00", 15);
    assert.deepEqual(calls[3], { domain: "input_datetime", service: "set_datetime", data: { entity_id: "input_datetime.quiet_time_start", time: "22:15:00" } });

    // Safety Hub Audio Mode chip tracks the currently selected floor and opens that floor's Tablet & Quiet Period modal
    const safetyCard = new FloorplanCard();
    safetyCard.hass = { callService: () => {}, states: mockStates };
    safetyCard.setConfig({ mode: "safety_hub", floor: "EG" });
    assert.match(JSON.stringify(safetyCard.render()), /EG Audio/);
    assert.match(JSON.stringify(safetyCard.render()), /Auto ↗/);

    safetyCard._switchFloor("OG1");
    const og1SafetyJson = JSON.stringify(safetyCard.render());
    assert.match(og1SafetyJson, /OG1 Audio/);
    assert.match(og1SafetyJson, /Silent ↗/);

    safetyCard._tabletQuietFloor = safetyCard._floor;
    safetyCard._tabletQuietModalOpen = true;
    const safetyModalJson = JSON.stringify(safetyCard.render());
    assert.match(safetyModalJson, /OG1 Tablet &amp; Quiet Period|OG1 Tablet & Quiet Period/);
    assert.match(safetyModalJson, /OG1 Corridor Tablet/);
  });

  it("FloorplanSvgCard v1.1.5 mode: 'kiosk_control' renders Face Detection Limit (51%), Darkness Turn-Off Limit (30 luma) instead of Screensaver, Brightness, Charger, and Maintenance actions", () => {
    const FloorplanCard = registry.get("floorplan-svg-card");
    const kc = new FloorplanCard();
    const calls = [];
    const mockStates = {
      "sensor.tab_20_wifi_battery": { state: "86", attributes: {} },
      "sensor.tab_20_wifi_battery_temperature_2": { state: "32", attributes: {} },
      "binary_sensor.tab_20_wifi_plugged_in": { state: "on", attributes: {} },
      "sensor.tab_20_wifi_free_memory": { state: "1473.9", attributes: {} },
      "sensor.tab_20_wifi_total_memory": { state: "3970.0", attributes: {} },
      "switch.eg_tablet_power": { state: "on", attributes: {} },
      "switch.tab_20_wifi_screen": { state: "on", attributes: {} },
      "switch.tab_20_wifi_motion_detection": { state: "on", attributes: {} },
      "switch.tab_20_wifi_kiosk_lock": { state: "off", attributes: {} },
      "number.tab_20_wifi_screen_brightness": { state: "unknown", attributes: {} },
      "number.tab_20_wifi_screen_off_timer": { state: "60", attributes: {} },
      "input_boolean.eg_kiosk_face_detection": { state: "on", attributes: {} },
      "input_boolean.eg_kiosk_darkness_screen_off": { state: "on", attributes: {} },
      "input_number.eg_kiosk_face_confidence": { state: "51", attributes: { min: 10, max: 100 } },
      "input_number.eg_kiosk_motion_sensitivity": { state: "60", attributes: { min: 10, max: 100 } },
      "input_number.eg_kiosk_camera_fps": { state: "5", attributes: { min: 1, max: 15 } },
      "input_number.eg_kiosk_darkness_limit": { state: "30", attributes: { min: 5, max: 150 } },
      "input_number.eg_kiosk_media_volume": { state: "100", attributes: { min: 0, max: 100 } }
    };
    kc.hass = {
      callService: (domain, service, data) => calls.push({ domain, service, data }),
      states: mockStates
    };
    kc.setConfig({
      mode: "kiosk_control",
      floor: "EG",
      kiosk_prefix: "tab_20_wifi",
      kiosk_device_id: "6cbfc8af77af78fbd93a7ad74fec1ffb",
      charger_entity: "switch.eg_tablet_power"
    });

    const json = JSON.stringify(kc.render());
    assert.match(json, /Display &amp; Darkness Turn-Off|Display & Darkness Turn-Off/);
    assert.match(json, /Face Limit/);
    assert.match(json, /Eco Cam FPS/);
    assert.match(json, /Media \/ TTS Vol/);
    assert.match(json, /51%/);
    assert.match(json, /60%/);
    assert.match(json, /60s/);
    assert.equal(json.includes("Darkness Limit"), true);
    assert.equal(json.includes("Screensaver"), false, "Kiosk control popup must replace Screensaver with Darkness Turn-Off");

    // Step Face Detection Limit +1% (51 -> 52) and Darkness Limit +5 (30 -> 35)
    kc._stepHelperNumber("input_number.eg_kiosk_face_confidence", 51, 1, 10, 100);
    kc._stepHelperNumber("input_number.eg_kiosk_darkness_limit", 30, 5, 5, 150);
    assert.deepEqual(calls[0], { domain: "input_number", service: "set_value", data: { entity_id: "input_number.eg_kiosk_face_confidence", value: 52 } });
    assert.deepEqual(calls[1], { domain: "input_number", service: "set_value", data: { entity_id: "input_number.eg_kiosk_darkness_limit", value: 35 } });
  });

  it("RadiatorControlCard v1.1.5 header_tap_action opens FloorplanSvgCard v1.1.6 mode: 'drying_limits' with all 7 persistent automation limits and safety timers", () => {
    const RadCard = registry.get("radiator-control-card");
    const rad = new RadCard();
    rad.hass = {
      states: {
        "climate.kesser_oil_radiator": { state: "off", attributes: { temperature: 23.0 } },
        "input_select.washroom_control": { state: "None", attributes: { options: ["None", "Heating", "Dehumidify"] } },
        "switch.dehumidifier_power_control": { state: "off", attributes: {} },
        "input_number.dehumidifier_run_time": { state: "3.8", attributes: {} },
        "input_number.dehumidifier_cleaning_threshold": { state: "6", attributes: {} }
      }
    };
    const headerPopup = {
      action: "fire-dom-event",
      group_popup: {
        heading: "Drying Climate · Automation Limits",
        body: { type: "custom:floorplan-svg-card", mode: "drying_limits", floor: "UG" }
      }
    };
    rad.setConfig({
      compact: true,
      name: "Drying Climate",
      header_tap_action: headerPopup,
      climate_entity: "climate.kesser_oil_radiator",
      select_entity: "input_select.washroom_control"
    });
    const radCompactJson = JSON.stringify(rad.render());
    assert.match(radCompactJson, /Limits/);

    rad._handleHeaderTap({ stopPropagation() {} });
    assert.equal(rad._events.length, 1);
    assert.equal(rad._events[0].type, "ll-custom");
    assert.equal(rad._events[0].detail.group_popup.heading, "Drying Climate · Automation Limits");

    // Verify FloorplanSvgCard mode: 'drying_limits' renders and steps all 7 parameters with pair & dynamic clamping
    const FloorplanCard = registry.get("floorplan-svg-card");
    const dl = new FloorplanCard();
    const calls = [];
    const mockStates = {
      "sensor.sonoff_snzb_02d_temperature": { state: "15.2", attributes: {} },
      "sensor.sonoff_snzb_02d_humidity": { state: "59.5", attributes: {} },
      "binary_sensor.washroom_side_door_sensor": { state: "off", attributes: {} },
      "input_boolean.dehumidifier_tank_full": { state: "off", attributes: {} },
      "input_select.washroom_control": { state: "Dehumidify", attributes: {} },
      "timer.kesser_oil_radiator_timer": { state: "active", attributes: {} },
      "input_boolean.washroom_auto_dehum_enabled": { state: "on", attributes: {} },
      "input_boolean.washroom_auto_heat_enabled": { state: "on", attributes: {} },
      "input_number.washroom_auto_dehum_on_hum": { state: "60", attributes: { min: 40, max: 85 } },
      "input_number.washroom_auto_dehum_off_hum": { state: "45", attributes: { min: 30, max: 75 } },
      "input_number.washroom_auto_heat_on_temp": { state: "8.0", attributes: { min: 4, max: 22 } },
      "input_number.washroom_auto_heat_off_temp": { state: "18.0", attributes: { min: 10, max: 26 } },
      "input_number.washroom_freeze_alert_temp": { state: "6.0", attributes: { min: 2, max: 12 } },
      "input_number.washroom_max_run_hours": { state: "2.0", attributes: { min: 0.5, max: 8.0 } },
      "input_number.dehumidifier_run_time": { state: "3.8", attributes: {} },
      "input_number.dehumidifier_cleaning_threshold": { state: "6", attributes: { min: 1, max: 24 } }
    };
    dl.hass = {
      callService: (domain, service, data) => {
        calls.push({ domain, service, data });
        if (domain === "input_number" && service === "set_value" && mockStates[data.entity_id]) {
          mockStates[data.entity_id].state = String(data.value);
        }
      },
      states: mockStates
    };
    dl.setConfig({ mode: "drying_limits", floor: "UG" });

    const watched = dl._getWatchedEntities(dl.config);
    assert.ok(watched.includes("input_boolean.washroom_auto_dehum_enabled"));
    assert.ok(watched.includes("input_number.washroom_freeze_alert_temp"));
    assert.ok(watched.includes("input_number.washroom_max_run_hours"));

    const dlJson = JSON.stringify(dl.render());
    assert.match(dlJson, /Automatic Dehumidifier/);
    assert.match(dlJson, /Auto-Dehum:/);
    assert.match(dlJson, /Automatic Heating/);
    assert.match(dlJson, /Freeze Alert/);
    assert.match(dlJson, /Max Safety Run Timer/);
    assert.match(dlJson, /Tank Full Threshold/);
    assert.match(dlJson, /\+30m/);
    assert.match(dlJson, /Cap 30m/);
    assert.match(dlJson, /Reset Tank/);

    // Freeze alert cannot exceed current heatStart (8.0°C) even though entity attributes.max is 12
    for (let i = 0; i < 12; i++) {
      const hs = parseFloat(mockStates["input_number.washroom_auto_heat_on_temp"].state);
      dl._stepFloatHelper("input_number.washroom_freeze_alert_temp", 6.0, 0.5, 2, Math.min(12, hs), 1);
    }
    assert.equal(mockStates["input_number.washroom_freeze_alert_temp"].state, "8");

    // Step Max Safety Run Timer +0.5h (2.0 -> 2.5) and Tank Full Threshold +1h (6 -> 7)
    dl._stepFloatHelper("input_number.washroom_max_run_hours", 2.0, 0.5, 0.5, 8.0, 1);
    dl._stepHelperNumber("input_number.dehumidifier_cleaning_threshold", 6, 1, 1, 24);
    assert.equal(mockStates["input_number.washroom_max_run_hours"].state, "2.5");
    assert.equal(mockStates["input_number.dehumidifier_cleaning_threshold"].state, "7");
  });

  it("HAControlBase P1-1: caches _getWatchedEntities across hass ticks, skips stateless updates, and detects operator-delimited entities", async () => {
    const { HAControlBase } = await import("../ha-control-base.js");
    await import("../vgn-departure-card/vgn-departure-card.js");
    await import("../vacuum-map-card/vacuum-map-card.js");

    // 1. Stateless sub-elements (!cfg) skip non-language hass updates
    const stateless = new HAControlBase();
    const hEn1 = { language: "en", states: { "sensor.a": { state: "1" } } };
    const hEn2 = { language: "en", states: { "sensor.a": { state: "2" } } };
    const hDe = { language: "de", states: { "sensor.a": { state: "2" } } };
    stateless.hass = hEn2;
    assert.equal(stateless.shouldUpdate(new Map([["hass", hEn1]])), false);
    stateless.hass = hDe;
    assert.equal(stateless.shouldUpdate(new Map([["hass", hEn2]])), true);

    // 2. Non-consuming \b regex detects operator-delimited & bracketed entities across expanded HA domains
    const base = new HAControlBase();
    const exprCfg = {
      cond1: "!binary_sensor.door_lock&&sensor.temp_a>10",
      cond2: "hass.states['todo.house_chores']?.state + hass.states?.[\"lawn_mower.front_yard\"]?.state",
      cond3: "sensor.first sensor.second time.wake_alarm zone.home assist_satellite.hall_sat"
    };
    const detected = base._getWatchedEntities(exprCfg);
    for (const expected of [
      "binary_sensor.door_lock",
      "sensor.temp_a",
      "todo.house_chores",
      "lawn_mower.front_yard",
      "sensor.first",
      "sensor.second",
      "time.wake_alarm",
      "zone.home",
      "assist_satellite.hall_sat"
    ]) {
      assert.ok(detected.includes(expected), `Expected _getWatchedEntities to detect ${expected}`);
    }

    // 3. _watchedEntities cache prevents recomputation on global HA state ticks, while customCfg computes fresh
    const MultiCard = registry.get("multi-state-card");
    const card = new MultiCard();
    let computeCalls = 0;
    const origGet = card._getWatchedEntities.bind(card);
    card._getWatchedEntities = (c) => {
      if (!card._isWatchedCacheValid(c)) computeCalls++;
      return origGet(c);
    };
    const watchedState1 = { state: "1" };
    const hassA = {
      language: "en",
      states: {
        "sensor.watched": watchedState1,
        "sensor.unrelated": { state: "100" }
      }
    };
    card.hass = hassA;
    card.setConfig({ entities: [{ entity: "sensor.watched", features: [] }] });

    const hassB = {
      language: "en",
      states: {
        "sensor.watched": watchedState1,
        "sensor.unrelated": { state: "101" }
      }
    };
    card.hass = hassB;
    assert.equal(card.shouldUpdate(new Map([["hass", hassA]])), false);
    assert.equal(computeCalls, 1, "First shouldUpdate computes and caches _watchedEntities");

    const hassC = {
      language: "en",
      states: {
        "sensor.watched": watchedState1,
        "sensor.unrelated": { state: "102" }
      }
    };
    card.hass = hassC;
    assert.equal(card.shouldUpdate(new Map([["hass", hassB]])), false);
    assert.equal(computeCalls, 1, "Subsequent hass ticks must reuse cached _watchedEntities without recomputing");

    // Calling _getWatchedEntities(customCfg) with a different config object computes fresh without corrupting cache
    const customWatched = card._getWatchedEntities({ entities: [{ entity: "sensor.other_custom", features: [] }] });
    assert.ok(customWatched.includes("sensor.other_custom"));
    assert.ok(!customWatched.includes("sensor.watched"));

    // Invalidating this._watchedEntities = null forces fresh recomputation on next tick
    card._watchedEntities = null;
    const hassD = {
      language: "en",
      states: {
        "sensor.watched": { state: "2" },
        "sensor.unrelated": { state: "102" }
      }
    };
    card.hass = hassD;
    assert.equal(card.shouldUpdate(new Map([["hass", hassC]])), true);
    assert.equal(computeCalls, 3);
  });

  it("MultiStateCard ACTION-01: .live-divider wires pointer hold_action and suppresses subsequent tap click", async () => {
    const MultiCard = registry.get("multi-state-card");
    const card = new MultiCard();
    let tapCalls = 0;
    card.hass = {
      callService: () => { tapCalls++; },
      states: { "sensor.eg_robot_display_state": { state: "Cleaning", attributes: {} } }
    };
    const entConf = {
      entity: "sensor.eg_robot_display_state",
      tap_action: { action: "perform-action", perform_action: "script.robot_pause" },
      hold_action: { action: "fire-dom-event", group_popup: { heading: "Robot Controls", body: {} } },
      features: []
    };
    card.setConfig({ divider_mode: true, entities: [entConf] });

    // Verify rendered .live-divider template binds @pointerdown and _handleTileClick
    const rendered = card.render();
    const mappedItems = rendered.values.find((v) => Array.isArray(v) && v.length > 0 && Array.isArray(v[0]?.values));
    assert.ok(mappedItems, "Expected MultiStateCard.render() to produce mapped entity templates");
    const dividerItem = mappedItems[0];
    const handlerFns = dividerItem.values.filter((v) => typeof v === "function");
    assert.ok(handlerFns.length >= 6, "Expected .live-divider to bind pointerdown/up/cancel/leave, click, and contextmenu handlers");

    // Simulate 500ms pointerdown hold via the bound @pointerdown handler followed by click via _handleTileClick
    handlerFns[0]({ button: 0, pointerType: "touch" });
    await new Promise((r) => setTimeout(r, 540));
    assert.equal(card._events.length, 1);
    assert.equal(card._events[0].type, "ll-custom");
    assert.equal(card._events[0].detail.group_popup.heading, "Robot Controls");

    // Subsequent click after hold must be suppressed (no hass-action event dispatched)
    handlerFns[4]();
    assert.equal(card._events.length, 1, "Divider tap_action must be suppressed right after hold_action fires");

    // Normal tap click dispatches hass-action tap
    handlerFns[4]();
    assert.equal(card._events.length, 2);
    assert.equal(card._events[1].type, "hass-action");
    assert.equal(card._events[1].detail.action, "tap");
  });

  it("FloorplanSvgCard v1.1.7, RadiatorControlCard v1.1.6, ApplianceActivityCard v1.0.1, LightControlCard v1.0.8 & DataManager caches", async () => {
    await import("../feature-renderer-card/feature-renderer-card.js");
    await import("../feature-renderer-card/progress-bar-feature.js");
    await import("../light-control-card/light-control-card.js");
    const { TaskDataManager } = await import("../utilities/task/task-data-manager.js");
    const { CalendarDataManager } = await import("../utilities/calendar/calendar-data-manager.js");
    const { CalendarEventModel } = await import("../utilities/calendar/calendar-event-model.js");

    // 1. FloorplanSvgCard v1.1.7: 45s timeline history cache + incremental live append (0 extra SQLite calls on door open)
    const FpCard = registry.get("floorplan-svg-card");
    const fp = new FpCard();
    let apiCalls = 0;
    const sharedCallApi = async () => {
      apiCalls++;
      return [[
        { entity_id: "binary_sensor.main_door", state: "off", last_changed: new Date(Date.now() - 3600000).toISOString() }
      ]];
    };
    fp.hass = {
      callApi: sharedCallApi,
      states: {
        "binary_sensor.main_door": { state: "off", last_changed: new Date(Date.now() - 3600000).toISOString() }
      }
    };
    fp.setConfig({ mode: "safety_hub", floor: "EG" });
    await fp._maybeFetchTimelineHistory();
    assert.equal(apiCalls, 1);

    // Door opens 2s later -> incremental append updates _historySeries WITHOUT re-querying SQLite!
    const liveOpenIso = new Date().toISOString();
    fp.hass = {
      callApi: sharedCallApi,
      states: {
        "binary_sensor.main_door": { state: "on", last_changed: liveOpenIso }
      }
    };
    await fp._maybeFetchTimelineHistory();
    assert.equal(apiCalls, 1, "Door state transition within 45s TTL must append incrementally without re-querying SQLite");
    const doorSeries = fp._historySeries["binary_sensor.main_door"];
    assert.equal(doorSeries[doorSeries.length - 1].state, "on");

    // FloorplanSvgCard kiosk_control: UG title vs EG Tab 20 WiFi title & custom max brightness (e.g. max=100)
    const ugKiosk = new FpCard();
    const kioskCalls = [];
    ugKiosk.hass = {
      callService: (d, s, data) => kioskCalls.push({ d, s, data }),
      states: {
        "number.redmi_9_screen_brightness": { state: "50", attributes: { max: 100 } }
      }
    };
    ugKiosk.setConfig({ mode: "kiosk_control", floor: "UG", kiosk_prefix: "redmi_9" });
    const ugJson = JSON.stringify(ugKiosk.render());
    assert.match(ugJson, /UG Wall Kiosk/);
    assert.doesNotMatch(ugJson, /Tab 20 WiFi/);
    assert.match(ugJson, /50%/);
    ugKiosk._stepKioskBrightness("number.redmi_9_screen_brightness", 10);
    assert.equal(kioskCalls[0].data.value, 60);

    // FloorplanSvgCard drying_limits: fallback tank reset when script.dehumidifier_mark_emptied is absent
    const dlFallback = new FpCard();
    const dlCalls = [];
    dlFallback.hass = {
      callService: (d, s, data) => dlCalls.push({ d, s, data }),
      states: {
        "input_boolean.dehumidifier_tank_full": { state: "on" },
        "input_number.dehumidifier_run_time": { state: "6.0" }
      }
    };
    dlFallback.setConfig({ mode: "drying_limits", floor: "UG" });
    dlFallback._resetDehumidifierTank();
    assert.equal(dlCalls.length, 2);
    assert.deepEqual(dlCalls[0], { d: "input_boolean", s: "turn_off", data: { entity_id: "input_boolean.dehumidifier_tank_full" } });
    assert.deepEqual(dlCalls[1], { d: "input_number", s: "set_value", data: { entity_id: "input_number.dehumidifier_run_time", value: 0 } });

    // 2. RadiatorControlCard v1.1.6: NaN runTime guard, 'locked' child lock, and non-washroom thresholds isolation
    const RadCard = registry.get("radiator-control-card");
    const rad = new RadCard();
    rad.hass = {
      states: {
        "climate.office_rad": { state: "heat", attributes: { temperature: 21, min_temp: 0, max_temp: 28 } },
        "sensor.office_temp": { state: "19.0", attributes: {} },
        "input_select.office_mode": { state: "Dehumidify", attributes: { options: ["None", "Heating", "Dehumidify"] } },
        "input_number.dehumidifier_run_time": { state: "unavailable" },
        "input_number.dehumidifier_cleaning_threshold": { state: "unavailable" },
        "lock.office_child_lock": { state: "locked" },
        "input_number.washroom_temp_alert_low": { state: "25" }
      }
    };
    rad.setConfig({
      climate_entity: "climate.office_rad",
      sensor_entity: "sensor.office_temp",
      select_entity: "input_select.office_mode",
      run_time_entity: "input_number.dehumidifier_run_time",
      cleaning_threshold_entity: "input_number.dehumidifier_cleaning_threshold",
      child_lock_entity: "lock.office_child_lock",
      temperature_thresholds: [{ value: 18, color: "#10b981" }]
    });
    const radJson = JSON.stringify(rad.render());
    assert.doesNotMatch(radJson, /NaN%/, "Progress bar width must never emit NaN%");
    assert.ok(!rad._getWatchedEntities(rad.config).includes("input_number.washroom_temp_alert_low"), "Non-washroom radiator must not watch washroom helpers");

    // 3. ProgressBarFeature color_expression & FeatureRendererCard clearing stale color
    const ProgFeat = registry.get("progress-bar-feature");
    const pf = new ProgFeat();
    pf.hass = { states: { "sensor.load": { state: "85", attributes: {} } } };
    pf.stateObj = pf.hass.states["sensor.load"];
    pf.setConfig({ min: 0, max: 100, color_expression: "Number(state) > 80 ? '#ef4444' : '#10b981'" });
    assert.match(JSON.stringify(pf.render()), /#ef4444/);

    // 4. LightControlCard v1.0.8: entity not found message & 180ms slider throttle
    const LightCard = registry.get("light-control-card");
    const lc = new LightCard();
    const lightCalls = [];
    lc.hass = {
      callService: (d, s, data) => lightCalls.push({ d, s, data }),
      states: { "light.desk": { state: "on", attributes: { brightness: 128, supported_color_modes: ["brightness"] } } }
    };
    lc.setConfig({ entity: "light.missing_bulb" });
    assert.match(JSON.stringify(lc.render()), /Entity not found: light\.missing_bulb/);

    lc.setConfig({ entity: "light.desk" });
    lc._setBrightness({ target: { value: "20" } });
    lc._setBrightness({ target: { value: "50" } });
    lc._setBrightness({ target: { value: "80" } });
    assert.equal(lightCalls.length, 1, "Immediate leading call fires once while rapid intermediate inputs coalesce");
    await new Promise((r) => setTimeout(r, 220));
    assert.equal(lightCalls.length, 2, "Trailing throttled call delivers final slider value");
    assert.equal(lightCalls[1].data.brightness, Math.round(0.8 * 255));
    lc.disconnectedCallback();

    // 5. TaskDataManager & CalendarDataManager 15s deduplication cache + CalendarEventModel null-safe start
    let todoWsCount = 0;
    const mockTodoHass = {
      states: { "todo.test": { state: "1", last_updated: "2026-12-30T09:00:00Z" } },
      callWS: async () => { todoWsCount++; return { items: [{ uid: "1", summary: "Buy milk", status: "needs_action" }] }; }
    };
    const tdm1 = new TaskDataManager(mockTodoHass);
    const tdm2 = new TaskDataManager(mockTodoHass);
    const [tRes1, tRes2] = await Promise.all([tdm1.fetchTasks(["todo.test"]), tdm2.fetchTasks(["todo.test"])]);
    assert.equal(todoWsCount, 1, "Concurrent TaskDataManager fetches must deduplicate into 1 WS call");
    assert.equal(tRes1.length, 1);
    assert.equal(tRes2.length, 1);

    let calApiCount = 0;
    const mockCalHass = {
      states: { "calendar.test": { state: "off", last_updated: "2026-12-30T09:00:00Z" } },
      callApi: async () => { calApiCount++; return [{ summary: "Sync", start: { date: "2026-12-30" }, end: { date: "2026-12-31" } }]; }
    };
    const cdm1 = new CalendarDataManager(mockCalHass);
    const cdm2 = new CalendarDataManager(mockCalHass);
    const rangeStart = new Date(2026, 11, 30, 0, 0, 0);
    const rangeEnd = new Date(2026, 11, 30, 23, 59, 59);
    await Promise.all([cdm1.fetchEvents(["calendar.test"], rangeStart, rangeEnd), cdm2.fetchEvents(["calendar.test"], rangeStart, rangeEnd)]);
    assert.equal(calApiCount, 1, "Concurrent CalendarDataManager fetches must deduplicate into 1 REST call");

    const malformedModel = new CalendarEventModel({}, "calendar.test");
    assert.equal(malformedModel.isAllDay, true);
  });

  it("FloorplanSvgCard v1.1.9 mode: 'kiosk_control' applies optimistic updates for polled brightness and idle off timer", () => {
    const FpCard = registry.get("floorplan-svg-card");
    const card = new FpCard();
    const calls = [];
    card.hass = {
      callService: (d, s, data) => calls.push({ d, s, data }),
      states: {
        "number.tab_20_wifi_screen_brightness": { state: "204", attributes: { min: 0, max: 255 } },
        "number.tab_20_wifi_screen_off_timer": { state: "60", attributes: { min: 0, max: 600 } },
        "sensor.tab_20_wifi_battery": { state: "65" },
        "binary_sensor.tab_20_wifi_plugged_in": { state: "on" }
      }
    };
    card.setConfig({
      mode: "kiosk_control",
      floor: "EG",
      kiosk_prefix: "tab_20_wifi",
      kiosk_device_id: "dev-kiosk-1"
    });

    // Two consecutive brightness steps while HA polled state stays stale at 204 (80%)
    card._stepKioskBrightness("number.tab_20_wifi_screen_brightness", -10);
    assert.equal(calls[0].data.value, 179, "First tap steps 80% -> 70% (179)");
    assert.equal(card._getEffectiveNumber("number.tab_20_wifi_screen_brightness"), 179);
    card._stepKioskBrightness("number.tab_20_wifi_screen_brightness", -10);
    assert.equal(calls[1].data.value, 153, "Second tap steps 70% -> 60% (153) immediately");
    assert.match(JSON.stringify(card.render()), /60%/);

    // Two consecutive idle off timer steps while HA polled state stays stale at 60s
    card._stepHelperNumber("number.tab_20_wifi_screen_off_timer", 60, -15, 0, 600);
    assert.equal(calls[2].data.value, 45);
    card._stepHelperNumber("number.tab_20_wifi_screen_off_timer", 60, -15, 0, 600);
    assert.equal(calls[3].data.value, 30);
    assert.match(JSON.stringify(card.render()), /30s/);

    // Setting Auto renders Auto immediately and live poll update takes over cleanly
    card._setOptimisticNumber("number.tab_20_wifi_screen_brightness", null);
    assert.equal(Number.isNaN(card._getEffectiveNumber("number.tab_20_wifi_screen_brightness")), true);
    assert.match(JSON.stringify(card.render()), /Auto/);

    // Simulate live poll catching up for idle timer
    card.hass = {
      ...card.hass,
      states: {
        ...card.hass.states,
        "number.tab_20_wifi_screen_off_timer": { state: "30", attributes: { min: 0, max: 600 } }
      }
    };
    assert.equal(card._getEffectiveNumber("number.tab_20_wifi_screen_off_timer"), 30);

    // Disconnecting clears all pending optimistic timers cleanly
    assert.ok(card._optimisticTimers.size > 0);
    card.disconnectedCallback();
    assert.equal(card._optimisticTimers.size, 0);
  });
});
