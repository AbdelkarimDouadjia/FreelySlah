import React from "react";
import { ready } from "./i18n";
import { loadServerTexts } from "./i18n/serverText";
import { watchMissingImages } from "./utils/missingImages";
import { watchProblems } from "./utils/reportProblem";
import { useTranslation } from "react-i18next";
import ReactDOM from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ToastContainer, Slide } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import App from "./App.jsx";
import { CrashGuard } from "./pages/Crash/Crash.jsx";
import DialogHost from "./components/Dialogs/DialogHost.jsx";
import "./index.css";
import "./market.css";
import "./studio.css";
import "./global.css";
import "./motion.css";
import { AuthContextProvider } from "./context/AuthContext.jsx";
import { SocketProvider } from "./context/SocketContext.jsx";
import { SavedProvider } from "./context/SavedContext.jsx";
import { CartProvider } from "./context/CartContext.jsx";

loadServerTexts();
watchMissingImages();
watchProblems();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (count, err) => count < 2 && ![401, 403, 404].includes(err?.response?.status),
      refetchOnWindowFocus: false,
      staleTime: 30_000,
    },
  },
});

/** Re-renders the whole interface in the chosen language and direction (data stays cached). */
const LanguageRoot = () => {
  const { i18n } = useTranslation();
  const rtl = i18n.dir() === "rtl";
  return (
    <>
      <App key={i18n.language} />
      <ToastContainer position="top-center" autoClose={3500} newestOnTop limit={3} transition={Slide} pauseOnFocusLoss={false} rtl={rtl} />
      <DialogHost />
    </>
  );
};

ready.then(() => ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <CrashGuard>
    <QueryClientProvider client={queryClient}>
      <AuthContextProvider>
        <SocketProvider>
          <CartProvider>
            <SavedProvider><LanguageRoot /></SavedProvider>
          </CartProvider>
        </SocketProvider>
      </AuthContextProvider>
    </QueryClientProvider>
    </CrashGuard>
  </React.StrictMode>
));
