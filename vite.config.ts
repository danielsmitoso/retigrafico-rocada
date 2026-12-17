import path from "node:path";

import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

// No GitHub Pages o app fica em https://<usuario>.github.io/retigrafico-rocada/
const BASE = process.env.BASE_PATH ?? "/retigrafico-rocada/";

export default defineConfig({
  base: BASE,
  plugins: [
    tanstackRouter({ target: "react", autoCodeSplitting: true }),
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      injectRegister: null, // registro feito em src/modulos/pwa.ts
      manifest: false, // public/manifest.webmanifest
      filename: "sw.js",
      workbox: {
        // App de uma página só (rotas por #): sem internet, sempre abre o index.html guardado.
        navigateFallback: "index.html",
        globPatterns: ["**/*.{js,css,html,svg,png,json,webmanifest}"],
        // Excel e zip só são usados no escritório: ficam fora do pacote offline do celular.
        globIgnores: ["**/exceljs*.js", "**/jszip*.js"],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },
    }),
  ],
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
  },
});
