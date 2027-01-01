import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const outDir = join(import.meta.dirname, "../server/loom_server/static");
const proxyUrl = process.env.LOOM_DEV_PROXY_URL ?? "http://localhost:4000";

/** LiteLLM serves files uncompressed, so the build ships a .gz next to every script and stylesheet. */
const gzipAssets: Plugin = {
  name: "gzip-assets",
  closeBundle() {
    const assets = join(outDir, "assets");
    for (const file of readdirSync(assets).filter((name) => /\.(js|css|svg)$/.test(name))) {
      writeFileSync(join(assets, `${file}.gz`), gzipSync(readFileSync(join(assets, file)), { level: 9 }));
    }
  },
};

export default defineConfig({
  base: "/loom/",
  plugins: [react(), tailwindcss(), gzipAssets],
  resolve: { alias: { "@": join(import.meta.dirname, "src") } },
  build: { outDir, emptyOutDir: true },
  server: { proxy: { "^/(?!loom/(?!api/))": proxyUrl } },
});
