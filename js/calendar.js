export const DEFAULT_MONTH_NAMES = [
  "Firstmonth (unnamed)",
  "Secondmonth (unnamed)",
  "Thirdmonth (unnamed)",
  "Eostre (Fourthmonth)",
  "Fifthmonth (unnamed)",
  "Daan (Sixthmonth)",
  "Seventhmonth (unnamed)",
  "Hummidos (Eighthmonth)",
  "Mithrond (Ninthmonth)",
  "Tenthmonth (unnamed)",
  "Eleventhmonth (unnamed)",
  "Twelfthmonth (unnamed)",
];

export function defaultCalendarConfig() {
  return {
    daysPerMonth: 30,
    monthsPerYear: 12,
    watchMinutes: 240,
    turnMinutes: 10,
    monthNames: DEFAULT_MONTH_NAMES.slice(),
  };
}

export function defaultCalendar() {
  return {
    day: 27,
    month: 6,
    year: 3517,
    minuteOfDay: 18 * 60,
    start: { day: 27, month: 6, year: 3517, minuteOfDay: 18 * 60 },
    config: defaultCalendarConfig(),
  };
}

export function monthName(cal, monthIndex1) {
  const names = (cal.config && cal.config.monthNames) || DEFAULT_MONTH_NAMES;
  const raw = names[(monthIndex1 - 1) % names.length] || ("Month " + monthIndex1);
  return raw.split(" (")[0];
}

export function formatDate(cal, withTime) {
  const name = monthName(cal, cal.month);
  let s = cal.day + " " + name + " " + cal.year;
  if (withTime) s += " " + formatTime(cal.minuteOfDay);
  return s;
}

export function formatTime(minuteOfDay) {
  const h = Math.floor(minuteOfDay / 60);
  const m = minuteOfDay % 60;
  return String(h).padStart(2, "0") + ":" + String(m).padStart(2, "0");
}

function totalMinutes(cal) {
  const c = cal.config;
  return (((cal.year * c.monthsPerYear) + (cal.month - 1)) * c.daysPerMonth + (cal.day - 1)) * 24 * 60 + cal.minuteOfDay;
}

function startMinutes(cal) {
  const s = cal.start || { day: 27, month: 6, year: 3517, minuteOfDay: 0 };
  const c = cal.config;
  return (((s.year * c.monthsPerYear) + (s.month - 1)) * c.daysPerMonth + (s.day - 1)) * 24 * 60 + (s.minuteOfDay || 0);
}

export function advanceCalendar(cal, minutes) {
  const c = cal.config;
  let t = totalMinutes(cal) + minutes;
  const minPerDay = 24 * 60;
  const minPerMonth = c.daysPerMonth * minPerDay;
  const minPerYear = c.monthsPerYear * minPerMonth;
  cal.year = Math.floor(t / minPerYear);
  t -= cal.year * minPerYear;
  cal.month = Math.floor(t / minPerMonth) + 1;
  t -= (cal.month - 1) * minPerMonth;
  cal.day = Math.floor(t / minPerDay) + 1;
  t -= (cal.day - 1) * minPerDay;
  cal.minuteOfDay = t;
  return cal;
}

export function advanceTurn(cal) {
  return advanceCalendar(cal, cal.config.turnMinutes || 10);
}

export function advanceWatch(cal) {
  return advanceCalendar(cal, cal.config.watchMinutes || 240);
}

export function advanceDay(cal) {
  return advanceCalendar(cal, 24 * 60);
}

export function advanceWeek(cal) {
  return advanceCalendar(cal, 7 * 24 * 60);
}

export function elapsedSinceStart(cal) {
  const diff = totalMinutes(cal) - startMinutes(cal);
  const days = Math.floor(diff / (24 * 60));
  const rem = diff % (24 * 60);
  const hours = Math.floor(rem / 60);
  const mins = rem % 60;
  return { totalMinutes: diff, days, hours, minutes: mins };
}

export function formatElapsed(cal) {
  const e = elapsedSinceStart(cal);
  const parts = [];
  if (e.days) parts.push(e.days + "d");
  if (e.hours) parts.push(e.hours + "h");
  if (e.minutes && !e.days) parts.push(e.minutes + "m");
  return parts.length ? parts.join(" ") : "0m";
}
