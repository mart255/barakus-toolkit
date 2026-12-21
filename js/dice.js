export function makeRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const defaultRng = () => Math.random();

export function rollDie(rng, sides) {
  return 1 + Math.floor(rng() * sides);
}

export function parseDice(expr) {
  if (typeof expr !== "string") return null;
  const m = expr.trim().toLowerCase().match(/^(\d*)d(\d+)(?:\s*([+-])\s*(\d+))?$/);
  if (!m) return null;
  const count = m[1] === "" ? 1 : parseInt(m[1], 10);
  const sides = parseInt(m[2], 10);
  const mod = m[3] ? (m[3] === "-" ? -1 : 1) * parseInt(m[4], 10) : 0;
  if (count < 1 || sides < 1) return null;
  return { count, sides, mod };
}

export function rollDice(rng, expr) {
  const p = parseDice(expr);
  if (!p) throw new Error("Bad dice expression: " + expr);
  const rolls = [];
  for (let i = 0; i < p.count; i++) rolls.push(rollDie(rng, p.sides));
  const total = rolls.reduce((a, b) => a + b, 0) + p.mod;
  return { expr, rolls, mod: p.mod, total };
}

export function maxDice(expr) {
  const p = parseDice(expr);
  if (!p) throw new Error("Bad dice expression: " + expr);
  return p.count * p.sides + p.mod;
}

export function describeDice(expr) {
  const p = parseDice(expr);
  if (!p) return String(expr);
  const dicePart = p.count + "d" + p.sides;
  const modPart = p.mod === 0 ? "" : (p.mod > 0 ? "+" + p.mod : "" + p.mod);
  return dicePart + modPart;
}

export function rollStat4d6DropLowest(rng) {
  const rolls = [rollDie(rng, 6), rollDie(rng, 6), rollDie(rng, 6), rollDie(rng, 6)];
  const sorted = rolls.slice().sort((a, b) => a - b);
  const dropped = sorted[0];
  return { rolls, dropped, total: sorted[1] + sorted[2] + sorted[3] };
}

export function parseCheck(expr) {
  if (typeof expr !== "string") return null;
  const m = expr.trim().toLowerCase().match(/^(\d+)\s+on\s+(d\d+)$/);
  if (m) return { die: m[2], max: parseInt(m[1], 10) };
  const p = parseDice(expr);
  if (p) return { die: expr.trim().toLowerCase(), max: 1 };
  return null;
}

export function fmtMod(n) {
  return n > 0 ? "+" + n : String(n);
}
