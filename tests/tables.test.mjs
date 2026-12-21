import test from "node:test";
import assert from "node:assert/strict";
import * as S from "../js/state.js";
import * as T from "../js/tables.js";
import { makeRng } from "../js/dice.js";

function rumorTable() {
  return {
    name: "Rumors", die: "d6",
    rows: [1, 2, 3, 4, 5, 6].map(n => ({ lo: n, hi: n, result: "Rumor " + n, revealed: false })),
  };
}

test("range validation rejects a table with a gap (missing 3-4)", () => {
  const t = { name: "bad", die: "d6", rows: [{ lo: 1, hi: 2, result: "a" }, { lo: 5, hi: 6, result: "b" }] };
  const v = T.validateTable(t);
  assert.ok(v.errors.some(e => e.includes("3-4")), JSON.stringify(v));
});

test("range validation rejects overlaps", () => {
  const t = { name: "bad2", die: "d6", rows: [{ lo: 1, hi: 3, result: "a" }, { lo: 3, hi: 6, result: "b" }] };
  const v = T.validateTable(t);
  assert.ok(v.errors.some(e => /[Oo]verlap/.test(e)), JSON.stringify(v));
});

test("valid full-coverage table passes with no errors", () => {
  const v = T.validateTable({ name: "ok", die: "d6", rows: [1, 2, 3, 4, 5, 6].map(n => ({ lo: n, hi: n, result: "x" })) });
  assert.equal(v.errors.length, 0);
});

test("d6 rumor table: rolling until all results appear; revealed rumors stop repeating; then exhausted", () => {
  const s = S.newCampaign();
  s.tables["Rumors"] = rumorTable();
  const seen = new Set();
  let guard = 0;
  while (seen.size < 6 && guard++ < 200) {
    const r = T.runRumor(s, makeRng(guard * 31 + 7), { tableName: "Rumors" });
    assert.ok(!r.exhausted);
    assert.ok(!seen.has(r.result), "revealed rumor repeated: " + r.result);
    seen.add(r.result);
  }
  assert.equal(seen.size, 6);
  const last = T.runRumor(s, makeRng(1), { tableName: "Rumors" });
  assert.equal(last.exhausted, true);
  assert.equal(last.result, null);
  // every generator run appended a roll-call entry
  const tableEntries = s.rollLog.filter(e => e.module === "tables");
  assert.ok(tableEntries.length >= 7);
  assert.ok(tableEntries.every(e => e.rolls.length > 0 && e.date.includes("Daan")));
});

test("wilderness encounter: region → check frequency → region table, all logged", () => {
  const s = S.newCampaign();
  s.tables["Wilderness — Penprie Forest"] = {
    name: "Wilderness — Penprie Forest", die: "d6",
    rows: [1, 2, 3, 4, 5, 6].map(n => ({ lo: n, hi: n, result: "monster " + n })),
  };
  const zero = () => 0.000001; // check roll 1 on d6 → encounter; table roll 1
  const r = T.runWildernessEncounter(s, zero, { region: "Penprie Forest", checkExpr: "1 on d6", checkPer: "turn" });
  assert.equal(r.encounter, true);
  assert.equal(r.result, "monster 1");
  const entries = s.rollLog.filter(e => e.module === "tables");
  assert.ok(entries.length >= 2); // check + table roll
});

test("wilderness: failed check (roll above 1) → no encounter, still logged", () => {
  const s = S.newCampaign();
  const r = T.runWildernessEncounter(s, () => 0.5, { region: "Hills", checkExpr: "1 on d6" });
  assert.equal(r.encounter, false);
  assert.equal(r.result, null);
  assert.ok(s.rollLog.some(e => e.module === "tables" && e.rolls.some(x => /encounter check/.test(x.expr))));
});

test("dungeon wandering monster: check only when interval reached", () => {
  const s = S.newCampaign();
  s.tables["Dungeon level 1"] = { name: "Dungeon level 1", die: "d6", rows: [{ lo: 1, hi: 6, result: "rat swarm" }] };
  const early = T.runDungeonWandering(s, makeRng(5), { level: 1, intervalTurns: 3, turnsSinceCheck: 1 });
  assert.equal(early.checked, false);
  const due = T.runDungeonWandering(s, () => 0.000001, { level: 1, intervalTurns: 3, turnsSinceCheck: 3, checkExpr: "1 on d6" });
  assert.equal(due.checked, true);
  assert.equal(due.result, "rat swarm");
});

test("treasure roll uses the Referee-entered table and logs a roll call", () => {
  const s = S.newCampaign();
  s.tables["Treasure A"] = { name: "Treasure A", die: "d6", rows: [{ lo: 1, hi: 6, result: "1000 gp in coins" }] };
  const r = T.runTreasure(s, makeRng(2), { type: "Treasure A" });
  assert.equal(r.result, "1000 gp in coins");
  assert.ok(s.rollLog.some(e => e.heading.includes("Treasure")));
});

test("tables JSON import/export round-trips", () => {
  const s = S.newCampaign();
  s.tables["Rumors"] = rumorTable();
  const json = T.tablesJSON(s);
  const s2 = S.newCampaign();
  T.importTablesJSON(s2, json);
  assert.deepEqual(s2.tables, s.tables);
});
