import { defineConfig } from "vite";
import solid from "@solidjs/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { rmSync } from "node:fs";

/**
 * Files in public/ the API serves instead (Admin › Content can replace them; server/routes/content.ts). They stay in
 * public/ as the defaults, but leave the build: on Vercel a static file would win over vercel.json's rewrite to the API.
 * In development the proxy below sends them to the API too.
 */
const SERVED_BY_API = ["llms.txt", "humans.txt", "og.png", "favicon.svg", "apple-touch-icon.png", "icon-192.png", "icon-512.png", "icon-maskable-512.png"];
const servedByApi = { name: "served-by-api", apply: "build" as const,
  closeBundle() { for (const f of SERVED_BY_API) rmSync(new URL(`dist/${f}`, import.meta.url), { force: true }); } };

export default defineConfig({
  plugins: [solid(), tailwindcss(), servedByApi],
  resolve: { alias: { "~": "/src" } },
  server: {
    // `mise run dev` at the repository root starts this on :8000 and the API on :8001.
    port: 8000,
    strictPort: true,
    proxy: Object.fromEntries(["/api", "/checkins/export", "/top/export", "/best/export", "/atlas/export", "/trips/export", "/lists/export", "/collections/export", "/journeys/export", "/story/export", "/community/export", "/tripplaces/export", ...SERVED_BY_API.map((f) => `/${f}`)]
      .map((p) => [p, `http://localhost:${process.env.API_PORT ?? 8001}`])),
  },
  // flags stay separate files, fetched only when one is on screen
  build: { outDir: "dist", chunkSizeWarningLimit: 2000,
    // the app shell plus the static error pages (404.html, 500.html), which share its styles and error scene
    rollupOptions: { input: { index: "index.html", "404": "404.html", "500": "500.html" } }, assetsInlineLimit: (file) => (file.includes("flag-icons") ? false : undefined) },
  worker: { format: "es" },
});
