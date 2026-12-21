import { seedCampaign } from "./seed.js";
import { formatDate, formatElapsed } from "./calendar.js";
import { parseAc, acDisplay, profileTotalLb, profileMove, movementForLoad, xpWithBonus } from "./rules.js";
import { rollStat4d6DropLowest } from "./dice.js";

let logId = 1;

export function newCampaign() {
  return seedCampaign();
}

export function normalizeCampaign(raw) {
  const base = seedCampaign();
  const c = Object.assign({}, base, raw);
  c.party = (raw.party || base.party).map(normalizeCharacter);
  c.calendar = Object.assign({}, base.calendar, raw.calendar || {});
  c.calendar.config = Object.assign({}, base.calendar.config, (raw.calendar || {}).config || {});
  c.calendar.start = Object.assign({}, base.calendar.start, (raw.calendar || {}).start || {});
  c.ledger = Object.assign({}, base.ledger, raw.ledger || {});
  c.hooks = raw.hooks || base.hooks;
  c.tables = raw.tables || {};
  c.tableConfig = Object.assign({}, base.tableConfig, raw.tableConfig || {});
  c.rollLog = raw.rollLog || [];
  c.combat = raw.combat || null;
  c.combatHistory = raw.combatHistory || [];
  c.encounterTemplates = raw.encounterTemplates || [];
  c.spellbook = raw.spellbook || {};
  c.settings = Object.assign({}, base.settings, raw.settings || {});
  c.xpTable = raw.xpTable || [];
  return c;
}

export function normalizeCharacter(p) {
  const c = Object.assign({}, p);
  if (c.acRaw != null && typeof c.ac !== "number") c.ac = parseAc(c.acRaw);
  if (typeof c.ac !== "number" && c.acRaw != null) c.ac = parseAc(c.acRaw);
  if (typeof c.ac !== "number") c.ac = 10;
  if (!c.status) c.status = "active";
  return c;
}

export function exportCampaignJSON(state) {
  return JSON.stringify(state, null, 2);
}

export function validateCampaignShape(raw) {
  const errs = [];
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return ["root must be a JSON object"];
  if (!Array.isArray(raw.party)) errs.push("missing party[] (array of characters)");
  else raw.party.forEach((p, i) => {
    if (!p || typeof p !== "object" || typeof p.name !== "string" || !p.name) errs.push("party[" + i + "] needs a non-empty name");
  });
  if (!raw.calendar || typeof raw.calendar !== "object" || Array.isArray(raw.calendar)) errs.push("missing calendar object");
  else for (const k of ["day", "month", "year"]) {
    if (typeof raw.calendar[k] !== "number" || !Number.isFinite(raw.calendar[k])) errs.push("calendar." + k + " must be a number");
  }
  if (!raw.ledger || typeof raw.ledger !== "object" || Array.isArray(raw.ledger)) errs.push("missing ledger object");
  else for (const k of ["cashGp", "cashSp"]) {
    if (typeof raw.ledger[k] !== "number" || !Number.isFinite(raw.ledger[k])) errs.push("ledger." + k + " must be a number");
  }
  if (raw.rollLog != null && !Array.isArray(raw.rollLog)) errs.push("rollLog must be an array");
  if (raw.tables != null && (typeof raw.tables !== "object" || Array.isArray(raw.tables))) errs.push("tables must be an object of name → table");
  if (raw.hooks != null && !Array.isArray(raw.hooks)) errs.push("hooks must be an array");
  if (raw.combat != null && typeof raw.combat !== "object") errs.push("combat must be an object or null");
  if (raw.combatHistory != null && !Array.isArray(raw.combatHistory)) errs.push("combatHistory must be an array");
  if (raw.spellbook != null && (typeof raw.spellbook !== "object" || Array.isArray(raw.spellbook))) errs.push("spellbook must be an object");
  return errs;
}

export function importCampaignJSON(text) {
  let raw;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    throw new Error("Not valid JSON: " + e.message);
  }
  const errs = validateCampaignShape(raw);
  if (errs.length) throw new Error("Invalid campaign file:\n - " + errs.join("\n - "));
  return normalizeCampaign(raw);
}

const LS_KEY = "barakus-toolkit-campaign";

export function saveLocal(state) {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(LS_KEY, exportCampaignJSON(state));
      return true;
    }
  } catch (e) { /* storage unavailable */ }
  return false;
}

export function loadLocal() {
  try {
    if (typeof localStorage !== "undefined") {
      const text = localStorage.getItem(LS_KEY);
      if (text) return importCampaignJSON(text);
    }
  } catch (e) { /* ignore */ }
  return null;
}

export function logRolls(state, module, heading, rolls) {
  const entry = {
    id: "r" + (logId++) + "-" + Date.now().toString(36),
    date: formatDate(state.calendar),
    module,
    heading,
    rolls,
  };
  state.rollLog.push(entry);
  return entry;
}

export function postTransaction(state, opts) {
  const l = state.ledger;
  const gp = opts.gp || 0, sp = opts.sp || 0;
  l.cashGp += gp;
  l.cashSp += sp;
  const t = { date: formatDate(state.calendar), gp, sp, category: opts.category || "other", note: opts.note || "" };
  l.transactions.push(t);
  return t;
}

export function awardXp(state, charName, baseXp) {
  const p = state.party.find(x => x.name === charName);
  if (!p) throw new Error("No such character: " + charName);
  const applied = xpWithBonus(baseXp, p.xpBonusPercent || 0);
  p.xp = (p.xp || 0) + applied;
  const a = { date: formatDate(state.calendar), character: charName, base: baseXp, applied };
  (state.ledger.xpAwards = state.ledger.xpAwards || []).push(a);
  return a;
}

export function redeemLetterOfCredit(state, index) {
  const l = state.ledger;
  const list = l.lettersOfCredit || [];
  const i = index == null ? 0 : index;
  if (!list.length || !list[i]) return null;
  const x = list.splice(i, 1)[0];
  l.cashGp += x.gp || 0;
  l.transactions.push({ date: formatDate(state.calendar), gp: x.gp || 0, sp: 0, category: "redeemed letter of credit", note: x.note || "" });
  return x;
}

export function rollAttributes(state, charName, rng) {
  const p = state.party.find(x => x.name === charName);
  if (!p) throw new Error("No such character: " + charName);
  const rolls = [];
  const attrs = {};
  for (const k of ["str", "dex", "con", "int", "wis", "cha"]) {
    const r = rollStat4d6DropLowest(rng);
    attrs[k] = r.total;
    rolls.push({
      expr: "4d6 drop lowest (" + k.toUpperCase() + ")",
      rolled: r.rolls.join("+") + ", drop " + r.dropped,
      total: r.total,
      modsDetail: "",
      verdict: k.toUpperCase() + " = " + r.total,
    });
  }
  p.attrs = attrs;
  logRolls(state, "campaign", "Attribute roll, 4d6 drop lowest: " + charName, rolls);
  return attrs;
}

export function addSpell(state, sp) {
  if (!sp || !sp.name) throw new Error("Spell needs a name.");
  state.spellbook[sp.name] = {
    level: sp.level || 1,
    range: sp.range || "",
    duration: sp.duration || "",
    description: sp.description || "",
  };
  return state.spellbook[sp.name];
}

export function deleteSpell(state, name) {
  delete state.spellbook[name];
}

export function memorizeSpell(state, charName, spellName) {
  const p = state.party.find(x => x.name === charName);
  if (!p) throw new Error("No such character: " + charName);
  const ref = state.spellbook[spellName];
  p.spells = p.spells || { slots: {} };
  p.spells.memorized = p.spells.memorized || [];
  if (p.spells.memorized.some(m => m.name === spellName)) return null;
  const entry = { name: spellName, level: ref ? ref.level : 1, cast: false };
  p.spells.memorized.push(entry);
  return entry;
}

export function setSpellCast(state, charName, spellName, cast) {
  const p = state.party.find(x => x.name === charName);
  const m = p && p.spells && p.spells.memorized && p.spells.memorized.find(x => x.name === spellName);
  if (m) m.cast = !!cast;
  return m || null;
}

export function unmemorizeSpell(state, charName, spellName) {
  const p = state.party.find(x => x.name === charName);
  if (!p || !p.spells || !p.spells.memorized) return false;
  const i = p.spells.memorized.findIndex(x => x.name === spellName);
  if (i < 0) return false;
  p.spells.memorized.splice(i, 1);
  return true;
}

export function archiveCombat(state) {
  if (!state.combat) return null;
  state.combat.done = true;
  (state.combatHistory = state.combatHistory || []).push(state.combat);
  const c = state.combat;
  state.combat = null;
  return c;
}

export function resumeCombat(state, historyIndex) {
  const h = state.combatHistory || [];
  if (!h[historyIndex]) return null;
  const c = h.splice(historyIndex, 1)[0];
  c.done = false;
  state.combat = c;
  return c;
}

export function deleteArchivedCombat(state, historyIndex) {
  const h = state.combatHistory || [];
  if (!h[historyIndex]) return false;
  h.splice(historyIndex, 1);
  return true;
}



export function rollLine(state, r) {
  const date = state ? formatDate(state) : r.date || "";
  let s = "- [" + date + " | " + r.module + "] " + r.heading + " — " + r.expr;
  if (r.target != null) s += ", target " + r.target;
  if (r.modsDetail) s += " (" + r.modsDetail + ")";
  s += " — rolled " + (Array.isArray(r.rolled) ? r.rolled.join("+") : r.rolled);
  if (r.modApplied) s += (r.modApplied > 0 ? "+" : "") + r.modApplied;
  if (r.total != null) s += " → " + r.total;
  if (r.verdict) s += " → " + r.verdict;
  return s;
}

export function rollLogMarkdown(state) {
  const lines = ["# Roll Log", ""];
  for (const entry of state.rollLog) {
    lines.push("## " + entry.heading + "  (" + entry.date + ")");
    for (const r of entry.rolls) {
      lines.push(rollLine(null, { ...r, module: entry.module, heading: entry.heading, date: entry.date }));
    }
    lines.push("");
  }
  return lines.join("\n");
}

export function characterMarkdown(state, p) {
  const lines = [];
  lines.push("### " + p.name + " (" + p.status + ")");
  lines.push("- Class: " + (p.class || "?") + ", Level " + (p.level || 1) + ", XP " + (p.xp || 0) + (p.xpBonusPercent ? " (+" + p.xpBonusPercent + "%)" : ""));
  if (p.attrs) lines.push("- Attrs: Str " + p.attrs.str + " Dex " + p.attrs.dex + " Con " + p.attrs.con + " Int " + p.attrs.int + " Wis " + p.attrs.wis + " Cha " + p.attrs.cha);
  lines.push("- HP " + (p.hp != null ? p.hp : "?") + "/" + (p.hpMax != null ? p.hpMax : "?") + ", AC " + acDisplay(p.ac) + (p.acBreakdown ? " (10 +" + p.acBreakdown.plate + " plate +" + p.acBreakdown.shield + " shield +" + p.acBreakdown.dex + " Dex)" : ""));
  if (p.move != null) lines.push("- Move " + p.move);
  if (p.saves) lines.push("- Saves: target " + p.saves.target + (p.saves.notes ? " — " + p.saves.notes : ""));
  if (p.attacks && p.attacks.length) {
    for (const a of p.attacks) {
      lines.push("- Attack: " + a.weapon + ", to-hit +" + a.toHit + ", damage " + (a.damage || "?") + (a.ammo != null ? ", ammo " + a.ammo : "") + (a.note ? " — " + a.note : ""));
    }
  }
  if (p.spells) {
    lines.push("- Spells: slots " + JSON.stringify(p.spells.slots) + (p.spells.note ? " — " + p.spells.note : ""));
    if (p.spells.memorized && p.spells.memorized.length) {
      lines.push("- Memorized: " + p.spells.memorized.map(m => m.name + " (L" + m.level + (m.cast ? ", cast" : "") + ")").join(", "));
    }
  }
  if (p.special) lines.push("- Special: " + p.special);
  if (p.encumbranceProfiles) {
    for (const key of Object.keys(p.encumbranceProfiles)) {
      const prof = p.encumbranceProfiles[key];
      lines.push("- Load [" + key + "]: " + profileTotalLb(prof) + " lb → move " + profileMove(prof) + (prof.note ? " — " + prof.note : ""));
    }
  }
  if (p.equipment && p.equipment.length) lines.push("- Equipment: " + p.equipment.join(", "));
  if (p.potions && p.potions.length) lines.push("- Potions: " + p.potions.join(", "));
  if (p.note) lines.push("- Note: " + p.note);
  if (p.notes) lines.push("- Notes: " + p.notes);
  lines.push("");
  return lines.join("\n");
}

export function campaignMarkdown(state) {
  const lines = ["# Campaign State", "", "Exported in-world date: " + formatDate(state.calendar, true), ""];
  lines.push("## Party");
  lines.push("");
  for (const p of state.party) lines.push(characterMarkdown(state, p));
  lines.push("## Ledger");
  lines.push("");
  const l = state.ledger;
  lines.push("- Cash on hand: " + l.cashGp + " gp, " + l.cashSp + " sp");
  const locTotal = (l.lettersOfCredit || []).reduce((s, x) => s + (x.gp || 0), 0);
  lines.push("- Letters of credit / bank instruments (not spendable until redeemed): " + locTotal + " gp");
  for (const loc of l.lettersOfCredit || []) lines.push("  - " + loc.gp + " gp — " + loc.note);
  if (l.valuables && l.valuables.length) lines.push("- Valuables: " + l.valuables.map(v => v.name + (v.note ? " (" + v.note + ")" : "")).join(", "));
  if (l.potions && l.potions.length) lines.push("- Potions: " + l.potions.join(", "));
  lines.push("- Transactions:");
  for (const t of l.transactions || []) {
    lines.push("  - [" + t.date + "] " + t.category + ": " + (t.gp ? (t.gp > 0 ? "+" : "") + t.gp + " gp " : "") + (t.sp ? (t.sp > 0 ? "+" : "") + t.sp + " sp" : "") + (t.note ? " — " + t.note : ""));
  }
  lines.push("- XP awards:");
  for (const a of l.xpAwards || []) {
    lines.push("  - [" + a.date + "] " + a.character + ": " + a.base + " XP" + (a.bonusApplied ? " (bonus applied: " + a.applied + ")" : ""));
  }
  lines.push("");
  lines.push("## Calendar");
  lines.push("");
  lines.push("- Current: " + formatDate(state.calendar, true));
  lines.push("- Campaign start: " + formatDate({ ...state.calendar, ...state.calendar.start }, true));
  lines.push("");
  lines.push("## Hooks");
  lines.push("");
  for (const h of state.hooks || []) {
    lines.push("- [" + h.status + "] **" + h.title + "** — " + h.description + (h.source ? " (source: " + h.source + ")" : "") + (h.links ? " Links: " + h.links : ""));
  }
  lines.push("");
  const spellNames = Object.keys(state.spellbook || {});
  if (spellNames.length) {
    lines.push("## Spell reference");
    lines.push("");
    for (const n of spellNames) {
      const sp = state.spellbook[n];
      lines.push("- **" + n + "** (level " + sp.level + ")" + (sp.range ? ", range " + sp.range : "") + (sp.duration ? ", duration " + sp.duration : "") + (sp.description ? " — " + sp.description : ""));
    }
    lines.push("");
  }
  return lines.join("\n");
}

export function combatMarkdown(state) {
  const c = state.combat;
  const lines = ["# Combat", ""];
  if (!c) {
    lines.push("No combat recorded yet.");
    return lines.join("\n");
  }
  lines.push("## " + (c.name || "Encounter") + " — round " + c.round);
  lines.push("");
  for (const cb of c.combatants || []) {
    lines.push("- " + cb.name + " [" + cb.side + "] HP " + cb.hp + "/" + cb.hpMax + ", AC " + acDisplay(cb.acAsc) + ", status " + cb.status + (cb.positionNote ? ", pos: " + cb.positionNote : ""));
  }
  if (c.gridNote) lines.push("", "Grid sketch: " + c.gridNote);
  lines.push("");
  const entries = (state.rollLog || []).filter(e => e.module === "combat" && (!c.id || e.combatId === c.id));
  for (const entry of entries) {
    lines.push("### " + entry.heading + " (" + entry.date + ", round " + (entry.round || "?") + ")");
    for (const r of entry.rolls) lines.push(rollLine(null, { ...r, module: entry.module, heading: entry.heading, date: entry.date }));
    lines.push("");
  }
  return lines.join("\n");
}

export function tablesMarkdown(state) {
  const lines = ["# Tables", ""];
  for (const [name, t] of Object.entries(state.tables || {})) {
    lines.push("## " + name + " (" + t.die + (t.columns && t.columns.length ? ", columns: " + t.columns.map(c => c.label || c.key).join("/") : "") + ")");
    lines.push("");
    lines.push("| Range | Result |");
    lines.push("|---|---|");
    for (const row of t.rows || []) {
      const range = row.hi && row.hi !== row.lo ? row.lo + "-" + row.hi : String(row.lo);
      lines.push("| " + range + " | " + row.result + (row.revealed ? " [revealed]" : "") + " |");
    }
    lines.push("");
  }
  if (!Object.keys(state.tables || {}).length) lines.push("(no tables entered yet)");
  return lines.join("\n");
}

export function fullMarkdown(state) {
  return [campaignMarkdown(state), combatMarkdown(state), tablesMarkdown(state), rollLogMarkdown(state)].join("\n\n---\n\n");
}

export function gmBriefMarkdown(state, opts) {
  const lastN = (opts && opts.lastRolls) || 25;
  const lines = [];
  lines.push("# GM brief — " + formatDate(state.calendar, true) + " (campaign elapsed " + formatElapsed(state.calendar) + ")");
  lines.push("");
  lines.push("## Party");
  for (const p of state.party) {
    let s = "- **" + p.name + "** [" + p.status + "] " + (p.class || p.type || "") + " " + (p.level || 1) +
      ", HP " + (p.hp != null ? p.hp : "?") + "/" + (p.hpMax != null ? p.hpMax : "?") +
      ", AC " + acDisplay(p.ac) + ", move " + (p.move != null ? p.move : "?") +
      ", XP " + (p.xp || 0) + (p.xpBonusPercent ? " (+" + p.xpBonusPercent + "%)" : "");
    if (p.attacks && p.attacks.length) s += " — attacks: " + p.attacks.map(a => a.weapon + " +" + (a.toHit || 0) + "/" + (a.damage || "?")).join("; ");
    if (p.spells && p.spells.memorized && p.spells.memorized.length) s += " — memorized: " + p.spells.memorized.map(m => m.name).join(", ");
    lines.push(s);
  }
  lines.push("");
  const l = state.ledger;
  const locTotal = (l.lettersOfCredit || []).reduce((s, x) => s + (x.gp || 0), 0);
  lines.push("## Purse: " + l.cashGp + " gp, " + l.cashSp + " sp cash; " + locTotal + " gp in letters of credit (not cash until redeemed)");
  lines.push("");
  const open = (state.hooks || []).filter(h => ["available", "surfaced", "pursuing"].includes(h.status));
  lines.push("## Open hooks (" + open.length + "): " + (open.map(h => h.title + " [" + h.status + "]").join("; ") || "none"));
  lines.push("");
  if (state.combat && !state.combat.done) {
    lines.push("## Active combat: " + state.combat.name + " — round " + state.combat.round + ", phase " + state.combat.phase);
    for (const cb of state.combat.combatants) {
      lines.push("- " + cb.name + " [" + cb.side + "] HP " + cb.hp + "/" + cb.hpMax + ", AC " + acDisplay(cb.acAsc) + ", " + cb.status + (cb.pendingSpell ? ", declaring " + cb.pendingSpell.name : ""));
    }
    lines.push("");
  }
  const spells = Object.entries(state.spellbook || {});
  if (spells.length) lines.push("## Spell reference: " + spells.map(([n, s]) => n + " (L" + s.level + ")").join(", "));
  lines.push("");
  lines.push("## Last " + Math.min(lastN, state.rollLog.length) + " roll-log entries:");
  for (const e of state.rollLog.slice(-lastN)) {
    lines.push("### " + e.heading + " (" + e.date + ")");
    for (const r of e.rolls) lines.push(rollLine(null, { ...r, module: e.module, heading: e.heading, date: e.date }));
  }
  return lines.join("\n");
}

export { movementForLoad, profileTotalLb, profileMove, acDisplay, formatDate };
