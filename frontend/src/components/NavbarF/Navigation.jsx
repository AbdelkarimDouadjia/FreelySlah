import { Link } from "react-router-dom";
import { IoIosArrowDown } from "react-icons/io";
import PropTypes from "prop-types";
import { t } from "../../i18n";

/** Main navigation menus, by role. Every path here maps to a real route. */
export const getNavigation = (user) => {
  if (!user) {
    return [
      {
        id: 1,
        name: t("Explore"),
        children: [
          { name: t("Find services"), path: "/findservice" },
          { name: t("Find talent"), path: "/findtalent" },
          { name: t("Find a supervisor"), path: "/supervisors" },
          { name: t("Find projects"), path: "/findjob" },
          { name: t("Shop products"), path: "/findproduct" },
        ],
      },
      { id: 2, name: t("News"), path: "/news" },
      { id: 3, name: t("About"), path: "/aboutus" },
    ];
  }
  const admin = user.role === "admin" ? [{ id: 9, name: t("Admin"), path: "/admin" }] : [];
  if (user.isSeller) {
    return [
      {
        id: 1,
        name: t("Find Work"),
        children: [
          { name: t("Browse projects"), path: "/findjob" },
          { name: t("Saved projects"), path: "/savedprojects" },
          { name: t("My proposals"), path: "/proposals" },
        ],
      },
      {
        id: 2,
        name: t("My Business"),
        children: [
          { name: t("My services"), path: "/manageservices" },
          { name: t("Create a service"), path: "/createservice" },
          { name: t("My products"), path: "/manageproducts" },
          { name: t("My store"), path: `/store/${user._id}` },
          { name: t("Public profile"), path: `/profile/${user._id}` },
        ],
      },
      { id: 3, name: t("Orders"), path: "/orders" },
      { id: 4, name: t("Earnings"), path: "/wallet" },
      { id: 5, name: t("Messages"), path: "/message" },
      ...admin,
    ];
  }
  return [
    {
      id: 1,
      name: t("Hire"),
      children: [
        { name: t("Post a project"), path: "/createproject" },
        { name: t("My projects"), path: "/manageprojects" },
        { name: t("Find talent"), path: "/findtalent" },
        { name: t("Find a supervisor"), path: "/supervisors" },
        { name: t("Find services"), path: "/findservice" },
      ],
    },
    {
      id: 2,
      name: t("Shop"),
      children: [
        { name: t("Browse products"), path: "/findproduct" },
        { name: t("My cart"), path: "/shopcart" },
      ],
    },
    { id: 3, name: t("Orders"), path: "/orders" },
    { id: 4, name: t("Messages"), path: "/message" },
    ...admin,
  ];
};

const Navigation = ({ user }) => {
  const navigation = getNavigation(user);
  return (
    <ul className="ace-responsive-menu ui-navigation w-full list-none m-0 p-0 bg-transparent md-b:w-auto">
      {navigation.map((item) => (
        <li
          key={item.id}
          className={`visible_list menu-active border-0 inline-block m-0 p-0 text-start list-none ${
            item.id === 1 ? "home-menu-parent" : ""
          }`}
        >
          {item.children ? (
            <span className="cursor-pointer border-0 m-0 !py-[18px] relative capitalize text-[#222] font-medium rounded-[60px] text-center max-[1199px]:px-[8px] max-[1399px]:px-[11px] !flex justify-center items-center gap-1 hover:text-[#5BBB7B]">
              <span className="title">{item.name}</span> <IoIosArrowDown />
            </span>
          ) : (
            <Link
              to={item.path}
              className="list-item cursor-pointer border-0 m-0 !py-[18px] relative capitalize text-[#222] font-medium rounded-[60px] text-center max-[1199px]:px-[8px] max-[1399px]:px-[11px] hover:text-[#5BBB7B]"
            >
              <span className="title">{item.name}</span>
            </Link>
          )}

          {item.children && (
            <ul
              className={`sub-menu bg-white rounded-[12px] !shadow-na py-[15px] px-0 z-[9999] w-[260px] hidden list-none clear-both m-0 absolute ${
                item.id === 1 ? "home-menu" : ""
              }`}
            >
              {item.children.map((child) => (
                <li
                  key={child.path}
                  className="menu-active border-s-2 border-l-transparent py-1 px-[30px] transition-all duration-500 ease-linear relative list-none hover:bg-[#F0EFEC] hover:border-s-[#5BBB7B] cursor-pointer"
                >
                  <Link to={child.path} className="block">
                    <span className="title">{child.name}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
  );
};

Navigation.propTypes = { user: PropTypes.object };

export default Navigation;
