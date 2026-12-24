// Appointment times are shown in Algerian time (UTC+1, no daylight saving), whatever the
// visitor's own time zone, so a client and a seller always read the same hour.
import i18n from "../i18n";

export const TIME_ZONE = "Africa/Algiers";
const locale = () => (i18n.language === "ar" ? "ar-DZ" : i18n.language === "fr" ? "fr-DZ" : "en-GB");

export const dayKey = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(new Date(d)); // YYYY-MM-DD
export const dayLabel = (d) =>
  new Intl.DateTimeFormat(locale(), { timeZone: TIME_ZONE, weekday: "short", day: "numeric", month: "short" }).format(new Date(d));
export const timeLabel = (d) =>
  new Intl.DateTimeFormat(locale(), { timeZone: TIME_ZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(d));
export const dateTimeLabel = (d) => `${dayLabel(d)} · ${timeLabel(d)}`;
