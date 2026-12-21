# Handoff

## Start here (2026-12-21, evening): round 9, smoother and faster everywhere
- Branch `claude/perf-polish` (from `sync/wip`). Nothing pushed, nothing merged to `main`. `main` and the live site are unchanged: the gold ink painting and the link previews.
- Anish's brief: make the site smoother, faster and bug-free on any machine and polish the look, without changing the design. Measure first with repeatable scripts in `scripts/perf/`; targets: no frame over 50 ms in animations at 4x CPU throttle, steady 60 fps on a normal desktop, on throttled mobile LCP < 2.5 s, CLS < 0.1, INP < 200 ms, zero console errors or warnings, nothing broken with reduced motion or small screens. Every fix needs a test or perf check. Visual changes need before/after pictures and Anish's yes before merging; performance-only fixes must look pixel-identical. Ask before any push; no merge to `main` or deploy without his go-ahead. Finish with a before/after table, bugs fixed, visual changes, what couldn't be fixed, and who did what.
- Laptop used for measuring: i5-9300H, 16 GB, Intel UHD 630 + RTX 2060, 1920x1080 at 144 Hz. Chrome draws on the Intel card by default, so the site picks the lite tier here (the desktop's RTX 3070 Ti gets full). Numbers are not comparable with the desktop's in the history.

### Done so far
- `scripts/perf/lib.mjs` (static gzip server for `dist/`, headed browser launch, in-page probe, profiles desktop / cpu4 / cpu6 / mobile / slow / reduced, statistics), `run.mjs` (scenarios `visit`, `static`, `memory`; one JSON per run in `perf-results/<label>/`, not committed), `report.mjs` (summary and before/after tables in `scripts/perf/reports/`), `lighthouse.mjs` (mobile and desktop presets, headed). Usage is in each file's header. Build first: `npx astro build`.
- Playwright's Chromium, Firefox and WebKit are installed on the laptop; `lighthouse` added as a dev dependency.

### In progress
- Baseline: `node scripts/perf/run.mjs --label baseline` (Chromium first, then Firefox and WebKit), then `lighthouse.mjs --label baseline` and `run.mjs --label baseline --scenarios memory --profiles desktop`.
- Codex (worktree `../portfolio-wt/ink-scripts`, branch `codex/ink-scripts`): `scripts/perf/ink.mjs`, the rebuilt ink-show scripts (film, edgestep, func, cut, bar). To review and run.

### Found so far (to fix, each with a check)
1. `src/journey/stops.ts` `mark(0)` at mount sets `data-ready` on the hero (it is stop 0) before the first 3D frame is drawn, so `hero.css` fades the stills over an empty canvas. On the laptop the first frame comes 1.5-2 s later.
2. The hero's first 3D frame blocks the page for 1.5-2.3 s on the Intel card, in the middle of the ink show (this is the known 134-241 ms hitch, far larger on weak graphics), after ~1.3-1.9 s blocked inside `compileFrame` (`src/hero/warmup.ts`).
3. On the Intel card the lite tier runs at about 28-36 fps (frames of ~28 ms), with frames over 50 ms on the cut, the flights and the page turns.

### Next
1. Finish the baseline in all three browsers; commit the reports.
2. Split the fixes by area (ink intro, 3D scene, books, navigation, images and assets, mobile layout, errors and accessibility): Codex one worktree per area with a complete brief; Claude takes the 3D first-frame stall and the books' first raster. Full suite after each merge.
3. Polish candidates with before/after pictures for Anish.

## Rules
- Never push to `main`, deploy, open or merge pull requests, or delete anything without Anish's OK. Every push to `main` redeploys the live site.
- This repo is public: `sync push` needs Anish's yes each time (`--public-yes`).
- Site content: never show his phone number, graduation year or any project grade anywhere (site, README, CV PDFs). The e2e suite fails on a UK phone number or a `tel:` link, and allows years only in "PORTFOLIO · 2026", the footer "© 2026" and the made-up 2027 dates in Stealth's demo letter. "First Class Honours" stays in the CVs (a degree result, Anish's choice).
- Every claim on the site comes from the fact sheets: `src/data/projects.ts`, `src/data/site.ts`, `docs/demo-facts/`. Demos use made-up data and are labelled as demos; Java's sample mark is labelled "Sample".
- `Portfolio - Shortcut.lnk` (desktop only) is Anish's own file: never commit it.

## Goal
Anish's portfolio: Astro + TypeScript + Three.js, static, on GitHub Pages (repo `Anish25012/anish25012.github.io`), for data analyst and developer roles.

One page of stops: hero, Stealth, Aurora, Java marking system, skills, contact.
- Hero: a realistic 3D lakeside in a warm, mellow Japanese-animation mood, one scene in a day and a night version split by a glowing seam, with a site-wide sun/moon pill. A liquid-gold brush paints "Anish Joshi" and its katakana, the gold dries, and a shine reveals the serif name.
- First move off the hero: a samurai cut through the name, then a flight into a sakura grove.
- Each project is a 3D illustrated book (own cover, one animated painting per step, live demo on the last spread). Skills are ema plaques; contact is a torii with paper slips and the two CVs.
- Each move between stops is one short camera flight with its own transition (paper crane, sound-wave ribbon, blowing papers, streamers and lanterns).
- Always: 60 fps, day/night everywhere, phones lighter, reduced motion = fades, keyboard reaches everything, plain scrolling page as the fallback.

## Run and check
- `npm ci`, `npx astro build`, `npx astro preview --port 4322` (add `--host` to test on a phone over Wi-Fi).
- Checks: `npx astro check`, `npx tsc --noEmit`, `npx vitest run` (303 tests), `E2E_URL=http://localhost:4322 npx playwright test` (44 tests, with the preview running). Astro allows one preview per project: stop it (`npx astro preview stop`) before running `npx playwright test` without `E2E_URL`.
- Test switches: `?quality=full|lite|static` or `?tier=full|lite|fallback` force a tier; `?debug` fixes the tier, records `window.heroFrames` / `window.heroTiming`, exposes `window.hero`, and prints the ink show's start delay and worst frame gap.
- Measuring: do it at 2560×1440 in a visible, uncovered Chrome window. Covered headful windows get rAF throttled to 1 Hz (gaps of exactly ~1001 ms); ignore such runs.

## Where things are
- Content: `src/data/projects.ts`, `src/data/site.ts`. Page: `src/pages/index.astro`.
- Hero: `src/components/Hero.astro`, `src/styles/hero.css`, `src/hero/` (`main.ts` tier choice and day/night, `scene.ts` with all placement in `LAYOUT`, `post.ts`, `lighting.ts`, `gpuprobe.ts`, `warmup.ts` `compileFrame`).
- Name animation: `src/hero/ink/` (`timing.ts`, `engine.ts`, `writer.ts`, `fx.ts`, `sequence.ts`, `kana.ts`, `smoothly.ts`, `ink.worker.ts`).
- World: `src/world/` (`stage.ts` one fixed canvas and `travel()`, `cut.ts`, `world.ts`, `path.ts` stations, `post.ts`, `blossom.ts`, `petals.ts`, `fireflies.ts`; transitions `crane.ts`, `ribbon.ts`, `papers.ts`, `streamers.ts`; `torii.ts`, `waylantern.ts`).
- Stops: `src/journey/` (`stops.ts` controller, `gesture.ts`, `book.ts`, `petaltitle.ts`, `chapter.ts`, `stopparts.ts`), `src/components/journey/`, `src/components/paintings/`, `src/components/demos/`, `StopBar.astro`, `ScrollHint.astro`, `src/styles/stops.css`.
- Extras: `src/eggs/` (easter eggs), `src/fx/` (cursor, tilt, text effects), `src/site/events.ts` (`aj:*` window events).
- Scripts:
  - `scripts/fetch-assets.mjs`: models and sky (`--only-sky`, `--skip-download --only-model=<name>`).
  - `scripts/subset-fonts.mjs`: re-run after adding Japanese text or changing `src/hero/ink/name.ts`. The Yuji Boku source TTF is in `assets-src/fonts/`, not committed.
  - `scripts/asset-versions.mjs`: adds `?v=<hash>` to `/hero/` and `/fonts/` URLs.
  - `scripts/redact-cv.py`: makes `public/cv/*.pdf` from Anish's CVs with the phone number removed. The originals stay outside the repo; re-run for new CVs and check the result by eye.
- Fallback stills `public/hero/fallback/day.webp` / `night.webp`: re-render after visual changes to the hero. Load `/?debug&tier=full`, `hero.api.setSize(1920,1080)`, set `hero.shared.uSeam.value` to 1.06 (day) or -0.06 (night), `hero.api.render(0.016, 20)`, then `renderer.domElement.toDataURL('image/webp', 0.82)`.
- Other: `public/google0488e589882fc8fe.html` is the Search Console file. `/stealth/` is served by the stealth repo's own Pages. `.github/workflows/deploy.yml` runs check, tests, build and deploy on every push to `main`.
- Codex tasks: fresh worktrees in `../portfolio-wt/<task>` on `codex/<task>` branches.

## Open items (none blocking)
1. Aurora #1 (link preview) waits for Anish's review.
2. A 134–241 ms hitch when the 3D scene arrives during the ink show's fade-out (scene and world loading, not the ink).
3. Each new book costs one GPU raster of ~150–220 ms the first time it is prepared. Cutting it would mean pre-rendering each painting's still parts to images.
4. Each per-station warm-up frame can take ~0.3–0.6 s on a busy GPU (texture uploads on first draw).
5. First layout of the whole page takes ~150–320 ms before first paint; a ~11k-element style recalc (~55 ms) when the skills stop activates.
6. Cut: a brief glimpse of a half's right picture edge ~1.4 s into the reveal on wide screens (minor).
7. Phones: the stills are cropped from a 16:9 render while the live scene widens in portrait, so the framing shifts during the crossfade.
8. Chrome started with WebGL disabled by flag still lets workers open WebGL, so it downloads the 3D and then shows the stills (no errors).
9. The tree model (3.5 MB) is the largest download; halving it saves ~1 MB but changes the approved look.
10. The frame-capture and measuring scripts for the ink work (film, edgestep, func, cut, bar) were in the desktop session's temp scratchpad and are not in the repo; rewrite them if needed.
11. On the desktop only: an empty, locked `../portfolio-wt/demos` folder to delete when free; check that the `../portfolio-wt/assetver` worktree and `codex/asset-versions` branch are gone.
12. `npm ci` reports 8 moderate audit warnings (2026-12-21); not looked into.

## History (short; the full notes are in this file's git history before 2026-12-21's tidy)
- **2026-12-19/20, prototype:** the hero (3D lakeside, day/night split, tiers, fallback stills) built and approved.
- **2026-12-20, second round:** pill day/night switch, jetty frame removed, name in Zen Old Mincho with the 灯 seal, tagline chosen.
- **2026-12-20, third round:** the rest of the one-page site (walkthroughs, skills, contact, header), Japanese font subsets, faster first load, bloom fix for the dawn-sky streak, three.js only on 3D devices. First deploy to GitHub Pages.
- **2026-12-20, fourth round:** the sakura world behind the projects, slice transition, storyboard panels, mini live demos, ink-brush controls, lantern cursor, easter eggs, site-wide day/night.
- **2026-12-20, fifth round:** samurai cut replaces the slices; Stealth as a place on the path with a hanging scroll.
- **2026-12-20, sixth round:** the site becomes stops (one gesture = one flight); folding screens, ema plaques, torii.
- **2026-12-20/21, seventh round:** project books replace the folding screens, the stop bar replaces the side dots, the paper crane transition (checkpoint 5, approved).
- **2026-12-21, round 8:** Aurora's and Java's books, the other three transitions, skills and contact brought up to the same quality, e2e suite rewritten (44 tests), unused files and old Codex worktrees deleted, performance and first-load passes. Merged to `main` and deployed ("the sakura world").
- **2026-12-21, live fix:** the first move now waits for the world to be ready, so the cut always plays; warm-up one station per frame; asset URLs versioned.
- **2026-12-21, name animation:** the ink show for the name (Yuji Boku brush, katakana アニーシュ・ジョーシー, seal) → the finished name settles into serif type → the older ink show restored with the new finished look → the gold ink painting (liquid gold, dries matte, shine reveals the serif; box at the sweep line fixed). Each merged with Anish's approval and checked live.
- **2026-12-21, link previews:** `public/og.jpg` and the Open Graph / Twitter tags live on this site; stealth #29 merged; Aurora #1 open.
- **2026-12-21, laptop:** cloned on the laptop from `sync/wip`; this file tidied.
- **AI-team coordinator (not portfolio work; do not fix here), 2026-12-21:** `run --prefer qwen` once returned a stored earlier result instead of a new reply; it did not recur in a later check. Still noted: a run started while a game was open paused with "no eligible provider" (exit 75) without saying a game was running, and `status` shows Qwen "not installed" when the shell's PATH lacks Ollama.
