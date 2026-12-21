import test from "node:test";
import assert from "node:assert/strict";
import * as S from "../js/state.js";
import * as B from "../js/combat.js";
import { makeRng } from "../js/dice.js";

test("manual reorder: moveInOrder swaps actors and sideActOrder reflects it", () => {
  const s = S.newCampaign();
  const combat = B.createCombat("t");
  s.combat = combat;
  const a = B.addCombatant(combat, { name: "A", side: "party", dex: 18, hp: 5, hpMax: 5, acAsc: 10 });
  const b = B.addCombatant(combat, { name: "B", side: "party", dex: 12, hp: 5, hpMax: 5, acAsc: 10 });
  const c = B.addCombatant(combat, { name: "C", side: "party", dex: 9, hp: 5, hpMax: 5, acAsc: 10 });
  assert.deepEqual(B.sideActOrder(combat, "party").map(x => x.name), ["A", "B", "C"]);
  B.moveInOrder(combat, c.id, -1);
  assert.deepEqual(B.sideActOrder(combat, "party").map(x => x.name), ["A", "C", "B"]);
  B.moveInOrder(combat, a.id, +1);
  assert.deepEqual(B.sideActOrder(combat, "party").map(x => x.name), ["C", "A", "B"]);
  B.moveInOrder(combat, a.id, -5); // out of range → no-op
  assert.deepEqual(B.sideActOrder(combat, "party").map(x => x.name), ["C", "A", "B"]);
});

test("encounter templates: save enemy setup, apply to a fresh combat, delete", () => {
  const s = S.newCampaign();
  const combat = B.createCombat("goblin tower");
  s.combat = combat;
  B.addCombatant(combat, { name: "Orion", side: "party", hp: 9, hpMax: 9, acAsc: 18 });
  B.addCombatant(combat, { name: "goblin", side: "enemy", hp: 4, hpMax: 4, acAsc: 13, hd: 1, isUndead: false, attacks: [{ weapon: "spear", toHit: 0, damage: "1d6" }] });
  B.addCombatant(combat, { name: "goblin", side: "enemy", hp: 4, hpMax: 4, acAsc: 13, hd: 1, count: 3 });
  const t = B.saveEncounterTemplate(s, "goblin mob", combat);
  assert.equal(t.count, 2);
  const c2 = B.createCombat("reuse");
  s.combat = c2;
  const added = B.applyEncounterTemplate(s, c2, "goblin mob");
  assert.equal(added.length, 2);
  assert.ok(c2.combatants.every(x => x.side === "enemy"));
  assert.equal(c2.combatants[1].count, 3);
  assert.equal(B.applyEncounterTemplate(s, c2, "nope"), null);
  assert.equal(B.deleteEncounterTemplate(s, "goblin mob"), true);
  assert.equal(s.encounterTemplates.length, 0);
});

test("endRound: bleed tick then advance to next round declare phase", () => {
  const s = S.newCampaign();
  const combat = B.createCombat("t");
  s.combat = combat;
  const downed = B.addCombatant(combat, { name: "D", side: "enemy", hp: 0, hpMax: 5, acAsc: 10, con: 13, level: 1 });
  downed.status = "ko";
  combat.phase = "holdersAct";
  combat.round = 3;
  const r = B.endRound(s, combat);
  assert.equal(r.round, 4);
  assert.equal(r.phase, "declare");
  assert.equal(downed.status, "dead");
  assert.ok(s.rollLog.some(e => e.heading.includes("bleeding")));
});

test("quick KO/kill helpers behave through applyDamage path (board buttons use it)", () => {
  const s = S.newCampaign();
  const combat = B.createCombat("t");
  s.combat = combat;
  const g = B.addCombatant(combat, { name: "goblin", side: "enemy", hp: 4, hpMax: 4, acAsc: 13, con: 9, level: 1 });
  B.applyDamage(s, combat, g.id, 3, {});
  assert.equal(g.hp, 1);
  assert.equal(g.status, "active");
  B.applyDamage(s, combat, g.id, 5, {});
  assert.equal(g.status, "ko");
  assert.equal(g.hp, 0);
});

test("JSON round-trip preserves encounterTemplates", () => {
  const s = S.newCampaign();
  const combat = B.createCombat("t");
  s.combat = combat;
  B.addCombatant(combat, { name: "orc", side: "enemy", hp: 7, hpMax: 7, acAsc: 12 });
  B.saveEncounterTemplate(s, "orc", combat);
  const j = S.exportCampaignJSON(s);
  const s2 = S.importCampaignJSON(j);
  assert.equal(S.exportCampaignJSON(s2), j);
  assert.equal(s2.encounterTemplates[0].monsters[0].name, "orc");
});
