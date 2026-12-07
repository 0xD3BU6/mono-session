import { defineConfig } from "/home/dazai/Documents/fuckingaround/mono-session/node_modules/vite/dist/node/index.js";
import react from "/home/dazai/Documents/fuckingaround/mono-session/node_modules/@vitejs/plugin-react/dist/index.js";
export default defineConfig({
  root: import.meta.dirname,
  base: "./",
  plugins: [react()],
  build: { outDir: "dist", target: "es2022", emptyOutDir: true, chunkSizeWarningLimit: 9000 },
  worker: { format: "es" },
  resolve: { dedupe: ["react", "react-dom", "zustand", "@tauri-apps/api"] },
});
