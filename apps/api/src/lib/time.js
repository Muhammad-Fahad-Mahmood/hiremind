// Dates and times as people mean them: "2026-12-18 11:00" in APP_TIMEZONE (Asia/Karachi by default).
import { config } from '../config.js';

const parts = (d, tz) => Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  .formatToParts(d).filter((p) => p.type !== 'literal').map((p) => [p.type, p.value]));

// Local date ("YYYY-MM-DD") and time ("HH:MM") in the zone → a UTC Date.
export function zonedToUtc(date, time, tz = config.APP_TIMEZONE) {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  const p = parts(new Date(guess), tz);
  const asLocal = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
  return new Date(guess - (asLocal - guess));
}

// A UTC Date → { date: "YYYY-MM-DD", time: "HH:MM" } in the zone.
export function utcToZoned(d, tz = config.APP_TIMEZONE) {
  const p = parts(d, tz);
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}
