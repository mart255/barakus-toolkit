# Barakus Campaign Toolkit

Local-first, fully offline solo Referee toolkit for a Swords & Wizardry Complete campaign in the
Lost Lands (Endhome / the Lost City of Barakus). One operator, no accounts, no network calls,
no telemetry, no external fonts or CDNs.

## Run it

Serve the folder over HTTP(S) — e.g. enable GitHub Pages on this repo, or run
`python3 -m http.server` in this directory — and open the URL in a browser. (Do not open
`index.html` via `file://`: Chrome blocks ES-module scripts from `file://`.) No build step,
no network calls, fully offline once loaded.

**Mobile (Chrome on Android/iOS):** works as-is over HTTP(S) — ES modules, localStorage,
file download/picker all supported. A web app manifest + service worker (`manifest.webmanifest`,
`sw.js`) make it installable: in Chrome use ⋮ → "Add to Home screen"; after one load it runs
fully offline. State autosaves to `localStorage` per origin and can be exported/imported as a
single `campaign.json` (on iOS Chrome, downloads land in the Files app).

## Modules

- **Campaign** — party roster (PCs, companions, hirelings, animals; `not-yet-met` characters are
  hidden from combat UIs), strict encumbrance calculator with editable per-character load profiles,
  wealth/XP ledger (cash gp/sp separate from letters of credit; XP bonus % applied automatically),
  in-world calendar (seeded 27 Daan 3517; month names editable — only Eostre/Daan/Hummidos/Mithrond
  are pre-filled), hook board with status filter and search.
- **Combat** — Alternate Combat Sequence Method No. 1, exactly: surprise (both sides) → spell
  declaration (lost if the caster is damaged first) → one d6 per side initiative → winner acts or
  holds → loser acts (cannot hold) → holders act → next round. d20 to-hit vs `ascending AC + 1 −
  total bonus`; natural 20 = automatic hit + maximum damage, natural 1 = automatic miss (both
  flagged for extra effects); damage auto-applies; subdual toggle; instant-death / KO / bleed-out
  house rule (`past-0 damage > Con + level` → instant death; otherwise KO at 0, −1 HP/round, dies at
  −level; stabilizing takes one full round); turn undead once per encounter per undead; morale
  checks; per-combatant position notes and a plain-text grid sketch. Every roll is a full roll call
  appended to the persistent roll log.
- **Tables** — data-driven generators (wilderness encounters by region, dungeon wandering monsters
  per level with configurable check interval, treasure, rumors with a "revealed" flag so they are
  not given twice). Tables are entered by the Referee from his own module PDFs — none are bundled or
  fabricated. Range validation rejects gaps/overlaps. Tables import/export as JSON.

## Data layout

Single JSON campaign state (see `js/seed.js` for the exact shape): `party[]`, `calendar`, `ledger[]`,
`hooks[]`, `tables{}`, `rollLog[]`, `combat`, plus `xpTable` (left blank for the Referee to enter).
The Data tab offers one-click markdown export per module (formatted to paste into the Referee's own
state files — if the app and the state files disagree, the state files win) and full JSON
import/export.

## Rules encoded

- Ascending AC: unarmored 10, higher is harder to hit; displayed both ways, e.g. `AC 6[13]`.
- Movement brackets: ≤75 lb → 12, 76–100 → 9, 101–150 → 6, 151–300 → 3. Base load: 10 lb gear +
  1 lb/ration-day + 1 lb/oil pint + 1 lb/torch, plus an itemized list.
- Saves: d20 meet-or-beat class target (15 at level 1); fighters +1 to all saves except vs. spells.
- Cleric with Wis 15+ gets one extra 1st-level slot (Wis 15 → two slots at level 1).
- Strength to-hit/damage bonuses apply only to fighters (house rule), and to missiles.
- XP awards apply the character's XP bonus % automatically.
- The app contains no 5e mechanics; `tests/blacklist.test.mjs` grep-verifies this on every run.

## Extras (beyond v1 acceptance)

- 4d6-drop-lowest attribute roller with a full roll call (Party tab, per character).
- Spell reference (Data tab: name, level, range, duration, description) + per-character memorized
  spells with a "cast" checkbox; exported into the campaign markdown.
- Multiple saved combats: ending an encounter archives it under "Saved encounters" (Resume / delete).
- Encounter templates: save an enemy setup once, re-add it to any new combat.
- Bleed-out ticker can run per round (default) or per 10-minute turn (Settings in Data tab;
  the combat tab's "Advance 1 turn" button moves the in-world clock and bleeds the downed).
- Battle-board quick actions (damage / heal / KO / kill), per-round ↑↓ reorder of the acting order,
  and "End round → bleed tick + next round".
- Keyboard shortcuts: 1–5 switch tabs (Campaign, Combat, Tables, Roll Log, Data).
- Strict campaign-JSON import validation with a readable list of every structural problem.

## Session-log paste example

The Roll Log tab exports markdown formatted to paste straight into a session log:

```
# Roll Log

## Round 1 — Attack: Orion, +1 magic bastard sword vs. goblin  (27 Daan 3517)
- [27 Daan 3517 | combat] Round 1 — Attack: Orion, +1 magic bastard sword vs. goblin — d20 attack roll, target 12 (AC 13, +3 weapon/to-hit, -1 range) — rolled 17 → HIT
- [27 Daan 3517 | combat] Round 1 — Attack: Orion, +1 magic bastard sword vs. goblin — Damage: 1d8+4 — rolled 6+4 → 10 → 10 damage
```

## Tests

```
node --test tests/*.test.mjs
```

70 tests covering the acceptance criteria plus the extras: encumbrance boundaries and Orion's 97/157 lb profiles,
AC display both ways, nat 20 / nat 1 behavior, instant-death math (20 dmg on Con 13 / level 1 / 2 HP
→ past-0 18 > 14), KO + bleed countdown at −level, spell-lost on damage, turn-undead once-per-encounter,
the full round phase order, calendar rollover (27 → 28 Daan 3517), ledger math (178 − 60 = 118 gp,
100 XP → 105 at +5%), rumor non-repetition, range-gap validation, roll-log markdown export,
JSON round-trip, import validation, blacklist grep, and a DOM-shim smoke test that renders every UI tab.

## Files

```
index.html  style.css
js/dice.js      RNG, dice parsing, roll calls
js/rules.js     house-rule math (AC, movement, saves, KO/death, XP)
js/calendar.js  in-world calendar
js/seed.js      §7 seed campaign data
js/state.js     state, localStorage, JSON import/export, markdown export, ledger ops
js/combat.js    combat procedure engine
js/tables.js    table validation + generators
js/app.js       UI
tests/          node:test suite
```
