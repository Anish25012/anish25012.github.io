# Handoff

## Goal
Anish's portfolio site (Astro + TypeScript + Three.js, static, for GitHub Pages at https://anish25012.github.io, repo to be named `anish25012.github.io`).
**Current stage: a working prototype of the hero only** (the "Lantern lake" direction). Do not build the rest of the site until Anish approves the hero.

Hero requirements (see `references/notes.md`): realistic, detailed 3D lakeside, warm, mellow Japanese-animation mood, bloom on lanterns, fog, good lighting and tone mapping, drifting sakura petals. A day and a night version of one scene: it opens split down the middle (day left, night right, glowing seam). The visitor picks a side or uses the toggle and the seam sweeps across. Remember the choice; with reduced motion, switch instantly. Full quality on capable devices, a lighter tier on weak ones, still images as the fallback. Must hold 60 fps.

**Never push, create the GitHub repo or deploy without asking Anish first.**

## Current round (Anish approved the hero, asked for changes on 2026-12-20)
1. Pill-shaped day/night toggle (sun | moon, glowing thumb that slides with the seam), replacing the corner icon button. Keyboard accessible. **Codex**, branch `codex/toggle`, worktree `../portfolio-wt/toggle`.
2. Type: 2-3 mockup combinations (Japanese-style serif name + hand-painted brush stroke that draws in + clean sans labels), staged entrance (transform/opacity only, instant with reduced motion), text reacts to day/night (warm lantern glow at night). **Claude.** Mockups on a temporary page `src/pages/type-lab.astro`; Anish picks one, then it's built into the hero and the lab page is deleted.
3. Tagline: suggest 3-4 options in the reply (no page change; Anish picks later). Don't invent experience.
4. The jetty's tall frame with the rope loop reads as a gallows: remove the frame/rope so only the deck and mooring posts remain. **Claude.**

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
