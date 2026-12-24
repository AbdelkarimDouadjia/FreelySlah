import { cityNames } from "./cityNames.mjs";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const target = process.env.VITE_DEV_API_TARGET
    || loadEnv(mode, process.cwd(), "VITE_DEV_API_TARGET").VITE_DEV_API_TARGET
    || "http://localhost:8800";
  return {
    plugins: [react(), cityNames()],
    server: {
      port: 5173,
      proxy: {
        "/api": { target, changeOrigin: true },
        "/uploads": { target, changeOrigin: true },
        "/socket.io": { target, ws: true, changeOrigin: true },
      },
    },
    build: {
      rolldownOptions: {
        output: {
          // libraries change less often than the app: kept apart, they stay in the visitor's cache
          codeSplitting: {
            groups: [
              { name: "react", test: /node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/ },
              { name: "firebase", test: /node_modules[\\/]@?firebase[\\/]/ },
              { name: "motion", test: /node_modules[\\/](gsap|@gsap)[\\/]/ },
              { name: "i18n", test: /node_modules[\\/](i18next|react-i18next)[\\/]/ },
            ],
          },
        },
      },
    },
  };
});
