/**
 * Zero-dependency safe JavaScript expression parser and evaluator.
 * Replaces unsafe eval() across custom Lovelace cards while remaining strict CSP-compatible.
 */

const AST_CACHE = new Map();
const MAX_CACHE_SIZE = 256;

const FORBIDDEN_IDENTIFIERS = new Set([
  "window",
  "document",
  "globalThis",
  "self",
  "Function",
  "eval",
  "Reflect",
  "Proxy",
  "process",
  "require",
  "module",
  "exports",
  "import"
]);

const FORBIDDEN_PROPERTIES = new Set([
  "__proto__",
  "constructor",
  "prototype"
]);

const SAFE_NUMBER = Object.freeze(Object.assign(
  (v) => Number(v),
  {
    isFinite: Number.isFinite,
    isNaN: Number.isNaN,
    parseFloat: Number.parseFloat,
    parseInt: Number.parseInt
  }
));

const ALLOWED_GLOBAL_FUNCTIONS = {
  Boolean: (v) => Boolean(v),
  Number: SAFE_NUMBER,
  String: (v) => String(v),
  parseInt: (v, radix = 10) => Number.parseInt(v, radix),
  parseFloat: (v) => Number.parseFloat(v),
  isNaN: (v) => Number.isNaN(Number(v)),
  isFinite: (v) => Number.isFinite(Number(v))
};

const SAFE_MATH = Object.freeze({
  round: Math.round,
  floor: Math.floor,
  ceil: Math.ceil,
  abs: Math.abs,
  min: Math.min,
  max: Math.max
});

const ALLOWED_ARRAY_METHODS = new Set(["includes", "indexOf", "join", "slice"]);
const ALLOWED_NUMBER_METHODS = new Set(["toFixed"]);
const ALLOWED_STRING_METHODS = new Set([
  "includes",
  "indexOf",
  "startsWith",
  "endsWith",
  "toLowerCase",
  "toUpperCase",
  "trim",
  "slice",
  "split"
]);

function tokenize(input) {
  const tokens = [];
  let i = 0;
  const len = input.length;

  while (i < len) {
    const ch = input[i];

    // Whitespace
    if (ch === " " || ch === "\t" || ch === "\n" || ch === "\r") {
      i++;
      continue;
    }

    // String literals '...' or "..."
    if (ch === "'" || ch === '"') {
      const quote = ch;
      i++;
      let value = "";
      let closed = false;
      while (i < len) {
        const c = input[i];
        if (c === "\\") {
          i++;
          if (i >= len) throw new SyntaxError("Unterminated escape in string literal");
          const esc = input[i];
          if (esc === "n") value += "\n";
          else if (esc === "r") value += "\r";
          else if (esc === "t") value += "\t";
          else value += esc;
          i++;
        } else if (c === quote) {
          closed = true;
          i++;
          break;
        } else {
          value += c;
          i++;
        }
      }
      if (!closed) throw new SyntaxError("Unterminated string literal");
      tokens.push({ type: "string", value });
      continue;
    }

    // Numbers
    if ((ch >= "0" && ch <= "9") || (ch === "." && i + 1 < len && input[i + 1] >= "0" && input[i + 1] <= "9")) {
      const start = i;
      let hasDot = ch === ".";
      i++;
      while (i < len) {
        const c = input[i];
        if (c >= "0" && c <= "9") {
          i++;
        } else if (c === "." && !hasDot) {
          hasDot = true;
          i++;
        } else {
          break;
        }
      }
      const num = Number(input.slice(start, i));
      if (Number.isNaN(num)) throw new SyntaxError(`Invalid number literal: ${input.slice(start, i)}`);
      tokens.push({ type: "number", value: num });
      continue;
    }

    // Multi-character operators
    const three = input.slice(i, i + 3);
    if (three === "===" || three === "!==") {
      tokens.push({ type: "op", value: three });
      i += 3;
      continue;
    }

    const two = input.slice(i, i + 2);
    if (
      two === "?." ||
      two === "??" ||
      two === "&&" ||
      two === "||" ||
      two === "==" ||
      two === "!=" ||
      two === "<=" ||
      two === ">="
    ) {
      if (two === "?.") {
        tokens.push({ type: "optchain", value: "?." });
      } else {
        tokens.push({ type: "op", value: two });
      }
      i += 2;
      continue;
    }

    // Reject assignment '=' (after checking == and ===) and unsupported constructs
    if (ch === "=") {
      throw new SyntaxError("Assignment operators are not allowed in expressions");
    }

    // Single-character punctuation & operators
    if ("()[].,?:!+-*/%<>".includes(ch)) {
      const type = ".,:?[]()".includes(ch) ? "punct" : "op";
      tokens.push({ type, value: ch });
      i++;
      continue;
    }

    // Identifiers & keywords
    if ((ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z") || ch === "_" || ch === "$") {
      const start = i;
      i++;
      while (i < len) {
        const c = input[i];
        if (
          (c >= "a" && c <= "z") ||
          (c >= "A" && c <= "Z") ||
          (c >= "0" && c <= "9") ||
          c === "_" ||
          c === "$"
        ) {
          i++;
        } else {
          break;
        }
      }
      const ident = input.slice(start, i);
      if (FORBIDDEN_IDENTIFIERS.has(ident) || FORBIDDEN_PROPERTIES.has(ident)) {
        throw new Error(`Forbidden identifier in expression: ${ident}`);
      }
      if (ident === "true") tokens.push({ type: "boolean", value: true });
      else if (ident === "false") tokens.push({ type: "boolean", value: false });
      else if (ident === "null") tokens.push({ type: "null", value: null });
      else if (ident === "undefined") tokens.push({ type: "undefined", value: undefined });
      else tokens.push({ type: "ident", value: ident });
      continue;
    }

    throw new SyntaxError(`Unexpected character '${ch}' at position ${i}`);
  }

  tokens.push({ type: "eof", value: null });
  return tokens;
}

class Parser {
  constructor(tokens) {
    this.tokens = tokens;
    this.pos = 0;
  }

  peek(offset = 0) {
    return this.tokens[this.pos + offset] || this.tokens[this.tokens.length - 1];
  }

  consume(expectedValue) {
    const tok = this.peek();
    if (expectedValue !== undefined && tok.value !== expectedValue) {
      throw new SyntaxError(`Expected '${expectedValue}', got '${tok.value}'`);
    }
    this.pos++;
    return tok;
  }

  parse() {
    const node = this.parseTernary();
    if (this.peek().type !== "eof") {
      throw new SyntaxError(`Unexpected token '${this.peek().value}'`);
    }
    return node;
  }

  parseTernary() {
    const test = this.parseNullishOr();
    if (this.peek().type === "punct" && this.peek().value === "?") {
      this.consume("?");
      const consequent = this.parseTernary();
      this.consume(":");
      const alternate = this.parseTernary();
      return { type: "Conditional", test, consequent, alternate };
    }
    return test;
  }

  parseNullishOr() {
    let left = this.parseLogicalAnd();
    while (this.peek().type === "op" && (this.peek().value === "||" || this.peek().value === "??")) {
      const op = this.consume().value;
      const right = this.parseLogicalAnd();
      left = { type: "Logical", op, left, right };
    }
    return left;
  }

  parseLogicalAnd() {
    let left = this.parseEquality();
    while (this.peek().type === "op" && this.peek().value === "&&") {
      const op = this.consume().value;
      const right = this.parseEquality();
      left = { type: "Logical", op, left, right };
    }
    return left;
  }

  parseEquality() {
    let left = this.parseRelational();
    while (
      this.peek().type === "op" &&
      (this.peek().value === "===" ||
        this.peek().value === "!==" ||
        this.peek().value === "==" ||
        this.peek().value === "!=")
    ) {
      const op = this.consume().value;
      const right = this.parseRelational();
      left = { type: "Binary", op, left, right };
    }
    return left;
  }

  parseRelational() {
    let left = this.parseAdditive();
    while (
      this.peek().type === "op" &&
      (this.peek().value === "<" ||
        this.peek().value === "<=" ||
        this.peek().value === ">" ||
        this.peek().value === ">=")
    ) {
      const op = this.consume().value;
      const right = this.parseAdditive();
      left = { type: "Binary", op, left, right };
    }
    return left;
  }

  parseAdditive() {
    let left = this.parseMultiplicative();
    while (this.peek().type === "op" && (this.peek().value === "+" || this.peek().value === "-")) {
      const op = this.consume().value;
      const right = this.parseMultiplicative();
      left = { type: "Binary", op, left, right };
    }
    return left;
  }

  parseMultiplicative() {
    let left = this.parseUnary();
    while (
      this.peek().type === "op" &&
      (this.peek().value === "*" || this.peek().value === "/" || this.peek().value === "%")
    ) {
      const op = this.consume().value;
      const right = this.parseUnary();
      left = { type: "Binary", op, left, right };
    }
    return left;
  }

  parseUnary() {
    if (this.peek().type === "op" && (this.peek().value === "!" || this.peek().value === "-" || this.peek().value === "+")) {
      const op = this.consume().value;
      const argument = this.parseUnary();
      return { type: "Unary", op, argument };
    }
    return this.parsePostfix();
  }

  parsePostfix() {
    let node = this.parsePrimary();

    while (true) {
      const tok = this.peek();
      if (tok.type === "optchain") {
        this.consume();
        const next = this.peek();
        if (next.type === "punct" && next.value === "[") {
          this.consume("[");
          const property = this.parseTernary();
          this.consume("]");
          node = { type: "Member", object: node, property, computed: true, optional: true };
        } else if (next.type === "punct" && next.value === "(") {
          this.consume("(");
          const args = this.parseArgList();
          node = { type: "Call", callee: node, args, optional: true };
        } else if (next.type === "ident") {
          const propName = this.consume().value;
          node = { type: "Member", object: node, property: propName, computed: false, optional: true };
        } else {
          throw new SyntaxError(`Invalid optional chaining token '${next.value}'`);
        }
      } else if (tok.type === "punct" && tok.value === ".") {
        this.consume(".");
        const propTok = this.peek();
        if (propTok.type !== "ident" && propTok.type !== "boolean" && propTok.type !== "null" && propTok.type !== "undefined") {
          throw new SyntaxError(`Expected property name after '.', got '${propTok.value}'`);
        }
        const propName = String(this.consume().value);
        if (FORBIDDEN_PROPERTIES.has(propName)) {
          throw new Error(`Forbidden property access: ${propName}`);
        }
        node = { type: "Member", object: node, property: propName, computed: false, optional: false };
      } else if (tok.type === "punct" && tok.value === "[") {
        this.consume("[");
        const property = this.parseTernary();
        this.consume("]");
        node = { type: "Member", object: node, property, computed: true, optional: false };
      } else if (tok.type === "punct" && tok.value === "(") {
        this.consume("(");
        const args = this.parseArgList();
        node = { type: "Call", callee: node, args, optional: false };
      } else {
        break;
      }
    }

    return node;
  }

  parseArgList() {
    const args = [];
    if (!(this.peek().type === "punct" && this.peek().value === ")")) {
      while (true) {
        args.push(this.parseTernary());
        if (this.peek().type === "punct" && this.peek().value === ",") {
          this.consume(",");
        } else {
          break;
        }
      }
    }
    this.consume(")");
    return args;
  }

  parsePrimary() {
    const tok = this.peek();
    if (tok.type === "string" || tok.type === "number" || tok.type === "boolean" || tok.type === "null" || tok.type === "undefined") {
      this.consume();
      return { type: "Literal", value: tok.value };
    }
    if (tok.type === "ident") {
      this.consume();
      return { type: "Identifier", name: tok.value };
    }
    if (tok.type === "punct" && tok.value === "(") {
      this.consume("(");
      const expr = this.parseTernary();
      this.consume(")");
      return expr;
    }
    if (tok.type === "punct" && tok.value === "[") {
      this.consume("[");
      const elements = [];
      if (!(this.peek().type === "punct" && this.peek().value === "]")) {
        while (true) {
          elements.push(this.parseTernary());
          if (this.peek().type === "punct" && this.peek().value === ",") {
            this.consume(",");
            if (this.peek().type === "punct" && this.peek().value === "]") break;
          } else {
            break;
          }
        }
      }
      this.consume("]");
      return { type: "ArrayLiteral", elements };
    }
    throw new SyntaxError(`Unexpected token '${tok.value}'`);
  }
}

function compileExpression(expr) {
  const key = String(expr);
  if (AST_CACHE.has(key)) {
    return AST_CACHE.get(key);
  }
  const tokens = tokenize(key);
  const ast = new Parser(tokens).parse();
  if (AST_CACHE.size >= MAX_CACHE_SIZE) {
    const oldestKey = AST_CACHE.keys().next().value;
    AST_CACHE.delete(oldestKey);
  }
  AST_CACHE.set(key, ast);
  return ast;
}

function evalAst(node, ctx) {
  switch (node.type) {
    case "Literal":
      return node.value;

    case "ArrayLiteral":
      return node.elements.map((el) => evalAst(el, ctx));

    case "Identifier": {
      const name = node.name;
      if (FORBIDDEN_IDENTIFIERS.has(name) || FORBIDDEN_PROPERTIES.has(name)) {
        throw new Error(`Forbidden identifier: ${name}`);
      }
      if (Object.prototype.hasOwnProperty.call(ctx, name)) {
        return ctx[name];
      }
      if (Object.prototype.hasOwnProperty.call(ALLOWED_GLOBAL_FUNCTIONS, name)) {
        return ALLOWED_GLOBAL_FUNCTIONS[name];
      }
      if (name === "Math") return SAFE_MATH;
      return undefined;
    }

    case "Unary": {
      const val = evalAst(node.argument, ctx);
      if (node.op === "!") return !val;
      if (node.op === "-") return -val;
      if (node.op === "+") return +val;
      throw new Error(`Unsupported unary operator: ${node.op}`);
    }

    case "Logical": {
      const left = evalAst(node.left, ctx);
      if (node.op === "&&") return left ? evalAst(node.right, ctx) : left;
      if (node.op === "||") return left ? left : evalAst(node.right, ctx);
      if (node.op === "??") return left !== null && left !== undefined ? left : evalAst(node.right, ctx);
      throw new Error(`Unsupported logical operator: ${node.op}`);
    }

    case "Conditional":
      return evalAst(node.test, ctx) ? evalAst(node.consequent, ctx) : evalAst(node.alternate, ctx);

    case "Binary": {
      const left = evalAst(node.left, ctx);
      const right = evalAst(node.right, ctx);
      switch (node.op) {
        case "===": return left === right;
        case "!==": return left !== right;
        case "==": return left == right; // eslint-disable-line eqeqeq
        case "!=": return left != right; // eslint-disable-line eqeqeq
        case "<": return left < right;
        case "<=": return left <= right;
        case ">": return left > right;
        case ">=": return left >= right;
        case "+": return left + right;
        case "-": return left - right;
        case "*": return left * right;
        case "/": return left / right;
        case "%": return left % right;
        default:
          throw new Error(`Unsupported binary operator: ${node.op}`);
      }
    }

    case "Member": {
      const obj = evalAst(node.object, ctx);
      if (obj === null || obj === undefined) {
        if (node.optional) return undefined;
        // Return undefined safely for missing entity paths unless strictly invalid prop
        return undefined;
      }
      const prop = node.computed ? String(evalAst(node.property, ctx)) : node.property;
      if (FORBIDDEN_PROPERTIES.has(prop)) {
        throw new Error(`Forbidden property access: ${prop}`);
      }
      if (!Object.prototype.hasOwnProperty.call(obj, prop) && typeof obj[prop] === "function") {
        // Allow only explicit safe prototype methods & Math/Number helpers
        if (obj === SAFE_MATH || obj === SAFE_NUMBER) return obj[prop];
        if (Array.isArray(obj) && ALLOWED_ARRAY_METHODS.has(prop)) return obj[prop];
        if (typeof obj === "number" && ALLOWED_NUMBER_METHODS.has(prop)) return obj[prop];
        if (typeof obj === "string" && ALLOWED_STRING_METHODS.has(prop)) return obj[prop];
        throw new Error(`Method access '${prop}' is not whitelisted`);
      }
      return obj[prop];
    }

    case "Call": {
      const args = node.args.map((arg) => evalAst(arg, ctx));
      if (node.callee.type === "Identifier") {
        const fn = ALLOWED_GLOBAL_FUNCTIONS[node.callee.name];
        if (!fn) {
          throw new Error(`Function call '${node.callee.name}' is not allowed`);
        }
        return fn(...args);
      }
      if (node.callee.type === "Member") {
        const target = evalAst(node.callee.object, ctx);
        if (target === null || target === undefined) {
          if (node.optional) return undefined;
          return undefined;
        }
        const methodName = node.callee.computed
          ? String(evalAst(node.callee.property, ctx))
          : node.callee.property;
        if (FORBIDDEN_PROPERTIES.has(methodName)) {
          throw new Error(`Forbidden method call: ${methodName}`);
        }
        if (target === SAFE_MATH && Object.prototype.hasOwnProperty.call(SAFE_MATH, methodName)) {
          return SAFE_MATH[methodName](...args);
        }
        if (target === SAFE_NUMBER && Object.prototype.hasOwnProperty.call(SAFE_NUMBER, methodName)) {
          return SAFE_NUMBER[methodName](...args);
        }
        if (Array.isArray(target) && ALLOWED_ARRAY_METHODS.has(methodName)) {
          return Array.prototype[methodName].apply(target, args);
        }
        if (typeof target === "number" && ALLOWED_NUMBER_METHODS.has(methodName)) {
          return Number.prototype[methodName].apply(target, args);
        }
        if (typeof target === "string" && ALLOWED_STRING_METHODS.has(methodName)) {
          return String.prototype[methodName].apply(target, args);
        }
        throw new Error(`Method call '${methodName}' is not whitelisted`);
      }
      throw new Error("Arbitrary function calls are not allowed");
    }

    default:
      throw new Error(`Unknown AST node type: ${node.type}`);
  }
}

/**
 * Evaluates a safe JavaScript expression string against a closed context.
 *
 * @param {string} expr - Expression string (e.g. "state === 'on' ? 'pulse' : 'none'")
 * @param {Object} [context={}] - Allowed variables ({ hass, entity, state, attributes })
 * @returns {*} Evaluated value
 */
export function evaluateExpression(expr, context = {}) {
  if (typeof expr !== "string" || !expr.trim()) return undefined;
  const ast = compileExpression(expr);
  return evalAst(ast, context);
}

export function clearExpressionCache() {
  AST_CACHE.clear();
}
