import test from "node:test";
import assert from "node:assert/strict";
import * as C from "../js/calendar.js";
import { seedCampaign } from "../js/seed.js";

test("seed date is 27 Daan 3517 and displays with the custom month name", () => {
  const cal = seedCampaign().calendar;
  assert.equal(cal.day, 27);
  assert.equal(cal.month, 6);
  assert.equal(cal.year, 3517);
  assert.equal(C.formatDate(cal), "27 Daan 3517");
  assert.equal(C.monthName(cal, 4), "Eostre");
  assert.equal(C.monthName(cal, 8), "Hummidos");
  assert.equal(C.monthName(cal, 9), "Mithrond");
});

test("advancing 24 hours from 27 Daan 3517 rolls to 28 Daan 3517", () => {
  const cal = seedCampaign().calendar;
  C.advanceCalendar(cal, 24 * 60);
  assert.equal(C.formatDate(cal), "28 Daan 3517");
});

test("day rollover crosses month boundary with 30-day months", () => {
  const cal = seedCampaign().calendar;
  cal.day = 30; cal.month = 6; cal.minuteOfDay = 23 * 60;
  C.advanceCalendar(cal, 60); // +1 hour → next day
  assert.equal(cal.day, 1);
  assert.equal(cal.month, 7);
  assert.equal(C.monthName(cal, 7).includes("Seventhmonth"), true);
});

test("turn / watch / day / week / custom advances", () => {
  const cal = seedCampaign().calendar;
  C.advanceTurn(cal);
  assert.equal(cal.minuteOfDay, 18 * 60 + 10);
  C.advanceWatch(cal);
  assert.equal(cal.minuteOfDay, 18 * 60 + 10 + 240);
  C.advanceDay(cal);
  assert.equal(cal.day, 28);
  C.advanceWeek(cal);
  assert.equal(cal.day, 5);
  assert.equal(cal.month, 7);
  C.advanceCalendar(cal, 25 * 60);
  assert.equal(cal.day, 6);
  assert.equal(cal.month, 7);
});

test("elapsed time tracked since campaign start (27 Daan 3517)", () => {
  const cal = seedCampaign().calendar;
  C.advanceCalendar(cal, 26 * 60); // 1 day + 2 hours
  const e = C.elapsedSinceStart(cal);
  assert.equal(e.days, 1);
  assert.equal(e.hours, 2);
  assert.equal(C.formatElapsed(cal), "1d 2h");
});

test("month/year lengths configurable", () => {
  const cal = seedCampaign().calendar;
  cal.config.daysPerMonth = 10;
  cal.day = 10; cal.month = 6; cal.minuteOfDay = 0;
  C.advanceDay(cal);
  assert.equal(cal.day, 1);
  assert.equal(cal.month, 7);
});
