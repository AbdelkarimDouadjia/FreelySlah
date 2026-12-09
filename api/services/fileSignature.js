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
  "application/vnd.rar": (b) => ascii(b, "Rar!\x1a\x07"),
  "application/x-rar-compressed": (b) => ascii(b, "Rar!\x1a\x07"),
  "application/x-7z-compressed": (b) => startsWith(b, [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c]),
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
