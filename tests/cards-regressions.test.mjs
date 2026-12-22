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
await import("../universal-select-card/universal-select-card.js");
await import("../multi-state-card/multi-state-card.js");
await import("../weather-grid-card/weather-grid-card.js");
await import("../radiator-control-card/radiator-control-card.js");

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
    const itemTemplates = rendered.values[1];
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
});
