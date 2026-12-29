import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";

const registry = new Map();
const docListeners = new Map();
const winListeners = new Map();

function installMockBrowser() {
  class MockLitElement {
    static get properties() { return {}; }
    constructor() {
      this.style = { setProperty: () => {}, removeProperty: () => {} };
      this.classList = { add: () => {}, remove: () => {}, contains: () => false };
      this.isConnected = true;
      this.hasUpdated = true;
      this.clientWidth = 0;
      this.clientHeight = 0;
      this._rect = { top: 56, left: 0, width: 1280, height: 744 };
      this.shadowRoot = null;
    }
    connectedCallback() {}
    disconnectedCallback() {}
    updated() {}
    requestUpdate() {}
    dispatchEvent() { return true; }
    addEventListener() {}
    removeEventListener() {}
    getBoundingClientRect() { return this._rect; }
  }
  MockLitElement.prototype.html = (strings, ...values) => ({ strings, values });
  MockLitElement.prototype.css = (strings, ...values) => strings.join("");

  globalThis.window = {
    LitElement: MockLitElement,
    innerWidth: 1280,
    innerHeight: 800,
    location: { search: "", pathname: "/eg-dashboard/0" },
    customCards: [],
    addEventListener: (ev, fn) => {
      if (!winListeners.has(ev)) winListeners.set(ev, new Set());
      winListeners.get(ev).add(fn);
    },
    removeEventListener: (ev, fn) => winListeners.get(ev)?.delete(fn),
    dispatchEvent: () => true
  };
  globalThis.customElements = {
    get: (tag) => registry.get(tag),
    define: (tag, cls) => registry.set(tag, cls)
  };
  globalThis.document = {
    hidden: false,
    visibilityState: "visible",
    documentElement: { style: { setProperty: () => {}, removeProperty: () => {} } },
    addEventListener: (ev, fn) => {
      if (!docListeners.has(ev)) docListeners.set(ev, new Set());
      docListeners.get(ev).add(fn);
    },
    removeEventListener: (ev, fn) => docListeners.get(ev)?.delete(fn),
    createElement: () => ({ style: {} })
  };
  globalThis.getComputedStyle = () => ({ paddingBottom: "8" });
  globalThis.ResizeObserver = class MockResizeObserver {
    constructor(cb) { this.cb = cb; this.observed = []; this.disconnected = false; }
    observe(el) { this.observed.push(el); this.disconnected = false; }
    disconnect() { this.disconnected = true; }
  };
  globalThis.MutationObserver = class MockMutationObserver {
    constructor(cb) { this.cb = cb; this.observeCalls = []; this.disconnected = false; }
    observe(el, opts) { this.observeCalls.push({ el, opts }); this.disconnected = false; }
    disconnect() { this.disconnected = true; }
  };
  globalThis.CustomEvent = class CustomEvent {
    constructor(type, init = {}) { this.type = type; Object.assign(this, init); }
  };
}

installMockBrowser();
const { FitGridLayout, FitStackCard, evaluateLovelaceVisibility } = await import("../fit-grid-layout/fit-grid-layout.js");

function createMockContainer({ scrollWidth, scrollHeight, childBottom = 0 }) {
  let widthSetCount = 0;
  let transformSetCount = 0;
  let _width = "100%";
  let _height = "100%";
  let _transform = "none";
  let _transformOrigin = "top left";
  const style = {
    transition: "",
    overflow: "",
    get width() { return _width; },
    set width(v) { widthSetCount++; _width = v; },
    get height() { return _height; },
    set height(v) { _height = v; },
    get transform() { return _transform; },
    set transform(v) { transformSetCount++; _transform = v; },
    get transformOrigin() { return _transformOrigin; },
    set transformOrigin(v) { _transformOrigin = v; }
  };
  const wrappers = childBottom > 0
    ? [{ offsetTop: 0, offsetHeight: childBottom, scrollHeight: childBottom, firstElementChild: null }]
    : [];
  return {
    style,
    scrollWidth,
    scrollHeight,
    offsetHeight: scrollHeight,
    querySelectorAll: () => wrappers,
    get counts() { return { widthSetCount, transformSetCount }; }
  };
}

describe("FitGridLayout Zero-Scroll & Lifecycle Regression Suite", () => {
  beforeEach(() => {
    docListeners.clear();
    winListeners.clear();
  });

  it("scales oversized content down strictly within available viewport height/width (zero-scroll)", () => {
    const el = new FitGridLayout();
    el.clientWidth = 1280;
    el.clientHeight = 744;
    const container = createMockContainer({ scrollWidth: 1600, scrollHeight: 1488, childBottom: 1480 });
    el.shadowRoot = { getElementById: (id) => (id === "grid-container" ? container : null) };

    el._calculateScale();

    assert.ok(el._lastScale <= 0.5, `Expected scale <= 0.5 to eliminate scroll, got ${el._lastScale}`);
    assert.match(container.style.transform, /^scale\(/);
    assert.equal(container.style.transformOrigin, "top left");
  });

  it("does not upscale content that already fits cleanly inside viewport", () => {
    const el = new FitGridLayout();
    el.clientWidth = 1280;
    el.clientHeight = 744;
    const container = createMockContainer({ scrollWidth: 900, scrollHeight: 500 });
    el.shadowRoot = { getElementById: (id) => (id === "grid-container" ? container : null) };

    el._calculateScale();

    assert.equal(el._lastScale, 1);
    assert.equal(container.style.transform, "none");
  });

  it("skips reflow and style writes on dimension cache hit when viewport and content are unchanged", () => {
    const el = new FitGridLayout();
    el.clientWidth = 1280;
    el.clientHeight = 744;
    const container = createMockContainer({ scrollWidth: 1600, scrollHeight: 1000 });
    el.shadowRoot = { getElementById: (id) => (id === "grid-container" ? container : null) };

    el._calculateScale();
    const afterFirstWidthWrites = container.counts.widthSetCount;
    const afterFirstTransformWrites = container.counts.transformSetCount;

    // Second call with identical dimensions and _contentDirty = false
    el._calculateScale();

    assert.equal(container.counts.widthSetCount, afterFirstWidthWrites);
    assert.equal(container.counts.transformSetCount, afterFirstTransformWrites);
  });

  it("observes only container childList (no subtree/attribute storms) and cleans up/reconnects cleanly", () => {
    const el = new FitGridLayout();
    const container = createMockContainer({ scrollWidth: 1000, scrollHeight: 600 });
    el.shadowRoot = {
      getElementById: (id) => (id === "grid-container" ? container : null),
      querySelectorAll: () => []
    };

    el.connectedCallback();
    el._observeElements();

    assert.equal(el._mutationObserver.observeCalls.length, 1);
    assert.deepEqual(el._mutationObserver.observeCalls[0].opts, { childList: true });
    assert.equal(docListeners.get("visibilitychange")?.size, 1);
    assert.equal(winListeners.get("resize")?.size, 1);

    el.disconnectedCallback();
    assert.equal(el._resizeObserver.disconnected, true);
    assert.equal(el._mutationObserver.disconnected, true);
    assert.equal(docListeners.get("visibilitychange")?.size, 0);
    assert.equal(winListeners.get("resize")?.size, 0);

    // Reconnect re-attaches listeners & observers cleanly
    el.connectedCallback();
    assert.equal(docListeners.get("visibilitychange")?.size, 1);
    assert.equal(winListeners.get("resize")?.size, 1);
  });

  it("propagates hass directly to child cards and popup without triggering host re-render", () => {
    const el = new FitGridLayout();
    const childA = { hass: null };
    const childB = { hass: null };
    const popupEl = { hass: null };
    el.cards = [childA, childB];
    el._popupEl = popupEl;

    const oldHass = { language: "en", states: {} };
    const newHass = { language: "en", states: { "sensor.test": { state: "1" } } };
    el.hass = newHass;

    const shouldRender = el.shouldUpdate(new Map([["hass", oldHass]]));
    assert.equal(shouldRender, false);
    assert.equal(childA.hass, newHass);
    assert.equal(childB.hass, newHass);
    assert.equal(popupEl.hass, newHass);

    // Language change should still force re-render
    const deHass = { language: "de", states: {} };
    el.hass = deHass;
    assert.equal(el.shouldUpdate(new Map([["hass", newHass]])), true);
  });

  it("uses offsetHeight only for is-scrollable wrappers so tall lists do not shrink-scale the whole view", () => {
    const el = new FitGridLayout();
    el.clientWidth = 1280;
    el.clientHeight = 744;
    const scrollableWrapper = {
      offsetTop: 58,
      offsetHeight: 670,
      scrollHeight: 2400,
      classList: { contains: (cls) => cls === "is-scrollable" },
      firstElementChild: { offsetHeight: 2400, scrollHeight: 2400, shadowRoot: null }
    };
    const container = {
      style: { transition: "", overflow: "", width: "100%", height: "100%", transform: "none", transformOrigin: "top left" },
      scrollWidth: 1280,
      scrollHeight: 736,
      offsetHeight: 736,
      querySelectorAll: () => [scrollableWrapper]
    };
    el.shadowRoot = { getElementById: (id) => (id === "grid-container" ? container : null) };

    el._calculateScale();

    assert.equal(el._lastScale, 1, `Scrollable wrapper must not trigger view shrink-scaling, got ${el._lastScale}`);
    assert.equal(container.style.transform, "none");
  });

  it("applies ss-panel and ss-accent-* classes when view_layout.panel and accent are configured", () => {
    const el = new FitGridLayout();
    el.hass = { states: {} };
    el.config = {
      layout: { "grid-template-columns": "1fr", "grid-template-areas": '"living"' },
      cards: [{ type: "grid", view_layout: { "grid-area": "living", panel: true, accent: "sky" } }]
    };
    el.cards = [{ config: el.config.cards[0] }];
    const rendered = el.render();
    const wrapper = rendered.values[3][0];
    assert.match(JSON.stringify(wrapper), /ss-panel/);
    assert.match(JSON.stringify(wrapper), /ss-accent-sky/);
  });

  it("groups multiple cards sharing the same grid-area into a grid-area-stack flex column with is-grow support", () => {
    const el = new FitGridLayout();
    el.hass = { states: {} };
    el.config = {
      layout: { "grid-template-columns": "1fr 1fr", "grid-template-areas": '"col_left cleaner"' },
      cards: [
        { type: "grid", view_layout: { "grid-area": "col_left", panel: true, accent: "sky" } },
        { type: "grid", view_layout: { "grid-area": "col_left", panel: true, accent: "teal", grow: true } },
        { type: "grid", view_layout: { "grid-area": "cleaner", panel: true, accent: "sky", grow: true } }
      ]
    };
    el.cards = el.config.cards.map(c => ({ config: c }));
    const json = JSON.stringify(el.render());
    assert.match(json, /grid-area-stack/);
    assert.match(json, /is-grow/);
    assert.match(json, /flex: 1 1 0%/);
  });

  it("FitStackCard evaluates Home Assistant visibility conditions (state, state_not, numeric_state, and/or) and dispatches card-resized on toggle", async () => {
    const stack = new FitStackCard();
    let resizeEvents = 0;
    stack.dispatchEvent = (ev) => {
      if (ev.type === "card-resized") resizeEvents++;
      return true;
    };
    globalThis.window.loadCardHelpers = async () => ({
      createCardElement: (c) => ({ id: c.id, config: c })
    });

    await stack.setConfig({
      cards: [
        { id: "map", type: "custom:floorplan-svg-card" },
        {
          id: "progress",
          type: "custom:multi-property-card",
          visibility: [{
            condition: "or",
            conditions: [
              { condition: "state", entity: "binary_sensor.eg_cleaning_robot_eg_robot_cleaning", state: "on" },
              { condition: "state", entity: "sensor.eg_cleaning_robot_state", state: "drying" },
              { condition: "numeric_state", entity: "sensor.eg_cleaning_robot_drying_progress", above: 0 }
            ]
          }]
        },
        {
          id: "active_controls",
          type: "custom:multi-state-card",
          visibility: [{ condition: "state", entity: "binary_sensor.eg_cleaning_robot_eg_robot_cleaning", state: "on" }]
        },
        {
          id: "idle_modes",
          type: "custom:universal-select-card",
          visibility: [{
            condition: "and",
            conditions: [
              { condition: "state", entity: "binary_sensor.eg_cleaning_robot_eg_robot_cleaning", state_not: "on" },
              { condition: "state", entity: "sensor.eg_cleaning_robot_state", state_not: "drying" }
            ]
          }]
        },
        {
          id: "idle_actions",
          type: "custom:multi-state-card",
          visibility: [{ condition: "state", entity: "binary_sensor.eg_cleaning_robot_eg_robot_cleaning", state_not: "on" }]
        },
        {
          id: "skipped",
          type: "custom:multi-property-card",
          visibility: [
            { condition: "state", entity: "input_text.eg_last_skipped_rooms", state_not: "" },
            { condition: "state", entity: "input_text.eg_last_skipped_rooms", state_not: "unknown" },
            { condition: "state", entity: "input_text.eg_last_skipped_rooms", state_not: "unavailable" }
          ]
        }
      ]
    });

    // 1. Docked & no skipped rooms -> ONLY map, idle_modes, idle_actions visible (NO Pause/Abort, NO Skipped Rooms!)
    stack.hass = {
      states: {
        "binary_sensor.eg_cleaning_robot_eg_robot_cleaning": { state: "off" },
        "sensor.eg_cleaning_robot_state": { state: "charging_completed" },
        "sensor.eg_cleaning_robot_drying_progress": { state: "unavailable" },
        "input_text.eg_last_skipped_rooms": { state: "" }
      }
    };
    stack.updated(new Map([["hass", null]]));
    const dockedJson = JSON.stringify(stack.render());
    assert.match(dockedJson, /"id":"map"/);
    assert.match(dockedJson, /"id":"idle_modes"/);
    assert.match(dockedJson, /"id":"idle_actions"/);
    assert.doesNotMatch(dockedJson, /"id":"active_controls"/);
    assert.doesNotMatch(dockedJson, /"id":"progress"/);
    assert.doesNotMatch(dockedJson, /"id":"skipped"/);

    // 2. Cleaning -> ONLY map, progress, active_controls visible, and card-resized fires!
    const prevHass = stack.hass;
    stack.hass = {
      states: {
        "binary_sensor.eg_cleaning_robot_eg_robot_cleaning": { state: "on" },
        "sensor.eg_cleaning_robot_state": { state: "sweeping" },
        "sensor.eg_cleaning_robot_drying_progress": { state: "0" },
        "input_text.eg_last_skipped_rooms": { state: "Office" }
      }
    };
    stack.updated(new Map([["hass", prevHass]]));
    assert.equal(resizeEvents, 1);
    const cleaningJson = JSON.stringify(stack.render());
    assert.match(cleaningJson, /"id":"active_controls"/);
    assert.match(cleaningJson, /"id":"progress"/);
    assert.match(cleaningJson, /"id":"skipped"/);
    assert.doesNotMatch(cleaningJson, /"id":"idle_modes"/);
    assert.doesNotMatch(cleaningJson, /"id":"idle_actions"/);
    assert.equal(evaluateLovelaceVisibility([{ condition: "numeric_state", entity: "x", above: 0 }], { states: { x: { state: "15" } } }), true);
  });
});
