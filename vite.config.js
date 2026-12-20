import { defineConfig } from "vite";
export default defineConfig({
  base: "./",
  publicDir: "assets",
  build: { outDir: "dist", assetsInlineLimit: 0, chunkSizeWarningLimit: 1200, target: "es2020" },
  worker: { format: "es" },
  server: { port: 5173, host: "127.0.0.1", hmr: false },
});
