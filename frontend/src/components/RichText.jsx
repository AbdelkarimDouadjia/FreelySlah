import PropTypes from "prop-types";
import DOMPurify from "dompurify";
import { isRichText } from "../utils/plainText";

/** Renders user-written HTML (from the rich text editor) safely; plain text keeps its line breaks. */
const RichText = ({ html, className = "" }) => {
  if (!html) return null;
  if (!isRichText(html)) return <div dir="auto" className={`whitespace-pre-line ${className}`}>{html}</div>;
  return (
    <div dir="auto"
      className={`prose max-w-none [&_ul]:list-disc [&_ul]:ps-5 [&_ol]:list-decimal [&_ol]:ps-5 [&_a]:text-fs-brand ${className}`}
      dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(html) }}
    />
  );
};
RichText.propTypes = { html: PropTypes.string, className: PropTypes.string };
export default RichText;
