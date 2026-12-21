import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const BLACKLIST = [
  ["opportunity", "attack"],
  ["advan", "tage"],
  ["disadvan", "tage"],
  ["death", "sav"],
  ["proficiency", "bonus"],
  ["bonus", "action"],
  ["legendary", "action"],
  ["skill", "check"],
  ["cantrip"],
  ["bounded", "accuracy"],
  ["reaction"],
].map(parts => new RegExp(parts.join("\\s+"), "i"));

function walk(dir, out) {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === ".git" || name === "tests") continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(html|css|js|md)$/.test(name)) out.push(p);
  }
  return out;
}

test("codebase contains zero 5e-mechanics terms (blacklist grep)", () => {
  const files = walk(root, []);
  assert.ok(files.length > 0);
  const offenders = [];
  for (const f of files) {
    const text = readFileSync(f, "utf8");
    for (const re of BLACKLIST) {
      const m = text.match(re);
      if (m) offenders.push(f + ": matched /" + re.source + "/ → '" + m[0] + "'");
    }
  }
  assert.deepEqual(offenders, []);
});
