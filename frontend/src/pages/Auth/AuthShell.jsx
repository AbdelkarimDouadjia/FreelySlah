import PropTypes from "prop-types";
import { Link } from "react-router-dom";
import { t } from "../../i18n";

const AuthShell = ({ title, subtitle, children }) => (
  <div className="min-h-screen bg-[#FCFCFC] flex flex-col">
    <div className="p-6">
      <Link to="/">
        <img src="/static/images/home/Logo.PNG" alt={t("FreelySlah")} className="max-w-[80px]" />
      </Link>
    </div>
    <div className="flex-1 flex items-center justify-center px-4 pb-16">
      <div className="w-full max-w-[440px] bg-white border border-[#E9E9E9] rounded-2xl p-8 shadow-sm">
        <h1 className="text-2xl font-semibold text-[#222]">{title}</h1>
        {subtitle && <p className="text-gray-500 text-sm mt-2 mb-6">{subtitle}</p>}
        {children}
      </div>
    </div>
  </div>
);
AuthShell.propTypes = { title: PropTypes.node, subtitle: PropTypes.node, children: PropTypes.node };
export default AuthShell;
