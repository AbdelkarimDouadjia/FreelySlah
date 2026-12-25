// Phone numbers and emails, for the agents that must not repeat them: one detector for a whole
// document, for a table's column and for each of its cells, so none of them misses what another sees.
// Every repetition is bounded: a long text is read once, whatever it holds.
const GAP = "[\\s.()/\\u2010-\\u2013-]{0,3}";
const EMAIL = "(?<![\\p{L}\\p{N}\\p{M}_.+'-])[\\p{L}\\p{N}\\p{M}_.+'-]{1,64}@[\\p{L}\\p{N}\\p{M}-]{1,63}\\.[\\p{L}\\p{N}\\p{M}.-]{2,60}";
// 05/06/2027 and 06/2027 start like a phone number when a time or an amount follows them
const DATE = "(?:0[1-9][/.-])?(?:0[1-9]|1[0-2])[/.-](?:19|20)\\d{2}(?!\\d)";
// +213 550 12 34 56, +33 (0)6 12 34 56 78, 00213…, then 0550 12 34 56, 0550/12/34/56, (021) 45 67 89
const PHONE = `(?<!\\d)(?:(?:\\+|00)\\d{1,3}${GAP}(?:0${GAP})?[1-9](?:${GAP}\\d){6,11}|(?!${DATE})0[1-9](?:${GAP}\\d){7,8})(?!\\d)`;
const ANY = new RegExp(`${EMAIL}|${PHONE}`, "gu");
const ONE = new RegExp(`${EMAIL}|${PHONE}`, "u");
// Marks nobody sees, which come along when a number is copied from Arabic text or a chat
const UNSEEN = /[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;
// A column called "Mobile" or "Contact" holds them however they are written
const NAME = /(^|[^\p{L}])(phones?|tel|tél|téléphones?|telephones?|mobiles?|portables?|gsm|whatsapp|contacts?|e-?mails?|mails?|courriels?|هاتف|الهاتف|الجوال|بريد|البريد)([^\p{L}]|$)/iu;

export const latinDigits = (s) =>
  s
    .replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x660)
    .replace(/[۰-۹]/g, (d) => d.charCodeAt(0) - 0x6f0)
    .replace(/٫/g, ".")
    .replace(/٬/g, ",");

const readable = (s) => latinDigits(String(s)).replace(UNSEEN, "");

/** How many a text holds. */
export const countContacts = (text) => (readable(text).match(ANY) || []).length;

// The whole cell is an address, whatever its letters: one way to match, and no address is longer
const wholeEmail = (text) => text.length <= 320 && /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(text);

/** Does this cell hold one, alone or inside a longer text? `column`: the name of its column. */
export const holdsContact = (cell, column = "") => {
  const text = readable(cell).trim();
  if (ONE.test(text) || wholeEmail(text)) return true;
  // The whole cell is one, however it is spaced: here a wrong "yes" only hides a value
  const digits = text.replace(/[\s().\-/\u2010-\u2013]/g, "");
  // the last one is a mobile number whose first 0 a spreadsheet dropped
  if (/^(?:(?:\+|00)\d{8,14}|0\d{8,9}|[5-7]\d{8})$/.test(digits)) return true;
  return NAME.test(column) && /^\+?\d{8,15}$/.test(digits);
};
