// Check that an upload's bytes match the type its browser claimed. The client's MIME type is
// only a hint; a renamed executable or an HTML page labelled "image/png" is refused.
const startsWith = (buf, bytes, offset = 0) => bytes.every((b, i) => buf[offset + i] === b);
const ascii = (buf, text, offset = 0) => buf.length >= offset + text.length && buf.toString("latin1", offset, offset + text.length) === text;

const isFtyp = (buf) => ascii(buf, "ftyp", 4);
const isZip = (buf) => startsWith(buf, [0x50, 0x4b, 0x03, 0x04]) || startsWith(buf, [0x50, 0x4b, 0x05, 0x06]);
const isOle = (buf) => startsWith(buf, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);

/** Plain text: no NUL bytes and valid UTF-8 in the first 64 KiB. */
const isText = (buf) => {
  const head = buf.subarray(0, 65536);
  if (head.includes(0)) return false;
  try {
    // stream: a multi-byte character cut at the 64 KiB boundary is not an error
    new TextDecoder("utf-8", { fatal: true }).decode(head, { stream: head.length < buf.length });
    return true;
  } catch {
    return false;
  }
};

const CHECKS = {
  "image/png": (b) => startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  "image/jpeg": (b) => startsWith(b, [0xff, 0xd8, 0xff]),
  "image/jpg": (b) => startsWith(b, [0xff, 0xd8, 0xff]),
  "image/gif": (b) => ascii(b, "GIF87a") || ascii(b, "GIF89a"),
  "image/webp": (b) => ascii(b, "RIFF") && ascii(b, "WEBP", 8),
  "image/avif": (b) => isFtyp(b) && /^avi[fs]/.test(b.toString("latin1", 8, 12)),
  "application/pdf": (b) => ascii(b, "%PDF-"),
  "application/zip": isZip,
  "application/x-zip-compressed": isZip,
  "application/msword": isOle,
  "application/vnd.ms-excel": isOle,
  "application/vnd.ms-powerpoint": isOle,
  "text/plain": isText,
  "text/csv": isText,
  "video/mp4": isFtyp,
  "video/quicktime": isFtyp,
  "video/webm": (b) => startsWith(b, [0x1a, 0x45, 0xdf, 0xa3]),
  "audio/mp4": isFtyp,
  "audio/mpeg": (b) => ascii(b, "ID3") || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0),
  "audio/wav": (b) => ascii(b, "RIFF") && ascii(b, "WAVE", 8),
  "audio/ogg": (b) => ascii(b, "OggS"),
};

// Office Open XML documents are zip archives
const OOXML = /^application\/vnd\.openxmlformats-officedocument\./;

/** Executables and scripts are refused whatever they claim to be. */
const looksExecutable = (b) =>
  ascii(b, "MZ") || startsWith(b, [0x7f, 0x45, 0x4c, 0x46]) || ascii(b, "#!") ||
  startsWith(b, [0xcf, 0xfa, 0xed, 0xfe]) || startsWith(b, [0xca, 0xfe, 0xba, 0xbe]);

/** True when the bytes match the declared type. Unknown types are refused. */
export const matchesSignature = (buffer, mimetype) => {
  if (!buffer?.length) return false;
  if (looksExecutable(buffer)) return false;
  const check = OOXML.test(mimetype) ? isZip : CHECKS[mimetype];
  return !!check && check(buffer);
};

/** Types a browser may show inline without risk (raster images); everything else downloads. */
export const INLINE_TYPES = new Set(["image/png", "image/jpeg", "image/jpg", "image/gif", "image/webp", "image/avif"]);

// ---- What is inside: archives, macros and active content ----
//
// A type check alone lets through a zip full of executables, a Word file with macros or a PDF
// that runs JavaScript. These are refused below. RAR and 7z are not accepted at all: their
// contents (often encrypted headers) can't be listed here, so they could hide anything.
// This is not a virus scanner; see docs/FILE_STORAGE.md for what remains.

const DANGEROUS_EXT = /\.(exe|dll|com|bat|cmd|scr|pif|cpl|msi|msp|msc|ps1|psm1|psd1|vbs|vbe|js|jse|mjs|wsf|wsh|hta|jar|apk|app|lnk|url|scf|reg|inf|chm|sh|bash|zsh|command|dmg|pkg|iso|img|vhdx?|docm|dotm|xlsm|xltm|xlam|pptm|potm|ppam|sldm|rar|7z|tar|gz|tgz|bz2|xz|zip)$/i;
const MAX_ENTRIES = 5000;
const MAX_UNPACKED = 1024 * 1024 * 1024; // 1 GiB once unpacked
const MAX_RATIO = 200; // a 1 MB zip may not unpack to more than 200 MB

/** List a zip's central directory: [{ name, encrypted, size, packed }] or null if it can't be read. */
export const zipEntries = (b) => {
  const from = Math.max(0, b.length - 65557);
  let eocd = -1;
  for (let i = b.length - 22; i >= from; i--) {
    if (b[i] === 0x50 && b[i + 1] === 0x4b && b[i + 2] === 0x05 && b[i + 3] === 0x06) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return null;
  const count = b.readUInt16LE(eocd + 10);
  let p = b.readUInt32LE(eocd + 16);
  if (count === 0xffff || p === 0xffffffff) return null; // ZIP64: far beyond the upload limit
  const out = [];
  for (let n = 0; n < count; n++) {
    if (p + 46 > b.length || b.readUInt32LE(p) !== 0x02014b50) return null;
    const flags = b.readUInt16LE(p + 8);
    const packed = b.readUInt32LE(p + 20);
    const size = b.readUInt32LE(p + 24);
    const nameLen = b.readUInt16LE(p + 28);
    const extra = b.readUInt16LE(p + 30);
    const comment = b.readUInt16LE(p + 32);
    if (p + 46 + nameLen > b.length) return null;
    out.push({ name: b.toString("utf8", p + 46, p + 46 + nameLen), encrypted: !!(flags & 1), size, packed });
    p += 46 + nameLen + extra + comment;
  }
  return out;
};

const inspectZip = (b, { office }) => {
  const entries = zipEntries(b);
  if (!entries) return "This archive is damaged or uses a format that can't be checked.";
  if (entries.length > MAX_ENTRIES) return `This archive holds more than ${MAX_ENTRIES} files.`;
  let total = 0;
  for (const e of entries) {
    if (e.encrypted) return "Password-protected archives can't be checked. Upload them without a password.";
    if (e.size === 0xffffffff) return "This archive is too large once unpacked.";
    if (/(^|[\\/])\.\.([\\/]|$)/.test(e.name) || /^([\\/]|[a-z]:)/i.test(e.name)) return "This archive contains unsafe paths.";
    if (office && /(^|\/)vbaProject\.bin$|(^|\/)vbaData\.xml$/i.test(e.name)) return "Documents with macros are refused. Save it without macros (.docx, .xlsx, .pptx).";
    if (!office && DANGEROUS_EXT.test(e.name.replace(/\/$/, ""))) return `This archive contains a file that can't be shared here (${e.name.split("/").pop()}).`;
    total += e.size;
  }
  if (total > MAX_UNPACKED || (b.length > 0 && total / b.length > MAX_RATIO && total > 50 * 1024 * 1024)) return "This archive is too large once unpacked.";
  return null;
};

/** OLE (legacy .doc/.xls/.ppt): a VBA project storage means macros. */
// OLE directory entries are UTF-16 names: the "_VBA_PROJECT" stream, a "VBA" storage, Word's "Macros" storage
const VBA_MARKERS = ["_VBA_PROJECT", "VBA\0", "Macros\0"].map((s) => Buffer.from(s, "utf16le"));
const inspectOle = (b) => (VBA_MARKERS.some((m) => b.includes(m)) ? "Documents with macros are refused. Save it without macros (.docx, .xlsx, .pptx)." : null);

/** PDF: actions that run code or programs when the file is opened. Hex-escaped names (#4A) count too. */
const inspectPdf = (b) => {
  const text = b.toString("latin1").replace(/#([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
  if (/\/(JavaScript|JS|Launch|RichMedia)(?![A-Za-z])/.test(text)) return "PDFs that run scripts or programs are refused. Print it to a new PDF and upload that.";
  return null;
};

/** null when the content is acceptable, otherwise the reason it is refused. */
export const inspectContent = (buffer, mimetype) => {
  if (mimetype === "application/zip" || mimetype === "application/x-zip-compressed") return inspectZip(buffer, { office: false });
  if (OOXML.test(mimetype)) return inspectZip(buffer, { office: true });
  if (CHECKS[mimetype] === isOle) return inspectOle(buffer);
  if (mimetype === "application/pdf") return inspectPdf(buffer);
  return null;
};
