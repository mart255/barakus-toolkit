import test from "node:test";
import assert from "node:assert/strict";
import * as S from "../js/state.js";
import * as C from "../js/calendar.js";
import * as R from "../js/rules.js";
import { seedCampaign } from "../js/seed.js";

test("seed: Orion AC 18 with breakdown, move 9 standard / 3 full load", () => {
  const s = seedCampaign();
  const orion = s.party.find(p => p.name.startsWith("Orion"));
  assert.equal(orion.ac, 18);
  assert.deepEqual(orion.acBreakdown, { plate: 6, shield: 1, dex: 1 });
  assert.equal(R.acDisplay(orion.ac), "1[18]");
  assert.equal(R.profileMove(orion.encumbranceProfiles.standard), 9);
  assert.equal(R.profileMove(orion.encumbranceProfiles.fullLoad), 3);
  const gilda = s.party.find(p => p.name === "Gilda Wayentree");
  assert.equal(R.acDisplay(gilda.ac), "6[13]");
  assert.equal(gilda.status, "not-yet-met");
  const thaddeus = s.party.find(p => p.name === "Thaddeus");
  assert.equal(thaddeus.status, "active");
});

test("seed: wealth 178 gp + 90 sp cash, 3000 gp letters of credit separate, calendar 27 Daan 3517, hooks available", () => {
  const s = seedCampaign();
  assert.equal(s.ledger.cashGp, 178);
  assert.equal(s.ledger.cashSp, 90);
  assert.equal(s.ledger.lettersOfCredit.reduce((a, x) => a + x.gp, 0), 3000);
  assert.equal(C.formatDate(s.calendar), "27 Daan 3517");
  assert.ok(s.hooks.length >= 11);
  assert.ok(s.hooks.every(h => h.status === "available"));
  assert.ok(s.hooks.some(h => h.title.includes("Gilda Wayentree")));
  assert.deepEqual(s.tables, {});
});

test("ledger: 178 gp minus 60 gp lodging → 118 gp; LOC not counted as cash", () => {
  const s = seedCampaign();
  S.postTransaction(s, { gp: -60, sp: 0, category: "lodging", note: "King's Road Inn, first month" });
  assert.equal(s.ledger.cashGp, 118);
  assert.equal(s.ledger.cashSp, 90);
  assert.equal(s.ledger.lettersOfCredit.reduce((a, x) => a + x.gp, 0), 3000);
  const t = s.ledger.transactions[s.ledger.transactions.length - 1];
  assert.equal(t.date, "27 Daan 3517");
  assert.equal(t.category, "lodging");
});

test("ledger: redeeming a letter of credit moves gp into cash", () => {
  const s = seedCampaign();
  S.redeemLetterOfCredit(s, 0);
  assert.equal(s.ledger.cashGp, 178 + 1500);
  assert.equal(s.ledger.lettersOfCredit.reduce((a, x) => a + x.gp, 0), 1500);
});

test("XP award to Orion applies +5%: 100 → 105", () => {
  const s = seedCampaign();
  const a = S.awardXp(s, "Orion, son of Arnas", 100);
  assert.equal(a.applied, 105);
  const orion = s.party.find(p => p.name.startsWith("Orion"));
  assert.equal(orion.xp, 105);
});

test("export/import JSON round-trips the full campaign without loss", () => {
  const s = seedCampaign();
  S.postTransaction(s, { gp: -60, category: "lodging", note: "inn" });
  S.awardXp(s, "Orion, son of Arnas", 100);
  S.logRolls(s, "combat", "test roll", [{ expr: "d20", rolled: 17, target: 12, modsDetail: "AC 13", verdict: "HIT" }]);
  const json = S.exportCampaignJSON(s);
  const s2 = S.importCampaignJSON(json);
  assert.equal(S.exportCampaignJSON(s2), json);
  assert.deepEqual(JSON.parse(json), JSON.parse(S.exportCampaignJSON(s2)));
});

test("roll log markdown export: one line per roll, timestamped with in-world date", () => {
  const s = seedCampaign();
  S.logRolls(s, "combat", "Attack: Orion vs goblin", [
    { expr: "d20 attack roll", rolled: 17, target: 12, modsDetail: "AC 13, +3 to-hit, -1 range", verdict: "HIT" },
    { expr: "Damage: 1d8+4", rolled: "6+4", total: 10, verdict: "10 damage" },
  ]);
  const md = S.rollLogMarkdown(s);
  assert.ok(md.includes("# Roll Log"));
  assert.ok(md.includes("[27 Daan 3517 | combat]"));
  assert.ok(md.includes("target 12"));
  assert.ok(md.includes("rolled 17"));
  assert.ok(md.includes("10 damage"));
});

test("module markdown exports contain their sections", () => {
  const s = seedCampaign();
  const camp = S.campaignMarkdown(s);
  assert.ok(camp.includes("## Party") && camp.includes("Orion, son of Arnas"));
  assert.ok(camp.includes("## Ledger") && camp.includes("178 gp"));
  assert.ok(camp.includes("## Hooks"));
  assert.ok(camp.includes("27 Daan 3517"));
  const tables = S.tablesMarkdown(s);
  assert.ok(tables.includes("# Tables"));
  const combat = S.combatMarkdown(s);
  assert.ok(combat.includes("# Combat"));
});

test("import rejects non-campaign JSON", () => {
  assert.throws(() => S.importCampaignJSON("{\"foo\": 1}"));
  assert.throws(() => S.importCampaignJSON("not json"));
});
