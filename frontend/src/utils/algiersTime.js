// Appointment time formatting in any IANA time zone (defaulting to Africa/Algiers for on-site
// Algerian services, and the visitor's own time zone for remote appointments).
import i18n from "../i18n";

export const TIME_ZONE = "Africa/Algiers";
const locale = () => (i18n.language === "ar" ? "ar-DZ" : i18n.language === "fr" ? "fr-DZ" : "en-GB");

const safeZone = (tz) => {
  if (!tz) return TIME_ZONE;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return tz;
  } catch {
    return TIME_ZONE;
  }
};

/** The visitor's own browser IANA time zone, or Africa/Algiers if unavailable. */
export const browserTimeZone = () => {
  try {
    return safeZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
  } catch {
    return TIME_ZONE;
  }
};

/** Short UTC offset label for `d` in `timeZone`, e.g. "UTC+1", "UTC-5", "UTC". */
export const timeZoneOffset = (timeZone = TIME_ZONE, d = new Date()) => {
  const tz = safeZone(timeZone);
  try {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "shortOffset" }).formatToParts(new Date(d));
    const raw = parts.find((p) => p.type === "timeZoneName")?.value || "GMT";
    return raw.replace(/^GMT/, "UTC");
  } catch {
    return "UTC+1";
  }
};

/** Human-readable zone label: "America · New York (UTC-5)" or "Africa · Algiers (UTC+1)". */
export const timeZoneLabel = (timeZone = TIME_ZONE, d = new Date()) => {
  const tz = safeZone(timeZone);
  return `${tz.replaceAll("_", " ").replaceAll("/", " · ")} (${timeZoneOffset(tz, d)})`;
};

/** Supported IANA time zones, Africa/Algiers first, then alphabetical. */
export const timeZoneOptions = () => {
  let zones;
  try {
    zones = Intl.supportedValuesOf("timeZone");
  } catch {
    zones = [TIME_ZONE, "UTC", "Europe/Paris", "Europe/London", "America/New_York", "America/Los_Angeles", "Asia/Dubai"];
  }
  const unique = [...new Set([TIME_ZONE, "UTC", ...zones])];
  return unique.map((tz) => ({ value: tz, label: timeZoneLabel(tz) }));
};

export const dayKey = (d, timeZone = TIME_ZONE) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: safeZone(timeZone) }).format(new Date(d)); // YYYY-MM-DD
export const dayLabel = (d, timeZone = TIME_ZONE) =>
  new Intl.DateTimeFormat(locale(), { timeZone: safeZone(timeZone), weekday: "short", day: "numeric", month: "short" }).format(new Date(d));
export const timeLabel = (d, timeZone = TIME_ZONE) =>
  new Intl.DateTimeFormat(locale(), { timeZone: safeZone(timeZone), hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(d));
export const dateTimeLabel = (d, timeZone = TIME_ZONE) => `${dayLabel(d, timeZone)} · ${timeLabel(d, timeZone)}`;
