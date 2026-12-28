import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";

const addonConfig = readFileSync(new URL("../config.yaml", import.meta.url), "utf8");
const release = /^version:\s*"(\d+\.\d+\.\d+(?:-[\w.-]+)?)"\s*$/m.exec(addonConfig)?.[1];
if (!release) throw new Error("Cannot determine the dashboard release from config.yaml");

export default defineConfig({
  plugins: [react()],
  define: { __BABY_BUDDY_VERSION__: JSON.stringify(release) },
  base: "./",
  build: {
    outDir: "dist",
    assetsDir: "assets",
  },
  server: {
    host: "127.0.0.1",
    proxy: {
      "/api": "http://localhost:8099",
    },
  },
});
