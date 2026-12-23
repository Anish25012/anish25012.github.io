# Handoff

## Start here (2026-12-23): the improvement loop
- Anish's standing brief is `LOOP.md` in the project root; the log of rounds, the list of work in flight, the queue of next problems and the "For Anish" list are in `LOOP-LOG.md`. Both are kept out of git (`.git/info/exclude`): read both first. In short: improve the live site without waiting; each improvement must be provable, with the proof written down before starting; up to three improvements at once, each on its own branch and worktree, touching different files; Codex reviews read-only; merge one at a time and push to `main` (which deploys) only when every test passes, the build works and Codex's final review has no open problem; then check the live site in a fresh profile and revert at once if anything is broken. Spend at most 45 minutes rescuing a change that fails its proof, then drop it and log why; never retry a dropped idea.
- **Codex is out of usage until 2026-12-27 00:38 UTC** (`ai_team.py status` is the source of truth). Anish's rule while it is out (in `LOOP.md`): a fresh Claude subagent reviews each change (Agent tool, a new general-purpose agent on Opus that has not seen the work; give it only the diff, the goal and the proof, and tell it to try to break it). Its serious findings must be fixed and the change reviewed again by another fresh agent. With no open problems and every other check passing, bug fixes and speed fixes may be merged and pushed; anything bigger or visual waits for Codex. Every push made this way is listed in `LOOP-LOG.md` under "Pushed on a Claude subagent's review while Codex was out": have Codex review them all when it is back.
- Order of work that wastes no full run: fix, unit tests, the change's own browser tests, the fresh review, and only then the full suite once on the final code, with nothing else using a browser on the laptop.
- Live: `origin/main`. Round 1 was `1fa30c6`; release 1 (`8a246bd`), the Tab-key fix (`493aa3b`) and the top stop bar went on top of it as fast-forwards (`git push origin <branch>:main`, never forced). There is no local `main` branch: branch from `origin/main`.
- Release 1 (branch `loop/release-1`, three bug fixes merged together and tested once):
  - Early scrollers: a visitor who scrolled down the plain page before the journey mounted starts at the stop they were reading, not back at the hero (`src/journey/stops.ts`: `stopBeingRead`, used in `mountStops` through the same path as a link to a stop). An address that names a stop still decides, unless the visitor has since used the wheel, a finger or a scrolling key (`src/journey/moved.ts`, loaded by the page's first script) and the page stands at a later stop. Browser tests: `tests/e2e/earlyscroll.spec.ts`.
  - Fonts: the name's ink show starts even when a web font cannot be fetched (`src/hero/ink/whenover.ts`; `sequence.ts` waits with it and falls back to the finished name if the show cannot be drawn or its worker fails). Browser tests: `tests/e2e/fonts.spec.ts`.
  - Journey bugs: an address ending in a fragment that cannot be decoded (`/#%`) no longer leaves the page stuck (`stopForHash`); reduced motion switched on or off while a stop arrives no longer leaves its book shut or replays the arrival (`opened`, `arrived` per stop).
  - Known limits of the early-scroll rule, accepted: a drag of the scrollbar does not count as the visitor moving; in a window over about 2000 px tall a link to Skills followed by a nudge of the wheel can open at Contact.
- Tab-key fix (was `loop/header-focus`, live): the hidden header's links are out of the Tab order (`visibility: hidden` under `html.js`, switched 0.9 s after it is asked to hide so its slide looks as before and the opening screen is back first; `src/components/SiteHeader.astro`; tests in `tests/e2e/tabbing.spec.ts`). Known and left: with reduced motion the header hides at once, so for about 0.3 s after going back to the opening screen from a focused header link a second Tab can move on to Stealth.
- Top stop bar (was `loop/top-bar`, live): Anish's stop-bar change (`7cee2c4` cherry-picked: the stop bar across the top on screens wider than 700 px, at the bottom on phones; the big Dawn and Night buttons gone, the one sun/moon switch offers both). He approved it on 2026-12-23 and said not to hold it for Codex. Added on review: the bar leaves room for the notch on a sideways phone (`--switch-room` in `src/site/stopbar.css`); the switch sits right after the header in the page (`src/hero/main.ts`) and the stop bar before the stops (`src/pages/index.astro`), so the Tab key reaches the switch, the names, then the hint; before a choice a click on the switch goes by the half it fell in (`src/hero/daynight.ts`); the progress stroke's length comes with the page (`data-stop-bar-end`, `src/components/StopBar.astro`). Tests: `tests/e2e/stopbar.spec.ts`, `hero.spec.ts`, `tabbing.spec.ts`. Left for Anish: the switch slides up to the bar's level when the journey mounts; a screen reader hears only "Switch to night" before a choice.
- Anish's decisions of 2026-12-23 (verbatim in `LOOP.md`): phones turned sideways show the plain page (queued); early scrollers open at the chapter they were reading (as shipped); no push to `sync/wip`. After the top bar: film the move to Stealth 10 times in normal Chrome on the quiet laptop, live site and recorded mode, and report honestly how many had a visible skip; then say what is left to finish recorded mode (do not build or ship it without his yes); then the loop again, starting with loading time on slow phones.
- Round 2 (smoother page turns, `loop/round2` at `77871f9`) was DROPPED and is not live: every check passed, but in a paired test under load it drew fewer pictures a second than the live site (the faint neighbouring pages it keeps drawn). Do not retry keeping neighbour pages drawn at near-zero opacity, or holding a painting's entrance until landing. The branch stays because it also holds three reduced-motion fixes (`475cdb2`, `09d65fa`, `77871f9`) that are candidates for a later bugs round.
- Other branches: `claude/perf-polish` holds the stop-bar change `7cee2c4`, which waits for Anish's yes and stays out of everything shipped; `claude/recorded-mode` is never to be merged or deployed; `loop/round1`, `loop/r1` and the `codex/*` branches are already in `main`; `loop/handoff` carries this file.
- Worktrees are made OUTSIDE OneDrive, in the session's scratch folder (`<scratch>/wt/<name>`), and are disposable: the work is in the branches. Each borrows this checkout's `node_modules` through a junction (`cmd //c "mklink /J <worktree>\node_modules <this checkout>\node_modules"`). Before removing one, remove the junction alone (`cmd /c rmdir node_modules` inside it), or the real `node_modules` goes with it; then `git worktree remove`. A fresh worktree needs `npx astro sync` before `npx tsc --noEmit`. Remove a worktree once its work is merged or dropped.
- Checks for every improvement: `npm run check`, `npm test`, `npm run build`, `npx playwright test --workers=1` (one suite at a time: they share port 4410 and the laptop).
- Comparing speed (scratch, git-ignored `perf-results/`): never single runs, and never wait more than 5 minutes for a quiet machine. `pair.mjs` opens two builds in two tabs of one visible Chrome and alternates bursts of page turns; `pairsum.mjs` gives the paired differences and a sign test. Pause other heavy work while it runs. `withdist.mjs <dist> <script> [args with {url}]` serves a build for any other scratch script (`earlyscroll.mjs`, `inkreject.mjs`, `takeover.mjs`, `phonelook.mjs`, `phonebook.mjs`, `ctxloss.mjs`).
- Checking the live site (scratch, git-ignored): `node perf-results/livecheck.mjs https://anish25012.github.io <folder> hero/models/lite/mountainside.glb` opens it in fresh profiles (desktop, night, lite, plain page, phone, slow connection), turns a page, fetches both CVs and reports console errors and failed requests; `node perf-results/servecheck.mjs <dist> <folder>` does the same for a local build. The whole suite can be pointed at the live site: `E2E_URL=https://anish25012.github.io npx playwright test --workers=1`.
- Measuring page turns (scratch scripts in git-ignored `perf-results/`): `turnwhy.mjs --dist <folder> --trace <file>` traces a turn in hidden Chrome, `landing.mjs <trace> <label>` gives the first frame, the start of the fold and the longest landing frame, `lookcheck.mjs <distA> <distB>` compares frozen screenshots. Write traces and scratch builds OUTSIDE the project (it sits in OneDrive, which then eats the processor and slows the tests).
- What Blink does, found by tracing (worth knowing before touching the book): toggling `inert` or `visibility` on a shown page restyles every shape of its painting, `<use>` copies included (2,700-4,400 elements, 50-90 ms); `aria-hidden` costs nothing; a selector ending in `*` after a changing attribute restyles the whole subtree; a `:has()` rule costs 6-13 ms on every insertion inside a book; a background whose image comes through `var()`, or an image plus a gradient, is redrawn on every restyle of its element.
- Still owed to Anish from the recorded-mode task: a film of the move to Stealth before and after and an honest count over 10 moves, on the visible screen with the laptop left alone. Recorded mode is not to be merged or deployed.

## Round 9 (2026-12-22): smoother and faster everywhere (what round 1 of the loop ships)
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
2. Render scale for the lite tier: `src/hero/renderscale.ts` (`RenderScaler`, tests) driven from `src/world/stage.ts`. Steps 1, 0.85, 0.72, 0.6, 0.5; aims for 60 fps, stops at 0.6 while it holds 45 fps, goes to 0.5 only below that; changes only at rest; remembered in localStorage `aj-render-scale`; `?scale=0.25..1` fixes it for tests; `[data-hero][data-render-scale]` shows it. When scaled the hero gets an FXAA pass then a sharpen pass (`src/hero/post.ts`), and the world's film grain is turned down in step (`src/world/post.ts`). The full tier never scales.
3. Lite tier: only the graphics card's work (environment maps, shaders, first frame) waits for the ink show (`TierSettings.afterInk`, `src/hero/ink/settled.ts`, `src/hero/scene.ts`); scene objects are built during the show; the world loads 950 ms after the first frame so the stills' 900 ms fade is not disturbed (`stage.ts`). Filmed with `clip.mjs` (what the screen showed during the show): before 24-27 frames a second with 4-8 gaps over 100 ms, after 48-53 with 2 (one capture of four: 29 with 3). The 3D arrives 0.6-1.2 s after the show ends. A visible change in timing: needs Anish's yes (he is leaning yes, wants the clip).
   Note: the page's own frame counter (rAF) is NOT what the ink show looks like, because the strokes are drawn in a worker. Judge the show with `clip.mjs` only.
4. Page turns (`src/journey/book.ts`, `book.css`, tests; Codex's refactor plus Claude's follow-up): the next and previous turns are prepared in idle time (leaf copies in `[data-book-prepared]`, neighbouring spreads in `[data-nearby]`, hidden with opacity because changing an inherited property such as visibility, pointer-events or inert restyles all ~500 nodes of a painting, ~20 ms a time); both pages keep their inert state during a fold (departing one `aria-hidden`, clicks and focus guarded) and settle in `finish()`; a MutationObserver remakes stale copies. Click cost 66-81 ms to 11-15 ms unthrottled. Meant to be pixel-identical; compare mid-turn screenshots before merging.
5. Accessibility (Codex): contact slips keep a space between label and handle (`ToriiSlips.astro`), e2e `tests/e2e/labels.spec.ts`.
6. Firefox console warnings (Codex, merged, not yet verified in Firefox): `src/hero/hdr.ts`, `src/world/cutout.ts`, `compileScene` in `src/hero/warmup.ts`, `releaseProbe` and `readRenderer` in `src/hero/quality.ts`.
7. Baseline reports: `scripts/perf/reports/baseline.{md,json}`. Lighthouse (median of 3): original build site mobile 36 / desktop 38, plain page 56 / 80; branch (label `after1`, before the page-turn work) site mobile 39 / desktop 79, plain page 54 / 84. Memory over 3 minutes of laps: heap 19.3 to 20.4 MB, node count flat.
8. Suite on the branch: astro check, tsc, vitest (329), Playwright 46 of 46 (run before the page-turn merge; re-run after it).

9. Anish's review (2026-12-22): he APPROVED the lighter tier at 60 per cent and the 3D arriving after the name. Fixes from his review, all on the branch:
   - Stealth's status tag no longer carries a version number (`src/data/projects.ts`: "In use · released"; the latest release was v0.3.4 and the tag said v0.1.0).
   - Ghost of the Stealth page over the hero sky: it is the stop warm-up (`warmStop` in `stops.ts`), on the live site too; its opacity went from 2 per cent to 0.0039 (under one step of an 8-bit screen) in `src/styles/stops.css`.
   - Night glow cut off right of "Joshi": on the live site too. `settle()` in `src/hero/ink/sequence.ts` waited on the `finished` promise of an animation it had just cancelled (a new promise that never settles), so no part was ever released and the wipe's last clip-path stayed on `.hero__set`. It now waits only on the parts still running.
   - Java book's right page without text in one screenshot: screenshot timing (the full tier is very slow on the Intel card and the page was caught mid-arrival). Not a blank page.
   - Checks: `tests/e2e/polish.spec.ts` (warm-up opacity, no clip-path or leftover animations on the name after the show, every book's first page fully shown, day and night).
10. Loading (`src/components/paintings/paintings.css`): `content-visibility: auto` plus the paintings' own 420/560 aspect ratio on each painting's SVG while `html` has no `data-stops` (the plain page, and the seconds before the journey mounts). On a 4x-throttled phone: first paint 2.2 s to 1.0 s, the page's script starts at 2.6 s instead of 5.6 s, ink show done at 8.7 s instead of 11.8 s. The page height is unchanged, but it is NOT pixel-identical on the plain page: one device pixel along the bottom and right edge of each painting shows paper instead of picture (paint containment snaps the clip). Needs Anish's yes; the alternative is to limit it to the seconds before the journey starts.

11. Anish said yes to item 10's one-pixel edge (the loading change stays everywhere) and asked for the Java book's scrollbar to be fixed. `fitPage` in `src/journey/book.ts` plus the `[data-fit]` rules in `book.css`: a page whose text is taller than the page is tightened a level at a time (1 and 2 spacing, 3 and 4 type at 94 and 88 per cent, 5 on the smallest phones only: no ornament and a slightly shorter picture). Pages that fit are untouched. Fitted as the cover lifts, when a neighbour is prepared, at a turn if not yet done, and again after a resize or when the fonts arrive. Checks: `tests/e2e/polish.spec.ts` ("no page of the book needs a scrollbar", 1366x768, 1440x900, 1536x864, 1920x1080, 390x844, 412x915, 360x740) and unit tests in `book.test.ts`. Before/after picture: `perf-results/look/java-scrollbar-before-after.jpg`.
12. Page turns on slow machines: the idle preparation never ran while the processor was busy (plain `requestIdleCallback`); it now has a 600 ms limit and prepares one neighbour per step. `scripts/perf/turncost.mjs` takes `--cpu 4` and also prints the longest frame gap during a turn.

13. Final round (2026-12-22, nothing else on the graphics card): `scripts/perf/reports/final-vs-base2.md` (every profile and stop, original build against the branch) and `final-lighthouse.md`. Lighthouse site: mobile 36 to 48, desktop 38 to 68; plain page 56 to 57 and 80 to 98. Page weight is unchanged at 8.7 MB (7.5 MB of it 3D models). Checks on the final code: tsc, astro check, 336 unit tests, 70 of 70 Playwright.

### Still missing its target
- 4x CPU: flights 6 to 25 fps and book stops about 11 fps; page turns have frames of 100 to 200 ms and a 300 to 540 ms pause as the page lands (the click itself went from about 420 ms to 85 ms).
- Mobile Lighthouse 48: blocking time 6.9 s (building the 3D scene) and LCP 5.4 s; in one run of three LCP was 44 s (it waited for the 8.7 MB of models on slow 4G). Throttled-mobile LCP in `run.mjs` is 10 s (the 3D picture counts as the largest paint).
- Desktop visit LCP reads 6.0 s against 2.1 s before: the 3D picture arriving after the name is now what counts as the largest paint. Not looked into further.
- Desktop Lighthouse accessibility 96 in the median run: colour contrast, flagged only in some runs; the elements are still not listed.
- This laptop's Intel card: cut to the first stop 50 fps, back to the hero 49 fps, rest at the hero 55 fps (target 60; the 45 floor holds).
- Not done: Firefox and WebKit reruns, `ink.mjs`, a mid-turn pixel comparison of the books.

### Waiting for Anish
- Push to `sync/wip`, and merge to `main`: nothing without his yes.

### In progress
- Final numbers with nothing else on the graphics card: `run.mjs --label final` (branch) and `--label base2 --dist perf-results/dist-baseline` (original build, same harness), Chromium, profiles desktop, cpu4, mobile, slow, reduced, scenarios visit and static, 2 runs. Add `--resume` to continue a stopped run. Then `report.mjs --label final --against base2`.
- For Anish to look at: `perf-results/look/clips/before-vs-after.webm` and `perf-results/look/shots/pair-*.jpg` (on this laptop the site settles at 60 per cent: `pair-full-vs-lite60-*`).

### Known, not fixed yet
1. Loading speed on mobile: Lighthouse LCP 43.6 s and TBT 7 s under its throttling. The largest paint is the hero title, which only shows when the ink show ends, and at 4x CPU the show starts 4-5 s after first paint (stills cover the whole viewport, and Chrome does not count full-viewport images for LCP). Page weight 8.7 MB. Next: trace the load at 4x up to the ink start (script parse, the ~340 ms `import().then` with ~150 ms forced layout in the index script, glyph rendering, `whenSmooth`).
2. 4x CPU throttle: flights 5-13 fps and the first frame of the 3D 1.3-1.6 s; a first-turn WebGL texture upload of ~120 ms unthrottled (`texSubImage2D`, seen once in a profile; which texture is unknown).
3. WebKit desktop: the visit stopped at a book's "Next page" click (30 s timeout); re-run WebKit after the harness fix (blob routes in `lib.mjs`).
5. Colour contrast: Lighthouse flagged it on the original build's site page (not on the branch's run, probably a matter of when it looked). Codex could not open a browser; the failing elements are still to be listed.
6. Six cube-map "lazy initialization" warnings in Firefox come from three's PMREMGenerator (Codex's finding; to confirm).
7. Scratch scripts in `perf-results/` (git-ignored): `turntrace.mjs`, `turnprof.mjs`, `turncost.mjs`, `nodes.mjs`, `inkgap.mjs`. Worth moving `turncost.mjs` into `scripts/perf/` as the page-turn regression check.

### Next
1. Finish the final measurements and the before/after report; re-run Playwright after the page-turn merge.
2. Loading speed (item 1), then Lighthouse again.
3. Mid-turn screenshot comparison for the books; verify the Firefox fix in Firefox; run `ink.mjs`; WebKit.
4. Ask Anish for his yes on: the lighter look at 60 per cent, the later 3D arrival. Nothing is pushed or merged without it.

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
