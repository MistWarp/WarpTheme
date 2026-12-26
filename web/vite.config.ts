import { defineConfig } from "vite";
import preact from "@preact/preset-vite";

/* The server serves the build from ../public and answers /api and /styles. In
   development Vite passes those on, as if from the server's own pages: the
   server takes changes only from there. */
const server = process.env.SCRATCH_THEME ?? "http://127.0.0.1:5609";
const passOn = { target: server, headers: { Origin: process.env.APP_URL ?? "http://localhost:5609" } };
const proxy = { "/api": passOn, "/styles": passOn };

export default defineConfig({
  plugins: [preact()],
  build: { outDir: "../public", emptyOutDir: true },
  server: { proxy },
  preview: { proxy },
});
