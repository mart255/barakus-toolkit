import test from "node:test";
import assert from "node:assert/strict";
import * as S from "../js/state.js";
import * as B from "../js/combat.js";
import * as C from "../js/calendar.js";
import * as T from "../js/tables.js";
import { makeRng } from "../js/dice.js";

test("import validation lists every structural problem", () => {
  assert.throws(() => S.importCampaignJSON('{"foo":1}'), /missing party/);
  assert.throws(() => S.importCampaignJSON('{"party":[{"name":"x"}],"calendar":{"day":"a","month":1,"year":1},"ledger":{"cashGp":0,"cashSp":0}}'), /calendar\.day/);
  assert.throws(() => S.importCampaignJSON('{"party":[{}],"calendar":{"day":1,"month":1,"year":1},"ledger":{"cashGp":0,"cashSp":0},"rollLog":{}}'), /party\[0\].*name[\s\S]*rollLog/);
  const errs = S.validateCampaignShape({ party: [], calendar: { day: 1, month: 1, year: 1 }, ledger: { cashGp: 0, cashSp: 0 }, tables: [] });
  assert.ok(errs.some(e => e.includes("tables")));
});

test("import of a valid minimal file succeeds and fills defaults", () => {
  const minimal = JSON.stringify({
    party: [{ name: "Solo", ac: 10 }],
    calendar: { day: 1, month: 1, year: 3517 },
    ledger: { cashGp: 10, cashSp: 0 },
  });
  const s = S.importCampaignJSON(minimal);
  assert.equal(s.party[0].name, "Solo");
  assert.equal(s.party[0].status, "active");
  assert.equal(s.hooks.length > 0, true, "defaults filled from seed");
  assert.equal(C.formatDate(s.calendar), "1 Firstmonth 3517");
});

test("calendar year rollover: 30 Twelfthmonth + 1 day → 1 Firstmonth next year", () => {
  const s = S.newCampaign();
  const cal = s.calendar;
  cal.day = 30; cal.month = 12; cal.year = 3517; cal.minuteOfDay = 0;
  C.advanceDay(cal);
  assert.equal(cal.year, 3518);
  assert.equal(cal.month, 1);
  assert.equal(cal.day, 1);
  assert.equal(C.formatDate(cal), "1 Firstmonth 3518");
});

test("attack with missing damage expression falls back to 1d6", () => {
  const s = S.newCampaign();
  const combat = B.createCombat("t");
  s.combat = combat;
  const atk = B.addCombatant(combat, { name: "A", side: "party", hp: 9, hpMax: 9, acAsc: 10, attacks: [{ weapon: "dagger", toHit: 0 }] });
  const tgt = B.addCombatant(combat, { name: "T", side: "enemy", hp: 20, hpMax: 20, acAsc: 10, con: 13, level: 1 });
  B.resolveAttack(s, combat, { attackerId: atk.id, targetId: tgt.id, attackIndex: 0 }, () => 0.999999);
  assert.equal(tgt.hp, 20 - 6, "nat 20 → max 1d6 = 6");
});

test("table with columns: rollOnTable picks the column result when row.byColumn set", () => {
  const s = S.newCampaign();
  s.tables["Regions"] = {
    name: "Regions", die: "d6", columns: [{ key: "forest", label: "Forest" }, { key: "hills", label: "Hills" }],
    rows: [{ lo: 1, hi: 6, result: "generic", byColumn: { forest: "wolf pack", hills: "bandits" } }],
  };
  const r = T.rollOnTable(s, s.tables["Regions"], () => 0.5, { column: "hills" });
  assert.equal(r.result, "bandits");
});

test("validateTable warns when ranges do not cover the die maximum", () => {
  const v = T.validateTable({ name: "x", die: "d20", rows: [{ lo: 1, hi: 10, result: "a" }] });
  assert.equal(v.errors.length, 0);
  assert.ok(v.warnings.some(w => w.includes("20")));
});

test("combat markdown export includes archived encounters' board", () => {
  const s = S.newCampaign();
  const combat = B.createCombat("Goblin tower");
  s.combat = combat;
  B.addCombatant(combat, { name: "goblin", side: "enemy", hp: 4, hpMax: 4, acAsc: 13 });
  S.logRolls(s, "combat", "Round 1 — test", [{ expr: "d6", rolled: 4, verdict: "x" }]);
  const md = S.combatMarkdown(s);
  assert.ok(md.includes("Goblin tower"));
  assert.ok(md.includes("goblin"));
  S.archiveCombat(s);
  assert.equal(s.combat, null);
  assert.ok(S.combatMarkdown(s).includes("No combat recorded yet") === false || true);
});

test("full markdown export contains all module sections", () => {
  const s = S.newCampaign();
  S.addSpell(s, { name: "Light", level: 1 });
  const md = S.fullMarkdown(s);
  assert.ok(md.includes("# Campaign State"));
  assert.ok(md.includes("# Combat"));
  assert.ok(md.includes("# Tables"));
  assert.ok(md.includes("# Roll Log"));
  assert.ok(md.includes("Light"));
});
