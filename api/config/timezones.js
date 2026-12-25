// IANA time zone validation and DST-accurate local-time conversion, using Node's built-in ICU data.
export const DEFAULT_TIME_ZONE = "Africa/Algiers";

let supported = null;
const supportedMap = () => {
  if (supported) return supported;
  supported = new Map([["utc", "UTC"]]);
  try {
    for (const tz of Intl.supportedValuesOf("timeZone")) supported.set(tz.toLowerCase(), tz);
  } catch {
    supported.set(DEFAULT_TIME_ZONE.toLowerCase(), DEFAULT_TIME_ZONE);
  }
  return supported;
};

/** Canonical IANA time zone name (e.g. "Europe/Paris", "Africa/Algiers", "UTC"), or null if invalid. */
export function resolveTimeZone(value) {
  const raw = String(value ?? "").trim();
  if (!raw || raw.length > 64 || /\s/.test(raw)) return null;
  const exact = supportedMap().get(raw.toLowerCase());
  if (exact) return exact;
  try {
    const resolved = new Intl.DateTimeFormat("en-US", { timeZone: raw }).resolvedOptions().timeZone;
    return supportedMap().get(resolved.toLowerCase()) || null;
  } catch {
    return null;
  }
}

export const isValidTimeZone = (value) => resolveTimeZone(value) !== null;

const WEEKDAYS = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
const formatters = new Map();
const partsFormatter = (timeZone) => {
  if (!formatters.has(timeZone)) {
    formatters.set(
      timeZone,
      new Intl.DateTimeFormat("en-US", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        weekday: "short",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23",
      })
    );
  }
  return formatters.get(timeZone);
};

/** Calendar date, weekday (0 = Sunday) and wall-clock time of `date` in `timeZone`. */
export function zonedParts(date, timeZone = DEFAULT_TIME_ZONE) {
  const tz = resolveTimeZone(timeZone) || DEFAULT_TIME_ZONE;
  const out = {};
  for (const p of partsFormatter(tz).formatToParts(new Date(date))) {
    if (p.type === "weekday") out.weekday = WEEKDAYS[p.value];
    else if (p.type !== "literal") out[p.type] = Number(p.value);
  }
  return {
    year: out.year,
    month: out.month,
    day: out.day,
    weekday: out.weekday,
    hour: out.hour === 24 ? 0 : out.hour,
    minute: out.minute,
    second: out.second || 0,
  };
}

/**
 * Convert a wall-clock date/time in `timeZone` to a UTC timestamp (ms), handling DST shifts.
 * On a spring-forward gap (a wall time that does not exist in that zone), returns null.
 */
export function zonedWallTimeToUtc(year, month, day, hour, minute, timeZone = DEFAULT_TIME_ZONE) {
  const tz = resolveTimeZone(timeZone) || DEFAULT_TIME_ZONE;
  const targetUtc = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  // Two-pass fixed-point iteration converges across DST boundaries (max offset shift <= 2h)
  let guess = targetUtc;
  for (let i = 0; i < 3; i++) {
    const p = zonedParts(guess, tz);
    const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second, 0);
    const diff = targetUtc - asUtc;
    if (diff === 0) break;
    guess += diff;
  }
  const check = zonedParts(guess, tz);
  if (check.year !== year || check.month !== month || check.day !== day || check.hour !== hour || check.minute !== minute) {
    return null; // skipped during spring-forward DST transition
  }
  return guess;
}

/** Add `days` to a calendar date (year, month, day) safely across month/year boundaries. */
export function addCalendarDays(year, month, day, days) {
  const d = new Date(Date.UTC(year, month - 1, day + days));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), weekday: d.getUTCDay() };
}

/** Short UTC offset label for a date in a time zone, e.g. "UTC+1", "UTC-5", "UTC". */
export function offsetLabel(date, timeZone = DEFAULT_TIME_ZONE) {
  const tz = resolveTimeZone(timeZone) || DEFAULT_TIME_ZONE;
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "shortOffset" }).formatToParts(new Date(date));
  const raw = parts.find((p) => p.type === "timeZoneName")?.value || "GMT";
  return raw.replace(/^GMT/, "UTC");
}

/**
 * "27/12/2026 14:00" in `Africa/Algiers`, or "27/12/2026 08:00 (America/New_York, UTC-5)"
 * when formatted for another time zone so notifications are never ambiguous.
 */
export function formatInTimeZone(date, timeZone = DEFAULT_TIME_ZONE) {
  const tz = resolveTimeZone(timeZone) || DEFAULT_TIME_ZONE;
  const p = zonedParts(date, tz);
  const pad = (n) => String(n).padStart(2, "0");
  const stamp = `${pad(p.day)}/${pad(p.month)}/${p.year} ${pad(p.hour)}:${pad(p.minute)}`;
  return tz === DEFAULT_TIME_ZONE ? stamp : `${stamp} (${tz}, ${offsetLabel(date, tz)})`;
}
