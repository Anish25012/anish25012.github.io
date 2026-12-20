# Handoff

## Goal
Anish's portfolio site (Astro + TypeScript + Three.js, static, for GitHub Pages at https://anish25012.github.io, repo to be named `anish25012.github.io`).
**Current stage: a working prototype of the hero only** (the "Lantern lake" direction). Do not build the rest of the site until Anish approves the hero.

Hero requirements (see `references/notes.md`): realistic, detailed 3D lakeside (cherry tree, jetty, lanterns, mountains, reflective water), warm, mellow Japanese-animation mood, bloom on lanterns, fog, good lighting and tone mapping, drifting sakura petals. A day and a night version of one scene: it opens split down the middle (day left, night right, glowing seam). The visitor picks a side or uses the toggle and the seam sweeps across. Remember the choice; with reduced motion, switch instantly. Full quality on capable devices, a lighter tier on weak ones, still images as the fallback. Must hold 60 fps.

**Never push, create the GitHub repo or deploy without asking Anish first.**

## Done (on `main`)
- Astro/Three setup, assets fetched by `scripts/fetch-assets.mjs` (all CC0, listed in `CREDITS.md`).
- `src/hero/`: `types.ts` + `glsl.ts` (shared seam uniforms), `daynight.ts` (controller), `petals.ts`, `quality.ts` (tiers + frame governor), `lighting.ts` (per-pixel day/night blend patched into Standard materials), `sky.ts`, `water.ts`, `terrain.ts`, `lanterns.ts`, `post.ts` (atmosphere fog/mist/seam glow → bloom → AgX tone mapping → vignette), `scene.ts` (assembly; all placement in the `LAYOUT` constant), `main.ts` (`mountHero(root)`: tier choice, controller, render loop, pause off-screen, downgrade on slow frames).
- `npm run check`-level types pass (`npx tsc --noEmit`), `npm test` passes (68 tests).
- The scene renders in Chrome with no console errors.

## In progress
- **Codex task, branch `codex/page`, worktree `../portfolio-wt/page`:** the hero markup and CSS (`src/pages/index.astro`, `src/components/Hero.astro`, `src/styles/hero.css`). Brief contract: root `[data-hero]` with `data-mode`, `data-tier`, `data-ready`, `--seam`; canvas `[data-hero-canvas]`; fallback images `/hero/fallback/day.webp` and `night.webp`; buttons `data-daynight="day|night|toggle"`. Review its diff against that contract before merging.
- **Visual tuning** of the scene (Claude): fog strength, framing (the cherry tree was out of frame; the jetty deck wasn't visible, only the posts), exposure.
- `src/pages/scratch-hero.astro` is a temporary test page. Delete it once the real page is merged. Don't commit it.

## Next steps, in order
1. Tune the look at http://localhost:4321/scratch-hero?debug (`npx astro dev`); `window.hero` exposes scene, camera and LAYOUT. Fix the framing (tree, jetty deck), fog and exposure. Check day, night and split.
2. Review and merge `codex/page`; delete the scratch page.
3. Make the fallback stills: render full day and full night at 1920x1080 and save them as `public/hero/fallback/day.webp` and `night.webp`.
4. Check performance: 60 fps on the full tier, and `?tier=lite` and `?tier=fallback` work. Check reduced motion and the saved choice.
5. Run `npm run check`, `npm test`, `npm run build`. Commit. Tell Anish how to open it (`npm run dev`, then http://localhost:4321).

## Known issues
- None blocking. `import.meta.env` isn't typed under plain `tsc` (no `.astro` types until `astro sync`), so `scene.ts` uses a literal `/hero` base path.
