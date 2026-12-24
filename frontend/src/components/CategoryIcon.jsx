import PropTypes from "prop-types";
import {
  FiBookOpen, FiBriefcase, FiCamera, FiCode, FiEdit3, FiGift, FiGrid, FiHeart, FiHome, FiMusic, FiPenTool, FiSun, FiTool, FiTrendingUp, FiTruck, FiVideo,
} from "react-icons/fi";
import { CATEGORY_ICONS } from "../constants/catalog";

const ICONS = {
  tool: FiTool, home: FiHome, truck: FiTruck, gift: FiGift, heart: FiHeart, sun: FiSun, book: FiBookOpen, code: FiCode, pen: FiPenTool,
  trending: FiTrendingUp, video: FiVideo, edit: FiEdit3, briefcase: FiBriefcase, music: FiMusic, camera: FiCamera,
};

/** The line icon of a service category. */
export default function CategoryIcon({ category, className }) {
  const Icon = ICONS[CATEGORY_ICONS[category]] || FiGrid;
  return <Icon aria-hidden="true" className={className} />;
}
CategoryIcon.propTypes = { category: PropTypes.string, className: PropTypes.string };
