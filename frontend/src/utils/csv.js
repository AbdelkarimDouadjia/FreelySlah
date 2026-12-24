// Tables a spreadsheet can open: French and Arabic versions of Excel expect ";" and a decimal comma.
import i18n from "../i18n";

const cell = (value, local) => {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return local ? String(value).replace(".", ",") : String(value);
  // These signs start a formula in a spreadsheet. The text may come from someone else's file, and a
  // spreadsheet set to the other separator cuts "a;=b" into two cells: so after any separator too.
  const text = String(value).replace(/(^|[,;\t\r\n])(\s*)(?=[=+\-@])/g, "$1$2'");
  return /[",;\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export const toCsv = (rows) => {
  const local = i18n.language !== "en";
  // the mark at the start tells Excel the text is UTF-8
  return `\uFEFF${rows.map((r) => r.map((v) => cell(v, local)).join(local ? ";" : ",")).join("\r\n")}`;
};

export const downloadText = (name, text, type = "text/csv;charset=utf-8") => {
  const href = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = href;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
};
