# Handoff

Last updated: 2026-12-20. Read this first if you are picking the project up with no other context.

## Goal

A personal portfolio site for Anish Joshi, built with Astro 7, TypeScript (strict) and Three.js. It's a static site for GitHub Pages at https://anish25012.github.io.

**Current scope is the hero only.** Build a working prototype of the "Lantern lake" hero at real quality, run it locally, and tell Anish how to open it. **Don't build the rest of the site until Anish approves the hero.**

The hero is a realistic, detailed 3D scene: a still mountain lake at dawn, a wooden jetty, a cherry tree, and floating paper lanterns on the water. The mood is warm and mellow: peach, amber, dusky pink and plum-brown shadows. It needs:
- proper models and textures, all CC0 from Poly Haven and all listed in `CREDITS.md`;
- a water shader with reflections, bloom on the lanterns, volumetric fog, and good lighting and tone mapping;
- sakura petals drifting in the background;
- a day/night split. On a first visit the hero opens half day (left) and half night (right), with a soft glowing seam between them. The visitor picks a side or uses the toggle, and the seam sweeps across. The lanterns light one by one as the seam passes them. The toggle sweeps back the same way.
- remembering the choice in localStorage. With reduced motion on, still show the split, but switch instantly.
- one scene with a screen-space blend between the two lighting states, not two scenes, so it holds 60 fps.
- full quality on capable devices; a lighter tier, or still-image fallbacks, on weak laptops and phones.

Mood notes are in `references/notes.md`, which is gitignored. Use them for mood only and never commit them.

**Definition of done:** `npm run dev` shows the hero in Chrome with all of the above working. It holds about 60 fps on the full tier. `npm run check`, `npm test` and `npm run build` all pass. Anish has been told the local URL.

## Rules

- **Never push, deploy, create the GitHub repo or delete anything without asking Anish first.** Nothing has been pushed yet.
- Commit on `main` (or merge feature branches into it) with clear messages. The repo's git identity is already set to Anish's GitHub no-reply address, so leave it alone.
- Animate only transform and opacity in CSS, and respect `prefers-reduced-motion`.
- Don't add npm dependencies, web fonts from a CDN, or paid services without asking.
- Keep comments short and in plain English. Use BEM class names with the `hero__` prefix.
- Update this file after each step you finish and commit it with the work.

## Commands

- `npm run dev`: local dev server (Astro, usually http://localhost:4321)
- `npm run check`: astro check plus `tsc --noEmit`
- `npm test`: vitest (jsdom)
- `npm run build`: static build into `dist/`
- `npm run assets`: re-download and optimise the Poly Haven assets. Not normally needed, because the optimised copies are already committed in `public/hero/`.

## Done (committed on `main`, at d9ff3d1)

- Astro, TypeScript, Three.js and postprocessing setup.
- `src/hero/types.ts`: the shared contract: `Mode` (split/day/night), `Tier` (full/lite/fallback), `seamFor()`, `SEAM_WIDTH = 0.06`, and `SharedUniforms` (`uSeam`, `uSeamWidth`, `uResolution`, `uTime`). Night is to the RIGHT of the seam.
- `src/hero/daynight.ts` (+ tests): the day/night controller. It handles the split, sweep, toggle, saved choice (key `aj-portfolio-mode`) and the instant switch under reduced motion.
- `src/hero/petals.ts` (+ tests): the GPU sakura petals, which pick up lantern glow on the night side.
- `src/hero/quality.ts` (+ tests): the tiers, `TIER_SETTINGS` for full and lite, the `?tier=` URL override and the `FrameGovernor` that downgrades on sustained slow frames.
- `src/hero/glsl.ts` and `src/hero/lighting.ts`: a per-pixel day/night blend patched into the standard materials (`applyDayNight`, `prepareDayNightChunks`, `createNightEnvironment`).
- `src/hero/sky.ts`: the sky dome. `src/hero/water.ts`: the reflective water. `src/hero/terrain.ts`: the terrain.
- Assets in `public/hero/`: models (jacaranda tree tinted as a cherry tree, jetty, wooden lantern, mountainside, rocks, shrub), the day and night skies with `sky.json`, and ground textures. All are listed in `CREDITS.md`.
- `src/hero/main.ts` is a **stub**: `mountHero(root)` currently does nothing.
- Checks at d9ff3d1, plus the two untracked files below: `tsc --noEmit` passes and `npm test` passes (68 tests in 3 files).

## In progress

1. **`src/hero/lanterns.ts` and `src/hero/post.ts` are written but untracked (not committed) and have never been run in a browser.** They type-check.
   - `lanterns.ts`: `createFloatingLanterns()` makes instanced paper lanterns on rafts that bob on the water. It also has `lanternLight()`, `flicker()` and `makeGlassGlow()` for the wooden lantern model. The paper glow and point lights are night-only, through `applyDayNight`.
   - `post.ts`: `createPost()` runs the scene, then `AtmosphereEffect` (fog, mist and seam glow), then bloom, then AgX tone mapping and vignette, in a half-float buffer.
2. **Codex was building the hero page markup** in the git worktree `C:\Users\anish\Desktop\portfolio-wt\page`, on branch `codex/page`. It may still be running or may have stopped part-way.
   - Files in scope: `src/pages/index.astro`, `src/components/Hero.astro` and `src/styles/hero.css`.
   - The markup must follow this contract with the scene script:
     - Root: `<section class="hero" data-hero data-mode="split">`. The script sets `data-mode`, `data-tier`, `data-transitioning` and `data-ready`, and sets `--seam` (0..1) every frame.
     - Inside it: `.hero__stage`, holding `canvas[data-hero-canvas]` and `[data-hero-fallback]`. The fallback holds two images, `/hero/fallback/day.webp` and `/hero/fallback/night.webp`, with the night image masked to the right of the seam.
     - Buttons `data-daynight="day|night|toggle"`.
     - Copy: label `PORTFOLIO · 2026`, h1 `Anish Joshi`, intro `I'm looking for analyst roles. Here's what I've built.`
     - A module script calls `mountHero(root)`.
   - At last check, that worktree had uncommitted changes to those three files and nothing committed.

## Next steps, in order

1. **Review the `codex/page` worktree.**
   - Check that the diff touches only the three files above.
   - Read the markup against the contract, attribute by attribute.
   - Run `npm run check`, `npm run build` and `npm test` in that worktree.
   - If it passes, commit there and merge `codex/page` into `main`. If it is unfinished, finish it to the contract.
2. **Commit `src/hero/lanterns.ts` and `src/hero/post.ts`** on `main`.
3. **Write the scene assembly** (for example `src/hero/scene.ts`) and wire it into `mountHero()` in `src/hero/main.ts`:
   - Pick the tier with `readDeviceInfo` and `chooseTier`, honouring `tierFromUrl(location.search)`. On `fallback`, set `data-tier="fallback"` and don't start WebGL.
   - Create the renderer on `[data-hero-canvas]`, using `TIER_SETTINGS[tier]` for pixel ratio, shadows, reflection scale, fog, bloom and petal count.
   - Create one `createSharedUniforms()` object and pass it to every material. Never copy it.
   - Load the models from `public/hero/models/*.glb`. Check how `scripts/fetch-assets.mjs` compressed them and use the matching loader setup.
   - Run them through `applyDayNight`.
   - Add the sky, water, terrain, lanterns, petals and post.
   - Place the jetty, tree, rocks, shrubs and the mountainside behind the lake, and add a slow camera drift.
   - Connect `createDayNight` to the buttons. Every frame, update `uSeam` and set `--seam` on the root.
   - Set `data-ready` after the first frame.
   - Pause when off-screen (IntersectionObserver) or when the tab is hidden.
   - Feed frame times to `FrameGovernor` and drop full to lite when it says `downgrade`.
   - Freeze `uTime` under reduced motion.
   - Handle resize, and clean up in `dispose()`.
4. **Run `npm run dev` and look at it in Chrome.** Check the split, the seam sweep both ways, the lanterns lighting one by one, the petals, bloom, fog and water reflections, a return visit (saved mode), reduced motion, a 390x844 phone viewport, and `?tier=lite` and `?tier=fallback`. Check that it holds about 60 fps on full. Tune the look to the mood above.
5. **Make the fallback stills** `public/hero/fallback/day.webp` and `night.webp`, captured from the running scene. They don't exist yet.
6. Run all checks, update this file and commit. Then tell Anish how to open it: `npm run dev`, then the local URL. Stop there and wait for approval before building anything else.

## Known issues

- **`src/hero/main.ts`, lines 5-7:** `mountHero` is a stub, so the page shows no scene yet.
- **`/hero/fallback/day.webp` and `night.webp` are missing.** The page markup references them, and the fallback tier shows only the CSS gradient until they exist.
- **`npm test` printed `Errors 1 error` once, in 1 of 5 runs.** That run reported 2 test files instead of 3. The other four runs passed cleanly (3 files, 68 tests). jsdom also prints "Not implemented: HTMLCanvasElement's getContext()"; this is harmless noise. If the error comes back, run `npx vitest run --reporter=verbose` and look at the petals test.
- **No other known type or test errors.**
