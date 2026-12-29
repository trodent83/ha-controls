import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { evaluateExpression, clearExpressionCache } from "../utilities/expression-evaluator.js";

describe("Safe CSP ExpressionEvaluator", () => {
  beforeEach(() => {
    clearExpressionCache();
  });

  it("evaluates literals, ternary, arithmetic, logical, and comparison operators", () => {
    assert.equal(evaluateExpression("1 + 2 * 3 === 7"), true);
    assert.equal(evaluateExpression("(10 - 3) % 4"), 3);
    assert.equal(evaluateExpression("state === 'on' ? 'var(--error-color)' : 'var(--success-color)'", { state: "on" }), "var(--error-color)");
    assert.equal(evaluateExpression("state === 'on' ? 'var(--error-color)' : 'var(--success-color)'", { state: "off" }), "var(--success-color)");
    assert.equal(evaluateExpression("!Boolean(0) && (true || false)"), true);
  });

  it("evaluates optional chaining, bracket access, and nullish coalescing", () => {
    const ctx = {
      state: "running",
      attributes: { filter_left: 12 },
      hass: {
        states: {
          "sensor.washer_eta": { state: "14:25", attributes: { unit: "HH:MM" } },
          "sensor.empty": undefined
        }
      }
    };
    assert.equal(evaluateExpression("hass.states['sensor.washer_eta']?.state", ctx), "14:25");
    assert.equal(evaluateExpression("hass.states['sensor.missing']?.state ?? 'fallback'", ctx), "fallback");
    assert.equal(evaluateExpression("Number(attributes.filter_left ?? 100) < 15", ctx), true);
    assert.equal(evaluateExpression("Number(attributes.main_brush_left ?? 100) < 15", ctx), false);
    assert.equal(evaluateExpression("hass?.states?.['sensor.missing']?.attributes?.foo", ctx), undefined);
  });

  it("evaluates whitelisted string and array methods and global helpers", () => {
    const ctx = { state: "Running" };
    assert.equal(evaluateExpression("['paused', 'error'].includes(state.toLowerCase())", ctx), false);
    assert.equal(evaluateExpression("['running', 'paused'].includes(state.toLowerCase())", ctx), true);
    assert.equal(evaluateExpression("'  hello world  '.trim().startsWith('hello')", ctx), true);
    assert.equal(evaluateExpression("'a,b,c'.split(',').slice(1, 3).join('-')", ctx), "b-c");
    assert.equal(evaluateExpression("Math.max(5, parseInt('42', 10), parseFloat('3.5'))", ctx), 42);
    assert.equal(evaluateExpression("String(Number('12') + 8)", ctx), "20");
    assert.equal(evaluateExpression("Number.isFinite(parseFloat('15.24')) ? parseFloat('15.24').toFixed(1) + '°' : '--'", ctx), "15.2°");
    assert.equal(evaluateExpression("Number.isFinite(parseFloat('unavailable'))", ctx), false);
  });

  it("caches compiled AST across repeated evaluations", () => {
    const expr = "state !== 'Locked' && state !== 'Closed'";
    assert.equal(evaluateExpression(expr, { state: "Open" }), true);
    assert.equal(evaluateExpression(expr, { state: "Locked" }), false);
    assert.equal(evaluateExpression(expr, { state: "Closed" }), false);
  });

  it("rejects unsafe identifiers, prototype chains, assignments, and arbitrary calls", () => {
    const forbidden = [
      "window.location",
      "document.cookie",
      "globalThis.process",
      "eval('1+1')",
      "Function('return 1')()",
      "({}.__proto__)",
      "state.constructor.constructor('return 1')()",
      "state.prototype",
      "a = 1",
      "state.toString()",
      "1 + * 2"
    ];
    for (const bad of forbidden) {
      assert.throws(() => evaluateExpression(bad, { state: "on" }), `Expected error for unsafe/invalid expression: ${bad}`);
    }
  });
});
