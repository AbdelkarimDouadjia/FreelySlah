import { lazy } from "react";
import { createBrowserRouter, Navigate, RouterProvider } from "react-router-dom";
import { SiteLayout, BareLayout, RequireAuth, GuestOnly, FormOf } from "../layout/Layout.jsx";
import Crash from "../pages/Crash/Crash.jsx";

const Home = lazy(() => import("../pages/Home/HomePage.jsx"));
const Login = lazy(() => import("../pages/Login/Login.jsx"));
const Signup = lazy(() => import("../pages/Signup/Signup.jsx"));
const ForgotPassword = lazy(() => import("../pages/Auth/ForgotPassword.jsx"));
const ResetPassword = lazy(() => import("../pages/Auth/ResetPassword.jsx"));
const VerifyEmail = lazy(() => import("../pages/Auth/VerifyEmail.jsx"));
const StopEmails = lazy(() => import("../pages/Auth/StopEmails.jsx"));
const Welcome = lazy(() => import("../pages/Welcome/Welcome.jsx"));
const HomeClient = lazy(() => import("../pages/HomeClient/HomeClient.jsx"));
const HomeFreelancer = lazy(() => import("../pages/HomeFreelancer/HomeFreelancer.jsx"));

const Categories = lazy(() => import("../pages/Categories/Categories.jsx"));
const Category = lazy(() => import("../pages/Categories/Category.jsx"));
const Saved = lazy(() => import("../pages/Saved/Saved.jsx"));
const FindService = lazy(() => import("../pages/FindService/FindService.jsx"));
const FindJob = lazy(() => import("../pages/FindJob/FindJob.jsx"));
const FindTalent = lazy(() => import("../pages/FindTalent/FindTalent.jsx"));
const Agents = lazy(() => import("../pages/Agents/Agents.jsx"));
const AgentDetail = lazy(() => import("../pages/Agents/AgentDetail.jsx"));
const AgentRun = lazy(() => import("../pages/Agents/AgentRun.jsx"));
const FindProduct = lazy(() => import("../pages/FindProduct/FindProduct.jsx"));
const Service = lazy(() => import("../pages/Service/Service.jsx"));
const Project = lazy(() => import("../pages/Project/Project.jsx"));
const Product = lazy(() => import("../pages/Product/Product.jsx"));
const Store = lazy(() => import("../pages/Store/Store.jsx"));
const PublicProfile = lazy(() => import("../pages/Profile/PublicProfile.jsx"));
const ContactUs = lazy(() => import("../pages/Contact/ContactUs.jsx"));
const AboutUS = lazy(() => import("../pages/AboutUS/AboutUs.jsx"));
const BecomeSeller = lazy(() => import("../pages/BecomeSeller/BecomeSeller.jsx"));
const News = lazy(() => import("../pages/News/News.jsx"));
const NewsDetails = lazy(() => import("../pages/News/NewsDetails.jsx"));
const NotFound = lazy(() => import("../pages/NotFound/NotFound.jsx"));
const Help = lazy(() => import("../pages/Company/Help.jsx"));
const Legal = lazy(() => import("../pages/Company/Legal.jsx"));

const ServiceForm = lazy(() => import("../pages/ManageServices/ServiceForm.jsx"));
const ProjectForm = lazy(() => import("../pages/ProjectForm/ProjectForm.jsx"));
const ProductForm = lazy(() => import("../pages/ManageProducts/ProductForm.jsx"));
const ManageProducts = lazy(() => import("../pages/ManageProducts/ManageProducts.jsx"));
const ManageServices = lazy(() => import("../pages/ManageServices/ManageServices.jsx"));
const ManageProjects = lazy(() => import("../pages/ManageProjects/ManageProjects.jsx"));
const ProjectProposals = lazy(() => import("../pages/ManageProjects/ProjectProposals.jsx"));
const Workspace = lazy(() => import("../pages/Workspace/Workspace.jsx"));
const SupervisorSettings = lazy(() => import("../pages/Settings/components/SupervisorProfile.jsx"));
const CredentialSettings = lazy(() => import("../pages/Settings/components/Credentials.jsx"));
const AvailabilitySettings = lazy(() => import("../pages/Settings/components/Availability.jsx"));
const FindSupervisor = lazy(() => import("../pages/Supervisors/FindSupervisor.jsx"));
const SupervisorPage = lazy(() => import("../pages/Supervisors/SupervisorPage.jsx"));
const SavedProjects = lazy(() => import("../pages/SavedProjects/SavedProjects.jsx"));
const Proposals = lazy(() => import("../pages/Proposals/Proposals.jsx"));
const ShopCart = lazy(() => import("../pages/Shop/ShopCart/ShopCart.jsx"));
const ShopCheckOut = lazy(() => import("../pages/Shop/ShopCheckOut/ShopCheckOut.jsx"));
const GigCheckout = lazy(() => import("../pages/Pay/Pay.jsx"));
const PaymentResult = lazy(() => import("../pages/Pay/PaymentResult.jsx"));
const MockPayment = lazy(() => import("../pages/Pay/MockPayment.jsx"));
const Invoice = lazy(() => import("../pages/Shop/Invoice/Invoice.jsx"));
const Orders = lazy(() => import("../pages/Orders/Orders.jsx"));
const OrderDetails = lazy(() => import("../pages/Orders/OrderDetails.jsx"));
const Appointments = lazy(() => import("../pages/Appointments/Appointments.jsx"));
const Message = lazy(() => import("../pages/Message/Message.jsx"));
const Notifications = lazy(() => import("../pages/Notifications/Notifications.jsx"));
const Wallet = lazy(() => import("../pages/Wallet/Wallet.jsx"));
const Settings = lazy(() => import("../pages/Settings/Settings.jsx"));
const ContactInfo = lazy(() => import("../pages/Settings/components/ContactInfo.jsx"));
const ProfileSettings = lazy(() => import("../pages/Settings/components/ProfileSettings.jsx"));
const BillingPayments = lazy(() => import("../pages/Settings/components/BillingPayments.jsx"));
const GetPaid = lazy(() => import("../pages/Settings/components/GetPaid.jsx"));
const PasswordSecurity = lazy(() => import("../pages/Settings/components/PasswordSecurity.jsx"));
const NotificationSettings = lazy(() => import("../pages/Settings/components/NotificationSettings.jsx"));
const EditProfile = lazy(() => import("../pages/Settings/components/EditProfile.jsx"));
const Admin = lazy(() => import("../pages/Admin/Admin.jsx"));

// A page that breaks shows Crash inside its layout; a layout that breaks shows it alone
const guarded = (element, children) => ({ element, errorElement: <Crash />, children: [{ errorElement: <Crash />, children }] });

const router = createBrowserRouter([
  guarded(<SiteLayout />, [
    { path: "/", element: <Home /> },
    { path: "/home", element: <Home /> },
    { path: "/services", element: <Categories /> },
    { path: "/services/:slug/:wilaya?", element: <Category /> },
    { path: "/saved", element: <Saved /> },
    { path: "/findservice", element: <FindService /> },
    { path: "/findjob", element: <FindJob /> },
    { path: "/findtalent", element: <FindTalent /> },
    { path: "/agents", element: <Agents /> },
    { path: "/agents/:code", element: <AgentDetail /> },
    { path: "/supervisors", element: <FindSupervisor /> },
    { path: "/supervisors/:id", element: <SupervisorPage /> },
    { path: "/findproduct", element: <FindProduct /> },
    { path: "/service/:id", element: <Service /> },
    { path: "/project/:id", element: <Project /> },
    { path: "/product/:id", element: <Product /> },
    { path: "/store/:userId", element: <Store /> },
    { path: "/profile/:id", element: <PublicProfile /> },
    { path: "/contactus", element: <ContactUs /> },
    { path: "/contact", element: <Navigate to="/contactus" replace /> },
    { path: "/about", element: <Navigate to="/aboutus" replace /> },
    { path: "/help", element: <Help /> },
    { path: "/terms", element: <Legal doc="terms" key="terms" /> },
    { path: "/legal", element: <Navigate to="/terms" replace /> },
    { path: "/privacy", element: <Legal doc="privacy" key="privacy" /> },
    { path: "/aboutus", element: <AboutUS /> },
    { path: "/become-seller", element: <BecomeSeller /> },
    { path: "/news", element: <News /> },
    { path: "/news/:id", element: <NewsDetails /> },
    { path: "/shopcart", element: <ShopCart /> },
    {
      element: <RequireAuth />,
      children: [
        { path: "/homeclient", element: <HomeClient /> },
        { path: "/agents/runs/:id", element: <AgentRun /> },
        { path: "/homefreelancer", element: <HomeFreelancer /> },
        { path: "/createproject", element: <FormOf form={ProjectForm} /> },
        { path: "/updateproject/:id", element: <FormOf form={ProjectForm} /> },
        { path: "/manageprojects", element: <ManageProjects /> },
        { path: "/manageprojects/:id", element: <ProjectProposals /> },
        { path: "/project/:id/workspace", element: <Workspace /> },
        { path: "/shopcheckout", element: <ShopCheckOut /> },
        { path: "/checkout/service/:id", element: <GigCheckout /> },
        { path: "/payment/result", element: <PaymentResult /> },
        { path: "/payment/mock", element: <MockPayment /> },
        { path: "/orders", element: <Orders /> },
        { path: "/orders/:id", element: <OrderDetails /> },
        { path: "/appointments", element: <Appointments /> },
        { path: "/notifications", element: <Notifications /> },
        { path: "/editmyprofile", element: <Navigate to="/settings/profile" replace /> },
        {
          path: "/settings",
          element: <Settings />,
          children: [
            { index: true, element: <Navigate to="contact-info" replace /> },
            { path: "contact-info", element: <ContactInfo /> },
            { path: "profile", element: <EditProfile /> },
            { path: "profile-settings", element: <ProfileSettings /> },
            { path: "billing-payments", element: <BillingPayments /> },
            { path: "get-paid", element: <GetPaid /> },
            { path: "password-security", element: <PasswordSecurity /> },
            { path: "notifications", element: <NotificationSettings /> },
            { path: "supervisor", element: <SupervisorSettings /> },
            { path: "credentials", element: <CredentialSettings /> },
            { path: "availability", element: <AvailabilitySettings /> },
          ],
        },
        {
          element: <RequireAuth seller />,
          children: [
            { path: "/createservice", element: <FormOf form={ServiceForm} /> },
            { path: "/updateservice/:id", element: <FormOf form={ServiceForm} /> },
            { path: "/manageservices", element: <ManageServices /> },
            { path: "/manageproducts", element: <ManageProducts /> },
            { path: "/createproduct", element: <FormOf form={ProductForm} /> },
            { path: "/updateproduct/:id", element: <FormOf form={ProductForm} /> },
            { path: "/savedprojects", element: <SavedProjects /> },
            { path: "/proposals", element: <Proposals /> },
            { path: "/wallet", element: <Wallet /> },
          ],
        },
        { element: <RequireAuth role="admin" />, children: [{ path: "/admin/*", element: <Admin /> }] },
      ],
    },
    { path: "*", element: <NotFound /> },
  ]),
  guarded(<SiteLayout footer={false} />, [
    { element: <RequireAuth />, children: [{ path: "/message", element: <Message /> }, { path: "/message/:id", element: <Message /> }] },
  ]),
  guarded(<BareLayout />, [
    {
      element: <GuestOnly />,
      children: [
        { path: "/login", element: <Login /> },
        { path: "/signup", element: <Signup /> },
        { path: "/forgot-password", element: <ForgotPassword /> },
      ],
    },
    { path: "/reset-password", element: <ResetPassword /> },
    { path: "/verify-email", element: <VerifyEmail /> },
    { path: "/stop-emails", element: <StopEmails /> },
    { element: <RequireAuth />, children: [{ path: "/welcome", element: <Welcome /> }, { path: "/invoice/:id", element: <Invoice /> }] },
  ]),
]);

const Router = () => <RouterProvider router={router} />;

export default Router;
