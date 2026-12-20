# Handoff

## Goal
Anish's portfolio site (Astro + TypeScript + Three.js, static, for GitHub Pages at https://anish25012.github.io, repo to be named `anish25012.github.io`).

Hero requirements (see `references/notes.md`): realistic, detailed 3D lakeside, warm, mellow Japanese-animation mood, bloom on lanterns, fog, good lighting and tone mapping, drifting sakura petals. A day and a night version of one scene: it opens split down the middle (day left, night right, glowing seam). The visitor picks a side or uses the toggle and the seam sweeps across. Remember the choice; with reduced motion, switch instantly. Full quality on capable devices, a lighter tier on weak ones, still images as the fallback. Must hold 60 fps.

**Never push, create the GitHub repo or deploy without asking Anish first.**

**The hero is approved (2026-12-20). Now building the rest of the site.**

## Third round: in progress (2026-12-20)
Anish asked for: (1) subset the Japanese font; (2) check and fix the earlier open items: ~5 s first load while shaders compile, the pink/green streak in the dawn sky, only download three on devices that run 3D, phone layout and reduced motion checked in a real browser; (3) text glow (golden by day, lantern by night, each side of the seam) and hover effects (name: cursor light + ripple + petals, seal hover re-paints the ink; tagline: light; project titles: light + ripple; buttons/links: glow + lift + focus ring; touch equivalent; reduced motion = static glow only); (4) start the rest of the site with Codex taking its share.

### Done
- Site skeleton (Claude): `src/data/{types,projects,site}.ts` (all content; add a project = add an entry), `src/styles/site.css` (theme tokens `--site-*`, buttons/links with glow + lift + focus ring, `data-reveal`), `SiteHeader.astro` + `src/site/theme.ts` (header slides in after the hero; its toggle drives the hero's day/night controller; `<html data-theme>` follows the hero mode, split = system setting), `Walkthrough.astro` + `GenericVisual.astro` + `src/site/walkthrough.ts` (sticky stage + steps; custom visual per project auto-loaded from `src/components/visuals/<id>.astro`), `src/site/reveal.ts`.
- three no longer in the entry script (233 KB → 10 KB): `types.ts` is type-only; `uniforms.ts` builds the shared uniforms inside the scene chunk.
- Day glow on the name (`.hero__glow--day`, golden) beside the night glow; letters have an inner `[data-fx-letter][data-fx-index]` span for hover effects. Seal hover re-paints the wash (`mountSealRepaint` in `main.ts`).
- `@playwright/test` installed; use the local Chrome (`channel: 'chrome'`), never download browsers.

### In progress (Codex, worktrees in `../portfolio-wt/<task>` on `codex/<task>`)
- `stealth`, `aurora`, `java`: `src/components/visuals/<project id>.astro`.
- `footer`: `Skills.astro`, `Contact.astro`.
- `textfx`: `src/fx/textfx.ts` + `.css` + test (contract: `[data-fx="name|tagline|title"]`, transforms only on `[data-fx-letter]`).
- `e2e`: `playwright.config.ts`, `tests/e2e/*` and the `test:e2e` script.
- Claude, on main: font subset, faster first frame, sky streak, then phone/reduced-motion checks.

### Waiting on Anish
Open questions from the first session: Java marking system solo or team (and which parts); say Stealth is in progress?; final skills list; CV PDF; email; LinkedIn URL; may we take over the existing `anish25012.github.io` repo. CV/LinkedIn/email are `null` in `src/data/site.ts` and hidden until set.

### Next steps
1. Review each Codex branch (diff, check/test/build, view in Chrome at 1440 and 390, both themes, reduced motion), send back with feedback if needed (two rounds), merge.
2. README, GitHub Actions deploy workflow (ask before creating the repo / pushing).

## Second round: done (2026-12-20), waiting for Anish's next review
- **Toggle:** pill-shaped day/night switch (`.hero__switch`, built by Codex). The thumb's position and glow follow `--seam`; a pointer click on a side goes to that side; Enter/Space toggles.
- **Jetty:** the gallows-like frame (node `modular_wooden_pier_section_05`) is removed by `preparePier` in `scripts/fetch-assets.mjs`. Rebuild with `node scripts/fetch-assets.mjs --skip-download --only-model=modular_wooden_pier`. Fallback stills re-rendered.
- **Type (Anish chose option B):** name in Zen Old Mincho 700 on a sumi ink wash, with a vermilion 灯 seal; labels, tagline and buttons in DM Sans. Fonts are self-hosted via `@fontsource` (OFL, in `CREDITS.md`). The wash mask is `public/hero/brush/wash.webp` from `scripts/make-brushes.mjs`.
  - Entrance (CSS only, transform/opacity, off with reduced motion): label rises → wash paints (two opposing transforms under a static feathered mask) → letters surface one by one → seal stamps → tagline.
  - Night glow: `.hero__glow` holds a glowing copy of the name in a window that starts at the seam (transforms from `--seam`, `--hero-w`, `--name-x`; `main.ts` measures the last two on resize). In split view only the night side glows. Letter alignment checked at 0 px offset on desktop and at 390 px wide.
- **Tagline (Anish chose option 4 for now; may tweak):** "I like turning messy data into something people can use. Here's what I've built." It's in `src/components/Hero.astro`.
- No worktrees or extra branches remain; `main` only.

### Open
1. A visit downloads ~180 KB of fonts. Seven of the nine files are Japanese chunks for six decorative characters (湖畔の灯, 夜明け, 夜). Subsetting a tiny font for those would save most of it.
2. Earlier open items below still apply (first-visit shader compile, entry script size, sky streak).

## Status: prototype finished, waiting for Anish's review
Open it: `npm run build` then `npm run preview`, then http://localhost:4321 (or `npm run dev`).
URL options: `?tier=full|lite|fallback` forces a tier; `?debug` keeps the tier fixed, records frame times in `window.heroFrames` and start-up timings in `window.heroTiming`, and exposes `window.hero` (scene, camera, shared uniforms, api).

### What's where
- `src/components/Hero.astro`, `src/styles/hero.css`: markup and CSS (written by Codex, reviewed). Contract: root `[data-hero]` with `data-mode`, `data-tier`, `data-ready`, `data-transitioning`, `--seam`; canvas `[data-hero-canvas]`; buttons `data-daynight="day|night|toggle"`.
- `src/hero/main.ts`: `mountHero(root)`: tier choice, day/night controller, render loop, pause off-screen or in hidden tabs, one-step downgrade full → lite on sustained slow frames (only while the page has focus; it never drops to stills by itself).
- `src/hero/scene.ts`: scene assembly; all placement is in the `LAYOUT` constant at the top. Shaders compile with `compileAsync` before the first frame.
- `src/hero/post.ts`: atmosphere pass (height fog, low mist on the full tier, seam glow) → bloom → ACES tone mapping → vignette, with dithering.
- `src/hero/lighting.ts`: patches Standard materials so day and night lighting blend per pixel by the seam (sun = directional light 0, moon = 1, point lights and emissive glow are night-only).
- `public/hero/fallback/day.webp`, `night.webp`: 1920x1080 stills rendered from the scene (full tier) for the fallback tier. Re-render them after visual changes: load `/?debug&tier=full`, call `hero.api.setSize(1920,1080)`, set `hero.shared.uSeam.value` to 1.06 (day) or -0.06 (night), `hero.api.render(0.016, 20)`, then `renderer.domElement.toDataURL('image/webp', 0.82)`.
- `scripts/fetch-assets.mjs --only-sky` rebuilds the sky crops from `assets-src/` without touching models.

### Repo state
- All work is committed on `main` (nothing pushed; no GitHub repo yet). The untracked `Portfolio - Shortcut.lnk` is Anish's own file: leave it alone and don't commit it.
- The Codex worktrees and `codex/*` branches have been removed (all were merged into `main`); `main` is the only branch. For new Codex tasks, create fresh worktrees in `../portfolio-wt/<task>` on `codex/<task>` branches.

### Verified
- `npm run check` (0 errors), `npm test` (68 pass), `npm run build`.
- In Chrome (RTX 3070 Ti): full tier renders in ~4 ms a frame at 2560x1223; split, sweep to night, saved choice, hidden choice buttons, toggle label; fallback tier shows the split stills.

## Known issues / next steps if Anish wants changes
1. Not yet checked on a phone-sized screen or with reduced motion on in a real browser (unit tests cover reduced motion in the controller).
2. First visit on Windows: shaders take ~5 s to compile (Direct3D); the warm gradient shows meanwhile. Cached afterwards.
3. The entry script is ~233 KB because `src/hero/types.ts` imports `Vector2` from three at runtime; making the fallback tier skip three would need that removed.
4. A faint pink/green streak right of the sun in the dawn sky comes from the source HDR.
5. Then (after approval): the rest of the site per the original brief (projects with walkthroughs, skills, CV, contact), README, GitHub Actions deploy.
