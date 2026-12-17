import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { cloudflare } from "@cloudflare/vite-plugin";

export default defineConfig(({ command }) => ({
  plugins: [
    react(),
    tailwindcss(),
    cloudflare({
      remoteBindings: process.env.HQ_REMOTE_BINDINGS === "true",
      // R2 is not enabled in production yet (see wrangler.jsonc). Local dev gets a local bucket.
      config: command === "serve" ? { r2_buckets: [{ binding: "FILES", bucket_name: "playbrief-hq-files" }] } : undefined,
    }),
  ],
  resolve: {
    alias: {
      "@shared": fileURLToPath(new URL("./src/shared", import.meta.url)),
      "@": fileURLToPath(new URL("./src/app", import.meta.url)),
    },
  },
  server: { port: 5188, strictPort: true },
}));
