// An appointment as a calendar file (iCalendar, RFC 5545). The reminders inside it ring on the
// person's own phone, with or without this server.
import env from "../config/env.js";

const stamp = (d) => `${new Date(d).toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`;
const text = (s) => String(s ?? "").replace(/\\/g, "\\\\").replace(/([;,])/g, "\\$1").replace(/\r?\n|\r/g, "\\n").replace(/\p{Cc}/gu, "");
/** Lines hold at most 75 bytes; a longer one goes on after a line break and a space. Letters are never cut in two. */
const fold = (line) => {
  const out = [""];
  let size = 0;
  for (const ch of line) {
    const n = Buffer.byteLength(ch);
    if (size + n > 74) {
      out.push(" ");
      size = 1;
    }
    out[out.length - 1] += ch;
    size += n;
  }
  return out.join("\r\n");
};

export const bookingCalendar = (b, { title, person, place = "" }) => {
  const summary = text(person ? `${title} – ${person}` : title);
  const alarm = (before) => ["BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${summary}`, `TRIGGER:${before}`, "END:VALARM"];
  return `${[
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//FreelySlah//Appointments//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    // the same event each time: adding it again after a change of time moves it instead of doubling it
    `UID:appointment-${b._id}@${new URL(env.FRONTEND_URL).hostname}`,
    `SEQUENCE:${b.history?.length || 0}`,
    `DTSTAMP:${stamp(b.updatedAt || Date.now())}`,
    `DTSTART:${stamp(b.start)}`, `DTEND:${stamp(b.end)}`,
    `SUMMARY:${summary}`,
    ...(place ? [`LOCATION:${text(place)}`] : []),
    `DESCRIPTION:${text(`${env.FRONTEND_URL}/appointments`)}`,
    `STATUS:${b.status === "confirmed" ? "CONFIRMED" : "TENTATIVE"}`,
    ...alarm("-P1D"), ...alarm("-PT2H"),
    "END:VEVENT", "END:VCALENDAR",
  ].map(fold).join("\r\n")}\r\n`;
};
