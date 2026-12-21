import { rollDie, rollDice, maxDice, describeDice, fmtMod } from "./dice.js";
import { attackTargetNumber, instantDeathCheck, parseDice } from "./rules.js";
import { logRolls } from "./state.js";
import { advanceCalendar } from "./calendar.js";

let combatSeq = 1;

function clog(state, combat, heading, rolls) {
  const e = logRolls(state, "combat", heading, rolls);
  if (combat) { e.combatId = combat.id; e.round = combat.round; }
  return e;
}

export function createCombat(name) {
  return {
    id: "combat-" + (combatSeq++),
    name: name || "Encounter",
    round: 1,
    phase: "surprise",
    combatants: [],
    sides: {
      party: { surprised: false, initiative: null },
      enemy: { surprised: false, initiative: null },
    },
    initiativeWinner: null,
    order: [],
    held: [],
    gridNote: "",
    done: false,
    turns: 0,
    log: [],
  };
}

export function advanceTurn(state, combat) {
  const mins = (state.calendar.config && state.calendar.config.turnMinutes) || 10;
  advanceCalendar(state.calendar, mins);
  combat.turns = (combat.turns || 0) + 1;
  let bleed = null;
  if (state.settings && state.settings.bleedMode === "turn") {
    bleed = bleedTick(state, combat);
  }
  return { turns: combat.turns, minutes: mins, bleed };
}

export function addCombatant(combat, def) {
  const cb = {
    id: def.id || ("c" + combat.combatants.length + "-" + Date.now().toString(36)),
    name: def.name,
    side: def.side || "enemy",
    hp: def.hp != null ? def.hp : def.hpMax,
    hpMax: def.hpMax != null ? def.hpMax : def.hp,
    acAsc: def.acAsc != null ? def.acAsc : 10,
    attacks: def.attacks || [],
    hd: def.hd || null,
    move: def.move != null ? def.move : 12,
    saveTarget: def.saveTarget || null,
    dex: def.dex != null ? def.dex : 10,
    con: def.con != null ? def.con : 10,
    level: def.level != null ? def.level : (def.hd || 1),
    isUndead: !!def.isUndead,
    count: def.count || 1,
    status: "active",
    pendingSpell: null,
    turnedThisEncounter: false,
    positionNote: def.positionNote || "",
    stabilized: false,
    actedThisPhase: false,
    notes: def.notes || "",
  };
  combat.combatants.push(cb);
  return cb;
}

export function getCombatant(combat, id) {
  return combat.combatants.find(c => c.id === id) || null;
}

export function combatMoveFt(cb) {
  return (cb.move || 12) * 10;
}

export function phaseOrder() {
  return ["surprise", "declare", "initiative", "winnerActs", "loserActs", "holdersAct"];
}

export function advancePhase(combat) {
  if (combat.phase === "surprise") combat.phase = "declare";
  else if (combat.phase === "declare") combat.phase = "initiative";
  else if (combat.phase === "initiative") combat.phase = "winnerActs";
  else if (combat.phase === "winnerActs") combat.phase = "loserActs";
  else if (combat.phase === "loserActs") combat.phase = "holdersAct";
  else if (combat.phase === "holdersAct") {
    combat.round += 1;
    combat.phase = "declare";
    combat.held = [];
    for (const cb of combat.combatants) cb.actedThisPhase = false;
  }
  return combat.phase;
}

export function rollSurprise(state, combat, rng) {
  const target = (state.settings && state.settings.surpriseTarget) || 2;
  const die = (state.settings && state.settings.surpriseDie) || "d6";
  const sides = parseDice(die).sides;
  const rolls = [];
  for (const side of ["party", "enemy"]) {
    const r = rollDie(rng, sides);
    const surprised = r <= target;
    combat.sides[side].surprised = surprised;
    rolls.push({
      expr: die,
      rolled: r,
      target: target + " or less = surprised",
      modsDetail: side + " surprise check",
      verdict: surprised ? "SURPRISED" : "not surprised",
      side,
    });
  }
  clog(state, combat, "Round " + combat.round + " surprise check (both sides, " + die + ", surprised on " + target + "-)", rolls);
  combat.phase = "declare";
  return rolls;
}

export function declareSpell(combat, combatantId, spellName) {
  const cb = getCombatant(combat, combatantId);
  if (!cb) return null;
  cb.pendingSpell = { name: spellName, round: combat.round };
  return cb.pendingSpell;
}

export function clearPendingSpell(combat, combatantId) {
  const cb = getCombatant(combat, combatantId);
  if (cb) cb.pendingSpell = null;
}

export function rollInitiative(state, combat, rng) {
  const rolls = [];
  let winner = null;
  let guard = 0;
  while (!winner && guard++ < 10) {
    const a = rollDie(rng, 6);
    const b = rollDie(rng, 6);
    rolls.push({ expr: "d6", rolled: a, modsDetail: "party initiative", verdict: "" });
    rolls.push({ expr: "d6", rolled: b, modsDetail: "enemy initiative", verdict: "" });
    combat.sides.party.initiative = a;
    combat.sides.enemy.initiative = b;
    if (a > b) winner = "party";
    else if (b > a) winner = "enemy";
    else rolls.push({ expr: "-", rolled: "tie", modsDetail: "initiative", verdict: "tie — rolling again" });
  }
  combat.initiativeWinner = winner;
  for (const r of rolls) if (r.verdict === "") r.verdict = "";
  clog(state, combat, "Round " + combat.round + " initiative (one d6 per side, high wins)", rolls);
  combat.phase = "winnerActs";
  return { winner, rolls };
}

export function sideActOrder(combat, side) {
  const list = combat.combatants
    .filter(c => c.side === side && c.status === "active")
    .sort((a, b) => (b.dex || 0) - (a.dex || 0));
  if (combat.order && combat.order.length) {
    const manual = combat.order.filter(id => {
      const cb = getCombatant(combat, id);
      return cb && cb.side === side && cb.status === "active";
    });
    const rest = list.filter(c => !manual.includes(c.id));
    return manual.concat(rest.map(c => c.id)).map(id => getCombatant(combat, id));
  }
  return list;
}

export function moveInOrder(combat, id, delta) {
  const cb = getCombatant(combat, id);
  if (!cb) return null;
  const ids = sideActOrder(combat, cb.side).map(c => c.id);
  const i = ids.indexOf(id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= ids.length) return null;
  const tmp = ids[i]; ids[i] = ids[j]; ids[j] = tmp;
  const other = cb.side === "party" ? "enemy" : "party";
  const otherIds = combat.combatants
    .filter(c => c.side === other)
    .sort((a, b) => (b.dex || 0) - (a.dex || 0))
    .map(c => c.id)
    .filter(x => !ids.includes(x));
  combat.order = ids.concat(otherIds);
  return combat.order;
}

export function endRound(state, combat) {
  const bleed = bleedTick(state, combat);
  const phase = advancePhase(combat);
  return { bleed, phase, round: combat.round };
}

export function saveEncounterTemplate(state, name, combat) {
  const enemies = (combat.combatants || [])
    .filter(c => c.side !== "party")
    .map(c => ({
      name: c.name, hd: c.hd, acAsc: c.acAsc, hp: c.hpMax, hpMax: c.hpMax,
      attacks: c.attacks, move: c.move, saveTarget: c.saveTarget,
      isUndead: c.isUndead, count: c.count, dex: c.dex, con: c.con, level: c.level,
    }));
  (state.encounterTemplates = state.encounterTemplates || []).push({ name, monsters: enemies });
  return { name, count: enemies.length };
}

export function applyEncounterTemplate(state, combat, name) {
  const t = (state.encounterTemplates || []).find(x => x.name === name);
  if (!t) return null;
  return t.monsters.map(m => addCombatant(combat, { ...m, side: "enemy" }));
}

export function deleteEncounterTemplate(state, name) {
  const list = state.encounterTemplates || [];
  const i = list.findIndex(x => x.name === name);
  if (i < 0) return false;
  list.splice(i, 1);
  return true;
}

export function markHeld(combat, id) {
  if (!combat.held.includes(id)) combat.held.push(id);
  const cb = getCombatant(combat, id);
  if (cb) cb.actedThisPhase = true;
}

export function resolveAttack(state, combat, opts, rng) {
  const attacker = getCombatant(combat, opts.attackerId);
  const target = getCombatant(combat, opts.targetId);
  const attack = (attacker.attacks || [])[opts.attackIndex || 0] || { weapon: "weapon", toHit: 0, damage: "1d6" };
  const extraMods = opts.extraMods || [];
  const modSum = extraMods.reduce((s, m) => s + (m.value || 0), 0);
  const totalBonus = (attack.toHit || 0) + modSum;
  const targetNum = attackTargetNumber(target.acAsc, totalBonus);
  const modsDetail = "AC " + target.acAsc +
    (attack.toHit ? ", +" + attack.toHit + " weapon/to-hit" : "") +
    extraMods.map(m => ", " + fmtMod(m.value) + " " + m.label).join("");

  const rolls = [];
  const roll = rollDie(rng, 20);
  let verdict;
  let nat20 = roll === 20;
  let nat1 = roll === 1;
  let hit;
  if (nat20) { hit = true; verdict = "HIT (natural 20 — automatic hit, maximum damage)"; }
  else if (nat1) { hit = false; verdict = "MISS (natural 1 — automatic miss)"; }
  else { hit = roll >= targetNum; verdict = hit ? "HIT" : "MISS"; }
  rolls.push({
    expr: "d20 attack roll",
    rolled: roll,
    target: targetNum,
    modsDetail,
    verdict,
  });

  const events = [{ type: "attack", attacker: attacker.name, target: target.name, roll, hit, nat20, nat1 }];

  if (attack.ammo != null && attacker === getCombatant(combat, opts.attackerId)) {
    attack.ammo = Math.max(0, (attack.ammo || 0) - 1);
  }

  if (hit) {
    let dmgExpr = attack.damage || "1d6";
    let damage;
    let rolled;
    if (nat20) {
      damage = maxDice(dmgExpr);
      rolled = "max";
      rolls.push({
        expr: "Damage: " + describeDice(dmgExpr) + (attack.damageNote ? " (" + attack.damageNote + ")" : ""),
        rolled: rolled,
        total: damage,
        modsDetail: "natural 20 → maximum damage",
        verdict: damage + " damage",
      });
    } else {
      const r = rollDice(rng, dmgExpr);
      rolled = r.rolls.join("+") + (r.mod ? fmtMod(r.mod) : "");
      damage = r.total;
      rolls.push({
        expr: "Damage: " + describeDice(dmgExpr) + (attack.damageNote ? " (" + attack.damageNote + ")" : ""),
        rolled: rolled,
        total: damage,
        modsDetail: "",
        verdict: damage + " damage",
      });
    }
    events.push({ type: "damage", amount: damage, target: target.name, nat20 });

    if (opts.subdual) {
      const before = target.hp;
      target.hp = Math.min(target.hp, 0);
      if (target.hp <= 0 && target.status === "active") {
        target.status = "ko";
        events.push({ type: "ko", target: target.name, subdual: true, hpBefore: before });
      }
      rolls.push({ expr: "-", rolled: "-", modsDetail: "subdual blow", verdict: target.name + " knocked unconscious (subdual)" });
    } else {
      const dmgEvents = applyDamage(state, combat, target.id, damage, { source: attacker.name, log: false });
      for (const r of dmgEvents.rolls || []) rolls.push(r);
      events.push(...dmgEvents.events);
    }
  }

  const heading = "Attack: " + attacker.name + ", " + attack.weapon + " vs. " + target.name +
    (opts.subdual ? " (subdual)" : "");
  clog(state, combat, "Round " + combat.round + " — " + heading, rolls);
  combat.log.push({ round: combat.round, heading, rolls });
  return { events, rolls };
}

export function applyDamage(state, combat, targetId, amount, opts) {
  opts = opts || {};
  const target = getCombatant(combat, targetId);
  const rolls = [];
  const events = [];
  if (!target || target.status === "dead") return { events, rolls };
  const hpBefore = target.hp;
  target.hp = hpBefore - amount;
  events.push({ type: "hp", target: target.name, hpBefore, hpAfter: target.hp, amount });

  if (target.pendingSpell && amount > 0) {
    const sp = target.pendingSpell;
    target.pendingSpell = null;
    events.push({ type: "spellLost", target: target.name, spell: sp.name, reason: "took damage before the spell resolved" });
    rolls.push({ expr: "-", rolled: "-", modsDetail: "spell declaration", verdict: target.name + "'s declared spell '" + sp.name + "' is LOST (spell lost?)" });
  }

  if (target.hp > 0) {
    if (opts.log !== false && combat) clog(state, combat, "Round " + combat.round + " — damage to " + target.name + " (" + amount + ")", rolls);
    return { events, rolls };
  }

  const con = (target.attrs && target.attrs.con) || target.con || 0;
  const level = target.level || target.hd || 1;
  const chk = instantDeathCheck({ damage: amount, hpBefore, con, level });
  rolls.push({
    expr: "Death check",
    rolled: "past-0 " + chk.pastZero + " vs Con+level " + chk.threshold,
    modsDetail: "damage " + amount + " − HP " + hpBefore + " = " + chk.pastZero + " past 0; threshold Con " + con + " + level " + level + " = " + chk.threshold,
    verdict: chk.instantDeath
      ? "INSTANT DEATH (" + chk.pastZero + " > " + chk.threshold + ")"
      : "KO'd at 0 HP; bleeds −1 HP/round; dies at " + chk.bleedOutAt + " HP (level " + level + ")",
  });

  if (chk.instantDeath) {
    target.status = "dead";
    events.push({ type: "instantDeath", target: target.name, math: chk });
  } else {
    target.status = "ko";
    target.stabilized = false;
    target.hp = 0;
    events.push({ type: "ko", target: target.name, math: chk, bleedOutAt: chk.bleedOutAt, countdown: level });
  }

  if (opts.log !== false && combat) {
    clog(state, combat, "Round " + combat.round + " — damage to " + target.name + " (" + amount + ")", rolls);
  }
  return { events, rolls };
}

export function bleedTick(state, combat) {
  const rolls = [];
  const events = [];
  for (const cb of combat.combatants) {
    if (cb.status !== "ko" || cb.stabilized) continue;
    cb.hp -= 1;
    const level = cb.level || cb.hd || 1;
    const bleedOutAt = -level;
    rolls.push({
      expr: "Bleed −1 HP/round",
      rolled: cb.hp,
      target: "dies at " + bleedOutAt,
      modsDetail: cb.name,
      verdict: cb.hp <= bleedOutAt ? "DEAD (reached " + bleedOutAt + ")" : "bleeding, " + (cb.hp - bleedOutAt) + " round(s) to death",
    });
    if (cb.hp <= bleedOutAt) {
      cb.status = "dead";
      events.push({ type: "bleedDeath", target: cb.name });
    } else {
      events.push({ type: "bleed", target: cb.name, hp: cb.hp, countdown: cb.hp - bleedOutAt });
    }
  }
  if (rolls.length) clog(state, combat, "Round " + combat.round + " — bleeding", rolls);
  return { events, rolls };
}

export function stabilize(combat, targetId, helperId) {
  const target = getCombatant(combat, targetId);
  const helper = getCombatant(combat, helperId);
  if (!target || target.status !== "ko") return null;
  target.stabilized = true;
  if (helper) {
    helper.actedThisPhase = true;
    if (!combat.held.includes(helper.id)) combat.held.push(helper.id);
  }
  return { target: target.name, helper: helper ? helper.name : null, note: "stabilizing takes one full round" };
}

export function turnUndead(state, combat, clericId, targetId, rng, opts) {
  opts = opts || {};
  const cleric = getCombatant(combat, clericId);
  const target = getCombatant(combat, targetId);
  const rolls = [];
  if (!target || !target.isUndead) {
    return { events: [{ type: "error", message: "Target is not undead." }], rolls };
  }
  if (target.turnedThisEncounter) {
    const msg = target.name + " has already been turned this encounter — blocked (once per combat encounter per enemy). Newly arriving undead can still be turned.";
    rolls.push({ expr: "-", rolled: "-", modsDetail: "turn undead", verdict: msg });
    clog(state, combat, "Round " + combat.round + " — turn undead attempt on " + target.name, rolls);
    return { events: [{ type: "turnBlocked", target: target.name, message: msg }], rolls };
  }
  const die = opts.die || "2d6";
  const r = rollDice(rng, die);
  const targetNum = opts.target != null ? opts.target : null;
  target.turnedThisEncounter = true;
  const success = targetNum == null ? null : r.total <= targetNum;
  rolls.push({
    expr: die + " turn undead",
    rolled: r.rolls.join("+") + (r.mod ? fmtMod(r.mod) : ""),
    total: r.total,
    target: targetNum != null ? targetNum + " or less = turned" : null,
    modsDetail: "vs " + target.name + (cleric ? " (" + cleric.name + ")" : ""),
    verdict: success == null ? "rolled " + r.total + " (no target set — enter per-level targets)" : (success ? "TURNED" : "failed"),
  });
  clog(state, combat, "Round " + combat.round + " — turn undead: " + (cleric ? cleric.name : "cleric") + " vs " + target.name, rolls);
  return { events: [{ type: success ? "turned" : "turnFailed", target: target.name, total: r.total }], rolls };
}

export function moraleCheck(state, combat, combatantId, rng, opts) {
  opts = opts || {};
  const cb = getCombatant(combat, combatantId);
  const die = opts.die || ((state.settings && state.settings.moraleDie) || "2d6");
  const target = opts.target != null ? opts.target : 7;
  const r = rollDice(rng, die);
  const rolls = [{
    expr: die + " morale check",
    rolled: r.rolls.join("+") + (r.mod ? fmtMod(r.mod) : ""),
    total: r.total,
    target,
    modsDetail: cb ? cb.name : "",
    verdict: r.total <= target ? "PASSES (stays)" : "FAILS (flees/breaks)",
  }];
  clog(state, combat, "Round " + (combat ? combat.round : 1) + " — morale check", rolls);
  return { total: r.total, target, passes: r.total <= target, rolls };
}

export function saveRoll(state, combat, combatantId, opts, rng) {
  opts = opts || {};
  const cb = getCombatant(combat, combatantId);
  const base = cb.saveTarget || (opts.base || 15);
  const fighter = opts.fighter || false;
  const vsSpell = !!opts.vsSpell;
  const target = base - (fighter && !vsSpell ? 1 : 0);
  const roll = rollDie(rng, 20);
  const modsDetail = "target " + base + (fighter && !vsSpell ? " −1 fighter bonus = " + target : "") + (opts.mod ? ", " + fmtMod(opts.mod) : "");
  const effTarget = target - (opts.mod || 0);
  const rolls = [{
    expr: "d20 saving throw",
    rolled: roll,
    target: effTarget,
    modsDetail,
    verdict: roll >= effTarget ? "SAVED" : "FAILED",
  }];
  clog(state, combat, "Saving throw: " + (cb ? cb.name : combatantId), rolls);
  return { roll, target: effTarget, saved: roll >= effTarget, rolls };
}
