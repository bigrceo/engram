import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [react()],
  server: { port: 4077, proxy: { "/api": "http://127.0.0.1:8790", "/c/": "http://127.0.0.1:8790" }, fs: { allow: [".."] } },
  build: { target: "es2022", chunkSizeWarningLimit: 7000 },
});
