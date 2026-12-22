# Handoff

## Start here (2026-12-22): round 9, smoother and faster everywhere
- Branch `claude/perf-polish` (from `sync/wip`). Nothing pushed, nothing merged to `main`. `main` and the live site are unchanged.
- Anish's brief: make the site smoother, faster and bug-free on any machine and polish the look, without changing the design. Targets: no frame over 50 ms in animations at 4x CPU throttle, steady 60 fps on a normal desktop, throttled mobile LCP under 2.5 s, CLS under 0.1, INP under 200 ms, no console messages, nothing broken with reduced motion or on small screens. Every visible change needs before/after pictures and Anish's yes before it is merged.
- Anish's priority (2026-12-21): weak graphics such as this laptop's Intel card. Target 60 fps there and at least a steady 45 fps on the weakest settings, by adapting automatically from measured frame times; strong machines keep the full look. He wants side-by-side pictures of the lighter tier against the full look before merging.
- Laptop used for measuring: i5-9300H, 16 GB, Intel UHD 630 + RTX 2060, 1920x1080 at 144 Hz. Chrome draws on the Intel card, so the site picks the lite tier here. On a 144 Hz screen frames land at 48 or 72 fps, never exactly 60. Numbers are not comparable with the desktop's (RTX 3070 Ti, full tier).

### Measuring (all in `scripts/perf/`, results in git-ignored `perf-results/<label>/`)
- `run.mjs --label X [--engines chromium,firefox,webkit] [--profiles desktop,cpu4,cpu6,mobile,slow,reduced] [--scenarios visit,static,memory] [--runs N] [--dist folder] [--resume]`; `report.mjs --label X [--against baseline]` writes `scripts/perf/reports/`; `lighthouse.mjs --label X [--dist folder]`; `gpu.mjs` (fps per render scale); `shots.mjs` (screenshots per stop and side-by-side sheets; `--compose` rebuilds sheets only); `ink.mjs` (Codex's rebuilt ink-show scripts: film, edgestep, func, cut, bar; not yet run in a browser).
- `perf-results/dist-baseline/` is a copy of the build before any change: pass `--dist perf-results/dist-baseline` for "before" numbers. It is git-ignored, so on another machine rebuild it from commit `a964579`.
- Windows that are covered or minimised run at 1 frame a second: `report.mjs` marks such runs as errors. Keep the browser window visible while measuring, and run one measurement at a time (they share the graphics card).

### Done on the branch
1. Stills no longer fade early: `src/journey/stops.ts` left the hero's `data-ready` to the stage (test in `stops.test.ts`).
2. Render scale for the lite tier: `src/hero/renderscale.ts` (`RenderScaler`, tests) driven from `src/world/stage.ts`. Steps 1, 0.85, 0.72, 0.6, 0.5; aims for 60 fps, stops at 0.6 while it holds 45 fps, goes to 0.5 only below that; changes only at rest; remembered in localStorage `aj-render-scale`; `?scale=0.25..1` fixes it for tests; `[data-hero][data-render-scale]` shows it. When scaled the hero gets an FXAA pass then a sharpen pass (`src/hero/post.ts`), and the world's film grain is turned down in step (`src/world/post.ts`). The full tier never scales. Intel card, desktop visit: hero 34 to 56 fps, books 26-33 to 57-67, flights 27-35 to 58-75, cut 22 to 44-47, back to hero 23 to 44-48.
3. Lite tier builds the 3D after the ink show (`TierSettings.afterInk`, `src/hero/ink/settled.ts`, test): ink show 9 fps with a 2.1 s freeze to 41-63 fps, worst frame 285-555 ms. The 3D now arrives 0.8-1.9 s after the show ends rather than during it (a visible change in timing: needs Anish's yes).
4. Firefox console warnings (Codex, merged, not yet verified in Firefox): `src/hero/hdr.ts`, `src/world/cutout.ts`, `compileScene` in `src/hero/warmup.ts`, `releaseProbe` and `readRenderer` in `src/hero/quality.ts`.
5. Baseline reports: `scripts/perf/reports/baseline.{md,json}`. Lighthouse baseline: site mobile 36 (LCP 51.7 s, TBT 15.2 s), site desktop 38, plain page mobile 56, plain page desktop 80; accessibility 96 on the site (colour contrast) and 100 on the plain page with one label mismatch. Memory over 3 minutes of laps: heap 19.3 to 20.4 MB, node count flat (no leak).

### In progress
- Codex, worktree `../portfolio-wt/a11y` (branch `codex/a11y`): the label mismatch and a table of the colour-contrast failures (no visual change). To review, test and merge.
- Side-by-side sheets for Anish: `perf-results/look/shots/pair-*.jpg` (full against lite at 100, 72, 60 and 50 per cent, day and night, each stop). Waiting for his yes on the lighter look and on the later 3D arrival.

### Known, not fixed yet
1. The Playwright e2e suite has not been run on this branch yet. Run it before anything else is merged.
2. 4x CPU throttle is far from the target: page turns block for 0.6-1.1 s (`DIV.onclick` in the stage chunk), flights run at 5-13 fps, the first frame of the 3D blocks 1.3-1.6 s, and the end of the ink show blocks 0.9 s in a `Worker.onmessage` handler. Mobile LCP is the hero title, painted only when the ink show ends (12-15 s throttled).
3. WebKit desktop: the visit stopped at a book's "Next page" click (30 s timeout). The slow-profile console errors there were the harness's own (routes on blob URLs, fixed in `lib.mjs`); re-run WebKit to see what is left.
4. A faint ghost of the Stealth book's text showed over the hero sky in one lite screenshot (`perf-results/look/shots/lite-day-top.png`): check whether the stop-warming draw can be seen.
5. Per-book first raster (150-220 ms on the desktop) and the remaining hitch when the 3D arrives.
6. Six cube-map "lazy initialization" warnings in Firefox come from three's PMREMGenerator (Codex's finding; to confirm).

### Next
1. Run the full suite (astro check, tsc, vitest, Playwright); fix what the branch broke.
2. Review and merge `codex/a11y`; verify the Firefox fix in Firefox; run `ink.mjs`.
3. Books and flights on the main thread (item 2 above): Codex worktrees per area (books, navigation, mobile layout, images and assets) with complete briefs.
4. Re-run the Chromium baseline on `perf-results/dist-baseline` with the final harness, then the final before/after tables and report.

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
