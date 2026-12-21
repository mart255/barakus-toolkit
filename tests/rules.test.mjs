import test from "node:test";
import assert from "node:assert/strict";
import * as R from "../js/rules.js";
import { makeRng, rollDice, maxDice, parseDice, describeDice } from "../js/dice.js";
import { seedCampaign } from "../js/seed.js";

test("movement brackets are exact at boundaries", () => {
  assert.equal(R.movementForLoad(0), 12);
  assert.equal(R.movementForLoad(75), 12);
  assert.equal(R.movementForLoad(76), 9);
  assert.equal(R.movementForLoad(100), 9);
  assert.equal(R.movementForLoad(101), 6);
  assert.equal(R.movementForLoad(150), 6);
  assert.equal(R.movementForLoad(151), 3);
  assert.equal(R.movementForLoad(300), 3);
  assert.equal(R.movementForLoad(301), 0);
});

test("encumbrance base: 10 gear + 1/ration-day + 1/oil pint + 1/torch", () => {
  assert.equal(R.encumbranceBase({}), 10);
  assert.equal(R.encumbranceBase({ rationsDays: 25, oilPints: 15, torches: 10 }), 60);
});

test("Orion's seeded profiles reproduce 97 lb / move 9 and 157 lb / move 3 from the item list", () => {
  const s = seedCampaign();
  const orion = s.party[0];
  const std = orion.encumbranceProfiles.standard;
  const full = orion.encumbranceProfiles.fullLoad;
  assert.equal(R.profileTotalLb(std), 97);
  assert.equal(R.profileMove(std), 9);
  assert.equal(R.profileTotalLb(full), 157);
  assert.equal(R.profileMove(full), 3);
});

test("AC: ascending 18 displays 1[18]; 13 displays 6[13]; breakdown computes 10+6+1+1=18", () => {
  assert.equal(R.acDisplay(18), "1[18]");
  assert.equal(R.acDisplay(13), "6[13]");
  assert.equal(R.acDisplay(10), "9[10]");
  assert.equal(R.parseAc("6[13]"), 13);
  assert.equal(R.acFromBreakdown({ plate: 6, shield: 1, dex: 1 }), 18);
});

test("attack target number matches the spec example: AC 13 with net +2 → target 12", () => {
  assert.equal(R.attackTargetNumber(13, 2), 12);
  assert.equal(R.attackTargetNumber(13, 3), 11);
  assert.equal(R.attackTargetNumber(10, 0), 11);
});

test("saves: fighter +1 to all saves except vs. spells", () => {
  assert.equal(R.saveTargetNumber(15, { fighter: true, vsSpell: false }), 14);
  assert.equal(R.saveTargetNumber(15, { fighter: true, vsSpell: true }), 15);
  assert.equal(R.saveTargetNumber(15, { fighter: false }), 15);
});

test("cleric Wis 15 house rule: two 1st-level slots; MU (Wis 7) gets one", () => {
  assert.equal(R.clericFirstLevelSlots(1, 15), 2);
  assert.equal(R.clericFirstLevelSlots(1, 14), 1);
  assert.equal(R.clericFirstLevelSlots(1, 7), 1);
});

test("XP bonus: 100 XP at +5% → 105", () => {
  assert.equal(R.xpWithBonus(100, 5), 105);
  assert.equal(R.xpWithBonus(100, 0), 100);
});

test("instant death math: 20-damage blow on Con 13 / level 1 / 2 HP → past-0 18 > 14 → instant death", () => {
  const chk = R.instantDeathCheck({ damage: 20, hpBefore: 2, con: 13, level: 1 });
  assert.equal(chk.pastZero, 18);
  assert.equal(chk.threshold, 14);
  assert.equal(chk.instantDeath, true);
  assert.equal(chk.bleedOutAt, -1);
});

test("KO path: 19-damage blow that does not exceed Con+level past 0 → KO, bleed-out at −level", () => {
  const chk = R.instantDeathCheck({ damage: 19, hpBefore: 5, con: 13, level: 1 });
  assert.equal(chk.pastZero, 14);
  assert.equal(chk.instantDeath, false);
  assert.equal(chk.bleedOutAt, -1);
  const chk2 = R.instantDeathCheck({ damage: 10, hpBefore: 2, con: 13, level: 1 });
  assert.equal(chk2.instantDeath, false);
  assert.equal(chk2.bleedOutAt, -1);
});

test("dice parsing and max damage for natural 20", () => {
  assert.deepEqual(parseDice("1d8+4"), { count: 1, sides: 8, mod: 4 });
  assert.deepEqual(parseDice("2d6"), { count: 2, sides: 6, mod: 0 });
  assert.equal(maxDice("1d8+4"), 12);
  assert.equal(maxDice("1d6+3"), 9);
  assert.equal(describeDice("1d8+4"), "1d8+4");
  const rng = makeRng(42);
  const r = rollDice(rng, "1d8+4");
  assert.ok(r.total >= 5 && r.total <= 12);
});
