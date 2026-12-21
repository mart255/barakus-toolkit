import test from "node:test";
import assert from "node:assert/strict";

class El {
  constructor(tag) {
    this.tagName = tag; this.nodeType = 1; this.children = []; this.attrs = {};
    this.listeners = {}; this.value = ""; this.checked = false; this.style = {};
  }
  set className(v) { this._cls = v; }
  get className() { return this._cls || ""; }
  append(...k) { for (const x of k) this.children.push(x); }
  setAttribute(k, v) { this.attrs[k] = v; }
  addEventListener(t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); }
  querySelector() { return new El("div"); }
  set innerHTML(v) { this.children = []; }
  get innerHTML() { return ""; }
  get textContent() { return this.children.map(c => c.textContent !== undefined ? c.textContent : (c.text || "")).join(""); }
  set textContent(v) { this.children = [{ nodeType: 3, text: String(v), textContent: String(v) }]; }
  get files() { return []; }
  click() { for (const f of this.listeners.click || []) f({ target: this }); }
}

const registry = {};
globalThis.document = {
  querySelector(s) { return registry[s] || (registry[s] = new El("div")); },
  createElement(t) { return new El(t); },
  createTextNode(t) { return { nodeType: 1, text: String(t), textContent: String(t) }; },
  addEventListener() {},
};
globalThis.confirm = () => false;
globalThis.alert = () => {};

function walk(el, out = []) {
  for (const c of el.children || []) {
    if (c.tagName === "button") out.push(c);
    walk(c, out);
  }
  return out;
}

test("UI smoke: app.js renders every tab and subtab without runtime errors", async () => {
  await import("../js/app.js");
  const main = registry["#main"];
  assert.ok(main.children.length > 0, "initial render produced content");
  const tabLabels = ["Campaign", "Combat", "Tables", "Roll Log", "Data"];
  const subLabels = ["Party", "Encumbrance", "Ledger", "Calendar", "Hooks"];
  for (const label of tabLabels) {
    const btn = walk(registry["#tabs"]).find(b => b.textContent === label);
    assert.ok(btn, "tab button exists: " + label);
    btn.click();
    assert.ok(registry["#main"].children.length > 0, "tab rendered: " + label);
    if (label === "Campaign") {
      for (const s of subLabels) {
        const sb = walk(registry["#main"]).find(b => b.textContent === s);
        assert.ok(sb, "subtab exists: " + s);
        sb.click();
        assert.ok(registry["#main"].children.length > 0, "subtab rendered: " + s);
      }
    }
  }
});
