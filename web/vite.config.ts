import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

// Relative paths and no external requests: the build is served from inside the app bundle.
export default defineConfig({
  base: "./",
  plugins: [react()],
  build: { outDir: "dist", emptyOutDir: true, assetsInlineLimit: 0, target: "safari17" },
  // The licence files live beside web/, at the top of the project; the settings show them (About.tsx).
  server: { host: "127.0.0.1", fs: { allow: [".."] } },
})
