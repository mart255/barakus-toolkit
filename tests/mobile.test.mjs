import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

test("PWA manifest is valid JSON with required fields and existing icons", () => {
  const m = JSON.parse(readFileSync(join(root, "manifest.webmanifest"), "utf8"));
  assert.equal(m.display, "standalone");
  assert.ok(m.start_url.includes("index.html"));
  assert.ok(m.icons.length >= 2);
  for (const icon of m.icons) assert.ok(existsSync(join(root, icon.src)), "icon exists: " + icon.src);
});

test("service worker caches every app asset", () => {
  const sw = readFileSync(join(root, "sw.js"), "utf8");
  for (const f of ["index.html", "style.css", "manifest.webmanifest", "js/app.js", "js/combat.js", "js/tables.js", "js/state.js", "js/seed.js", "js/rules.js", "js/dice.js", "js/calendar.js"]) {
    assert.ok(sw.includes(f), "sw.js precaches " + f);
  }
});

test("index.html links manifest, icons, viewport, and app registers the service worker over http(s)", () => {
  const html = readFileSync(join(root, "index.html"), "utf8");
  assert.ok(html.includes('name="viewport"'));
  assert.ok(html.includes("manifest.webmanifest"));
  assert.ok(html.includes("icon"));
  const app = readFileSync(join(root, "js", "app.js"), "utf8");
  assert.ok(app.includes('serviceWorker.register("sw.js")'));
});

test("no CDN/external URLs anywhere in app assets (fully offline)", () => {
  for (const f of ["index.html", "style.css", "manifest.webmanifest", "sw.js"]) {
    const text = readFileSync(join(root, f), "utf8");
    assert.ok(!/https?:\/\//.test(text.replace(/https:\/\/github\.com\/apps/g, "")), f + " has no external URLs");
  }
  const app = readFileSync(join(root, "js", "app.js"), "utf8");
  assert.ok(!/src\s*=\s*"https?:/.test(app) && !/href\s*=\s*"https?:/.test(app));
});
