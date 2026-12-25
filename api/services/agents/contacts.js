// Phone numbers and emails, for the agents that must not repeat them: one detector for a whole
// document, for a table's column and for each of its cells, so none of them misses what another sees.
// Every repetition is bounded: a long text is read once, whatever it holds.
const EMAIL = "(?<![\\w.+-])[\\w.+-]{1,64}@[\\w-]{1,63}\\.[\\w.]{2,60}";
const PHONE = "(?<!\\d)(?:(?:\\+|00)\\d{1,3}[\\s.()-]{0,3}[1-9](?:[\\s.()-]{0,2}\\d){6,11}|0[1-9](?:[\\s.-]?\\d){7,8})(?!\\d)";
const ANY = new RegExp(`${EMAIL}|${PHONE}`, "g");
const ONE = new RegExp(`${EMAIL}|${PHONE}`);
// A column called "Mobile" or "Contact" holds them however they are written
const NAME = /(^|[^\p{L}])(phones?|tel|tél|téléphones?|telephones?|mobiles?|portables?|gsm|whatsapp|contacts?|e-?mails?|mails?|courriels?|هاتف|الهاتف|الجوال|بريد|البريد)([^\p{L}]|$)/iu;

export const latinDigits = (s) =>
  s
    .replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x660)
    .replace(/[۰-۹]/g, (d) => d.charCodeAt(0) - 0x6f0)
    .replace(/٫/g, ".")
    .replace(/٬/g, ",");

/** How many a text holds. */
export const countContacts = (text) => (latinDigits(String(text)).match(ANY) || []).length;

/** Does this cell hold one, alone or inside a longer text? `column`: the name of its column. */
export const holdsContact = (cell, column = "") => {
  const text = latinDigits(String(cell));
  if (ONE.test(text)) return true;
  const digits = text.replace(/[\s().\-/]/g, "");
  // a mobile number whose first 0 a spreadsheet dropped; any long number under such a name
  return /^[5-7]\d{8}$/.test(digits) || (NAME.test(column) && /^\+?\d{8,15}$/.test(digits));
};
