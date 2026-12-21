import { parseDice, maxDice } from "./dice.js";

export const UNARMORED_AC_ASC = 10;

export function acDesc(asc) {
  return 19 - asc;
}

export function acDisplay(asc) {
  return acDesc(asc) + "[" + asc + "]";
}

export function parseAc(value) {
  if (typeof value === "number") return value;
  if (typeof value === "string") {
    const m = value.match(/(\d+)\s*\[\s*(\d+)\s*\]/);
    if (m) return parseInt(m[2], 10);
    const n = parseInt(value, 10);
    if (!Number.isNaN(n)) return n;
  }
  return null;
}

export function acFromBreakdown(bd) {
  bd = bd || {};
  return UNARMORED_AC_ASC + (bd.plate || bd.armor || 0) + (bd.shield || 0) + (bd.dex || 0);
}

export function movementForLoad(lb) {
  if (lb <= 75) return 12;
  if (lb <= 100) return 9;
  if (lb <= 150) return 6;
  if (lb <= 300) return 3;
  return 0;
}

export const BASE_GEAR_LB = 10;
export const LB_PER_RATION_DAY = 1;
export const LB_PER_OIL_PINT = 1;
export const LB_PER_TORCH = 1;

export function encumbranceBase(p) {
  p = p || {};
  return BASE_GEAR_LB +
    (p.rationsDays || 0) * LB_PER_RATION_DAY +
    (p.oilPints || 0) * LB_PER_OIL_PINT +
    (p.torches || 0) * LB_PER_TORCH;
}

export function itemsTotalLb(items) {
  return (items || []).reduce((sum, it) => sum + (Number(it.lb) || 0) * (Number(it.qty) || 1), 0);
}

export function profileTotalLb(profile) {
  if (!profile) return 0;
  if (typeof profile.totalLb === "number" && !profile.items) return profile.totalLb;
  return encumbranceBase(profile) + itemsTotalLb(profile.items);
}

export function profileMove(profile) {
  return movementForLoad(profileTotalLb(profile));
}

export function saveTargetNumber(baseTarget, opts) {
  opts = opts || {};
  if (opts.fighter && !opts.vsSpell) return baseTarget - 1;
  return baseTarget;
}

export function attackTargetNumber(acAsc, totalToHitBonus) {
  return acAsc + 1 - (totalToHitBonus || 0);
}

export function clericFirstLevelSlots(baseSlots, wis) {
  return (baseSlots || 0) + (wis >= 15 ? 1 : 0);
}

export function xpWithBonus(baseXp, bonusPercent) {
  return Math.round(baseXp * (100 + (bonusPercent || 0)) / 100);
}

export function instantDeathCheck(opts) {
  const damage = opts.damage;
  const hpBefore = Math.max(opts.hpBefore || 0, 0);
  const con = opts.con || 0;
  const level = opts.level || 1;
  const threshold = con + level;
  const pastZero = damage - hpBefore;
  const hpAfter = hpBefore - damage;
  return {
    damage,
    hpBefore,
    pastZero,
    threshold,
    hpAfter,
    instantDeath: pastZero > threshold,
    bleedOutAt: -level,
  };
}

export function damageExpressionTotal(expr, rolls) {
  const p = parseDice(expr);
  if (!p) return null;
  const total = rolls.reduce((a, b) => a + b, 0) + p.mod;
  return total;
}

export { parseDice, maxDice };
