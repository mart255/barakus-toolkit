import { makeRng, rollDie, rollDice, parseDice, describeDice, fmtMod } from "./dice.js";
import * as R from "./rules.js";
import * as C from "./calendar.js";
import * as S from "./state.js";
import * as B from "./combat.js";
import * as T from "./tables.js";

let state = S.loadLocal() || S.newCampaign();
let tab = "campaign";
let sub = "party";
let selChar = 0;
let selProfile = null;
let selTable = null;
let hookFilter = "all";
let hookSearch = "";

const rng = () => Math.random();
const $ = (s) => document.querySelector(s);

function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "value") el.value = v;
    else if (k === "checked") el.checked = !!v;
    else el.setAttribute(k, v);
  }
  for (const kid of kids.flat()) {
    if (kid == null) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

function save() { S.saveLocal(state); renderHeader(); }

function renderHeader() {
  $("#hdr-date").textContent = C.formatDate(state.calendar, true) + "  ·  elapsed " + C.formatElapsed(state.calendar);
  const tabs = [
    ["campaign", "Campaign"], ["combat", "Combat"], ["tables", "Tables"], ["log", "Roll Log"], ["data", "Data"],
  ];
  const nav = $("#tabs");
  nav.innerHTML = "";
  for (const [id, label] of tabs) {
    nav.append(h("button", { class: tab === id ? "active" : "", onclick: () => { tab = id; render(); } }, label));
  }
}

function render() {
  renderHeader();
  const main = $("#main");
  main.innerHTML = "";
  if (tab === "campaign") renderCampaign(main);
  else if (tab === "combat") renderCombat(main);
  else if (tab === "tables") renderTables(main);
  else if (tab === "log") renderLog(main);
  else if (tab === "data") renderData(main);
}

function subTabs(main, items) {
  const bar = h("div", { class: "subtabs" });
  for (const [id, label] of items) {
    bar.append(h("button", { class: sub === id ? "active" : "", onclick: () => { sub = id; render(); } }, label));
  }
  main.append(bar);
}

function download(name, text, type) {
  const b = new Blob([text], { type: type || "text/plain" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(b);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function field(label, inputEl) {
  return h("div", null, h("label", null, label), inputEl);
}
function input(val, onch, type) {
  const el = h("input", { type: type || "text", value: val == null ? "" : String(val) });
  if (onch) el.addEventListener("change", () => onch(el.value));
  return el;
}
function textarea(val, onch, rows) {
  const el = h("textarea", { rows: rows || 2 });
  el.value = val || "";
  el.addEventListener("change", () => onch(el.value));
  return el;
}
function sel(options, current, onch) {
  const el = h("select");
  for (const o of options) el.append(h("option", { value: typeof o === "object" ? o.value : o, selected: (typeof o === "object" ? o.value : o) === current ? "selected" : null }, typeof o === "object" ? o.label : o));
  el.addEventListener("change", () => onch(el.value));
  return el;
}

/* ---------------- Module A: Campaign ---------------- */

function renderCampaign(main) {
  subTabs(main, [["party", "Party"], ["encumbrance", "Encumbrance"], ["ledger", "Ledger"], ["calendar", "Calendar"], ["hooks", "Hooks"]]);
  if (sub === "party") renderParty(main);
  else if (sub === "encumbrance") renderEncumbrance(main);
  else if (sub === "ledger") renderLedger(main);
  else if (sub === "calendar") renderCalendar(main);
  else if (sub === "hooks") renderHooks(main);
}

function xpNext(p) {
  const lvl = p.level || 1;
  const row = (state.xpTable || []).find(r => r.level === lvl + 1);
  return row ? row.xp : null;
}

function renderParty(main) {
  main.append(h("h2", null, "Party roster"));
  const tbl = h("table");
  tbl.append(h("tr", null, ["Name", "Status", "Class", "Lvl", "XP", "HP", "AC", "Move", "Save", "XP to next"].map(x => h("th", null, x))));
  state.party.forEach((p, i) => {
    const tr = h("tr", { onclick: () => { selChar = i; render(); }, style: "cursor:pointer" + (i === selChar ? ";background:var(--bg3)" : "") });
    const next = xpNext(p);
    tr.append(
      h("td", null, h("b", null, p.name)),
      h("td", null, p.status),
      h("td", null, p.class || (p.type || "")),
      h("td", null, String(p.level || 1)),
      h("td", null, (p.xp || 0) + (p.xpBonusPercent ? " (+" + p.xpBonusPercent + "%)" : "")),
      h("td", null, (p.hp != null ? p.hp : "?") + "/" + (p.hpMax != null ? p.hpMax : "?")),
      h("td", null, R.acDisplay(p.ac)),
      h("td", null, p.move != null ? String(p.move) : "—"),
      h("td", null, p.saves ? String(p.saves.target) : "—"),
      h("td", null, next != null ? String(next - (p.xp || 0)) : "table empty"),
    );
    tbl.append(tr);
  });
  main.append(tbl);
  main.append(h("button", { class: "small", onclick: () => {
    state.party.push(S.normalizeCharacter({ name: "New character", status: "active", class: "Fighter", level: 1, xp: 0, attrs: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, hp: 1, hpMax: 1, ac: 10, move: 12, saves: { target: 15 }, attacks: [] }));
    selChar = state.party.length - 1; save(); render();
  } }, "+ Add character"));

  const p = state.party[selChar];
  if (!p) return;
  const panel = h("div", { class: "panel" });
  panel.append(h("h3", null, "Edit: " + p.name));
  const row = h("div", { class: "row" });
  row.append(
    field("Status", sel(["active", "not-yet-met", "henchman", "dead"], p.status, v => { p.status = v; save(); render(); })),
    field("Class", input(p.class || "", v => { p.class = v; save(); })),
    field("Level", input(p.level || 1, v => { p.level = +v; save(); render(); }, "number")),
    field("XP", input(p.xp || 0, v => { p.xp = +v; save(); render(); }, "number")),
    field("XP bonus %", input(p.xpBonusPercent || 0, v => { p.xpBonusPercent = +v; save(); }, "number")),
    field("HP", input(p.hp != null ? p.hp : "", v => { p.hp = +v; save(); render(); }, "number")),
    field("HP max", input(p.hpMax != null ? p.hpMax : "", v => { p.hpMax = +v; save(); render(); }, "number")),
    field("Move", input(p.move != null ? p.move : "", v => { p.move = +v; save(); }, "number")),
  );
  panel.append(row);
  const a = p.attrs || (p.attrs = {});
  const arow = h("div", { class: "row" });
  for (const k of ["str", "dex", "con", "int", "wis", "cha"]) {
    arow.append(field(k.toUpperCase(), input(a[k] != null ? a[k] : "", v => { a[k] = +v; save(); }, "number")));
  }
  panel.append(arow);
  panel.append(h("button", { class: "small", onclick: () => { S.rollAttributes(state, p.name, rng); save(); render(); } }, "Roll attributes (4d6 drop lowest, logged)"));
  const bd = p.acBreakdown || (p.acBreakdown = {});
  const brow = h("div", { class: "row" });
  brow.append(
    field("AC (ascending)", input(p.ac, v => { p.ac = +v; save(); render(); }, "number")),
    field("Armor bonus", input(bd.plate != null ? bd.plate : (bd.armor || 0), v => { bd.plate = +v; delete bd.armor; p.ac = R.acFromBreakdown(bd); save(); render(); }, "number")),
    field("Shield", input(bd.shield || 0, v => { bd.shield = +v; p.ac = R.acFromBreakdown(bd); save(); render(); }, "number")),
    field("Dex", input(bd.dex || 0, v => { bd.dex = +v; p.ac = R.acFromBreakdown(bd); save(); render(); }, "number")),
  );
  panel.append(brow);
  panel.append(h("div", { class: "dim" }, "AC " + R.acDisplay(p.ac) + " = unarmored 10" + (bd.plate ? " +" + bd.plate + " plate" : "") + (bd.shield ? " +" + bd.shield + " shield" : "") + (bd.dex ? " +" + bd.dex + " Dex" : "")));
  const sv = p.saves || (p.saves = {});
  const srow = h("div", { class: "row" });
  srow.append(
    field("Save target", input(sv.target != null ? sv.target : 15, v => { sv.target = +v; save(); }, "number")),
    field("Save notes", input(sv.notes || "", v => { sv.notes = v; save(); })),
  );
  panel.append(srow);
  if (p.class === "Fighter") panel.append(h("div", { class: "dim" }, "Fighter house rule: +1 to all saves except vs. spells → effective target " + R.saveTargetNumber(sv.target || 15, { fighter: true, vsSpell: false }) + " vs. most, " + R.saveTargetNumber(sv.target || 15, { fighter: true, vsSpell: true }) + " vs. spells."));
  if (p.class === "Cleric" && a.wis >= 15) panel.append(h("div", { class: "ok-text" }, "Wis 15 house rule: +1 first-level slot → " + R.clericFirstLevelSlots(1, a.wis) + " 1st-level slots at level 1."));

  panel.append(h("h3", null, "Attacks"));
  (p.attacks || []).forEach((at, i) => {
    const r = h("div", { class: "row" });
    r.append(
      field("Weapon", input(at.weapon, v => { at.weapon = v; save(); })),
      field("To-hit", input(at.toHit || 0, v => { at.toHit = +v; save(); }, "number")),
      field("Damage", input(at.damage || "", v => { at.damage = v; save(); })),
      field("Ammo", input(at.ammo != null ? at.ammo : "", v => { at.ammo = v === "" ? null : +v; save(); }, "number")),
      field("Note", input(at.note || "", v => { at.note = v; save(); })),
      h("button", { class: "small danger", onclick: () => { p.attacks.splice(i, 1); save(); render(); } }, "✕"),
    );
    panel.append(r);
  });
  panel.append(h("button", { class: "small", onclick: () => { (p.attacks = p.attacks || []).push({ weapon: "", toHit: 0, damage: "1d6" }); save(); render(); } }, "+ Add attack"));

  panel.append(h("h3", null, "Spells"));
  const sp = p.spells || (p.spells = { slots: {} });
  const sprow = h("div", { class: "row" });
  for (let l = 1; l <= 6; l++) {
    sprow.append(field("L" + l + " slots", input(sp.slots[String(l)] || 0, v => { sp.slots[String(l)] = +v; save(); render(); }, "number")));
  }
  panel.append(sprow);
  panel.append(field("Spell notes", input(sp.note || "", v => { sp.note = v; save(); })));
  sp.memorized = sp.memorized || [];
  panel.append(h("h3", null, "Memorized spells"));
  for (const m of sp.memorized) {
    const cb = h("input", { type: "checkbox", checked: !!m.cast });
    cb.addEventListener("change", () => { S.setSpellCast(state, p.name, m.name, cb.checked); save(); });
    panel.append(h("div", { class: "row" },
      h("span", { class: "mono" }, m.name + " (L" + m.level + ")"),
      h("label", null, "cast ", cb),
      h("button", { class: "small danger", onclick: () => { S.unmemorizeSpell(state, p.name, m.name); save(); render(); } }, "✕")));
  }
  const mName = input(Object.keys(state.spellbook)[0] || "");
  panel.append(h("div", { class: "row" },
    field("Memorize spell", mName),
    h("button", { class: "small", onclick: () => { if (mName.value) { S.memorizeSpell(state, p.name, mName.value); save(); render(); } } }, "+ Memorize")));

  panel.append(h("h3", null, "XP award"));
  const xrow = h("div", { class: "row" });
  const xpInput = input("100", null, "number");
  xrow.append(
    field("Base XP", xpInput),
    h("button", { class: "small primary", onclick: () => {
      S.awardXp(state, p.name, +xpInput.value || 0);
      save(); render();
    } }, "Award XP (" + (p.xpBonusPercent ? "+" + p.xpBonusPercent + "%" : "no bonus") + ")"),
  );
  panel.append(xrow);
  const nx = xpNext(p);
  panel.append(h("div", { class: "dim" }, nx != null ? "XP toward next level: " + Math.max(0, nx - (p.xp || 0)) + " / " + nx : "XP advancement table is empty — enter thresholds in the Data tab."));

  panel.append(h("h3", null, "Other"));
  panel.append(field("Special", input(p.special || "", v => { p.special = v; save(); })));
  panel.append(field("Equipment (comma list)", input((p.equipment || []).join(", "), v => { p.equipment = v.split(",").map(s => s.trim()).filter(Boolean); save(); })));
  panel.append(field("Potions", input((p.potions || []).join(", "), v => { p.potions = v.split(",").map(s => s.trim()).filter(Boolean); save(); })));
  panel.append(field("Notes", textarea(p.notes || p.note || "", v => { p.notes = v; save(); }, 3)));
  panel.append(h("button", { class: "small danger", onclick: () => { if (confirm("Delete " + p.name + "?")) { state.party.splice(selChar, 1); selChar = 0; save(); render(); } } }, "Delete character"));
  main.append(panel);
}

/* ---- continued: encumbrance, ledger, calendar, hooks ---- */

function renderEncumbrance(main) {
  main.append(h("h2", null, "Encumbrance calculator"));
  const names = state.party.map((p, i) => ({ value: String(i), label: p.name }));
  const row = h("div", { class: "row" });
  row.append(field("Character", sel(names, String(selChar), v => { selChar = +v; selProfile = null; render(); })));
  main.append(row);
  const p = state.party[selChar];
  if (!p) return;
  if (!p.encumbranceProfiles) {
    main.append(h("button", { class: "small", onclick: () => { p.encumbranceProfiles = { standard: { label: "Standard", rationsDays: 0, oilPints: 0, torches: 0, items: [], note: "" } }; selProfile = "standard"; save(); render(); } }, "+ Add profile"));
    main.append(h("div", { class: "panel dim" }, "This character has no encumbrance profiles yet."));
    return;
  }
  const profKeys = Object.keys(p.encumbranceProfiles);
  if (!selProfile || !p.encumbranceProfiles[selProfile]) selProfile = (p.activeProfile && p.encumbranceProfiles[p.activeProfile]) ? p.activeProfile : profKeys[0];
  const prow = h("div", { class: "row" });
  prow.append(field("Load profile", sel(profKeys, selProfile, v => { selProfile = v; p.activeProfile = v; save(); render(); })));
  prow.append(h("button", { class: "small", onclick: () => {
    const key = "profile" + (profKeys.length + 1);
    p.encumbranceProfiles[key] = { label: key, rationsDays: 0, oilPints: 0, torches: 0, items: [], note: "" };
    selProfile = key; save(); render();
  } }, "+ Add profile"));
  prow.append(h("button", { class: "small danger", onclick: () => { delete p.encumbranceProfiles[selProfile]; selProfile = null; save(); render(); } }, "Delete profile"));
  main.append(prow);

  const prof = p.encumbranceProfiles[selProfile];
  const panel = h("div", { class: "panel" });
  const r = h("div", { class: "row" });
  r.append(
    field("Profile label", input(prof.label || selProfile, v => { prof.label = v; save(); })),
    field("Rations (days, 1 lb each)", input(prof.rationsDays || 0, v => { prof.rationsDays = +v; save(); render(); }, "number")),
    field("Oil (pints, 1 lb each)", input(prof.oilPints || 0, v => { prof.oilPints = +v; save(); render(); }, "number")),
    field("Torches (1 lb each)", input(prof.torches || 0, v => { prof.torches = +v; save(); render(); }, "number")),
    field("Note", input(prof.note || "", v => { prof.note = v; save(); })),
  );
  panel.append(r);
  panel.append(h("h3", null, "Itemized weight list"));
  const tbl = h("table");
  tbl.append(h("tr", null, ["Item", "lb each", "qty", "subtotal", ""].map(x => h("th", null, x))));
  (prof.items || []).forEach((it, i) => {
    const tr = h("tr");
    tr.append(
      h("td", null, input(it.name, v => { it.name = v; save(); })),
      h("td", null, input(it.lb, v => { it.lb = +v; save(); render(); }, "number")),
      h("td", null, input(it.qty != null ? it.qty : 1, v => { it.qty = +v; save(); render(); }, "number")),
      h("td", null, String((+it.lb || 0) * (+it.qty || 1))),
      h("td", null, h("button", { class: "small danger", onclick: () => { prof.items.splice(i, 1); save(); render(); } }, "✕")),
    );
    tbl.append(tr);
  });
  panel.append(tbl);
  const nName = input(""), nLb = input(1, null, "number"), nQty = input(1, null, "number");
  const arow = h("div", { class: "row" });
  arow.append(field("New item", nName), field("lb", nLb), field("qty", nQty),
    h("button", { class: "small", onclick: () => { (prof.items = prof.items || []).push({ name: nName.value || "item", lb: +nLb.value || 0, qty: +nQty.value || 1 }); save(); render(); } }, "+ Add item"));
  panel.append(arow);

  const base = R.encumbranceBase(prof);
  const itemsLb = R.itemsTotalLb(prof.items);
  const total = base + itemsLb;
  const move = R.movementForLoad(total);
  panel.append(h("div", { class: "kv" },
    h("b", null, "Base (10 gear + rations + oil + torches)"), h("span", { class: "mono" }, base + " lb"),
    h("b", null, "Itemized list"), h("span", { class: "mono" }, itemsLb + " lb"),
    h("b", null, "Total load"), h("span", { class: "mono" }, total + " lb"),
    h("b", null, "Brackets"), h("span", { class: "mono" }, "≤75→12 · 76–100→9 · 101–150→6 · 151–300→3"),
    h("b", null, "Movement under this load"), h("span", { class: "mono", style: "font-weight:700;color:var(--accent)" }, "Move " + move),
  ));
  const plate = (p.acBreakdown && (p.acBreakdown.plate >= 6 || (p.acBreakdown.armor || 0) >= 6)) || (p.equipment || []).includes("plate");
  if (plate) {
    const minTotal = Math.min(...Object.values(p.encumbranceProfiles).map(pr => R.profileTotalLb(pr)));
    if (minTotal > 75) panel.append(h("div", { class: "warn-text" }, "Plate-mail wearer: lightest profile is " + minTotal + " lb (> 75) — cannot reach move 12 at any load (practical cap 9)."));
    else panel.append(h("div", { class: "dim" }, "Plate wearer: reaches move 12 only at total load ≤ 75 lb."));
  }
  if (p.attrs && p.attrs.str === 18) panel.append(h("div", { class: "dim" }, "Str 18: +50 lb carrying capacity (note only, per house rule — not auto-applied to other characters)."));
  main.append(panel);
}

function renderLedger(main) {
  main.append(h("h2", null, "Wealth & XP ledger"));
  const l = state.ledger;
  const locTotal = (l.lettersOfCredit || []).reduce((s, x) => s + (x.gp || 0), 0);
  const panel = h("div", { class: "panel" });
  panel.append(h("div", { class: "kv" },
    h("b", null, "Cash on hand"), h("span", { class: "mono", style: "font-weight:700" }, l.cashGp + " gp, " + l.cashSp + " sp"),
    h("b", null, "Letters of credit / bank instruments"), h("span", { class: "mono" }, locTotal + " gp (NOT spendable cash until redeemed)"),
    h("b", null, "Valuables"), h("span", null, (l.valuables || []).map(v => v.name).join(", ") || "—"),
    h("b", null, "Potions (party)"), h("span", null, (l.potions || []).join(", ") || "—"),
  ));
  main.append(panel);

  main.append(h("h3", null, "New transaction"));
  const gp = input(0, null, "number"), sp = input(0, null, "number"), cat = input("lodging"), note = input("");
  const row = h("div", { class: "row" });
  row.append(field("gp (+/−)", gp), field("sp (+/−)", sp), field("Category", cat), field("Note", note),
    h("button", { class: "primary small", onclick: () => {
      S.postTransaction(state, { gp: +gp.value || 0, sp: +sp.value || 0, category: cat.value || "other", note: note.value });
      save(); render();
    } }, "Post transaction"));
  main.append(row);

  main.append(h("h3", null, "Letters of credit"));
  const locGp = input(0, null, "number"), locNote = input("");
  const lrow = h("div", { class: "row" });
  lrow.append(field("gp", locGp), field("Note", locNote),
    h("button", { class: "small", onclick: () => { (l.lettersOfCredit = l.lettersOfCredit || []).push({ gp: +locGp.value || 0, note: locNote.value }); save(); render(); } }, "+ Add instrument"),
    h("button", { class: "small", onclick: () => { S.redeemLetterOfCredit(state, 0); save(); render(); } }, "Redeem first instrument → cash"));
  main.append(lrow);
  (l.lettersOfCredit || []).forEach((x, i) => {
    main.append(h("div", { class: "logline" }, i + ". " + x.gp + " gp — " + x.note));
  });

  main.append(h("h3", null, "Valuables / potions inventory"));
  const vName = input(""), vNote = input(""), pName = input("");
  const vrow = h("div", { class: "row" });
  vrow.append(field("Valuable", vName), field("Note", vNote),
    h("button", { class: "small", onclick: () => { (l.valuables = l.valuables || []).push({ name: vName.value, note: vNote.value }); save(); render(); } }, "+ Valuable"),
    field("Potion", pName),
    h("button", { class: "small", onclick: () => { (l.potions = l.potions || []).push(pName.value); save(); render(); } }, "+ Potion"));
  main.append(vrow);

  main.append(h("h3", null, "Transactions"));
  const tt = h("table");
  tt.append(h("tr", null, ["Date", "Category", "gp", "sp", "Note"].map(x => h("th", null, x))));
  for (const t of (l.transactions || []).slice().reverse()) {
    tt.append(h("tr", null, [t.date, t.category, t.gp ? (t.gp > 0 ? "+" : "") + t.gp : "", t.sp ? (t.sp > 0 ? "+" : "") + t.sp : "", t.note || ""].map(x => h("td", null, String(x)))));
  }
  main.append(tt);

  main.append(h("h3", null, "XP awards"));
  const xt = h("table");
  xt.append(h("tr", null, ["Date", "Character", "Base", "Applied"].map(x => h("th", null, x))));
  for (const a of (l.xpAwards || []).slice().reverse()) {
    xt.append(h("tr", null, [a.date, a.character, a.base + " XP", a.applied + " XP"].map(x => h("td", null, String(x)))));
  }
  main.append(xt);
}

function renderCalendar(main) {
  main.append(h("h2", null, "In-world calendar"));
  const cal = state.calendar;
  const panel = h("div", { class: "panel" });
  panel.append(h("div", { class: "kv" },
    h("b", null, "Current date"), h("span", { class: "mono", style: "font-size:15px;font-weight:700;color:var(--accent)" }, C.formatDate(cal, true)),
    h("b", null, "Campaign start"), h("span", { class: "mono" }, C.formatDate({ ...cal, ...cal.start }, true)),
    h("b", null, "Elapsed since start"), h("span", { class: "mono" }, C.formatElapsed(cal) + " (" + C.elapsedSinceStart(cal).totalMinutes + " min)"),
  ));
  const row = h("div", { class: "row" });
  row.append(
    h("button", { onclick: () => { C.advanceTurn(cal); save(); render(); } }, "+1 turn (10 min)"),
    h("button", { onclick: () => { C.advanceWatch(cal); save(); render(); } }, "+1 watch (" + cal.config.watchMinutes + " min)"),
    h("button", { onclick: () => { C.advanceDay(cal); save(); render(); } }, "+1 day"),
    h("button", { onclick: () => { C.advanceWeek(cal); save(); render(); } }, "+1 week"),
  );
  const mins = input(60, null, "number");
  row.append(field("Custom minutes", mins), h("button", { onclick: () => { C.advanceCalendar(cal, +mins.value || 0); save(); render(); } }, "Advance custom"));
  panel.append(row);
  main.append(panel);

  main.append(h("h3", null, "Calendar configuration"));
  const cfg = cal.config;
  const row2 = h("div", { class: "row" });
  row2.append(
    field("Days per month", input(cfg.daysPerMonth, v => { cfg.daysPerMonth = +v; save(); render(); }, "number")),
    field("Months per year", input(cfg.monthsPerYear, v => { cfg.monthsPerYear = +v; save(); render(); }, "number")),
    field("Watch (minutes)", input(cfg.watchMinutes, v => { cfg.watchMinutes = +v; save(); render(); }, "number")),
    field("Turn (minutes)", input(cfg.turnMinutes, v => { cfg.turnMinutes = +v; save(); render(); }, "number")),
  );
  main.append(row2);
  main.append(h("h3", null, "Month names (editable — only the known Lost Lands names are pre-filled)"));
  const names = cfg.monthNames;
  for (let i = 0; i < cfg.monthsPerYear; i++) {
    main.append(h("div", { class: "row" }, field("Month " + (i + 1), input(names[i] || "", v => { names[i] = v; save(); render(); }))));
  }
}

function renderHooks(main) {
  main.append(h("h2", null, "Hook board"));
  const row = h("div", { class: "row" });
  row.append(field("Filter by status", sel(["all", "available", "surfaced", "pursuing", "resolved", "dead"], hookFilter, v => { hookFilter = v; render(); })));
  const q = input(hookSearch, v => { hookSearch = v; render(); });
  row.append(field("Search", q));
  main.append(row);
  const t = input(""), d = input(""), s = input(""), l = input("");
  const arow = h("div", { class: "row" });
  arow.append(field("Title", t), field("Description", d), field("Source", s), field("Links", l),
    h("button", { class: "small primary", onclick: () => { state.hooks.push({ title: t.value, description: d.value, source: s.value, links: l.value, status: "available" }); save(); render(); } }, "+ Add hook"));
  main.append(arow);
  const tbl = h("table");
  tbl.append(h("tr", null, ["Status", "Title", "Description", "Source", "Links", ""].map(x => h("th", null, x))));
  for (const hk of state.hooks.filter(hk => (hookFilter === "all" || hk.status === hookFilter) && (!hookSearch || (hk.title + " " + hk.description + " " + hk.source).toLowerCase().includes(hookSearch.toLowerCase())))) {
    const tr = h("tr");
    tr.append(
      h("td", null, sel(["available", "surfaced", "pursuing", "resolved", "dead"], hk.status, v => { hk.status = v; save(); render(); })),
      h("td", null, h("b", null, hk.title)),
      h("td", null, hk.description),
      h("td", null, hk.source),
      h("td", null, hk.links),
      h("td", null, h("button", { class: "small danger", onclick: () => { state.hooks.splice(state.hooks.indexOf(hk), 1); save(); render(); } }, "✕")),
    );
    tbl.append(tr);
  }
  main.append(tbl);
}

/* ---- continued: combat ---- */

function partyActive() {
  return state.party.filter(p => p.status === "active");
}

function renderCombat(main) {
  main.append(h("h2", null, "Combat tracker — Alternate Combat Sequence Method No. 1"));
  let combat = state.combat;
  if (!combat || combat.done) {
    const panel = h("div", { class: "panel" });
    const nm = input(combat && combat.done ? combat.name + " (new)" : "");
    panel.append(h("div", { class: "row" },
      field("Encounter name", nm),
      h("button", { class: "primary", onclick: () => { state.combat = B.createCombat(nm.value || "Encounter"); save(); render(); } }, "Start encounter"),
    ));
    if (combat && combat.done) {
      panel.append(h("div", { class: "dim" }, "Last encounter: " + combat.name + " (round " + combat.round + ", done). Its rolls remain in the Roll Log."));
      renderCombatBoard(main, combat, true);
    }
    const hist = state.combatHistory || [];
    if (hist.length) {
      panel.append(h("h3", null, "Saved encounters (" + hist.length + ")"));
      const ht = h("table");
      ht.append(h("tr", null, ["Name", "Rounds", "Turns", "Combatants", "", ""].map(x => h("th", null, x))));
      hist.forEach((c, i) => {
        ht.append(h("tr", null,
          h("td", null, c.name),
          h("td", null, String(c.round)),
          h("td", null, String(c.turns || 0)),
          h("td", null, String((c.combatants || []).length)),
          h("td", null, h("button", { class: "small primary", onclick: () => { S.resumeCombat(state, i); save(); render(); } }, "Resume")),
          h("td", null, h("button", { class: "small danger", onclick: () => { S.deleteArchivedCombat(state, i); save(); render(); } }, "✕"))));
      });
      panel.append(ht);
    }
    panel.append(h("h3", null, "Quick-add active party members (not-yet-met characters are hidden)"));
    const row = h("div", { class: "row" });
    for (const p of partyActive()) {
      row.append(h("button", { class: "small", onclick: () => {
        if (!state.combat || state.combat.done) state.combat = B.createCombat("Encounter");
        B.addCombatant(state.combat, {
          name: p.name, side: "party", hp: p.hp, hpMax: p.hpMax, acAsc: p.ac,
          attacks: p.attacks || [], move: p.move, dex: p.attrs ? p.attrs.dex : 10,
          con: p.attrs ? p.attrs.con : 10, level: p.level || 1, saveTarget: p.saves ? p.saves.target : 15,
          isUndead: false, notes: p.notes || "",
        });
        save(); render();
      } }, "+ " + p.name));
    }
    panel.append(row);
    main.append(panel);
    return;
  }

  main.append(h("h3", null, combat.name + " — round " + combat.round + ", turn " + (combat.turns || 0)));
  const phases = B.phaseOrder();
  const bar = h("div", { class: "phasebar" });
  const labels = { surprise: "1 Surprise", declare: "2 Declare spells", initiative: "3 Initiative", winnerActs: "4 Winner acts", loserActs: "5 Loser acts", holdersAct: "6 Holders act" };
  const cidx = phases.indexOf(combat.phase);
  for (const ph of phases) {
    const idx = phases.indexOf(ph);
    bar.append(h("span", { class: combat.phase === ph ? "current" : (idx < cidx ? "done" : "") }, labels[ph]));
  }
  main.append(bar);

  renderCombatBoard(main, combat, false);
  renderPhaseControls(main, combat);
  renderCombatSetup(main, combat);
}

function renderCombatBoard(main, combat, readOnly) {
  main.append(h("h3", null, "Battle status"));
  const tbl = h("table");
  tbl.append(h("tr", null, ["Name", "Side", "HP", "AC", "Status", "Pending spell", "Turned", "Position note", "Quick"].map(x => h("th", null, x))));
  for (const cb of combat.combatants) {
    const cls = cb.status === "dead" ? "dead" : cb.status === "ko" ? "ko" : "";
    const tr = h("tr");
    const bleedAt = -(cb.level || cb.hd || 1);
    const amt = input(1, null, "number");
    tr.append(
      h("td", { class: cls }, h("b", null, cb.name) + (cb.count > 1 ? " x" + cb.count : "")),
      h("td", null, cb.side),
      h("td", { class: "mono" }, cb.hp + "/" + cb.hpMax + (cb.status === "ko" && !cb.stabilized ? " (bleeding −1/round, dies at " + bleedAt + ")" : "") + (cb.stabilized ? " (stabilized)" : "")),
      h("td", { class: "mono" }, R.acDisplay(cb.acAsc)),
      h("td", null, h("span", { class: "badge " + cb.status }, cb.status)),
      h("td", null, cb.pendingSpell ? cb.pendingSpell.name + " (declared r" + cb.pendingSpell.round + ")" : "—"),
      h("td", null, cb.isUndead ? (cb.turnedThisEncounter ? "turned" : "—") : "n/a"),
      h("td", null, readOnly ? (cb.positionNote || "") : input(cb.positionNote || "", v => { cb.positionNote = v; save(); })),
      h("td", null, readOnly ? "" : h("div", { class: "row" },
        amt,
        h("button", { class: "small danger", onclick: () => { B.applyDamage(state, combat, cb.id, +amt.value || 0, { source: "quick" }); save(); render(); } }, "Dmg"),
        h("button", { class: "small", onclick: () => { B.applyDamage(state, combat, cb.id, -(+amt.value || 0), { source: "quick heal" }); cb.hp = Math.min(cb.hpMax, cb.hp + (+amt.value || 0)); save(); render(); } }, "Heal"),
        h("button", { class: "small", onclick: () => { if (cb.status === "active") { cb.status = "ko"; cb.hp = 0; } save(); render(); } }, "KO"),
        h("button", { class: "small danger", onclick: () => { cb.status = "dead"; save(); render(); } }, "Kill"))),
    );
    tbl.append(tr);
  }
  main.append(tbl);
  main.append(field("Grid sketch (plain text)", textarea(combat.gridNote || "", v => { combat.gridNote = v; save(); }, 3)));
}

function renderPhaseControls(main, combat) {
  const ph = combat.phase;
  const panel = h("div", { class: "panel" });
  panel.append(h("h3", null, "Phase: " + ph + " — round " + combat.round));

  if (ph === "surprise") {
    panel.append(h("div", { class: "dim" }, "Both sides roll " + ((state.settings && state.settings.surpriseDie) || "d6") + "; " + ((state.settings && state.settings.surpriseTarget) || 2) + " or less = surprised (cannot act or declare spells until next round)."));
    panel.append(h("button", { class: "primary", onclick: () => { B.rollSurprise(state, combat, rng); save(); render(); } }, "Roll surprise (both sides)"));
  }

  if (ph === "declare") {
    panel.append(h("div", { class: "dim" }, "Spells declared this round are LOST if the caster takes damage before the spell resolves."));
    for (const cb of combat.combatants.filter(c => c.side === "party" && c.status === "active" && !(combat.round === 1 && combat.sides.party.surprised))) {
      const inp = input(cb.pendingSpell ? cb.pendingSpell.name : "");
      panel.append(h("div", { class: "row" },
        h("span", { class: "mono" }, cb.name + (cb.pendingSpell ? " (pending: " + cb.pendingSpell.name + ")" : "")),
        field("Spell", inp),
        h("button", { class: "small", onclick: () => { if (inp.value) { B.declareSpell(combat, cb.id, inp.value); save(); render(); } } }, "Declare"),
        cb.pendingSpell ? h("button", { class: "small danger", onclick: () => { B.clearPendingSpell(combat, cb.id); save(); render(); } }, "Cancel") : null,
      ));
    }
    panel.append(h("button", { class: "primary", onclick: () => { B.advancePhase(combat); save(); render(); } }, "→ Initiative"));
  }

  if (ph === "initiative") {
    panel.append(h("div", { class: "dim" }, "One d6 per side, high wins. Winner so far: " + (combat.initiativeWinner || "not rolled yet")));
    panel.append(h("button", { class: "primary", onclick: () => { B.rollInitiative(state, combat, rng); save(); render(); } }, "Roll initiative (d6 per side)"));
    if (combat.initiativeWinner) panel.append(h("button", { onclick: () => { B.advancePhase(combat); save(); render(); } }, "→ Winner acts"));
  }

  if (ph === "winnerActs" || ph === "loserActs" || ph === "holdersAct") {
    let side;
    if (ph === "winnerActs") side = combat.initiativeWinner;
    else if (ph === "loserActs") side = combat.initiativeWinner === "party" ? "enemy" : "party";
    else side = null;
    let actors;
    if (ph === "holdersAct") actors = combat.held.map(id => B.getCombatant(combat, id)).filter(Boolean);
    else actors = B.sideActOrder(combat, side);
    if (ph !== "holdersAct" && combat.round === 1 && combat.sides[side] && combat.sides[side].surprised) {
      panel.append(h("div", { class: "warn-text" }, "The " + side + " side is SURPRISED — it cannot act this round."));
    }
    if (ph === "loserActs") panel.append(h("div", { class: "dim" }, "The losing side acts; it cannot hold."));
    panel.append(h("div", null, h("b", null, "Acting (" + (side || "holders") + "): "), actors.length ? actors.map(c => c.name).join(", ") : "(none)"));
    if (actors.length > 1) {
      const orow = h("div", { class: "row" });
      orow.append(h("span", { class: "dim" }, "Reorder this round: "));
      for (const a of actors) {
        orow.append(h("button", { class: "small", title: "move up", onclick: () => { B.moveInOrder(combat, a.id, -1); save(); render(); } }, "↑ " + a.name));
        orow.append(h("button", { class: "small", title: "move down", onclick: () => { B.moveInOrder(combat, a.id, +1); save(); render(); } }, "↓ " + a.name));
      }
      panel.append(orow);
    }
    if (combat.order && combat.order.length) {
      panel.append(h("div", { class: "row" },
        h("span", { class: "dim" }, "Manual order: " + combat.order.map(id => { const c = B.getCombatant(combat, id); return c ? c.name : id; }).join(" → ")),
        h("button", { class: "small", onclick: () => { combat.order = []; save(); render(); } }, "Reset to Dex order")));
    }
    const opponents = combat.combatants.filter(c => c.status === "active" && !actors.includes(c) && (side === null || c.side !== side));
    for (const cb of actors) {
      if (cb.status !== "active") continue;
      const ap = h("div", { class: "panel" });
      ap.append(h("b", null, cb.name + " "), h("span", { class: "dim" }, "combat move " + B.combatMoveFt(cb) + " ft/round"));
      if (cb.pendingSpell) {
        const spName = cb.pendingSpell.name;
        ap.append(h("div", { class: "row" },
          h("span", { class: "warn-text" }, "Declared spell pending: " + spName + " (LOST if damaged before it resolves)"),
          h("button", { class: "small", onclick: () => { B.clearPendingSpell(combat, cb.id); S.logRolls(state, "combat", "Round " + combat.round + " — " + cb.name + " casts " + spName, [{ expr: "-", rolled: "-", modsDetail: "spell resolves", verdict: spName }]); save(); render(); } }, "Resolve spell now")));
      }
      const tgtSel = sel(opponents.map(c => ({ value: c.id, label: c.name + " (AC " + R.acDisplay(c.acAsc) + ", HP " + c.hp + ")" })), opponents[0] ? opponents[0].id : "");
      const atkSel = sel((cb.attacks && cb.attacks.length ? cb.attacks : [{ weapon: "weapon", toHit: 0, damage: "1d6" }]).map((a, i) => ({ value: String(i), label: a.weapon + " (+" + (a.toHit || 0) + ", " + (a.damage || "?") + ")" })), "0");
      const modLabel = input(""), modVal = input(0, null, "number");
      const subdual = h("input", { type: "checkbox" });
      ap.append(h("div", { class: "row" },
        field("Target", tgtSel),
        field("Attack", atkSel),
        field("Extra mod label", modLabel),
        field("Extra mod", modVal),
        h("span", null, "Subdual ", subdual),
        h("button", { class: "small primary", onclick: () => {
          const extraMods = [];
          if (modLabel.value && +modVal.value) extraMods.push({ label: modLabel.value, value: +modVal.value });
          B.resolveAttack(state, combat, { attackerId: cb.id, targetId: tgtSel.value, attackIndex: +atkSel.value, extraMods, subdual: subdual.checked }, rng);
          save(); render();
        } }, "Roll attack"),
        ph !== "loserActs" ? h("button", { class: "small", onclick: () => { B.markHeld(combat, cb.id); save(); render(); } }, "Hold") : null,
      ));
      ap.append(h("div", { class: "row" }, field("Position note", input(cb.positionNote || "", v => { cb.positionNote = v; save(); }))));
      const undeadTargets = combat.combatants.filter(c => c.isUndead && c.side !== cb.side && c.status === "active");
      if (undeadTargets.length) {
        const tu = sel(undeadTargets.map(c => ({ value: c.id, label: c.name + (c.turnedThisEncounter ? " (already turned this encounter)" : "") })), undeadTargets[0].id);
        const tuTgt = input(7, null, "number");
        ap.append(h("div", { class: "row" },
          h("span", null, "Turn undead vs "), field("", tu), field("target ≤ (2d6)", tuTgt),
          h("button", { class: "small", onclick: () => { B.turnUndead(state, combat, cb.id, tu.value, rng, { target: +tuTgt.value }); save(); render(); } }, "Turn undead")));
      }
      ap.append(h("div", { class: "row" },
        h("button", { class: "small", onclick: () => { B.moraleCheck(state, combat, cb.id, rng, {}); save(); render(); } }, "Morale check (2d6 ≤ 7)")));
      panel.append(ap);
    }
    const koTargets = combat.combatants.filter(c => c.status === "ko");
    if (koTargets.length) {
      const st = sel(koTargets.map(c => ({ value: c.id, label: c.name })));
      const helpers = actors.filter(a => a.status === "active");
      const helper = sel(helpers.map(c => ({ value: c.id, label: c.name })));
      panel.append(h("div", { class: "row" },
        h("span", null, "Stabilize downed:"), field("", st), field("helper (consumes helper's round)", helper),
        h("button", { class: "small", onclick: () => { if (st.value && helper.value) { B.stabilize(combat, st.value, helper.value); save(); render(); } } }, "Stabilize")));
    }
    panel.append(h("div", { class: "row" },
      h("button", { class: "primary", onclick: () => { B.advancePhase(combat); save(); render(); } }, "End " + ph + " → next phase"),
      h("button", { onclick: () => { B.bleedTick(state, combat); save(); render(); } }, "Bleed tick (−1 HP to downed)"),
      ph === "holdersAct" ? h("button", { class: "primary", onclick: () => { B.endRound(state, combat); save(); render(); } }, "End round → bleed tick + round " + (combat.round + 1)) : null));
  }

  main.append(panel);
  main.append(h("div", { class: "row" },
    h("button", { onclick: () => { B.advanceTurn(state, combat); save(); render(); } }, "Advance 1 turn (10 min" + (state.settings.bleedMode === "turn" ? ", bleeds downed" : "") + ")"),
    h("button", { class: "danger", onclick: () => { if (confirm("End this encounter? It is archived to Saved encounters; rolls remain in the log.")) { S.archiveCombat(state); save(); render(); } } }, "End encounter (archive)")));
}

function renderCombatSetup(main, combat) {
  main.append(h("h3", null, "Add to encounter"));
  const row = h("div", { class: "row" });
  for (const p of partyActive()) {
    if (combat.combatants.some(c => c.name === p.name)) continue;
    row.append(h("button", { class: "small", onclick: () => {
      B.addCombatant(combat, { name: p.name, side: "party", hp: p.hp, hpMax: p.hpMax, acAsc: p.ac, attacks: p.attacks || [], move: p.move, dex: p.attrs ? p.attrs.dex : 10, con: p.attrs ? p.attrs.con : 10, level: p.level || 1, saveTarget: p.saves ? p.saves.target : 15 });
      save(); render();
    } }, "+ " + p.name));
  }
  main.append(row);
  const nm = input(""), hd = input("", null, "number"), ac = input(10, null, "number"), hp = input(1, null, "number"),
    dmg = input("1d6"), mv = input(12, null, "number"), sv = input("", null, "number"), cnt = input(1, null, "number");
  const undead = h("input", { type: "checkbox" });
  const f = h("div", { class: "panel" });
  f.append(h("div", { class: "row" },
    field("Monster name", nm), field("HD", hd), field("AC (asc)", ac), field("HP", hp),
    field("Damage", dmg), field("Move", mv), field("Save target", sv), field("Count (mob)", cnt)));
  f.append(h("div", { class: "row" }, h("span", null, "Undead ", undead),
    h("button", { class: "small primary", onclick: () => {
      B.addCombatant(combat, {
        name: nm.value || "monster", side: "enemy", hd: +hd.value || 1, acAsc: +ac.value || 10,
        hp: +hp.value || 1, hpMax: +hp.value || 1, attacks: [{ weapon: "attack", toHit: 0, damage: dmg.value || "1d6" }],
        move: +mv.value || 12, saveTarget: sv.value === "" ? null : +sv.value, count: +cnt.value || 1, isUndead: undead.checked,
      });
      save(); render();
    } }, "+ Add monster")));
  main.append(f);
  const list = h("div", { class: "row" });
  for (const cb of combat.combatants) {
    list.append(h("button", { class: "small danger", onclick: () => { combat.combatants.splice(combat.combatants.indexOf(cb), 1); save(); render(); } }, "✕ " + cb.name));
  }
  main.append(list);

  main.append(h("h3", null, "Encounter templates (save enemy setup, re-add later)"));
  const templates = state.encounterTemplates || [];
  const tName = input("");
  const tSel = sel([{ value: "", label: "(choose template)" }].concat(templates.map(t => ({ value: t.name, label: t.name + " (" + t.monsters.length + " monsters)" }))), "");
  main.append(h("div", { class: "row" },
    field("New template name", tName),
    h("button", { class: "small", onclick: () => { if (tName.value) { B.saveEncounterTemplate(state, tName.value, combat); save(); render(); } } }, "Save current enemies as template"),
    field("Template", tSel),
    h("button", { class: "small primary", onclick: () => { if (tSel.value) { B.applyEncounterTemplate(state, combat, tSel.value); save(); render(); } } }, "Add template monsters"),
    h("button", { class: "small danger", onclick: () => { if (tSel.value) { B.deleteEncounterTemplate(state, tSel.value); save(); render(); } } }, "Delete template")));
}

/* ---- continued: tables, roll log, data ---- */

function renderTables(main) {
  main.append(h("h2", null, "Table generators — data-driven (transcribe tables from your module PDFs here)"));
  const names = Object.keys(state.tables);
  const row = h("div", { class: "row" });
  row.append(field("Table", sel([{ value: "", label: "(new table)" }].concat(names.map(n => ({ value: n, label: n }))), selTable || "", v => { selTable = v || null; render(); })));
  row.append(h("button", { class: "small primary", onclick: () => {
    const n = "Table " + (names.length + 1);
    state.tables[n] = { name: n, die: "d20", columns: [], rows: [{ lo: 1, hi: 20, result: "" }] };
    selTable = n; save(); render();
  } }, "+ New table"));
  row.append(h("button", { class: "small", onclick: () => download("tables.json", T.tablesJSON(state), "application/json") }, "Export tables JSON"));
  const imp = h("input", { type: "file", accept: "application/json" });
  imp.addEventListener("change", async () => {
    const f = imp.files[0]; if (!f) return;
    try { T.importTablesJSON(state, await f.text()); save(); render(); } catch (e) { alert("Import failed: " + e.message); }
  });
  row.append(h("label", null, "Import tables JSON ", imp));
  main.append(row);

  if (selTable && state.tables[selTable]) renderTableEditor(main, state.tables[selTable]);
  else if (names.length) main.append(h("div", { class: "panel dim" }, "Select a table to edit."));
  else main.append(h("div", { class: "panel dim" }, "No tables yet — by design. The module PDFs are not bundled: create tables here and transcribe rows from your PDFs."));

  renderGenerators(main);
}

function renderTableEditor(main, t) {
  const panel = h("div", { class: "panel" });
  panel.append(h("div", { class: "row" },
    field("Name", input(t.name, v => { const old = selTable; if (old !== v) { delete state.tables[old]; state.tables[v] = t; selTable = v; } t.name = v; save(); })),
    field("Die", input(t.die || "d20", v => { t.die = v; save(); render(); })),
    field("Columns (comma list, optional)", input((t.columns || []).map(c => (typeof c === "string" ? c : c.key)).join(", "), v => { t.columns = v.split(",").map(s => s.trim()).filter(Boolean).map(c => ({ key: c, label: c })); save(); })),
  ));
  panel.append(h("h3", null, "Rows"));
  const tbl = h("table");
  tbl.append(h("tr", null, ["lo", "hi", "result", "sub-table", "revealed", ""].map(x => h("th", null, x))));
  (t.rows || []).forEach((r, i) => {
    const tr = h("tr");
    tr.append(
      h("td", null, input(r.lo, v => { r.lo = +v; save(); render(); }, "number")),
      h("td", null, input(r.hi, v => { r.hi = +v; save(); render(); }, "number")),
      h("td", null, input(r.result != null ? r.result : "", v => { r.result = v; save(); })),
      h("td", null, input(r.subtable || "", v => { r.subtable = v || null; save(); })),
      h("td", null, h("input", { type: "checkbox", checked: !!r.revealed, onchange: () => { r.revealed = !r.revealed; save(); } })),
      h("td", null, h("button", { class: "small danger", onclick: () => { t.rows.splice(i, 1); save(); render(); } }, "✕")),
    );
    tbl.append(tr);
  });
  panel.append(tbl);
  const lo = input(1, null, "number"), hi = input(1, null, "number"), res = input("");
  panel.append(h("div", { class: "row" },
    field("lo", lo), field("hi", hi), field("result", res),
    h("button", { class: "small", onclick: () => { (t.rows = t.rows || []).push({ lo: +lo.value, hi: +hi.value, result: res.value, revealed: false }); save(); render(); } }, "+ Add row")));
  const v = T.validateTable(t);
  if (v.errors.length) panel.append(h("div", { class: "err" }, "Validation errors: " + v.errors.join(" | ")));
  else panel.append(h("div", { class: "ok-text" }, "Ranges OK (no gaps/overlaps)." + (v.warnings.length ? " Warnings: " + v.warnings.join(" | ") : "")));
  panel.append(h("button", { class: "small danger", onclick: () => { if (confirm("Delete table " + t.name + "?")) { delete state.tables[selTable]; selTable = null; save(); render(); } } }, "Delete table"));
  main.append(panel);
}

function renderGenerators(main) {
  main.append(h("h2", null, "Generators (every run prints a full roll call into the Roll Log)"));
  const g = h("div", { class: "cols" });

  const wild = h("div", { class: "panel" });
  wild.append(h("h3", null, "Wilderness encounter"));
  const region = input(""), wExpr = input((state.tableConfig.wilderness && state.tableConfig.wilderness.checkExpr) || "1 on d6"), wPer = input((state.tableConfig.wilderness && state.tableConfig.wilderness.checkPer) || "turn");
  wild.append(h("div", { class: "row" }, field("Region", region), field("Check", wExpr), field("Per", wPer)));
  const wRes = h("div", { class: "mono" });
  wild.append(h("div", { class: "row" }, h("button", { class: "small primary", onclick: () => {
    const r = T.runWildernessEncounter(state, rng, { region: region.value, checkExpr: wExpr.value, checkPer: wPer.value, tableName: region.value ? "Wilderness — " + region.value : null });
    wRes.textContent = r.encounter ? "ENCOUNTER: " + (r.result != null ? r.result : "(roll on table 'Wilderness — " + region.value + "')") : "no encounter this check";
    save(); render();
  } }, "Roll encounter check"), wRes));
  g.append(wild);

  const dun = h("div", { class: "panel" });
  dun.append(h("h3", null, "Dungeon wandering monster"));
  const lvl = input(1, null, "number"), interval = input((state.tableConfig.dungeon && state.tableConfig.dungeon.checkIntervalTurns) || 3, null, "number"), dExpr = input((state.tableConfig.dungeon && state.tableConfig.dungeon.checkExpr) || "1 on d6");
  dun.append(h("div", { class: "row" }, field("Level", lvl), field("Check every (turns)", interval), field("Check", dExpr)));
  const dRes = h("div", { class: "mono" });
  dun.append(h("div", { class: "row" }, h("button", { class: "small primary", onclick: () => {
    const lv = +lvl.value || 1;
    const r = T.runDungeonWandering(state, rng, { level: lv, intervalTurns: +interval.value || 3, checkExpr: dExpr.value, turnsSinceCheck: +interval.value || 3, tableName: "Dungeon level " + lv });
    dRes.textContent = r.checked ? (r.result != null ? "MONSTER: " + r.result : "check rolled — no result") : "no check due this turn";
    save(); render();
  } }, "Check now"), dRes));
  g.append(dun);

  const tre = h("div", { class: "panel" });
  tre.append(h("h3", null, "Treasure"));
  const ttype = input("Treasure A");
  tre.append(h("div", { class: "row" }, field("Treasure type / table name", ttype)));
  const tRes = h("div", { class: "mono" });
  tre.append(h("div", { class: "row" }, h("button", { class: "small primary", onclick: () => {
    const r = T.runTreasure(state, rng, { type: ttype.value, tableName: ttype.value });
    tRes.textContent = r.result != null ? "TREASURE: " + r.result : "(no table '" + ttype.value + "' yet)";
    save(); render();
  } }, "Roll treasure"), tRes));
  g.append(tre);

  const rum = h("div", { class: "panel" });
  rum.append(h("h3", null, "Rumors (revealed rumors are not given twice)"));
  const rumorTables = Object.keys(state.tables);
  const rSel = sel(rumorTables.map(n => ({ value: n, label: n })), rumorTables[0] || "");
  rum.append(h("div", { class: "row" }, field("Rumor table", rSel)));
  const rRes = h("div", { class: "mono" });
  rum.append(h("div", { class: "row" }, h("button", { class: "small primary", onclick: () => {
    if (!rSel.value) return;
    try {
      const r = T.runRumor(state, rng, { tableName: rSel.value });
      rRes.textContent = r.exhausted ? "all rumors in '" + rSel.value + "' already revealed" : "RUMOR: " + r.result;
      save(); render();
    } catch (e) { alert(e.message); }
  } }, "Give rumor"), rRes));
  g.append(rum);

  main.append(g);
}

function renderLog(main) {
  main.append(h("h2", null, "Roll log (append-only; every roll shows what, target, modifiers, result)"));
  main.append(h("div", { class: "row" },
    h("button", { class: "small", onclick: () => download("roll-log.md", S.rollLogMarkdown(state), "text/markdown") }, "Export markdown"),
    h("button", { class: "small", onclick: () => { if (navigator.clipboard) navigator.clipboard.writeText(S.rollLogMarkdown(state)); } }, "Copy markdown"),
    h("button", { class: "small danger", onclick: () => { if (confirm("Clear the entire roll log?")) { state.rollLog = []; save(); render(); } } }, "Clear log")));
  const entries = state.rollLog.slice().reverse();
  if (!entries.length) main.append(h("div", { class: "panel dim" }, "No rolls yet."));
  for (const e of entries) {
    const box = h("div", { class: "logentry" });
    box.append(h("div", { class: "head" }, e.heading + "  —  " + e.date + (e.round != null ? " (round " + e.round + ")" : "")));
    for (const r of e.rolls) {
      let line = r.expr;
      if (r.target != null) line += " — target " + r.target;
      if (r.modsDetail) line += " (" + r.modsDetail + ")";
      line += " — rolled " + (Array.isArray(r.rolled) ? r.rolled.join("+") : r.rolled);
      if (r.total != null && r.total !== r.rolled) line += " → " + r.total;
      if (r.verdict) line += " → " + r.verdict;
      const cls = /HIT|SAVED|TURNED|ENCOUNTER|MONSTER|PASSES/.test(String(r.verdict)) ? "hit" : /MISS|FAILED|INSTANT DEATH|DEAD|LOST|blocked/.test(String(r.verdict)) ? "miss" : "";
      box.append(h("div", { class: "logline " + cls }, line));
    }
    main.append(box);
  }
}

function renderData(main) {
  main.append(h("h2", null, "Data — import / export"));
  main.append(h("div", { class: "panel" },
    h("p", { class: "dim" }, "State autosaves to browser localStorage on every change, and exports/imports as a single campaign JSON file. Markdown exports are formatted to paste into your own state files — if the app and your state files ever disagree, the state files win.")));
  main.append(h("div", { class: "row" },
    h("button", { class: "primary small", onclick: () => download("campaign.json", S.exportCampaignJSON(state), "application/json") }, "Download campaign.json")));
  const imp = h("input", { type: "file", accept: "application/json" });
  imp.addEventListener("change", async () => {
    const f = imp.files[0]; if (!f) return;
    try { state = S.importCampaignJSON(await f.text()); save(); render(); }
    catch (e) { alert("Import failed: " + e.message); }
  });
  main.append(h("div", { class: "row" }, h("label", null, "Load campaign.json ", imp)));

  main.append(h("h3", null, "Markdown export (paste into your state files)"));
  main.append(h("div", { class: "row" },
    h("button", { class: "small", onclick: () => download("campaign.md", S.campaignMarkdown(state), "text/markdown") }, "Campaign manager"),
    h("button", { class: "small", onclick: () => download("combat.md", S.combatMarkdown(state), "text/markdown") }, "Combat"),
    h("button", { class: "small", onclick: () => download("tables.md", S.tablesMarkdown(state), "text/markdown") }, "Tables"),
    h("button", { class: "small", onclick: () => download("roll-log.md", S.rollLogMarkdown(state), "text/markdown") }, "Roll log"),
    h("button", { class: "small", onclick: () => download("full-export.md", S.fullMarkdown(state), "text/markdown") }, "Everything"),
    h("button", { class: "small primary", onclick: () => {
      const brief = S.gmBriefMarkdown(state);
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(brief);
      else download("gm-brief.md", brief, "text/markdown");
    } }, "Copy GM brief (paste into AI Referee chat)"),
    h("button", { class: "small", onclick: () => download("gm-brief.md", S.gmBriefMarkdown(state), "text/markdown") }, "Download GM brief")));

  main.append(h("h3", null, "XP advancement table (enter from your rulebook — left blank by default)"));
  const xt = h("table");
  xt.append(h("tr", null, ["Level", "XP", ""].map(x => h("th", null, x))));
  (state.xpTable || []).forEach((r, i) => {
    xt.append(h("tr", null,
      h("td", null, input(r.level, v => { r.level = +v; save(); }, "number")),
      h("td", null, input(r.xp, v => { r.xp = +v; save(); }, "number")),
      h("td", null, h("button", { class: "small danger", onclick: () => { state.xpTable.splice(i, 1); save(); render(); } }, "✕"))));
  });
  main.append(xt);
  main.append(h("button", { class: "small", onclick: () => { state.xpTable.push({ level: state.xpTable.length ? state.xpTable[state.xpTable.length - 1].level + 1 : 2, xp: 0 }); save(); render(); } }, "+ Add level threshold"));

  main.append(h("h3", null, "Spell reference (enter spells: name, level, range, duration, description)"));
  const sb = h("table");
  sb.append(h("tr", null, ["Name", "Level", "Range", "Duration", "Description", ""].map(x => h("th", null, x))));
  for (const [name, sp] of Object.entries(state.spellbook || {})) {
    sb.append(h("tr", null,
      h("td", null, h("b", null, name)),
      h("td", null, String(sp.level)),
      h("td", null, sp.range || ""),
      h("td", null, sp.duration || ""),
      h("td", null, sp.description || ""),
      h("td", null, h("button", { class: "small danger", onclick: () => { S.deleteSpell(state, name); save(); render(); } }, "✕"))));
  }
  main.append(sb);
  const sName = input(""), sLvl = input(1, null, "number"), sRange = input(""), sDur = input(""), sDesc = input("");
  main.append(h("div", { class: "row" },
    field("Name", sName), field("Level", sLvl), field("Range", sRange), field("Duration", sDur), field("Description", sDesc),
    h("button", { class: "small primary", onclick: () => { if (sName.value) { S.addSpell(state, { name: sName.value, level: +sLvl.value || 1, range: sRange.value, duration: sDur.value, description: sDesc.value }); save(); render(); } } }, "+ Add spell")));

  main.append(h("h3", null, "Settings"));
  main.append(h("div", { class: "row" },
    field("Bleed-out ticker", sel([["round", "per combat round (default)"], ["turn", "per 10-minute turn (advance-turn button bleeds downed)"]], state.settings.bleedMode || "round", v => { state.settings.bleedMode = v; save(); render(); }))));

  main.append(h("h3", null, "Danger zone"));
  main.append(h("button", { class: "small danger", onclick: () => { if (confirm("Reset everything to the seed campaign data? Current state is lost.")) { state = S.newCampaign(); save(); render(); } } }, "Reset to seed data"));
}

render();

document.addEventListener("keydown", (e) => {
  const tag = (e.target && e.target.tagName) || "";
  if (/INPUT|TEXTAREA|SELECT/.test(tag)) return;
  const map = { "1": "campaign", "2": "combat", "3": "tables", "4": "log", "5": "data" };
  if (map[e.key]) { tab = map[e.key]; render(); }
});

if (typeof navigator !== "undefined" && "serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
