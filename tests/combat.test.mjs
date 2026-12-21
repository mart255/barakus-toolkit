import test from "node:test";
import assert from "node:assert/strict";
import { makeRng } from "../js/dice.js";
import * as S from "../js/state.js";
import * as B from "../js/combat.js";
import * as R from "../js/rules.js";

const high = () => 0.999999;   // d20 → 20, d6 → 6
const low = () => 0.000001;    // d20 → 1, d6 → 1

function setup() {
  const state = S.newCampaign();
  const combat = B.createCombat("Test fight");
  state.combat = combat;
  const orion = B.addCombatant(combat, {
    name: "Orion", side: "party", hp: 9, hpMax: 9, acAsc: 18, move: 9, dex: 18, con: 13, level: 1,
    attacks: [
      { weapon: "+1 magic bastard sword", toHit: 3, damage: "1d8+4" },
      { weapon: "Longbow", toHit: 3, damage: "1d6+3", ammo: 40 },
    ],
  });
  const goblin = B.addCombatant(combat, {
    name: "goblin", side: "enemy", hp: 30, hpMax: 30, acAsc: 13, move: 6, hd: 1, con: 9, level: 1,
    attacks: [{ weapon: "spear", toHit: 0, damage: "1d6" }],
  });
  return { state, combat, orion, goblin };
}

test("nat 20: automatic hit, maximum damage applied, flagged", () => {
  const { state, combat, orion, goblin } = setup();
  const res = B.resolveAttack(state, combat, { attackerId: orion.id, targetId: goblin.id, attackIndex: 0 }, high);
  const atk = res.events.find(e => e.type === "attack");
  assert.equal(atk.nat20, true);
  assert.equal(atk.hit, true);
  const dmg = res.events.find(e => e.type === "damage");
  assert.equal(dmg.amount, 12); // max of 1d8+4
  assert.equal(goblin.hp, 30 - 12);
  const entry = state.rollLog[state.rollLog.length - 1];
  assert.ok(entry.rolls[0].verdict.includes("natural 20"));
  assert.ok(entry.rolls[0].verdict.includes("maximum damage"));
  assert.equal(entry.combatId, combat.id);
});

test("nat 1: automatic miss, flagged", () => {
  const { state, combat, orion, goblin } = setup();
  const res = B.resolveAttack(state, combat, { attackerId: orion.id, targetId: goblin.id, attackIndex: 0 }, low);
  const atk = res.events.find(e => e.type === "attack");
  assert.equal(atk.nat1, true);
  assert.equal(atk.hit, false);
  assert.equal(goblin.hp, 30);
  assert.ok(res.rolls[0].verdict.includes("automatic miss"));
});

test("to-hit roll call shows target number and modifiers before result", () => {
  const { state, combat, orion, goblin } = setup();
  const res = B.resolveAttack(state, combat, {
    attackerId: orion.id, targetId: goblin.id, attackIndex: 0,
    extraMods: [{ label: "range", value: -1 }],
  }, makeRng(7));
  const r = res.rolls[0];
  assert.equal(r.target, R.attackTargetNumber(13, 3 - 1)); // 13+1-2 = 12
  assert.equal(r.target, 12);
  assert.ok(r.modsDetail.includes("AC 13"));
  assert.ok(r.modsDetail.includes("-1 range"));
});

test("20-damage single blow on Con 13 / level 1 / 2 HP fighter → instant death with math in log", () => {
  const { state, combat, orion } = setup();
  const victim = B.addCombatant(combat, { name: "Fodder", side: "enemy", hp: 2, hpMax: 2, acAsc: 10, con: 13, level: 1 });
  const res = B.applyDamage(state, combat, victim.id, 20, { source: orion.name });
  const ev = res.events.find(e => e.type === "instantDeath");
  assert.ok(ev);
  assert.equal(victim.status, "dead");
  const math = ev.math;
  assert.equal(math.pastZero, 18);
  assert.equal(math.threshold, 14);
  const entry = state.rollLog[state.rollLog.length - 1];
  assert.ok(entry.rolls[0].verdict.includes("INSTANT DEATH"));
  assert.ok(entry.rolls[0].modsDetail.includes("18") && entry.rolls[0].modsDetail.includes("14"));
});

test("non-instant blow → KO at 0 HP, bleed −1/round, death countdown at −level; bleed tick kills", () => {
  const { state, combat } = setup();
  const victim = B.addCombatant(combat, { name: "Fodder2", side: "enemy", hp: 5, hpMax: 5, acAsc: 10, con: 13, level: 1 });
  const res = B.applyDamage(state, combat, victim.id, 19, {});
  const ko = res.events.find(e => e.type === "ko");
  assert.ok(ko, "19 damage on 5 HP: past-0 = 14, not > 14 → KO, not instant death");
  assert.equal(victim.status, "ko");
  assert.equal(victim.hp, 0);
  assert.equal(ko.bleedOutAt, -1);
  assert.equal(ko.countdown, 1); // level 1 → dies at −1 after one bleed round
  const tick = B.bleedTick(state, combat);
  assert.equal(victim.status, "dead");
  assert.equal(victim.hp, -1);
  assert.ok(tick.events.some(e => e.type === "bleedDeath"));
});

test("stabilize consumes the helper's round and stops bleeding", () => {
  const { state, combat, orion } = setup();
  const victim = B.addCombatant(combat, { name: "Downed", side: "party", hp: 0, hpMax: 9, acAsc: 10, con: 13, level: 1 });
  victim.status = "ko";
  const r = B.stabilize(combat, victim.id, orion.id);
  assert.ok(r);
  assert.equal(victim.stabilized, true);
  assert.ok(combat.held.includes(orion.id));
  const before = victim.hp;
  B.bleedTick(state, combat);
  assert.equal(victim.hp, before); // stabilized → no bleed
});

test("damage to a caster with a declared pending spell prompts/logs spell lost", () => {
  const { state, combat } = setup();
  const mu = B.addCombatant(combat, { name: "Ignis", side: "party", hp: 4, hpMax: 4, acAsc: 10, con: 11, level: 1 });
  B.declareSpell(combat, mu.id, "Magic missile");
  assert.ok(mu.pendingSpell);
  const res = B.applyDamage(state, combat, mu.id, 2, {});
  const ev = res.events.find(e => e.type === "spellLost");
  assert.ok(ev);
  assert.equal(ev.spell, "Magic missile");
  assert.equal(mu.pendingSpell, null);
});

test("turn undead: same undead twice in one encounter is blocked; newly arriving undead can be turned", () => {
  const { state, combat, orion } = setup();
  const z1 = B.addCombatant(combat, { name: "zombie", side: "enemy", hp: 6, hpMax: 6, acAsc: 10, isUndead: true, hd: 2 });
  const r1 = B.turnUndead(state, combat, orion.id, z1.id, makeRng(3), { target: 7 });
  assert.ok(z1.turnedThisEncounter);
  const r2 = B.turnUndead(state, combat, orion.id, z1.id, makeRng(3), { target: 7 });
  assert.equal(r2.events[0].type, "turnBlocked");
  assert.ok(r2.events[0].message.includes("once per combat encounter"));
  const z2 = B.addCombatant(combat, { name: "zombie (new)", side: "enemy", hp: 6, hpMax: 6, acAsc: 10, isUndead: true, hd: 2 });
  const r3 = B.turnUndead(state, combat, orion.id, z2.id, makeRng(3), { target: 7 });
  assert.notEqual(r3.events[0].type, "turnBlocked");
  assert.ok(z2.turnedThisEncounter);
});

test("combat sequence phases walk surprise → declare → initiative → winner → loser → holders → next round", () => {
  const { combat } = setup();
  assert.equal(combat.phase, "surprise");
  assert.equal(B.advancePhase(combat), "declare");
  assert.equal(B.advancePhase(combat), "initiative");
  assert.equal(B.advancePhase(combat), "winnerActs");
  assert.equal(B.advancePhase(combat), "loserActs");
  assert.equal(B.advancePhase(combat), "holdersAct");
  assert.equal(B.advancePhase(combat), "declare");
  assert.equal(combat.round, 2);
});

test("surprise and initiative rolls are logged as roll calls with both sides", () => {
  const { state, combat } = setup();
  B.rollSurprise(state, combat, low);
  assert.equal(combat.sides.party.surprised, true);
  assert.equal(combat.sides.enemy.surprised, true);
  assert.equal(combat.phase, "declare");
  const ini = B.rollInitiative(state, combat, makeRng(11));
  assert.ok(["party", "enemy"].includes(ini.winner));
  const combatEntries = state.rollLog.filter(e => e.module === "combat");
  assert.ok(combatEntries.length >= 2);
  assert.ok(combatEntries.every(e => e.rolls.length > 0));
});

test("initiative is one d6 per side; acting order defaults to highest Dex first", () => {
  const { combat, orion, goblin } = setup();
  const slow = B.addCombatant(combat, { name: "slow hench", side: "party", hp: 4, hpMax: 4, acAsc: 10, dex: 5 });
  B.rollInitiative(setup().state, combat, makeRng(5));
  const order = B.sideActOrder(combat, "party").map(c => c.name);
  assert.equal(order[0], "Orion");
  assert.ok(order.indexOf("Orion") < order.indexOf("slow hench"));
});

test("subdual toggle: hit knocks target unconscious instead of damaging", () => {
  const { state, combat, orion, goblin } = setup();
  goblin.hp = 5;
  B.resolveAttack(state, combat, { attackerId: orion.id, targetId: goblin.id, attackIndex: 0, subdual: true }, high);
  assert.equal(goblin.status, "ko");
  assert.equal(goblin.hp, 0);
});

test("ammo decrements on missile attack", () => {
  const { state, combat, orion, goblin } = setup();
  B.resolveAttack(state, combat, { attackerId: orion.id, targetId: goblin.id, attackIndex: 1 }, makeRng(9));
  assert.equal(orion.attacks[1].ammo, 39);
});

test("every combat roll appends to the persistent roll log with in-world date", () => {
  const { state, combat, orion, goblin } = setup();
  const before = state.rollLog.length;
  B.rollSurprise(state, combat, makeRng(2));
  B.rollInitiative(state, combat, makeRng(4));
  B.resolveAttack(state, combat, { attackerId: orion.id, targetId: goblin.id, attackIndex: 0 }, makeRng(6));
  assert.ok(state.rollLog.length > before);
  for (const e of state.rollLog) assert.ok(e.date.includes("Daan 3517"));
});
