// Reads a table pasted or exported as CSV, the way people really export them here: commas, semicolons
// or tabs, French decimals ("1 234,50"), Arabic digits, "DA" after an amount, day-first dates.
// A column decides once how its numbers and dates are written; when the values leave a doubt
// ("1,234", "03/04/2026"), the reading chosen is reported so the person can check it.
export const MAX_ROWS = 5000;
export const MAX_COLUMNS = 60;

const DELIMITERS = [",", ";", "\t", "|"];

/** Splits CSV text into [{ row, cells }] without the blank lines; quotes may hold delimiters, line breaks and doubled quotes. */
export const splitCsv = (text, delimiter) => {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  let number = 0; // as a spreadsheet counts, blank lines included
  const endRow = () => {
    row.push(cell);
    number += 1;
    if (row.some((c) => c.trim() !== "")) rows.push({ row: number, cells: row });
    row = [];
    cell = "";
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (text[i + 1] === '"') cell += text[++i];
      else quoted = false;
    } else if (ch === '"' && cell.trim() === "") {
      cell = "";
      quoted = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n") endRow();
    else if (ch !== "\r") cell += ch;
  }
  if (cell !== "" || row.length) endRow();
  return rows;
};

/** The delimiter that cuts the first lines into the most columns, all of them the same number. */
const findDelimiter = (text) => {
  const sample = text.slice(0, 20000);
  let best = { delimiter: ",", score: 0 };
  for (const delimiter of DELIMITERS) {
    const widths = splitCsv(sample, delimiter).slice(0, 10).map((r) => r.cells.length);
    const width = widths[0] || 1;
    if (width < 2) continue;
    const score = width * (widths.filter((w) => w === width).length / widths.length) ** 2;
    if (score > best.score) best = { delimiter, score };
  }
  return best.delimiter;
};

export const readTable = (raw) => {
  let text = String(raw).replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  const declared = /^sep=(.)\n/i.exec(text); // Excel's own first line
  if (declared) text = text.slice(declared[0].length);
  const delimiter = declared?.[1] || findDelimiter(text);
  const [first, ...all] = splitCsv(text, delimiter);
  const head = first?.cells || [];
  const seen = new Map();
  const header = head.slice(0, MAX_COLUMNS).map((h, i) => {
    const name = h.trim().slice(0, 80) || `#${i + 1}`;
    const n = (seen.get(name) || 0) + 1;
    seen.set(name, n);
    return n > 1 ? `${name} (${n})` : name;
  });
  const rows = all.slice(0, MAX_ROWS);
  return {
    delimiter,
    header,
    rows: rows.map((r) => ({ row: r.row, cells: header.map((_, c) => (r.cells[c] ?? "").trim()) })),
    uneven: rows.filter((r) => r.cells.length !== head.length).map((r) => r.row),
    dropped: { rows: all.length - rows.length, columns: Math.max(0, head.length - header.length) },
  };
};

const EMPTY = /^(|-|--|n\/?a|null|none|nan|\?)$/i;
export const isEmpty = (v) => EMPTY.test(v);

const latinDigits = (s) =>
  s
    .replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x660)
    .replace(/[۰-۹]/g, (d) => d.charCodeAt(0) - 0x6f0)
    .replace(/٫/g, ".")
    .replace(/٬/g, ",");
const UNIT = /(?<![\p{L}])(da|dzd|dinars?|eur|euros?|usd|gbp|kg|دج|دينار)(?![\p{L}])|[€$£%]/giu;

/** Digits and separators only, or null when the text is not a number. */
const bareNumber = (v) => {
  let s = latinDigits(v).replace(UNIT, "").replace(/[\s  ']/g, "");
  if (/^\(.+\)$/.test(s)) s = `-${s.slice(1, -1)}`; // accounting: (120) is -120
  if (!/^[-+]?\d[\d.,]*$|^[-+]?[.,]\d+$/.test(s)) return null;
  if (/^0\d/.test(s)) return null; // a phone number, a postal code or a reference
  return s;
};

/** How a column writes its numbers: which sign is the decimal one, and whether that is a guess. */
const numberStyle = (values, delimiter) => {
  let guess = false;
  for (const v of values) {
    const s = bareNumber(v);
    if (!s) continue;
    const comma = s.lastIndexOf(",");
    const dot = s.lastIndexOf(".");
    if (comma >= 0 && dot >= 0) return { decimal: comma > dot ? "," : ".", guess: false };
    const sep = comma >= 0 ? "," : dot >= 0 ? "." : null;
    if (!sep) continue;
    const parts = s.replace(/^[-+]/, "").split(sep);
    if (parts.length > 2) return { decimal: sep === "," ? "." : ",", guess: false }; // 1,234,567
    if (parts[1].length !== 3) return { decimal: sep, guess: false };
    guess = sep; // "1,234" or "1.234": thousands or decimals?
  }
  if (!guess) return { decimal: ".", guess: false };
  // Three digits after the only separator are nearly always thousands, except "1.234" in a comma-separated file
  const thousands = guess === "," || delimiter === ";";
  return { decimal: thousands ? (guess === "," ? "." : ",") : guess, guess: thousands ? "thousands" : "decimals" };
};

const toNumber = (v, { decimal }) => {
  const s = bareNumber(v);
  if (!s) return null;
  const n = Number(decimal === "," ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
};

const DMY = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:[ T].*)?$/;
const ISO = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})(?:[ T].*)?$/;
const day = (y, m, d) => {
  const t = Date.UTC(y, m - 1, d);
  const at = new Date(t);
  return at.getUTCMonth() === m - 1 && at.getUTCDate() === d ? at.toISOString().slice(0, 10) : null;
};

const dateStyle = (values) => {
  let any = false;
  let first = false;
  let second = false;
  for (const v of values) {
    const m = DMY.exec(latinDigits(v));
    if (!m) continue;
    any = true;
    if (+m[1] > 12) first = true;
    if (+m[2] > 12) second = true;
  }
  return { monthFirst: second && !first, guess: any && !first && !second };
};
const toDate = (v, { monthFirst }) => {
  const s = latinDigits(v);
  const iso = ISO.exec(s);
  if (iso) return day(+iso[1], +iso[2], +iso[3]);
  const m = DMY.exec(s);
  if (!m) return null;
  return monthFirst ? day(+m[3], +m[1], +m[2]) : day(+m[3], +m[2], +m[1]);
};

const IDENTIFIER = /(^|[^\p{L}])(id|n°|code|year|année|annee|ref|réf|référence|reference|sku|phone|tel|tél|téléphone|mobile|zip|postal|nif|rc|رقم|هاتف|الهاتف|رمز|سنة|السنة)([^\p{L}]|$)/iu;
const CONTACT_NAME = /(^|[^\p{L}])(phones?|tel|tél|téléphones?|telephones?|mobiles?|portables?|gsm|whatsapp|e-?mails?|mails?|courriels?|هاتف|الهاتف|الجوال|بريد|البريد)([^\p{L}]|$)/iu;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^(\+|00)\d{8,14}$|^0\d{8,9}$|^[5-7]\d{8}$/; // the last one: a mobile number whose 0 a spreadsheet dropped
/** A phone number or an email, whatever the column is called. */
export const isContact = (v) => EMAIL.test(String(v).trim()) || PHONE.test(latinDigits(String(v)).replace(/[\s().\-/]/g, ""));
const MOSTLY = 0.8; // a column is of a type when this share of its values is; the others are reported

/** Types one column. `values[i]` is the parsed value of row i, or null when it is empty or unreadable. */
export const readColumn = (name, cells, delimiter) => {
  const filled = cells.filter((c) => !isEmpty(c));
  const base = { name, missing: cells.length - filled.length };
  if (!filled.length) return { ...base, type: "empty", values: cells.map(() => null), unreadable: [] };
  const as = (type, parse, style) => {
    const values = cells.map((c) => (isEmpty(c) ? null : parse(c, style)));
    const read = values.filter((v) => v !== null).length;
    if (read < filled.length * MOSTLY) return null;
    return { ...base, type, values, guess: style.guess, unreadable: cells.map((c, i) => (!isEmpty(c) && values[i] === null ? i : -1)).filter((i) => i >= 0) };
  };
  const date = as("date", toDate, dateStyle(filled));
  if (date) return date;
  // How to reach people: never added up, and the values are not repeated in the report
  const reach = (c) => isContact(c) || (CONTACT_NAME.test(name) && /^\+?\d{8,15}$/.test(latinDigits(c).replace(/[\s().\-/]/g, "")));
  if (filled.filter(reach).length >= filled.length / 2) {
    return { ...base, type: "text", contact: true, values: cells.map((c) => (isEmpty(c) ? null : c)), unreadable: [] };
  }
  // Numbers that only name a row (a phone, a year, 1001, 1002, 1003…) are never added up
  const whole = filled.every((c) => /^\d+$/.test(latinDigits(c)));
  const counting = whole && filled.length > 2 && filled.every((c, i) => !i || Number(latinDigits(c)) === Number(latinDigits(filled[i - 1])) + 1);
  if (!counting && !(whole && IDENTIFIER.test(name))) {
    const number = as("number", toNumber, numberStyle(filled, delimiter));
    if (number) return number;
  }
  return { ...base, type: "text", values: cells.map((c) => (isEmpty(c) ? null : c)), unreadable: [] };
};
