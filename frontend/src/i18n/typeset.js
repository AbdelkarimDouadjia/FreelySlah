// French puts a space before ":", ";", "?", "!", "%" and inside « ». A plain space lets the sign fall
// alone at the start of the next line; a non-breaking one keeps it with its word. Applied to every
// French text as it is loaded, so the translation files stay easy to type.
const glue = (s) => s.replace(/ (?=[:;?!%»])/g, "\u00a0").replace(/« /g, "«\u00a0");

export const typeset = (code, texts) => (code === "fr" ? Object.fromEntries(Object.entries(texts).map(([k, v]) => [k, typeof v === "string" ? glue(v) : v])) : texts);
