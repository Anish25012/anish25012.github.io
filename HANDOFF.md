# Handoff

## Goal
Anish's portfolio site (Astro + TypeScript + Three.js, static, for GitHub Pages at https://anish25012.github.io, repo to be named `anish25012.github.io`).

Hero requirements (see `references/notes.md`): realistic, detailed 3D lakeside, warm, mellow Japanese-animation mood, bloom on lanterns, fog, good lighting and tone mapping, drifting sakura petals. A day and a night version of one scene: it opens split down the middle (day left, night right, glowing seam). The visitor picks a side or uses the toggle and the seam sweeps across. Remember the choice; with reduced motion, switch instantly. Full quality on capable devices, a lighter tier on weak ones, still images as the fallback. Must hold 60 fps.

**Never push, create the GitHub repo or deploy without asking Anish first.**

**The hero is approved (2026-12-20). Now building the rest of the site.**

## Third round: done (2026-12-20), waiting for Anish's review and answers
Anish asked for: (1) subset the Japanese font; (2) fix the earlier open items (slow first load, dawn-sky streak, three on devices that don't run 3D, phone + reduced-motion check in a real browser); (3) text glow (golden by day, lantern by night, per side of the seam) and hover/tap effects; (4) start the rest of the site with Codex taking its share.

### Done
- **Site** (one page): hero → three project walkthroughs → skills strip → contact footer, plus a header that slides in after the hero with a day/night toggle. `<html data-theme>` follows the hero (split = system setting). README and `.github/workflows/deploy.yml` (check, unit tests, build, deploy to Pages) are written; nothing pushed.
  - Content: `src/data/projects.ts` (claims from the repos, as summarised to Anish on 2026-12-19), `src/data/site.ts`. Add a project = add an entry; custom picture = `src/components/visuals/<id>.astro`.
  - Walkthrough: `Walkthrough.astro` + `src/site/walkthrough.ts`. Desktop: steps left, sticky stage right, active at mid-screen. Phones (≤820px): stage sticks to the top (36svh, solid with a fade below), steps activate at 72% of the screen height so the active text is always in view below the stage.
- **Codex** built (each in its own worktree, reviewed in Chrome at 1440 and 390, both themes, reduced motion, every word checked against projects.ts): the three project visuals, `Skills.astro` + `Contact.astro`, `src/fx/*` (cursor light, ripple, petals, tap equivalent; second round fixed the light on the light theme and title widths), and the Playwright suite (`tests/e2e`, 26 tests, `npm run test:e2e`). Its one expected-failure test found a real bug (header name tap target), fixed.
- **Claude**: skeleton, theme, header, walkthrough, hero glow + seal re-paint, fixes below, README, deploy workflow, all reviews.
- **Fonts**: Japanese characters come from 2.7 KB subsets (`scripts/subset-fonts.mjs`; re-run after adding Japanese text). Fonts per visit ~180 KB → 57 KB.
- **First load**: the stills now show at once on every tier and the live scene fades in over them at its first frame; environment maps 1024x512 → 256x128 (−2.2 MB). At 40 Mbps (cold cache, RTX 3070 Ti): stills ~0.14 s, live 3D ~3.5 s (was 3.8 s of plain gradient).
- **Dawn-sky streak**: it was bloom, not the sky image: the haze round the sun crossed a hard threshold at 1.1 in rings. Bloom threshold 1.5, smoothing 0.9 (`src/hero/post.ts`). Stills re-rendered.
- **three only on 3D devices**: `types.ts` is type-only, uniforms are built in the scene chunk. Entry script 233 KB → ~10 KB; the e2e suite checks the fallback tier never requests the scene chunk.
- **Phone + reduced motion**, checked in a visible Chrome window with touch emulation: no horizontal overflow, name fits, tap = ripple + petals, swipes on the name still scroll, reduced motion = no ripple/petals/seal re-paint, static glow only, entrance shown at once.
- Checks on main: `npm run check` 0/0/0, `npm test` 84 pass, `npm run test:e2e` 24 pass (2 phone-only skipped on desktop), build OK.

### Known issues / notes
- The tree (3.5 MB) is the largest download left; simplifying it to half saves ~1 MB but changes the approved look, so it was left alone.
- On phones the stills are cropped from a 16:9 render, while the live scene widens its view in portrait, so the framing shifts during the crossfade.
- `astro preview` allows one server per project: stop it (`npx astro preview stop`) before `npm run test:e2e`.

### Anish's answers (2026-12-20), now applied
- **Site rules: never show his phone number, graduation year or any project grade anywhere (site, README, CV PDFs).** `tests/e2e/portfolio.spec.ts` fails if a UK phone number or `tel:` appears in the page.
- He is going for both **data analyst and developer** roles: tagline, meta description and contact role line say so.
- Java marking system: solo ("My final year project…"). Stealth: in use, v0.1.0 released (`status` tag); never "phase 2 of 4".
- Skills strip: two rows, Data and Development, taken only from the skills sections of his two CVs (`src/data/site.ts`).
- Two CV buttons, "Data analyst CV" and "Developer CV": `public/cv/*.pdf` are copies of his CVs with the phone number taken out of the header line by `scripts/redact-cv.py` (PyMuPDF + Roboto; the originals are outside the repo and must never be committed). When he sends new CVs, re-run it and check the result by eye.
- Contact: email, LinkedIn and GitHub are set.
- He approved taking over the existing `anish25012.github.io` repo. Its Google Search Console file is now `public/google0488e589882fc8fe.html`. `/stealth/` (project page + privacy policy) is served by the stealth repo's own Pages, not this one, and the Stealth walkthrough links to it.

### Live (2026-12-20)
- Pushed to `Anish25012/anish25012.github.io`, Pages source switched to GitHub Actions; the Deploy workflow passed. https://anish25012.github.io/ serves the portfolio (full 3D tier, no errors), and the verification file (byte-identical), `/stealth/`, `/stealth/privacy.html`, both CVs and the favicon all return 200.
- Tagline option 1 confirmed. "First Class Honours" stays in the CVs (Anish's choice; it is a degree result, not a project grade).
- Every push to `main` now redeploys. Still ask Anish before each push.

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
