import { defineConfig, normalizePath } from "vite";
import { createRequire } from "node:module";
import { viteStaticCopy } from "vite-plugin-static-copy";
import react from "@vitejs/plugin-react";
const require = createRequire(import.meta.url);
const assets = [
  "tesseract.js/dist/worker.min.js",
  "tesseract.js-core/tesseract-core-lstm.wasm.js",
  "@tesseract.js-data/vie/4.0.0_best_int/vie.traineddata.gz",
];
export default defineConfig({
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          const path = normalizePath(id);
          if (
            /\/node_modules\/(react|react-dom|react-router|react-router-dom|scheduler)\//.test(
              path,
            )
          )
            return "framework";
        },
      },
    },
  },
  plugins: [
    react(),
    viteStaticCopy({
      targets: assets.map((file) => ({
        src: normalizePath(require.resolve(file)),
        dest: "assets/ocr",
      })),
    }),
  ],
});
