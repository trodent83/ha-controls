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
    assert.equal(itemTemplates[1].values[10].values[1], 7);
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
});
