// Turns a chosen file into text here, in the browser. The file itself is never sent: the person sees
// the text, can change it, and decides. Word and Excel files are zipped XML, which a browser can
// open on its own, so no library is needed.
import { N_ } from "../i18n";

export const FILE_TYPES = { table: ".csv,.tsv,.txt,.xlsx", document: ".txt,.md,.docx" };
const MAX_BYTES = 10 * 1024 * 1024;

const problem = (message) => Object.assign(new Error(message), { shown: true });

/** Text of any origin: UTF-8, Excel's "Unicode text", or the older Windows code pages used here. */
const decode = (bytes) => {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    // Two Arabic letters side by side mean the Arabic code page; it has the French accents too,
    // but not the capital ones, so French text is read with the Western one.
    const arabic = new TextDecoder("windows-1256").decode(bytes);
    return /[؀-ۿ]{2}/.test(arabic) ? arabic : new TextDecoder("windows-1252").decode(bytes);
  }
};

/** A reader for the files inside a zip: `await open("word/document.xml")` gives its XML, or null. */
const unzip = (bytes) => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end -= 1;
  if (end < 0) throw problem(N_("This file can't be opened. Save it again, or paste its text."));
  const entries = new Map();
  let at = view.getUint32(end + 16, true);
  for (let i = view.getUint16(end + 10, true); i > 0; i -= 1) {
    const nameLength = view.getUint16(at + 28, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
    entries.set(name, { method: view.getUint16(at + 10, true), size: view.getUint32(at + 20, true), start: view.getUint32(at + 42, true) });
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return async (name) => {
    const entry = entries.get(name);
    if (!entry) return null;
    const from = entry.start + 30 + view.getUint16(entry.start + 26, true) + view.getUint16(entry.start + 28, true);
    const packed = new Blob([bytes.subarray(from, from + entry.size)]);
    const plain = entry.method === 0 ? packed : packed.stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return new DOMParser().parseFromString(await new Response(plain).text(), "application/xml");
  };
};

const all = (node, tag) => [...node.getElementsByTagNameNS("*", tag)];
const attr = (node, name) => node?.getAttribute(name) ?? [...(node?.attributes || [])].find((a) => a.localName === name)?.value ?? null;

/** A Word document: one line per paragraph, titles marked "#" and list items "-". */
const readWord = async (open) => {
  const xml = await open("word/document.xml");
  if (!xml) throw problem(N_("This file can't be opened. Save it again, or paste its text."));
  return all(xml, "p")
    .map((p) => {
      const text = all(p, "r")
        .flatMap((r) => [...r.childNodes])
        .map((n) => (n.localName === "t" ? n.textContent : n.localName === "tab" ? "\t" : n.localName === "br" ? "\n" : ""))
        .join("");
      if (!text.trim()) return "";
      const style = attr(all(p, "pStyle")[0], "val") || "";
      if (/^(heading|titre|title)/i.test(style)) return `# ${text}`;
      return all(p, "numPr").length || /^(list(bullet|number)|liste(puces|num))/i.test(style) ? `- ${text}` : text;
    })
    .join("\n");
};

const letters = (ref) => [...ref.replace(/\d/g, "")].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
const quote = (v) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
/** Excel stores a date as a number of days; only the cell's format says it is a date. */
const dateFormats = (styles) => {
  if (!styles) return [];
  const custom = new Map(all(styles, "numFmt").map((f) => [attr(f, "numFmtId"), attr(f, "formatCode") || ""]));
  const cells = styles.getElementsByTagNameNS("*", "cellXfs")[0];
  return (cells ? all(cells, "xf") : []).map((x) => {
    const id = attr(x, "numFmtId");
    return (id >= 14 && id <= 17) || id === "22" || /[dy]/i.test((custom.get(id) || "").replace(/"[^"]*"|\[[^\]]*\]|\\./g, ""));
  });
};

/** An Excel workbook: its first sheet as CSV, with the empty lines kept so row numbers match. */
const readExcel = async (open) => {
  const book = await open("xl/workbook.xml");
  const links = await open("xl/_rels/workbook.xml.rels");
  const sheets = book ? all(book, "sheet") : [];
  const target = links && all(links, "Relationship").find((r) => attr(r, "Id") === attr(sheets[0], "id"));
  const path = target && attr(target, "Target");
  const sheet = path && (await open(path.startsWith("/") ? path.slice(1) : `xl/${path}`));
  if (!sheet) throw problem(N_("This file can't be opened. Save it again, or paste its text."));
  const strings = await open("xl/sharedStrings.xml");
  // a phonetic guide (rPh) repeats the text in another script: it is not part of the cell
  const shared = strings ? all(strings, "si").map((s) => all(s, "t").filter((x) => x.parentNode.localName !== "rPh").map((x) => x.textContent).join("")) : [];
  const isDate = dateFormats(await open("xl/styles.xml"));
  const shift = /^(1|true)$/.test(attr(all(book, "workbookPr")[0], "date1904")) ? 1462 : 0;

  const value = (c) => {
    const kind = attr(c, "t");
    if (kind === "inlineStr") return all(c, "t").map((x) => x.textContent).join("");
    const raw = all(c, "v")[0]?.textContent ?? "";
    if (kind === "s") return shared[Number(raw)] ?? "";
    if (kind === "b") return raw === "1" ? "TRUE" : "FALSE";
    if (kind || raw === "" || !Number.isFinite(Number(raw))) return raw;
    if (isDate[Number(attr(c, "s"))]) {
      const at = new Date(Math.round((Number(raw) + shift - 25569) * 86400) * 1000).toISOString();
      return at.endsWith("T00:00:00.000Z") ? at.slice(0, 10) : at.slice(0, 16).replace("T", " ");
    }
    const n = String(Number(Number(raw).toPrecision(15))); // 0.1+0.2 is stored as 0.30000000000000004
    return /\.\d{3}$/.test(n) ? `${n}0` : n; // "1.234" could be read as a thousand; "1.2340" can't
  };

  const lines = [];
  for (const row of all(sheet, "row")) {
    const cells = [];
    for (const c of all(row, "c")) {
      const at = attr(c, "r") ? letters(attr(c, "r")) : cells.length;
      cells[at] = quote(value(c));
    }
    lines[(Number(attr(row, "r")) || lines.length + 1) - 1] = Array.from(cells, (v) => v ?? "").join(",");
  }
  return { text: Array.from(lines, (l) => l ?? "").join("\n"), sheets: sheets.length, sheet: attr(sheets[0], "name") };
};

/** `{ text, sheets?, sheet? }`. Throws an error whose `shown` message can be translated and shown. */
export const readFileText = async (file) => {
  if (file.size > MAX_BYTES) throw problem(N_("This file is too large. Choose one under 10 MB."));
  const name = file.name.toLowerCase();
  if (/\.pdf$/.test(name)) throw problem(N_("PDF files can't be read here yet. Copy the text and paste it."));
  if (/\.(doc|xls)$/.test(name)) throw problem(N_("This is an old Office format. Save it as .docx or .xlsx, then choose it again."));
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (/\.docx$/.test(name)) return { text: await readWord(unzip(bytes)) };
  if (/\.xlsx$/.test(name)) return readExcel(unzip(bytes));
  if (!/\.(csv|tsv|txt|md)$/.test(name) || bytes.subarray(0, 4000).includes(0) && !(bytes[0] === 0xff && bytes[1] === 0xfe)) {
    throw problem(N_("This kind of file can't be read here. Paste its text instead."));
  }
  return { text: decode(bytes) };
};
