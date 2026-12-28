import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { viteSingleFile } from "vite-plugin-singlefile";

// `npm run build`        → normal static site in dist/ (deploy this)
// `npm run build:single` → one self-contained dist-single/index.html (for previews / offline sharing)
export default defineConfig(({ mode }) => ({
  // Relative base so the same build works at a subdomain root (roi.hegdeananth.com)
  // or under a path (hegdeananth.com/roi/) without rebuilding.
  base: "./",
  plugins: [react(), tailwindcss(), ...(mode === "single" ? [viteSingleFile()] : [])],
  build: {
    outDir: mode === "single" ? "dist-single" : "dist",
    target: "es2020",
  },
  test: {
    include: ["src/**/*.test.ts"],
  },
}));
