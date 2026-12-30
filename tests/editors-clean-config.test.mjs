import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");

const CARD_EDITOR_TAGS = [
  ["appliance-activity-card/appliance-activity-card-editor.js", "appliance-activity-card-editor"],
  ["calendar-grid-card/calendar-grid-card-editor.js", "calendar-grid-card-editor"],
  ["calendar-list-card/calendar-list-card-editor.js", "calendar-list-card-editor"],
  ["feature-renderer-card/feature-renderer-editor-card.js", "feature-renderer-editor-card"],
  ["fit-grid-layout/fit-grid-layout-editor.js", "fit-grid-layout-editor"],
  ["floorplan-svg-card/floorplan-svg-card-editor.js", "floorplan-svg-card-editor"],
  ["light-control-card/light-control-card-editor.js", "light-control-card-editor"],
  ["multi-property-card/multi-property-card-editor.js", "multi-property-card-editor"],
  ["multi-state-card/multi-state-card-editor.js", "multi-state-card-editor"],
  ["navigation-bar-card/navigation-bar-card-editor.js", "navigation-bar-card-editor"],
  ["radiator-control-card/radiator-control-card-editor.js", "radiator-control-card-editor"],
  ["room-status-card/room-status-card-editor.js", "room-status-card-editor"],
  ["task-list-card/task-list-card-editor.js", "task-list-card-editor"],
  ["tasks-hub-card/tasks-hub-card-editor.js", "tasks-hub-card-editor"],
  ["universal-select-card/universal-select-card-editor.js", "universal-select-card-editor"],
  ["vacuum-map-card/vacuum-map-card-editor.js", "vacuum-map-card-editor"],
  ["vacuum-select-card/vacuum-select-card-editor.js", "vacuum-select-card-editor"],
  ["vgn-departure-card/vgn-departure-card-editor.js", "vgn-departure-card-editor"],
  ["weather-grid-card/weather-grid-card-editor.js", "weather-grid-card-editor"]
];

function installMockBrowser() {
  const registry = new Map();
  class MockLitElement {
    static get properties() { return {}; }
    constructor() {
      this.style = { setProperty: () => {}, removeProperty: () => {} };
      this.shadowRoot = null;
    }
    connectedCallback() {}
    disconnectedCallback() {}
    requestUpdate() {}
    dispatchEvent(ev) {
      this._lastEvent = ev;
      return true;
    }
  }
  MockLitElement.prototype.html = (strings, ...values) => ({ strings, values });
  MockLitElement.prototype.css = (strings, ...values) => strings.join("");

  globalThis.window = {
    LitElement: MockLitElement,
    location: { search: "", pathname: "/" },
    customCards: [],
    addEventListener: () => {},
    removeEventListener: () => {}
  };
  globalThis.customElements = {
    get: (tag) => registry.get(tag),
    define: (tag, cls) => registry.set(tag, cls)
  };
  globalThis.document = {
    hidden: false,
    documentElement: { style: { setProperty: () => {} } },
    addEventListener: () => {},
    removeEventListener: () => {},
    createElement: () => ({ style: {} })
  };
  globalThis.CustomEvent = class CustomEvent {
    constructor(type, init = {}) { this.type = type; Object.assign(this, init); }
  };
  return registry;
}

const registry = installMockBrowser();
const { HAControlBase } = await import("../ha-control-base.js");

describe("Card Editors _cleanConfig & Standard HA Keys Preservation", () => {
  it("HAControlBase._preserveStandardKeys retains type, view_layout, grid_options, layout_options, visibility, and card_mod", () => {
    const base = new HAControlBase();
    const raw = {
      type: "custom:room-status-card",
      view_layout: { grid_area: "washroom" },
      grid_options: { columns: "full", rows: 2 },
      layout_options: { grid_columns: 2 },
      visibility: [{ condition: "state", entity: "sun.sun", state: "above_horizon" }],
      card_mod: { style: "ha-card { color: red; }" },
      unknown_foo: "drop-me"
    };
    const cleaned = base._preserveStandardKeys(raw, { type: raw.type, name: "Washroom" });
    assert.deepEqual(cleaned.view_layout, raw.view_layout);
    assert.deepEqual(cleaned.grid_options, raw.grid_options);
    assert.deepEqual(cleaned.layout_options, raw.layout_options);
    assert.deepEqual(cleaned.visibility, raw.visibility);
    assert.deepEqual(cleaned.card_mod, raw.card_mod);
    assert.equal(cleaned.unknown_foo, undefined);
  });

  it("all card editors preserve standard HA wrapper keys through _cleanConfig() and declare translationPath", async () => {
    for (const [relPath, tagName] of CARD_EDITOR_TAGS) {
      const code = fs.readFileSync(path.join(ROOT, relPath), "utf8");
      assert.match(code, /get\s+translationPath\s*\(\)/, `${relPath} must define translationPath getter`);
      assert.match(code, /get\s+translationVersion\s*\(\)/, `${relPath} must define translationVersion getter`);
      assert.match(code, /if\s*\(\s*!customElements\.get\(/, `${relPath} must guard customElements.define`);

      await import(`../${relPath}`);
      const EditorCls = registry.get(tagName);
      assert.ok(EditorCls, `Expected ${tagName} to be registered`);
      const ed = new EditorCls();

      if (typeof ed._cleanConfig === "function") {
        let emittedConfig = null;
        ed.dispatchEvent = (ev) => {
          if (ev.type === "config-changed") emittedConfig = ev.detail?.config;
          return true;
        };
        ed._config = {
          type: `custom:${tagName.replace(/-editor(-card)?$/, "")}`,
          view_layout: { grid_area: "overview" },
          grid_options: { columns: 6 },
          layout_options: { grid_columns: 2 },
          visibility: [{ condition: "state", entity: "sun.sun", state: "above_horizon" }],
          card_mod: { style: "ha-card {}" },
          bogus_unrecognized_key: 123
        };
        ed._cleanConfig();
        assert.ok(emittedConfig, `${relPath} _cleanConfig should emit config-changed`);
        assert.deepEqual(emittedConfig.view_layout, ed._config.view_layout, `${relPath} lost view_layout`);
        assert.deepEqual(emittedConfig.grid_options, ed._config.grid_options, `${relPath} lost grid_options`);
        assert.deepEqual(emittedConfig.visibility, ed._config.visibility, `${relPath} lost visibility`);
        assert.deepEqual(emittedConfig.card_mod, ed._config.card_mod, `${relPath} lost card_mod`);
        assert.equal(emittedConfig.bogus_unrecognized_key, undefined, `${relPath} failed to strip unknown key`);
      }
    }
  });
});
