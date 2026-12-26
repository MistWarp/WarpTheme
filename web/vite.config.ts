import { defineConfig } from "vite";
import preact from "@preact/preset-vite";

/* The server serves the build from ../public and answers /api and /styles. In
   development Vite passes those on, so the app is same-origin as it is live. */
const server = process.env.SCRATCH_THEME ?? "http://127.0.0.1:5609";
const proxy = { "/api": server, "/styles": server };

export default defineConfig({
  plugins: [preact()],
  build: { outDir: "../public", emptyOutDir: true },
  server: { proxy },
  preview: { proxy },
});
