import fs from "node:fs";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { RELEASE } from "./src/lib/release";

/**
 * Fills public/install.sh with the release details and writes it twice:
 *   /install.sh            short command: curl -fsSL <site>/install.sh | bash
 *   /downloads/install.sh  next to the .deb it installs
 * The site address comes from RELEASE.site (override with SITE_URL=… npm run build).
 */
function installScript(): Plugin {
  let outDir = "dist";
  return {
    name: "install-script",
    apply: "build",
    configResolved(c) {
      outDir = c.build.outDir;
    },
    closeBundle() {
      const file = path.resolve(outDir, "install.sh");
      const site = (process.env.SITE_URL || RELEASE.site).replace(/\/$/, "");
      const out = fs
        .readFileSync(file, "utf8")
        .replaceAll("__SITE_URL__", site)
        .replaceAll("__VERSION__", RELEASE.version)
        .replaceAll("__FILE__", RELEASE.file)
        .replaceAll("__SHA256__", RELEASE.sha256);
      fs.writeFileSync(file, out, { mode: 0o644 });
      fs.writeFileSync(path.resolve(outDir, "downloads/install.sh"), out, { mode: 0o644 });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), installScript()],
  // Relative asset paths so the build works from any sub-path (e.g. GitHub Pages).
  base: "./",
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
});
