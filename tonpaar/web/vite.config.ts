import { defineConfig } from "vite";
import { resolve } from "node:path";

// index.html = Programm (unverändert aus programm/app/index.html kopiert)
// ton-test.html = Testseite aus Baustein 00 (versteckt, nur per Adresse erreichbar)
export default defineConfig({
  base: "./",
  build: {
    outDir: "dist",
    emptyOutDir: true,
    cssMinify: false, // Programm-CSS (light-dark()) nicht umschreiben lassen
    rollupOptions: {
      input: {
        index: resolve(import.meta.dirname, "index.html"),
        "ton-test": resolve(import.meta.dirname, "ton-test.html"),
      },
    },
  },
  test: { environment: "jsdom", include: ["tests/**/*.test.ts"] },
} as any);
