import PropTypes from "prop-types";
import DOMPurify from "dompurify";

/** Renders user-written HTML (from the rich text editor) safely; plain text keeps its line breaks. */
const RichText = ({ html, className = "" }) => {
  if (!html) return null;
  const isHtml = /<\/?[a-z][\s\S]*>/i.test(html);
  if (!isHtml) return <div className={`whitespace-pre-line ${className}`}>{html}</div>;
  return (
    <div
      className={`prose max-w-none [&_ul]:list-disc [&_ul]:ps-5 [&_ol]:list-decimal [&_ol]:ps-5 [&_a]:text-[#0E9F6E] ${className}`}
      dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(html) }}
    />
  );
};
RichText.propTypes = { html: PropTypes.string, className: PropTypes.string };
export default RichText;
