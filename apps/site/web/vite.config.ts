import { defineConfig } from "vite";
import solid from "@solidjs/vite-plugin";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [solid(), tailwindcss()],
  resolve: { alias: { "~": "/src" } },
  server: {
    // `npm run dev` at the repo root starts this on :8000 and the API on :8001.
    port: 8000,
    strictPort: true,
    proxy: Object.fromEntries(["/api", "/checkins/export", "/top/export", "/best/export", "/atlas/export", "/trips/export", "/lists/export", "/collections/export", "/journeys/export", "/story/export", "/community/export", "/tripplaces/export"]
      .map((p) => [p, `http://localhost:${process.env.API_PORT ?? 8001}`])),
  },
  // flags stay separate files, fetched only when one is on screen
  build: { outDir: "dist", chunkSizeWarningLimit: 2000,
    // the app shell plus the static error pages (404.html, 500.html), which share its styles and error scene
    rollupOptions: { input: { index: "index.html", "404": "404.html", "500": "500.html" } }, assetsInlineLimit: (file) => (file.includes("flag-icons") ? false : undefined) },
  worker: { format: "es" },
});
