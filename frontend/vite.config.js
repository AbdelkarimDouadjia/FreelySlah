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
      chunkSizeWarningLimit: 1500,
      rollupOptions: {
        output: {
          manualChunks: {
            react: ["react", "react-dom", "react-router-dom"],
            antd: ["antd", "@ant-design/icons"],
            firebase: ["firebase/app", "firebase/auth"],
            editor: ["react-quill-new"],
          },
        },
      },
    },
  };
});
