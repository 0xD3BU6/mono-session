# Mono Session website

React + TypeScript + Vite, Tailwind CSS v4, shadcn/ui (Radix), `motion` for animation.

Theme palettes and the blocklist are imported straight from the app
(`../src/lib/themes.ts`, `../src-tauri/default-blocklist.txt`), so the site's
theme switcher and "Try the bouncer" demo always match the shipped app.

## Develop

```bash
cd site
npm install
npm run dev        # http://localhost:5173
```

## Build and deploy

```bash
npm run build      # outputs site/dist/
```

`dist/` is a static site with relative paths, so it works from any host or
sub-path (GitHub Pages, Netlify, Cloudflare Pages). The `.deb` is served from
`public/downloads/`.

## New release

1. Build the app: `npx tauri build --bundles deb` (from the repo root).
2. Copy the `.deb` into `site/public/downloads/`.
3. Update `src/lib/release.ts` (version, file name, size, `sha256sum` output).
4. To host the download on GitHub Releases instead, set `url` in
   `src/lib/release.ts` to the release asset URL and delete `public/downloads/`.

## Adding shadcn components

```bash
npx shadcn@latest add dialog
```

The CLI may write `import { cn } from "cn"`; change it to `@/lib/utils`.
