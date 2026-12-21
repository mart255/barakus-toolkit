import test from "node:test";
import assert from "node:assert/strict";
import * as S from "../js/state.js";
import * as B from "../js/combat.js";
import * as C from "../js/calendar.js";
import { makeRng, rollStat4d6DropLowest } from "../js/dice.js";

test("4d6 drop lowest: forced high rolls → 18; result logged as a roll call", () => {
  const s = S.newCampaign();
  const attrs = S.rollAttributes(s, "Orion, son of Arnas", () => 0.999999);
  assert.deepEqual(attrs, { str: 18, dex: 18, con: 18, int: 18, wis: 18, cha: 18 });
  const orion = s.party.find(p => p.name.startsWith("Orion"));
  assert.equal(orion.attrs.str, 18);
  const entry = s.rollLog[s.rollLog.length - 1];
  assert.equal(entry.module, "campaign");
  assert.equal(entry.rolls.length, 6);
  assert.ok(entry.rolls[0].expr.includes("4d6"));
  assert.ok(entry.rolls[0].rolled.includes("drop"));
  const r = rollStat4d6DropLowest(makeRng(1));
  assert.ok(r.total >= 3 && r.total <= 18);
  assert.equal(r.rolls.length, 4);
});

test("spell reference: add, memorize on a character, mark cast, unmemorize", () => {
  const s = S.newCampaign();
  S.addSpell(s, { name: "Magic missile", level: 1, range: "100 ft", duration: "instant", description: "1d4+1 darts" });
  assert.equal(s.spellbook["Magic missile"].level, 1);
  const m = S.memorizeSpell(s, "Ignis Magnus", "Magic missile");
  assert.equal(m.level, 1);
  assert.equal(m.cast, false);
  assert.equal(S.memorizeSpell(s, "Ignis Magnus", "Magic missile"), null, "no duplicates");
  S.setSpellCast(s, "Ignis Magnus", "Magic missile", true);
  const ig = s.party.find(p => p.name === "Ignis Magnus");
  assert.equal(ig.spells.memorized[0].cast, true);
  assert.equal(S.unmemorizeSpell(s, "Ignis Magnus", "Magic missile"), true);
  assert.equal(ig.spells.memorized.length, 0);
  S.deleteSpell(s, "Magic missile");
  assert.equal(s.spellbook["Magic missile"], undefined);
});

test("combat history: archive active combat, resume it, delete archived", () => {
  const s = S.newCampaign();
  const c = B.createCombat("Goblin tower");
  s.combat = c;
  B.addCombatant(c, { name: "goblin", side: "enemy", hp: 4, hpMax: 4, acAsc: 13 });
  const archived = S.archiveCombat(s);
  assert.equal(archived.name, "Goblin tower");
  assert.equal(s.combat, null);
  assert.equal(s.combatHistory.length, 1);
  const resumed = S.resumeCombat(s, 0);
  assert.equal(resumed.name, "Goblin tower");
  assert.equal(resumed.done, false);
  assert.equal(s.combat.name, "Goblin tower");
  assert.equal(s.combatHistory.length, 0);
  S.archiveCombat(s);
  assert.equal(S.deleteArchivedCombat(s, 0), true);
  assert.equal(s.combatHistory.length, 0);
});

test("bleed-out ticker on turn counter: advanceTurn moves calendar 10 min and bleeds downed when bleedMode=turn", () => {
  const s = S.newCampaign();
  s.settings.bleedMode = "turn";
  const combat = B.createCombat("fight");
  s.combat = combat;
  const downed = B.addCombatant(combat, { name: "Downed", side: "party", hp: 0, hpMax: 9, acAsc: 10, con: 13, level: 1 });
  downed.status = "ko";
  const before = C.formatDate(s.calendar, true);
  const r = B.advanceTurn(s, combat);
  assert.equal(r.turns, 1);
  assert.equal(combat.turns, 1);
  assert.ok(C.formatDate(s.calendar, true) !== before);
  assert.equal(downed.hp, -1);
  assert.equal(downed.status, "dead", "level 1 → dies at −1 HP on the turn tick");
  assert.ok(r.bleed.events.some(e => e.type === "bleedDeath"));
});

test("bleedMode=round (default): advanceTurn does not bleed", () => {
  const s = S.newCampaign();
  const combat = B.createCombat("fight");
  s.combat = combat;
  const downed = B.addCombatant(combat, { name: "Downed", side: "party", hp: 0, hpMax: 9, acAsc: 10, con: 13, level: 1 });
  downed.status = "ko";
  const r = B.advanceTurn(s, combat);
  assert.equal(r.bleed, null);
  assert.equal(downed.hp, 0);
  assert.equal(downed.status, "ko");
});

test("JSON round-trip preserves spellbook and combat history", () => {
  const s = S.newCampaign();
  S.addSpell(s, { name: "Cure light wounds", level: 1 });
  S.memorizeSpell(s, "Barnabas", "Cure light wounds");
  const c = B.createCombat("x");
  s.combat = c;
  S.archiveCombat(s);
  const j = S.exportCampaignJSON(s);
  const s2 = S.importCampaignJSON(j);
  assert.equal(S.exportCampaignJSON(s2), j);
  assert.ok(s2.spellbook["Cure light wounds"]);
  assert.equal(s2.combatHistory.length, 1);
});
