import test from "node:test";
import assert from "node:assert/strict";
import * as S from "../js/state.js";
import * as B from "../js/combat.js";

test("GM brief contains date, party, purse, hooks, and recent roll lines for pasting into an AI session", () => {
  const s = S.newCampaign();
  S.logRolls(s, "combat", "Round 1 — Attack: Orion vs goblin", [
    { expr: "d20 attack roll", rolled: 17, target: 12, modsDetail: "AC 13, +3, -1 range", verdict: "HIT" },
  ]);
  S.postTransaction(s, { gp: -60, category: "lodging", note: "King's Road Inn" });
  const combat = B.createCombat("Goblin fight");
  s.combat = combat;
  B.addCombatant(combat, { name: "Orion", side: "party", hp: 9, hpMax: 9, acAsc: 18, dex: 18, con: 13, level: 1, attacks: [{ weapon: "+1 magic bastard sword", toHit: 3, damage: "1d8+4" }] });
  B.addCombatant(combat, { name: "goblin", side: "enemy", hp: 4, hpMax: 4, acAsc: 13, hd: 1, con: 9, level: 1 });
  const brief = S.gmBriefMarkdown(s);
  assert.ok(brief.includes("# GM brief — 27 Daan 3517"));
  assert.ok(brief.includes("**Orion, son of Arnas**") && brief.includes("AC 1[18]"));
  assert.ok(brief.includes("118 gp, 90 sp cash; 3000 gp in letters of credit"), "brief reflects posted lodging: 178−60=118");
  assert.ok(brief.includes("Open hooks (12)") && brief.includes("Goblin tower"));
  assert.ok(brief.includes("Active combat: Goblin fight — round 1, phase surprise"));
  assert.ok(brief.includes("goblin [enemy] HP 4/4, AC 6[13]"));
  assert.ok(brief.includes("rolled 17 → HIT"));
  assert.ok(brief.includes("+1 magic bastard sword +3/1d8+4"));
});

test("GM brief respects lastRolls limit", () => {
  const s = S.newCampaign();
  for (let i = 0; i < 40; i++) S.logRolls(s, "tables", "roll " + i, [{ expr: "d6", rolled: 3, verdict: "x" }]);
  const brief = S.gmBriefMarkdown(s, { lastRolls: 5 });
  assert.ok(brief.includes("Last 5 roll-log entries"));
  assert.ok(!brief.includes("roll 34"));
  assert.ok(brief.includes("roll 39"));
});
