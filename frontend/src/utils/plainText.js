const BLOCKS = "p,div,h1,h2,h3,h4,h5,h6,ul,ol,blockquote";

/**
 * Text written with the former rich text editor, ready for a plain text box: paragraphs become
 * lines, list items start with a dash, tags go. Plain text comes back as it is.
 */
export const plainText = (value = "") => {
  if (!/<\/?[a-z][\s\S]*>/i.test(value)) return value;
  // a parsed document runs no script and loads no image
  const { body } = new DOMParser().parseFromString(value.replace(/\s*\n\s*/g, " "), "text/html");
  body.querySelectorAll("script,style").forEach((x) => x.remove());
  body.querySelectorAll("br").forEach((x) => x.replaceWith("\n"));
  body.querySelectorAll("li").forEach((x) => x.prepend("\n- "));
  body.querySelectorAll(BLOCKS).forEach((x) => {
    x.prepend("\n");
    x.append("\n");
  });
  return body.textContent.replace(/[ \t\u00a0]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
};
