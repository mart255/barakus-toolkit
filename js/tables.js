import { parseDice, parseCheck, rollDice, fmtMod } from "./dice.js";
import { logRolls } from "./state.js";

export function parseRange(lo, hi) {
  return { lo: Number(lo), hi: hi == null || hi === "" ? Number(lo) : Number(hi) };
}

export function validateTable(table) {
  const errors = [];
  const warnings = [];
  if (!table || !table.name) errors.push("Table needs a name.");
  const die = table.die || "d20";
  const p = parseDice(die);
  if (!p) { errors.push("Bad die expression: " + die); return { errors, warnings }; }
  const max = p.count * p.sides;
  const rows = (table.rows || []).slice().sort((a, b) => a.lo - b.lo);
  if (!rows.length) { errors.push("Table has no rows."); return { errors, warnings }; }
  let expect = 1;
  for (const row of rows) {
    if (Number.isNaN(row.lo) || Number.isNaN(row.hi)) { errors.push("Row has non-numeric range: " + JSON.stringify(row)); continue; }
    if (row.lo > row.hi) errors.push("Row range inverted: " + row.lo + "-" + row.hi);
    if (row.lo > max || row.hi > max) warnings.push("Row " + row.lo + "-" + row.hi + " exceeds " + die + " maximum (" + max + ").");
    if (row.lo > expect) errors.push("Gap in ranges: missing " + expect + "-" + (row.lo - 1) + ".");
    else if (row.lo < expect) errors.push("Overlap at " + row.lo + " (previous row already covers through " + (expect - 1) + ").");
    if (row.result == null || row.result === "") errors.push("Row " + row.lo + "-" + row.hi + " has empty result.");
    expect = Math.max(expect, row.hi + 1);
  }
  if (expect <= max) warnings.push("Ranges do not cover through " + max + " (stops at " + (expect - 1) + "). Rolls above that have no result.");
  return { errors, warnings };
}

export function rollOnTable(state, table, rng, opts) {
  opts = opts || {};
  const p = parseDice(table.die || "d20");
  const r = rollDice(rng, table.die || "d20");
  const roll = r.total;
  const rows = (table.rows || []).slice().sort((a, b) => a.lo - b.lo);
  const row = rows.find(rw => roll >= rw.lo && roll <= rw.hi);
  const column = opts.column || null;
  const result = row ? (column && row.byColumn && row.byColumn[column] != null ? row.byColumn[column] : row.result) : null;
  const rolls = [{
    expr: table.die + " on table '" + table.name + "'" + (column ? " (column " + column + ")" : ""),
    rolled: r.rolls.join("+") + (r.mod ? fmtMod(r.mod) : ""),
    total: roll,
    modsDetail: "",
    verdict: result != null ? String(result) : "NO RESULT (roll " + roll + " outside table ranges)",
  }];
  logRolls(state, "tables", opts.heading || ("Roll on " + table.name), rolls);
  let sub = null;
  if (row && row.subtable) sub = row.subtable;
  return { roll, row, result, subtable: sub, rolls };
}

export function runWildernessEncounter(state, rng, opts) {
  const cfg = state.tableConfig.wilderness;
  const region = opts.region;
  const regionTableName = opts.tableName || (region ? "Wilderness — " + region : null);
  const rolls = [];
  const checkExpr = opts.checkExpr || (cfg.checkExpr || "1 on d6");
  const chk = parseCheck(checkExpr) || { die: "d6", max: 1 };
  const checkMax = opts.checkMax || chk.max;
  const checkRoll = rollDice(rng, chk.die);
  rolls.push({
    expr: checkExpr + " encounter check (" + (opts.checkPer || cfg.checkPer || "turn") + " in " + (region || "wilderness") + ")",
    rolled: checkRoll.rolls.join("+") + (checkRoll.mod ? fmtMod(checkRoll.mod) : ""),
    total: checkRoll.total,
    target: "<=" + checkMax,
    modsDetail: "",
    verdict: checkRoll.total <= checkMax ? "ENCOUNTER" : "no encounter",
  });
  let result = null;
  let table = null;
  if (checkRoll.total <= checkMax) {
    table = state.tables[regionTableName];
    if (!table) {
      rolls.push({ expr: "-", rolled: "-", modsDetail: "", verdict: "No table named '" + regionTableName + "' — create it in the Tables module." });
      result = null;
    } else {
      const rr = rollOnTable(state, table, rng, { column: opts.column, heading: "Wilderness encounter — " + (region || "?") + " table" });
      rolls.push(...rr.rolls.map(x => ({ ...x })));
      result = rr.result;
      if (rr.subtable && state.tables[rr.subtable]) {
        const sub = rollOnTable(state, state.tables[rr.subtable], rng, { column: opts.column, heading: "Sub-table '" + rr.subtable + "'" });
        rolls.push(...sub.rolls);
        result = sub.result != null ? sub.result : result;
      }
    }
  }
  logRolls(state, "tables", "Wilderness encounter check — " + (region || "?") + " (" + (opts.checkPer || cfg.checkPer || "turn") + ")", rolls);
  return { encounter: checkRoll.total <= (opts.checkMax || 1), result, rolls };
}

export function runDungeonWandering(state, rng, opts) {
  const cfg = state.tableConfig.dungeon;
  const level = opts.level || 1;
  const interval = opts.intervalTurns || cfg.checkIntervalTurns || 3;
  const turnsSince = opts.turnsSinceCheck != null ? opts.turnsSinceCheck : interval;
  const checkExpr = opts.checkExpr || cfg.checkExpr || "1 on d6";
  const chk = parseCheck(checkExpr) || { die: "d6", max: 1 };
  const checkMax = opts.checkMax || chk.max;
  const rolls = [];
  let result = null;
  if (turnsSince >= interval) {
    const cr = rollDice(rng, chk.die);
    const hit = cr.total <= checkMax;
    rolls.push({
      expr: checkExpr + " wandering monster check (every " + interval + " turns, dungeon level " + level + ")",
      rolled: cr.rolls.join("+") + (cr.mod ? fmtMod(cr.mod) : ""),
      total: cr.total,
      target: "<=" + checkMax,
      modsDetail: "",
      verdict: hit ? "MONSTER" : "none",
    });
    if (hit) {
      const tname = opts.tableName || ("Dungeon level " + level);
      const table = state.tables[tname];
      if (!table) {
        rolls.push({ expr: "-", rolled: "-", modsDetail: "", verdict: "No table named '" + tname + "'." });
      } else {
        const rr = rollOnTable(state, table, rng, { column: opts.column, heading: "Wandering monster — dungeon level " + level });
        rolls.push(...rr.rolls);
        result = rr.result;
      }
    }
  } else {
    rolls.push({ expr: "-", rolled: "-", modsDetail: "", verdict: "No check this turn (" + turnsSince + "/" + interval + " turns since last check)." });
  }
  logRolls(state, "tables", "Dungeon wandering monster check — level " + level, rolls);
  return { checked: turnsSince >= interval, result, rolls };
}

export function runTreasure(state, rng, opts) {
  const type = opts.type || "Treasure";
  const tname = opts.tableName || type;
  const table = state.tables[tname];
  const rolls = [];
  if (!table) {
    rolls.push({ expr: "-", rolled: "-", modsDetail: "", verdict: "No treasure table named '" + tname + "' — enter it in the Tables module." });
    logRolls(state, "tables", "Treasure roll — " + type, rolls);
    return { result: null, rolls };
  }
  const rr = rollOnTable(state, table, rng, { column: opts.column, heading: "Treasure — " + type });
  let result = rr.result;
  if (rr.subtable && state.tables[rr.subtable]) {
    const sub = rollOnTable(state, state.tables[rr.subtable], rng, { heading: "Treasure sub-table '" + rr.subtable + "'" });
    if (sub.result != null) result = sub.result;
  }
  return { result, rolls: rr.rolls };
}

export function runRumor(state, rng, opts) {
  const tname = opts.tableName;
  const table = state.tables[tname];
  if (!table) throw new Error("No rumor table named '" + tname + "'.");
  const unrevealed = (table.rows || []).filter(r => !r.revealed);
  if (!unrevealed.length) {
    const rolls = [{ expr: "-", rolled: "-", modsDetail: "", verdict: "All rumors in '" + tname + "' already revealed." }];
    logRolls(state, "tables", "Rumor — " + tname, rolls);
    return { result: null, exhausted: true, rolls };
  }
  const pick = unrevealed[Math.floor(rng() * unrevealed.length)];
  const p = parseDice(table.die || "d6");
  const r = rollDice(rng, table.die || "d6");
  const rolls = [{
    expr: table.die + " rumor roll ('" + tname + "', " + unrevealed.length + " unrevealed of " + table.rows.length + ")",
    rolled: r.rolls.join("+") + (r.mod ? fmtMod(r.mod) : ""),
    total: r.total,
    modsDetail: "picked unrevealed row " + pick.lo + (pick.hi !== pick.lo ? "-" + pick.hi : ""),
    verdict: String(pick.result),
  }];
  pick.revealed = true;
  logRolls(state, "tables", "Rumor — " + tname, rolls);
  return { result: pick.result, row: pick, exhausted: false, rolls };
}

export function tablesJSON(state) {
  return JSON.stringify(state.tables, null, 2);
}

export function importTablesJSON(state, text) {
  const raw = JSON.parse(text);
  if (!raw || typeof raw !== "object") throw new Error("Tables JSON must be an object of name → table.");
  state.tables = raw;
  return state.tables;
}
