// What the former rich text editor saved always opens with a block. A tag further on, as in
// "I teach <strong> tags", is something the person wrote and is shown as it is.
const RICH = /^\s*<(p|div|h[1-6]|ul|ol|blockquote|pre|table|figure|img|hr|br)\b[^>]*>/i;
export const isRichText = (value = "") => RICH.test(value);

/**
 * Text written with the former rich text editor, ready for a plain text box: paragraphs become
 * lines, list items start with a dash, tags go. Plain text comes back as it is.
 */
export const plainText = (value = "") => {
  if (!isRichText(value)) return value;
  // a parsed document runs no script and loads no image
  const { body } = new DOMParser().parseFromString(value.replace(/\s*\n\s*/g, " "), "text/html");
  body.querySelectorAll("script,style").forEach((x) => x.remove());
  body.querySelectorAll("br").forEach((x) => x.replaceWith("\n"));
  body.querySelectorAll("li").forEach((x) => x.prepend("\n- "));
  body.querySelectorAll("p,div,h1,h2,h3,h4,h5,h6,ul,ol,blockquote").forEach((x) => {
    x.prepend("\n");
    x.append("\n");
  });
  const text = body.textContent.replace(/[ \t\u00a0]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  // an example of markup that opens the text would be read as formatting once saved: left as stored
  return isRichText(text) ? value : text;
};
