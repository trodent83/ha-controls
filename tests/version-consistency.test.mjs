import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

function walkJsFiles(dir, result = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === ".git" || entry.name === "node_modules" || entry.name === "tests") {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkJsFiles(full, result);
    } else if (entry.isFile() && entry.name.endsWith(".js")) {
      result.push(full);
    }
  }
  return result;
}

/**
 * Strips line and block comments while preserving string literals and template literals
 * so JSDoc annotations like `@returns {import('lit-html').TemplateResult}` are ignored.
 */
function stripComments(source) {
  let out = "";
  let i = 0;
  const len = source.length;
  while (i < len) {
    const ch = source[i];
    const next = source[i + 1];
    // Single-line comment
    if (ch === "/" && next === "/") {
      i += 2;
      while (i < len && source[i] !== "\n") i++;
      continue;
    }
    // Block comment
    if (ch === "/" && next === "*") {
      i += 2;
      while (i < len && !(source[i] === "*" && source[i + 1] === "/")) {
        if (source[i] === "\n") out += "\n";
        i++;
      }
      i += 2;
      continue;
    }
    // String or template literal
    if (ch === "'" || ch === '"' || ch === "`") {
      const quote = ch;
      out += ch;
      i++;
      while (i < len) {
        const c = source[i];
        out += c;
        if (c === "\\" && i + 1 < len) {
          out += source[i + 1];
          i += 2;
          continue;
        }
        i++;
        if (c === quote) break;
      }
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

function extractImports(code) {
  const specs = [];
  // Static imports: import ... from "..."; or import "...";
  const staticRe = /\bimport\s+(?:[\s\S]*?\s+from\s+)?(['"])([^'"]+)\1/g;
  let m;
  while ((m = staticRe.exec(code)) !== null) {
    specs.push(m[2]);
  }
  // Dynamic imports: import("..."), import('...'), import(`...`)
  const dynamicRe = /\bimport\s*\(\s*(['"`])([^'"`]+)\1\s*\)/g;
  while ((m = dynamicRe.exec(code)) !== null) {
    specs.push(m[2]);
  }
  return specs;
}

const SHARED_MODULE_PREFIXES = [
  "ha-control-base.js",
  "ha-control-threshold-base.js",
  "ha-control-loader.js",
  "utilities/"
];

const ALL_JS_FILES = walkJsFiles(ROOT);

describe("HA Controls Cache-Busting & Version Consistency", () => {
  it("keeps every card loader VERSION aligned with all fallback VERSION constants in its folder", () => {
    const loaders = ALL_JS_FILES.filter(
      (f) => f.endsWith("-loader.js") && path.basename(f) !== "ha-control-loader.js"
    );
    assert.ok(loaders.length >= 19, `Expected at least 19 card loaders, found ${loaders.length}`);

    const mismatches = [];
    for (const loaderFile of loaders) {
      const loaderText = fs.readFileSync(loaderFile, "utf8");
      const vMatch = loaderText.match(/const\s+VERSION\s*=\s*['"]([^'"]+)['"]/);
      assert.ok(vMatch, `Missing const VERSION in ${path.relative(ROOT, loaderFile)}`);
      const expectedVersion = vMatch[1];
      const folder = path.dirname(loaderFile);

      const folderFiles = ALL_JS_FILES.filter((f) => path.dirname(f) === folder && f !== loaderFile);
      for (const file of folderFiles) {
        const text = fs.readFileSync(file, "utf8");
        const fallbackRe = /searchParams\.get\(['"]v['"]\)\s*\|\|\s*['"]([^'"]+)['"]/g;
        let fm;
        while ((fm = fallbackRe.exec(text)) !== null) {
          if (fm[1] !== expectedVersion) {
            mismatches.push(
              `${path.relative(ROOT, file)}: fallback=${fm[1]} != loader=${expectedVersion}`
            );
          }
        }
      }
    }

    assert.deepEqual(mismatches, [], `Loader/fallback version mismatches:\n${mismatches.join("\n")}`);
  });

  it("requires every static and dynamic local .js import to carry a ?v= query parameter", () => {
    const unversioned = [];
    for (const file of ALL_JS_FILES) {
      const code = stripComments(fs.readFileSync(file, "utf8"));
      for (const spec of extractImports(code)) {
        const baseSpec = spec.split("?")[0];
        if (!baseSpec.startsWith(".") || !baseSpec.endsWith(".js")) continue;
        if (!spec.includes("?v=")) {
          unversioned.push(`${path.relative(ROOT, file)} -> ${spec}`);
        }
      }
    }
    assert.deepEqual(unversioned, [], `Unversioned local .js imports found:\n${unversioned.join("\n")}`);
  });

  it("enforces a single consistent ?v= version for every shared module across the entire repo", () => {
    const versionsByModule = new Map();
    for (const file of ALL_JS_FILES) {
      const code = stripComments(fs.readFileSync(file, "utf8"));
      const fileDir = path.dirname(file);
      for (const spec of extractImports(code)) {
        const qIdx = spec.indexOf("?v=");
        if (qIdx === -1) continue;
        const relTarget = spec.slice(0, qIdx);
        const version = spec.slice(qIdx + 3);
        if (!relTarget.startsWith(".") || !relTarget.endsWith(".js")) continue;
        if (version.includes("${")) continue;

        const resolved = path.relative(ROOT, path.resolve(fileDir, relTarget)).replace(/\\/g, "/");
        if (!SHARED_MODULE_PREFIXES.some((p) => resolved === p || resolved.startsWith(p))) continue;

        if (!versionsByModule.has(resolved)) versionsByModule.set(resolved, new Map());
        const verMap = versionsByModule.get(resolved);
        if (!verMap.has(version)) verMap.set(version, []);
        verMap.get(version).push(path.relative(ROOT, file).replace(/\\/g, "/"));
      }
    }

    assert.ok(versionsByModule.size >= 8, `Expected >= 8 shared modules tracked, got ${versionsByModule.size}`);
    const skewed = [];
    for (const [mod, verMap] of versionsByModule.entries()) {
      if (verMap.size > 1) {
        const summary = Array.from(verMap.entries())
          .map(([v, files]) => `v=${v} (${files.length} files)`)
          .join(", ");
        skewed.push(`${mod}: ${summary}`);
      }
    }
    assert.deepEqual(skewed, [], `Shared module version skew detected:\n${skewed.join("\n")}`);
  });

  it("matches ha-control-base.js header Module version comment to all imports", () => {
    const baseText = fs.readFileSync(path.join(ROOT, "ha-control-base.js"), "utf8");
    const hdrMatch = baseText.match(/\/\/\s*Module version:\s*([0-9.]+)/);
    assert.ok(hdrMatch, "ha-control-base.js must declare '// Module version: X.Y.Z'");
    const headerVersion = hdrMatch[1];

    const mismatched = [];
    for (const file of ALL_JS_FILES) {
      const code = stripComments(fs.readFileSync(file, "utf8"));
      const fileDir = path.dirname(file);
      for (const spec of extractImports(code)) {
        const qIdx = spec.indexOf("?v=");
        if (qIdx === -1) continue;
        const relTarget = spec.slice(0, qIdx);
        const version = spec.slice(qIdx + 3);
        if (!relTarget.startsWith(".")) continue;
        const resolved = path.relative(ROOT, path.resolve(fileDir, relTarget)).replace(/\\/g, "/");
        if (resolved === "ha-control-base.js" && version !== headerVersion) {
          mismatched.push(`${path.relative(ROOT, file)} imports ?v=${version} (header=${headerVersion})`);
        }
      }
    }
    assert.deepEqual(
      mismatched,
      [],
      `ha-control-base.js import mismatch against header ${headerVersion}:\n${mismatched.join("\n")}`
    );
  });

  it("ensures every card folder with a loader contains a valid JSON translations/en.json", () => {
    const loaders = ALL_JS_FILES.filter(
      (f) => f.endsWith("-loader.js") && path.basename(f) !== "ha-control-loader.js"
    );
    const errors = [];
    for (const loaderFile of loaders) {
      const folder = path.dirname(loaderFile);
      const enPath = path.join(folder, "translations", "en.json");
      if (!fs.existsSync(enPath)) {
        errors.push(`Missing ${path.relative(ROOT, enPath)}`);
        continue;
      }
      try {
        const parsed = JSON.parse(fs.readFileSync(enPath, "utf8"));
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          errors.push(`Invalid JSON object in ${path.relative(ROOT, enPath)}`);
        }
      } catch (err) {
        errors.push(`Malformed JSON in ${path.relative(ROOT, enPath)}: ${err.message}`);
      }
    }
    assert.deepEqual(errors, [], `Translation file errors:\n${errors.join("\n")}`);
  });
});
