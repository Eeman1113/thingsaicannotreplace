import { defineConfig } from "vite";
import { execSync } from "node:child_process";

// a build id that changes on every deploy: the commit when available, else the build time
const sha = (() => {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA.slice(0, 10);
  try { return execSync("git rev-parse --short=10 HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); } catch { return ""; }
})();
const BUILD_ID = `${sha || "local"}-${Date.now().toString(36)}`;

export default defineConfig(({ command }) => ({
  base: "./",
  publicDir: "assets",
  define: { __BUILD_ID__: JSON.stringify(command === "build" ? BUILD_ID : "dev") },
  build: { outDir: "dist", assetsInlineLimit: 0, chunkSizeWarningLimit: 1200, target: "es2020" },
  worker: { format: "es" },
  server: { port: 5173, host: "127.0.0.1", hmr: false },
}));
