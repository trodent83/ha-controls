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

  it("modified editors preserve all Studio Slate card & entity keys during _cleanConfig()", () => {
    const runClean = (tagName, rawConfig) => {
      const EditorCls = registry.get(tagName);
      assert.ok(EditorCls, `Missing editor ${tagName}`);
      const ed = new EditorCls();
      let out = null;
      ed.dispatchEvent = (ev) => {
        if (ev.type === "config-changed") out = ev.detail?.config;
        return true;
      };
      ed.setConfig(rawConfig);
      assert.deepEqual(ed._unrecognizedKeys || [], [], `${tagName} flagged Studio Slate keys as unrecognized: ${JSON.stringify(ed._unrecognizedKeys)}`);
      ed._cleanConfig();
      return out;
    };

    // 1. multi-state-card-editor
    const msc = runClean("multi-state-card-editor", {
      type: "custom:multi-state-card",
      flat: true,
      grow: true,
      align_bottom: true,
      tile_min_height: 64,
      columns: 2,
      divider_mode: true,
      horizontal: true,
      entities: [{
        entity: "sensor.main_door_combined_state",
        tile_color: "sky",
        tile_color_expression: "state === 'Open' ? 'danger' : 'ok'",
        state_tile_colors: { locked: "ok", open: "danger" },
        tile_animation_expression: "state === 'Open' ? 'pulse-red' : ''",
        corner_badge_entity: "sensor.main_door_battery",
        corner_badge_suffix: "%",
        corner_badge_color: "ok",
        corner_badge_color_expression: "Number(state) < 20 ? 'danger' : 'ok'",
        status_dot: true,
        status_dot_color: "amber",
        status_dot_color_expression: "state === 'Open' ? 'danger' : 'ok'",
        features: []
      }]
    });
    assert.equal(msc.flat, true);
    assert.equal(msc.grow, true);
    assert.equal(msc.align_bottom, true);
    assert.equal(msc.tile_min_height, 64);
    assert.equal(msc.columns, 2);
    assert.equal(msc.divider_mode, true);
    assert.equal(msc.horizontal, true);
    assert.deepEqual(msc.entities[0].state_tile_colors, { locked: "ok", open: "danger" });
    assert.equal(msc.entities[0].corner_badge_entity, "sensor.main_door_battery");
    assert.equal(msc.entities[0].status_dot, true);
    assert.equal(msc.entities[0].tile_animation_expression, "state === 'Open' ? 'pulse-red' : ''");

    // 2. weather-grid-card-editor
    const wgc = runClean("weather-grid-card-editor", {
      type: "custom:weather-grid-card",
      entity: "weather.forecast_home",
      mode: "hero_rail",
      flat: true,
      show_clock: true,
      floor_label: "EG"
    });
    assert.equal(wgc.mode, "hero_rail");
    assert.equal(wgc.flat, true);
    assert.equal(wgc.show_clock, true);
    assert.equal(wgc.floor_label, "EG");

    // 3. radiator-control-card-editor
    const rcc = runClean("radiator-control-card-editor", {
      type: "custom:radiator-control-card",
      climate_entity: "climate.kesser_oil_radiator",
      compact: true,
      flat: true,
      header_tap_action: { action: "fire-dom-event", group_popup: { heading: "Limits" } },
      sensor_tap_action: { action: "more-info" },
      tank_emptied_action: { action: "perform-action", perform_action: "script.dehumidifier_mark_emptied" }
    });
    assert.equal(rcc.compact, true);
    assert.equal(rcc.flat, true);
    assert.deepEqual(rcc.header_tap_action, { action: "fire-dom-event", group_popup: { heading: "Limits" } });
    assert.deepEqual(rcc.sensor_tap_action, { action: "more-info" });
    assert.deepEqual(rcc.tank_emptied_action, { action: "perform-action", perform_action: "script.dehumidifier_mark_emptied" });

    // 4. navigation-bar-card-editor
    const nbc = runClean("navigation-bar-card-editor", {
      type: "custom:navigation-bar-card",
      floor_badge: "EG",
      floor_links: [{ label: "OG1", navigation_path: "/og1-dashboard/0" }],
      items: [{ content: "Bus", navigation_path: "/eg-dashboard/bus", entity: "input_number.bus_min", alert_tab: true, show_counter: true, counter_suffix: "m" }]
    });
    assert.equal(nbc.floor_badge, "EG");
    assert.deepEqual(nbc.floor_links, [{ label: "OG1", navigation_path: "/og1-dashboard/0" }]);
    assert.equal(nbc.items[0].alert_tab, true);
    assert.equal(nbc.items[0].counter_suffix, "m");

    // 5. universal-select-card-editor
    const usc = runClean("universal-select-card-editor", {
      type: "custom:universal-select-card",
      entity: "input_select.washroom_control",
      compact: true,
      flat: true,
      tiles: true,
      align_bottom: true
    });
    assert.equal(usc.compact, true);
    assert.equal(usc.flat, true);
    assert.equal(usc.tiles, true);
    assert.equal(usc.align_bottom, true);

    // 6. room-status-card-editor
    const rsc = runClean("room-status-card-editor", {
      type: "custom:room-status-card",
      name: "Washroom",
      entity: "sensor.sonoff_snzb_02d_temperature",
      has_background: true,
      divider: true,
      icon_color: "#38bdf8",
      badges: [{
        entity: "sensor.sonoff_snzb_02d_humidity",
        color_expression: "Number(state) > 60 ? '#ef4444' : '#10b981'",
        tap_action: { action: "fire-dom-event", group_popup: { heading: "Humidity" } },
        features: []
      }]
    });
    assert.equal(rsc.entity, "sensor.sonoff_snzb_02d_temperature");
    assert.equal(rsc.has_background, true);
    assert.equal(rsc.divider, true);
    assert.equal(rsc.icon_color, "#38bdf8");
    assert.equal(rsc.badges[0].color_expression, "Number(state) > 60 ? '#ef4444' : '#10b981'");
    assert.deepEqual(rsc.badges[0].tap_action, { action: "fire-dom-event", group_popup: { heading: "Humidity" } });

    // 7. multi-property-card-editor & calendar-list-card-editor & vgn-departure-card-editor
    const mpc = runClean("multi-property-card-editor", {
      type: "custom:multi-property-card",
      flat: true,
      entities: [{ entity: "sun.sun" }]
    });
    assert.equal(mpc.flat, true);

    const clc = runClean("calendar-list-card-editor", {
      type: "custom:calendar-list-card",
      flat: true,
      entities: [{ entity: "calendar.family", name: "Family", role: "family" }]
    });
    assert.equal(clc.flat, true);
    assert.equal(clc.entities[0].role, "family");

    const vgn = runClean("vgn-departure-card-editor", {
      type: "custom:vgn-departure-card",
      mode: "hub",
      flat: true,
      direction_entity: "input_select.eg_transit_direction",
      holiday_entity: "input_boolean.eg_holiday_mode",
      outbound_watches: [{ line: "486", stop_id: "de:09361:1100" }],
      return_watches: [{ line: "486", stop_id: "de:09361:1200" }]
    });
    assert.equal(vgn.mode, "hub");
    assert.equal(vgn.flat, true);
    assert.equal(vgn.direction_entity, "input_select.eg_transit_direction");
    assert.equal(vgn.holiday_entity, "input_boolean.eg_holiday_mode");
    assert.equal(vgn.outbound_watches.length, 1);
    assert.equal(vgn.return_watches.length, 1);
  });

  it("all 19 card directories keep loader, card, and editor VERSION constants synchronized", () => {
    for (const [editorRel] of CARD_EDITOR_TAGS) {
      const folder = editorRel.split("/")[0];
      const loaderPath = path.join(ROOT, folder, `${folder}-loader.js`);
      const cardPath = path.join(ROOT, folder, `${folder}.js`);
      const editorPath = path.join(ROOT, editorRel);

      const extractVer = (filePath) => {
        const src = fs.readFileSync(filePath, "utf8");
        const m = src.match(/const\s+VERSION\s*=\s*(?:new\s+URL\(import\.meta\.url\)\.searchParams\.get\(['"]v['"]\)\s*\|\|\s*)?['"]([^'"]+)['"]/);
        assert.ok(m, `Could not parse VERSION in ${filePath}`);
        return m[1];
      };

      const loaderVer = extractVer(loaderPath);
      const cardVer = extractVer(cardPath);
      const editorVer = extractVer(editorPath);
      assert.equal(cardVer, loaderVer, `${folder}: card VERSION (${cardVer}) !== loader VERSION (${loaderVer})`);
      assert.equal(editorVer, loaderVer, `${folder}: editor VERSION (${editorVer}) !== loader VERSION (${loaderVer})`);
      assert.ok(fs.existsSync(path.join(ROOT, folder, "translations", "en.json")), `${folder} missing translations/en.json`);
    }
  });
});
