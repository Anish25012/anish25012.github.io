# Handoff

## Start here (2026-12-21): moving to the laptop
- State: everything is committed on `main` and merged; the site at https://anish25012.github.io runs the gold ink painting and the link previews. No work is in progress and nothing waits for Anish's review on this repo. (The local `claude/*` branches are all merged into `main`, so they need not travel; the desktop shortcut `Portfolio - Shortcut.lnk` is never committed.)
- This handoff travels on `sync/wip`. On the laptop: `py -3 "C:\Users\anish\.ai-team\ai_team.py" sync start` (or fetch and check out `sync/wip`), then `npm ci`, `npx astro build`, `npx astro preview --port 4322`.
- Checks: `npx astro check`, `npx tsc --noEmit`, `npx vitest run` (303 tests), `E2E_URL=http://localhost:4322 npx playwright test` (44 tests, with the preview running).
- The frame-capture and measuring scripts used for the ink work (film, edgestep, func, cut, bar) lived in the desktop session's temp scratchpad and are not in the repo; rewrite them if needed.
- Still open elsewhere: the link-preview pull requests on Anish25012/stealth #29 and Anish25012/Aurora #1 wait for Anish's review (do not merge them).
- Rules: never push to `main` or deploy without Anish's OK; this repo is public, so `sync push` needs Anish's yes each time (`--public-yes`).

## Link previews (2026-12-21): live
- `public/og.jpg` (1200x627, the split hero without its buttons) and the Open Graph / Twitter tags in `src/pages/index.astro`. Merged, pushed and checked on the live site.
- The same for the project pages is in open pull requests for Anish to review (do not merge them): Anish25012/stealth #29 and Anish25012/Aurora #1.

## Goal
Anish's portfolio site (Astro + TypeScript + Three.js, static, for GitHub Pages at https://anish25012.github.io, repo to be named `anish25012.github.io`).

Hero requirements (see `references/notes.md`): realistic, detailed 3D lakeside, warm, mellow Japanese-animation mood, bloom on lanterns, fog, good lighting and tone mapping, drifting sakura petals. A day and a night version of one scene: it opens split down the middle (day left, night right, glowing seam). The visitor picks a side or uses the toggle and the seam sweeps across. Remember the choice; with reduced motion, switch instantly. Full quality on capable devices, a lighter tier on weak ones, still images as the fallback. Must hold 60 fps.

**Never push, create the GitHub repo or deploy without asking Anish first.**

**The hero is approved (2026-12-20). Now building the rest of the site.**

## Seventh round: books, obvious navigation, personal transitions (started 2026-12-20). Branch `claude/world`; nothing pushed
Anish's checkpoint-4 feedback: the cut and journey are great; the project format and how obvious the navigation is aren't. **Checkpoint 5 = Stealth's book + the Stealth→Aurora crane; show Anish before doing the rest. Don't merge to main or push.**

### The brief (summarised)
1. Each project is a 3D illustrated book that appears in the grove after the petal title and opens. Own cover per project (Stealth: dark, wax seal; Aurora: flowing colour and sound; Java: a bound exam paper). Every spread = one step: big animated painting (left), short heading + 1–2 lines (right). Headings brush in with ink; body fades in fast. Last spread = live demo, autoplaying when visible. All content from the fact sheets (`src/data/projects.ts`); text real HTML.
2. Navigation obvious: hero "scroll to begin" hint with a bobbing arrow; on books glowing page-turn arrows on both edges, "Page 2 of 6" counter, click the corner to turn, drag the corner like a real page, arrow keys and swipes; a small labelled bottom bar (Stealth, Aurora, Java, Skills, Contact) replacing the side dots.
3. Personal transitions: Stealth→Aurora the removal letter folds into a paper crane and the camera follows it; Aurora→Java a ribbon of sound waves, petals pulse to a beat; Java→Skills marked sample papers blow like petals to the ema plaques; Skills→Contact plaque ribbons stream to the torii with lanterns lighting one by one. Short flights, never lock input.
4. Keep: day/night, 60 fps, phone (one page at a time, swipe to turn), reduced motion (fades, no flights), keyboard, plain fallback.

### Split
- Codex (running, worktrees under `../portfolio-wt/`, briefs in the session scratchpad `briefs/`): `codex/book` (book.ts/.css/.test.ts, Book.astro, BookSpread.astro: mechanics, API like the byobu's: `mountBook(el) → {count,index,go,next,prev,setOpen,destroy}`); `codex/paintings` (StealthCover.astro, StealthPainting.astro scenes intro/local/request/replies/escalate/repeat, paintings.css); `codex/stopbar` (StopBar.astro + stopbar.ts `mountStopBar(el,{onSelect}) → {setCurrent,destroy}`, ScrollHint.astro).
- Claude: the paper crane in the world (fold morph + flight leading the camera) and a per-transition hook in `stage.travel`, integration (ProjectPlace → Book, stops.ts uses the book and the bar, index.astro), verification.

### Progress (2026-12-20, 23:05)
- Done and verified (check 0 errors, 258 tests, build OK; Playwright at 2560×1440 day/night and 390×844 phone):
  - `src/world/crane.ts` + world.ts `beginTransition('crane', 1)` / `setTransition(k|null)` + stage.ts `CRANE` (Stealth → Aurora only, when at rest at Stealth): the letter (canvas texture: ink lines + seal) lifts off the book, folds into an origami crane (11 triangles morphing from a fan over the sheet), flaps and leads the camera down the path, then flies off. Depth written with `AlwaysDepth` so the haze leaves it crisp.
  - Books integrated: `ProjectPlace.astro` (spread 1 = summary/tags/links; a spread per step; demo spread; paintings/cover from `src/components/paintings/<Pascal>Painting.astro` / `<Pascal>Cover.astro`, else the old visuals and a plain cover), `stops.ts` (book instead of byobu, bar instead of dots, book layout on the open side), `stops.css` sizes, hero `ScrollHint`, `StopBar` in index.astro.
  - Fixes: page-turn and cover perspective (5200px), cover faces fade separately, `--site-surface-2` in the book's token reset (demo status pill), phone heights, books warmed open on the hero, world warm-up when opening at a #stop, plain page no sideways scroll.
  - Corner drag/click, arrows, keys, bar, reduced motion, fallback, keyboard trail all checked.
- Codex hit its usage limit at 22:47 (resets 23:49). Book and stop bar were complete enough to merge; the paintings task had made only `StealthCover.astro`. Queued to resume at ~23:52 (background `briefs/resume.sh`): `paintings2` (StealthPainting + paintings.css) in `../portfolio-wt/paintings`, `book2` (book.test.ts + lab) in `../portfolio-wt/book`.
- Next: review and merge paintings (drop lab pages), check the Stealth spreads with real paintings, rebuild dist for the phone preview, report checkpoint 5 to Anish.

### Checkpoint 5 ready (2026-12-21, 00:40) - waiting for Anish's review
- Codex resumed at 23:52 and finished both jobs; reviewed and merged (lab pages `lab-paintings.astro` / `lab-book.astro` left in `../portfolio-wt/*`, not merged):
  - `src/components/paintings/StealthPainting.astro` (scenes intro, local, request, replies, escalate, repeat; keys match `projects.ts` steps), `StealthCover.astro`, `paintings.css` (night palette under `html[data-theme='night']`). No text in the art except "UK GDPR", "Reply by", "164A", "60", "90", all from the fact sheet.
  - `src/journey/book.test.ts`: 10 tests. Total 268 passing, check 0 errors.
- Claude fixes after merging: `.book__painting` / `.book__text` get `will-change: opacity` (book.css), otherwise the page fade re-rasterised the painting each frame (80-140 ms GPU stall on arrival); `stops.warm()` now draws the books closed (`data-warming="closed"`, `--book-open: .5`) then open; phone: `.place__hint` hidden, first spread picture row 31%.
- Verified: no long animation frames hero→Stealth (3 runs) or on the crane flight from #stealth; walkthrough night 2560 frames median 6.1 ms, p95 6.2 ms; phone 390×844 all spreads; reduced motion; no-3D fallback; tab order.
- Next, ONLY after Anish approves checkpoint 5: Aurora's and Java's books (paintings + covers, Codex), the Aurora→Java ribbon, Java→skills papers and skills→contact ribbons/lanterns transitions (Claude), the e2e suite rewrite, then deleting unused files (byobu, StopDots/stopdots, storyboard, kakemono, journey.ts, old worktrees) if he agrees.

## Sixth round: stops along the path, checkpoint 4 (2026-12-20 night). Branch `claude/world`; nothing pushed
Anish's checkpoint-3 feedback: the cut was too long and scrolling to unroll a scroll was tiring. Rebuilt around how a recruiter uses the site: impressive moments between projects, instantly readable at each project, never stuck. Stealth is the checkpoint; **show Anish before doing Aurora and Java. Do not merge to main or push.**

### The brief (summarised)
1. Cut ~1.5 s in all (slash, short pause, impact with flash/petals/shake, reveal), flowing straight into the flight to the first stop.
2. The site is stops: hero, Stealth, Aurora, Java marking system, skills, contact. One gesture (wheel/trackpad gesture = one move, inertia ignored), swipe, Page Down or Space = one ~1–1.5 s camera flight along the path; back goes back one; never lock input longer than a flight. Side dots for every stop; nav links work.
3. At a project stop: petals gather into the chapter title, then crisp HTML; a painted folding screen (byobu) unfolds: panel 1 = summary/tags/links, then one panel per step, last = live demo (autoplays when visible); click / arrows / buttons / sideways swipe; panel counter. Leaving: screen and title fade as the camera flies on. Real HTML on painted paper.
4. Skills = ema plaques; contact = torii with paper slips and the CV scrolls; same arrive/reveal/fade rhythm.
5. Reduced motion and no-3D: calm (fades, screen open). Keyboard reaches everything. Phones: swipe up/down between stops, sideways through panels, lighter.
6. Every flight follows the path through the grove (never a jump); each stop a different place.

### How it works (all on `claude/world`)
- `src/journey/stops.ts` (Claude): the stop controller. Stops = the hero + `[data-stop]` sections (`data-station` = camera station). Input: wheel via `gesture.ts`, touch swipes, keys (PageDown/ArrowDown/Space next, PageUp/ArrowUp/Shift+Space back, Home/End, ArrowLeft/Right → the current byobu), `#` links and hashchange, side dots, and focus (Tab into a stop flies there). Calls `host.travel(from, to, how)` on the stage. Places each stop's `[data-stop-title]` and `[data-stop-anchor]` from `world.anchor(station)` projected to the screen every frame. `warm()` pre-paints stops invisibly on the hero.
- `src/journey/gesture.ts` (Claude): `createWheelGesture()` (one move per gesture; a pause only ends a gesture if deltas hold up, or after 660 ms), `swipeDirection()`.
- `src/world/stage.ts` (Claude): no page scroll any more (`html[data-stops]` locks it). `travel()`: hero→stop = cut (`cut.open()`) then flight from station 0; stop→hero = `cut.close(900)`; between stops = flight along `viewAt(t)` (1050 ms + 160 ms per extra station, max 1500); reduced motion = a fade through `.stop-fade` (`html[data-fading]`); `instant` for links on load. Petals swirl with the flight speed. Warm-up: `world.precompile()` draws the world from every station through the post chain (otherwise shaders compile mid-flight), then `stops.warm()`.
- `src/world/cut.ts`: SLASH 110 ms, STILL 190, reveal from 340 ms for 1150 ms; `rehearse()` plays it at 1% opacity on the hero once.
- `src/world/world.ts`: way lantern by each project tree, `anchor(station)` (screen stand point on the open side; ema rack hang area; under the torii), torii (station 5, 16 m ahead) and ema rack (station 4); camera follow 11/s. `path.ts`: stations 4/5 re-aimed at the rack and the gate; Aurora higher, Java lower.
- Codex (reviewed, merged): `src/journey/byobu.ts/.css` + `Byobu.astro`/`ByobuPanel.astro` (folding screen; fans its folded panels across `--byobu-room`, which stops.css sets to 56vw); `src/journey/petaltitle.ts` (petals gather into ChapterTitle; sprites cached); `src/site/stopdots.ts/.css` + `StopDots.astro`; `src/world/torii.ts` (torii + ema rack); `EmaBoard.astro`, `ToriiSlips.astro`, `src/journey/stopparts.ts/.css` (`setArrive`); tests `gesture.test.ts`, `stops.test.ts` (Codex found a real bug: a retarget cancelled the left stop's clean-up; fixed in stops.ts). Their lab pages were not merged.
- Page: `src/components/journey/ProjectPlace.astro` (all three projects; Aurora and Java with `preview`, only panel 1, until Anish approves), `Skills.astro` and `Contact.astro` rebuilt as stops, `src/styles/stops.css`, `ChapterTitle` takes `numeral`/`label` (絵馬 Skills, 鳥居 Contact). Step pictures (visuals) react to `[data-story-panel][data-active]`, and on the calm page to every panel.

### Verified (Playwright + installed Chrome, 2560×1440 day/night, 390×844 phone night)
check 0 errors, 252 unit tests, build OK. One gesture = one stop (also across a 300 ms busy frame); keys, End/Home/PageUp, dots, Tab through every stop (plaques, slips, CVs included); reduced motion fades with the screen already open; `?tier=fallback` gives a normal scrolling page with everything open. Frames median 6.1 / p95 6.2 ms; the cut and first flight have no long frames (screencast: no gaps over 40 ms) after the warm-ups.

### Open / next steps
1. Anish reviews this checkpoint (desktop and his phone over Wi-Fi).
2. Then Aurora and Java: drop `preview` in index.astro, check their panels and views.
3. Delete now-unused files (ask first): `src/components/Storyboard.astro`, `src/site/storyboard.ts`, `src/site/storyboard-nav.*`, `src/journey/journey.ts`, `src/journey/kakemono.*`, `src/components/journey/Kakemono*.astro`, and the Codex worktrees/branches.
4. Rewrite `tests/e2e/portfolio.spec.ts` for the stops (stale since the walkthrough went).
5. Known: in a fresh browser profile the first mouse move on the hero costs one ~0.2 s GPU pause (Chrome compiling its 2D shaders as the lantern cursor's layer appears; a normal Chrome profile has these cached).

## Fifth round: samurai cut + Stealth journey checkpoint (2026-12-20 night). Branch `claude/world`; nothing pushed
Anish asked for a checkpoint with just the samurai cut and one project (Stealth) in the new style before building the rest. **Do not merge to main or push.**

### The brief (Anish's words, summarised)
- **Samurai cut** replaces the slices: one diagonal katana slash through the name (blade flash), a beat of stillness, impact (small shake, light shockwave, petals blasted along the slash), then a slow ~2 s reveal: halves slide apart along the diagonal and back into depth while the camera pushes on into the walk. Once on first scroll, never traps (fast scroll / key / nav link skips), scrolling to the top restores the hero, lighter on phones, reduced motion = fade.
- **Projects as one journey**: no cards or boxed panels. Each project is a place on the path: a glowing lantern lights and opens as you arrive; a cinematic chapter title (small Japanese numeral above "Chapter 1: Stealth"); a hanging scroll (kakemono) unrolls with the project's story, the steps as scenes, the demo one painted panel. Text stays real HTML; keep fonts, ink-brush buttons, day/night, eggs, 60 fps; phones lighter.
- Also approved and done: old walkthrough + `src/site/walkthrough.ts` + `/lab/demos` + `?view=world` deleted; pale wash lighter; hero has its own petal gust on "sakura"; illustration depth layers skipped for now.

### Done (commits on `claude/world`)
- `src/world/cut.ts` (Claude): WAAPI/CSS cut over a snapshot of the last hero frame. Timing: slash 130 ms, still 360 ms, impact 490 ms, reveal from 570 ms for 2000 ms. `stage.ts` drives it (`cut.open()`, `cut.close(1500)` on return to top, `cut.fade(700)` for reduced motion). Debug: `window.stageHold(true)` freezes the stage clock (with `?debug`) for frame-exact captures.
- Codex (reviewed, merged): `src/world/waylantern.ts` (paper andon, doors/lid open, emissive + sprite, no lights, 664 tris, tests); `src/journey/chapter.ts/.css` + `ChapterTitle.astro` (`setChapter(el,{in,out})`, `japaneseNumeral`, tests); `src/journey/kakemono.ts/.css` + `Kakemono.astro` + `KakemonoScene.astro` (`setKakemono(el,{unroll,read})`, scenes get `data-active`, tests). Their lab pages were not merged.
- Claude: `src/components/journey/ProjectPlace.astro` (one project as a place: chapter title + kakemono with intro, step scenes, demo scene); `src/journey/journey.ts` (phases per place in screen heights: walk 1.1, title 0.8, unroll 0.5, read 0.6 per scene, roll 0.4; maps scroll → camera station with a slow creep; projects the lantern / hanging point to place the HTML each frame; text rects for the petal mask; focus into the scroll jumps to it). `world.ts`: way lanterns at the three project stations, `setPlace(i, open)`, `placePoints(i)`, `project(point)`. `path.ts`: optional `via` detour (the walk from the great tree to Stealth passes beside the trunk instead of through it). Only Stealth uses `ProjectPlace`; Aurora and Java still use `Storyboard.astro` until Anish approves the direction.
- Verified: check 0 errors, 163 unit tests, build OK; Playwright (Chrome) at 2560×1440 day/night and 390×844 night: lantern lights, title reads, scroll unrolls/reads/rolls up, demo plays; frames median 6.1 / p95 6.2 ms.

### Next steps (after Anish approves the checkpoint)
1. Apply his checkpoint feedback.
2. Switch Aurora and Java to `ProjectPlace` (index.astro), then delete `Storyboard.astro`, `src/site/storyboard.ts`, `storyboard-nav.*` if unused (ask first).
3. Skills/contact in the world (proposal: ema plaques for skills, torii gate at the path's end for contact). Codex can build the HTML/CSS pieces with tests.
4. Rewrite `tests/e2e/portfolio.spec.ts` for the journey (Codex). It is stale: not run since the walkthrough was removed.
5. Phone test on the real phone (LAN preview: `npx astro preview --host --port 4322`).
6. Anish approves locally → ask before merging to main / pushing.

### Known issues
- Cut: a brief glimpse of a half's right picture edge around 1.4 s into the reveal on wide screens (minor).
- Phone emulation run showed one 100 ms frame spike (desktop Chrome at DPR 3, likely the screenshot); check on the real phone.

## Fourth round: in progress (started 2026-12-20). Branch `claude/world`; nothing pushed
Anish approved this plan. The live site stays as it is until he approves the new version locally. **Do not push to main / the live site without asking him.**

### The brief (Anish's words, summarised)
1. **Slice transition**: on the first scroll the hero slices apart in 3D (layered slices peeling away in depth; name and tagline split with them), a ~2–3 s cinematic, then normal scrolling. Scrolling back to the top reassembles it. Never trap the scroll: a fast scroll, keyboard or nav link skips to the end. Phones: lighter (5 slices, no shading). Reduced motion: a fade.
2. **Sakura world** behind the projects, matching the hero's quality: a grove at several depths you move through; branches framing the content from edges/top; one great ancient sakura revealed by the transition; each project's storyboard with its own tree state (buds, full bloom, petals falling). Sakura petals only: gentle drift; the cursor sends a breeze; fast scrolling swirls them, they settle; clicking a tree shakes loose a burst; fallen petals gather at section bottoms (desktop only). Day: sunlit blossom. Night: moonlight, paper lanterns hanging in branches lighting the petals, fireflies. Text stays readable: clear or softly darkened space behind text; petals/fireflies never over text. Instancing, LOD, sensible download; phones lighter; 60 fps.
3. **Storyboard layout** (emakimono): each project is a run of horizontal panels; vertical scrolling moves sideways; arrow keys and buttons too; phones swipe. Don't trap the scroll.
4. **Walkthroughs**: click forward/back; illustrations tilt/glow/depth with the cursor; richer step entrances; **mini live demos** with made-up data, labelled as demos, true to the repos (fact sheets in `docs/demo-facts/`). Java demo may show a mark for a made-up sample student, labelled as sample work.
5. **Ink-brush buttons and tags** that paint in on hover; clear keyboard focus.
6. **Day/night across the whole site**, including the world and the storyboard.
7. **Extras**: custom cursor (desktop only; normal cursor over text/links); smooth section reveals; easter eggs: (a) click a floating lantern in the hero → it rises into the sky; (b) type "sakura" → hanami petal storm (phones: long press on the 灯 seal); (c) at night, hold the cursor still among fireflies → they form 灯 (phones: long press in the world); (d) click the footer sun → it sets/rises and flips day/night; (e) a koi shadow sometimes glides under the hero lake; click → splash. Every egg works or has an equivalent on phones.

### Who does what
- **Claude**: slice transition, sakura world (incl. firefly gather and hanami storm rendering), storyboard structure, day/night architecture, integration, performance and contrast passes.
- **Codex** (each in `../portfolio-wt/<task>` on `codex/<task>`): `demos`, `controls` (ink-brush), `cursor`, `reveals`, `eggs`; later `tests`.

### Contracts set up in phase 0 (commit on `claude/world`)
- `src/site/events.ts`: window events `aj:hanami`, `aj:set-mode` (handled in index.astro → dayNight.set), `aj:firefly-gather`, `aj:mode`.
- Styles split: `src/styles/controls.css` (buttons/links/tags/focus), `src/styles/reveal.css` (data-reveal).
- Stubs wired into index.astro: `mountCursor()` (`src/fx/cursor.ts`), `mountEggs()` (`src/eggs/index.ts`).
- Hero egg hooks: `FloatingLanterns.pick/release` (`src/hero/lanterns.ts`, stubs), `src/hero/koi.ts` (stub), `HeroScene.click(x, y)` in scene.ts, called from main.ts for clicks not on text/controls.
- Demos: `src/components/demos/<project id>.astro`, props `{ project }`, plays while its closest `[data-story-panel]` has `data-active`. Dev page `/lab/demos` (`src/pages/lab/demos.astro`), **delete before release**.

### Status (2026-12-20, afternoon)
- **Codex hit its usage limit** (resets 2:34 PM) partway through all four first-wave tasks. Their unfinished, uncommitted work is in `../portfolio-wt/{demos,controls,cursor,eggs}`. Claude is reviewing and finishing it. Worktrees were made before the lab-page type fix, so `npm run check` there shows one known error in `src/pages/lab/demos.astro`. `demos` has one failing unit test (a float compared at a different precision).
- **World v1 committed on `claude/world`** (`src/world/`): `world.ts` (scene sharing the hero renderer via `HeroScene.resources`; great old tree `island_tree_02.glb`; instanced near grove + camera-facing cut-outs for far trees, rendered once for day and night; per-tree bloom state via `aBloom`; hanging lanterns with 4 moving point lights; own post and seam), `path.ts` (stations: great tree, 3 projects, skills, contact; `viewAt({t, lateral})`), `petals.ts` (camera-following wrap, pointer breeze, scroll swirl, hanami storm, burst pool), `fireflies.ts` (gather into 灯). Preview: `/?view=world&t=0..5&lat=-1..1&mode=night` (dev only, `src/world/dev.ts`, `window.world`). Runs ~6 ms/frame at 1440×810 full tier.
- **Anish's checkpoint feedback on the world (2026-12-20), now applied**: (1) trees must read as sakura (dense pale white-pink blossom, not dark red leaves) → `src/world/blossom.ts` grows procedural flower-cluster cards where the leaf cards were (leaves removed), canopy-shaded, sunlight glows through, faint glow at night; the jacaranda's lilac panicles in its branch texture are recoloured pink (`unpurple` in world.ts); (2) fireflies much smaller and sharper, none near the camera, never over text → pixel-sized points, faded under 5–9 m, text mask; (3) only the sun/moon pill as a day/night control: the big Dawn/Night buttons and corner labels stay hero-only; **move `.hero__switch` out of the hero so it is site-wide when building the stage**; (4) ground: soft sandy path along the stations + fallen petals (procedural, in the ground shader), greener grass. Anish liked the grove depth and the hanging lanterns.
- **Anish's second world feedback (2026-12-20): "pixelated and too CGI"; wants dreamy and cinematic, not heavier; measure at 2560×1440.** Findings: his screen is 2560×1440 at DPR 1, auto tier = full, the world renders at native size (no dynamic resolution). The pixelation was hard alpha-test edges on the blossom cards (MSAA does not smooth those) plus no shader AA. Done: `src/world/post.ts` (world-only chain): MSAA 4 + **alpha-to-coverage** on blossom (full tier); depth of field (0.35 res) + distance haze + cheap 3-step mist + light shafts (half res) in one pass; one wide soft bloom; ACES; grade (lifted blacks, split tone, vignette, fine grain); optional CAS-style sharpen pass only when rendering below native; SMAA last. Blossom: 2×2 atlas of four cluster drawings, clumpy density, varied sizes/tints, per-tree tint, wind sway (`aSway`). Twigs shaded dark. Shadow map redrawn every third frame unless near trees change. Frame cost (GPU-synchronous benchmark `window.worldBench(n)` in `?view=world`, 2560×1313): great tree 6.3 → 7.9 ms, grove 4.9 → 5.9 ms, lite 3.4 ms. Dev switch `&off=shafts,focus,smaa,diffusion,grade,msaa,mist,shadows` for profiling.
- Text mask: `world.setTextRects(rects)` (CSS px) → petals dissolve and fireflies fade over those areas (`src/world/glsl.ts`). Preview with `&text=1`.
- **Stage + slice transition (2026-12-20, committed)**: `src/world/stage.ts` replaces the old hero loop (`run()` in `src/hero/main.ts` is gone). One fixed canvas (`.hero__stage` is `position: fixed` once `html[data-stage]` is set, which only happens on the 3D tiers) draws the hero at the top and the world below it, one scene per frame. The world loads in idle time after the hero's first frame, then draws once hidden under the hero to compile its post passes (without this the cinematic stalled ~1.6 s). First scroll down → `src/world/slices.ts`: the last hero frame is copied (drawImage) into 9 CSS-3D slices (5 on phones, no shading), each carrying a copy of the hero text, which peel apart over 2.4 s while the page eases down to `#projects` and the world dollies in (`world.setIntro`). Scrolling back up past the projects (6% of a screen) flies the slices home (1.7 s). A big wheel gesture, touch, any key or a `#` link skips to the end; arriving part-way down the page skips the cinematic; reduced motion jumps straight. `html[data-stage]` = hero | opening | world | closing; `main` is hidden while opening/closing. Scroll maps to path stations (great tree at the projects' top, then the middle of each project, skills, contact). `.world-veil` + a text halo keep text readable over the world. Test scripts (scratchpad, not in repo) used Playwright with installed Chrome, maximised at 2560×1440.
- Stage to-dos: move `.hero__switch` out of the hero (site-wide pill; the header toggle currently does day/night below the hero); veil strength still to judge with Anish; at night check contrast; phones untested; the `?view=world` dev page is still separate.
- World to-dos: branches framing the content; text-safe veils; petal piles; phones (fewer trees/petals, fireflies optional); the hero's own shore tree still uses the old tinted leaves (hero was approved as is).

- **Codex first wave reviewed and merged (2026-12-20 evening)**: `codex/demos` (3 mini live demos, text checked against `docs/demo-facts/`, Java demo labelled "sample work by a made-up student"), `codex/controls` (ink-brush buttons/links/tags, `public/brush/*.svg`), `codex/cursor` (lantern cursor, desktop only; richer reveals), `codex/eggs` (sakura typing, seal long press, footer sun, firefly gather, koi, lanterns) merged into `claude/world`. check 0 errors, 112 tests pass, build OK. The eggs' `aj:hanami` / `aj:firefly-gather` events are wired in `src/world/stage.ts` (hanami typed at the hero plays when the world appears: the hero has no petal storm).
- **Sun/moon pill is site-wide**: `src/hero/main.ts` moves `.hero__switch` to `<body>` (class `site-switch`, own `--seam`); fixed in the corner, it settles into the header's right end once the header shows (`stage.css`, uses `:has`). The header's old toggle is removed.
- **Storyboard done (2026-12-20 evening), checkpoint 2 waiting for Anish**: `src/components/Storyboard.astro` + `src/site/storyboard.ts` (Claude) replace the walkthrough on the page: wide screens pin the strip and the page scroll moves it sideways (each panel holds, then glides: `panelPosition`), phones and no-JS get a native swipe strip; the demo is the last panel (plays while `data-active`). Codex wrote `src/site/storyboard-nav.ts` (+css, tests: prev/next, dots, arrow keys, never traps) and `src/fx/tilt.ts` (+css, tests: tilt, glow, depth vars on `[data-tilt]`), both reviewed and merged. Visuals' selectors moved from `.walk__panel[data-active]` to `.story__panel[data-active]`. Text over the world sits on frosted paper (`stage.css`). Checks (Playwright, Chrome, 2560×1440 and 390×844, day and night): arrows/buttons/dots move panels, ArrowLeft at the first panel does nothing, tilt responds, pill moves hero corner → header; contrast measured against the real pixels behind text: all body text ≥ 5.2:1, small accent labels darkened slightly; frame times median 6.1 ms / p95 6.2 ms / max 12.3 ms (vsync-capped). check 0 errors, 135 tests, build OK.
- Not done / known: `src/components/Walkthrough.astro` and `src/site/walkthrough.ts` are now unused, and `src/pages/lab/demos.astro` + the `?view=world` hook are still there (delete before release, ask Anish first). `[data-depth]` layers are not yet marked inside the visuals, and `.story__picture` has `overflow: hidden`, which flattens 3D layers, so only the tilt and glow show. Hanami typed on the hero plays when the world appears. The pale wash strength is unconfirmed by Anish.
### Next steps
1. Finish/review the four Codex worktrees (Claude, while Codex is out): check, unit tests, build, look at `/lab/demos` at 1440 and 390, day/night, reduced motion; verify demo text against `docs/demo-facts/`; commit on each `codex/<task>` branch and merge into `claude/world`.
2. Claude: ~~stage loop, slice transition~~ (done), site-wide sun/moon pill, storyboard (`Storyboard.astro` replacing Walkthrough), whole-site day/night, text-safe veils.
3. Checkpoint: show Anish an early local version of the world + transition.
4. Merge; performance/contrast/phone passes; e2e tests (Codex when available); delete the lab page and `src/world/dev.ts`'s `?view=world` hook.
5. Anish approves locally → ask before pushing.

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

### Live (2026-12-21): gold ink painting (merged 1427792, deployed, checked live in fresh profiles)
- Anish's brief: a visible liquid-gold brush paints "Anish Joshi" stroke by stroke (wet bead leading each stroke, pooling where the brush presses, slight bleed, a few gold flecks), the katakana painted the same way, about 1.5-2 s for the name; the wet gold then visibly dries to a matte finish; then a bright shine sweeps left to right and the serif name appears right behind the light. Total show under ~4.5 s: take time from the drop, bloom and sweep. Skip still jumps to the finished name. Keep the drop/bloom, seal, tagline, bar timing, hover and cut. Record day and night, show close-ups of writing, drying and shine before pushing.
- No earlier draft had this look (checked: 3abc2d7 was a CSS wash with fading letters; the brush writer 40f2bff is the only painter). Draft worktree deleted with Anish's OK.
- Plan: writer.ts paints gold (matte base, wet gloss, top highlight, under-shade, bleed halo, grain when dry, pooling discs and gold flecks drawn into a 'pool' layer, a wet bead at the tip); engine.ts uses gold looks, drops the dark name flecks, and draws the shine at the wipe edge; fx.ts drop gets a speed factor; timing.ts new FULL/QUICK with a 'reveal' window; sequence.ts schedules the wipe and the serif sheen on the absolute clock, synced to the canvas shine (layout.reveal gives the edge's range).
- Built and checked locally (branch claude/gold-ink, commits 14fc802, 23d2034, eb92653): writer.ts paints liquid gold (shape = glyphs + pools; flecks unshaded on their own layer; wet layer dries left to right; bead at the tip); engine.ts GOLD_DAY/GOLD_NIGHT, shine from layout.reveal on the REVEAL_EASE curve, idle only after the reveal ends; timing.ts new FULL/QUICK (reveal window), cubicBezier; sequence.ts revealSpan(), handOver(delay) scheduled from 'start' on the absolute clock, serif sheen background-position synced in px, then faded; fx.ts FALL 210, BLOOM 260; hero.css: on phones the sheen copy is pinned to the bottom of the lockup (it sat 34 px above the title).
- Checks passed: astro check 0 errors, tsc, vitest 303/303 (Codex updated the writer/fx tests and added timing/pool tests), e2e 44/44 (run with E2E_URL=http://localhost:4322 while the 4322 preview is up: astro allows one preview per project), skip/reduced-motion/hover/tap/cut/bar scripts all fine. Show done by ~4.5 s (settle 3900 + 600 ms fade).
- Box at the sweep line (Anish, 2026-12-21): two causes, both fixed. (1) The gold canvas's bleed halo and night lantern spill stayed after drying and were cut at the line: both now fade out with the wetness (writer.ts). (2) The serif's wide glow spread past its letters and the hard clip cut it in a straight line: the wide glow shadows scale with a registered --glow (hero.css), held at 0 during the wipe and bloomed in over 450 ms after (sequence.ts). A soft CSS mask was tried and rejected: Chrome does not mask a text-shadow that spills outside the element's box, even with mask-clip: no-clip. Measured with scratch edgestep.mjs: 0.0 added brightness either side of the line, day and night.
- Live checks passed: new JS/CSS served; skip (also mid-reveal: glow back to 1, no clip), reduced motion, hover, phone tap, cut, bar timing, no page errors; sweep line adds 0.0 either side, day and night. Codex's worktree and its branch are deleted.

### Live (2026-12-21): the old ink show restored, new finished look kept (branch claude/ink-restore, merged)
- Anish preferred the ink show from b9e8dd1 (before claude/ink-type). Restored, compared file by file against b9e8dd1:
  - timing.ts: identical to b9e8dd1 (seal 3000/700, settle 3300/900), plus HAND_OVER = 300 ms.
  - engine.ts: identical except the name's night ink is cream (NAME_NIGHT), as Anish asked. The canvas gold sheen on the wet ink is back.
  - The brush name is laid out as before: Yuji Boku at its own spacing, measured from an unseen copy (.hero__brush, data-ink-brush) and moved onto the serif name's box (sequence.ts drawGlyphs).
  - Hand-over (Anish's tweak): a hard left-to-right wipe, HAND_OVER = 420 ms. One screen-space edge, applied as clip-path polygons: the lockup is revealed left of it, the brush canvas kept right of it, so the two names never overlap. Then the CSS gold-leaf sheen runs the same way (1100 ms).
  - The seal moved out of the fading lockup into its own row (.hero__sig--seal, an unseen katakana copy keeps its place; 0 px from its place desk and phone), so it stamps at 3000 ms as before. The middle dot's trim now uses an is-dot class.
  - The fonts wait now includes Zen Old Mincho (the katakana row positions depend on it).
- Kept from claude/ink-type: serif name, cream/gold night, deep ink + gold by day, CSS sheen, centred tightened katakana row with the seal, the 湖畔の灯 day label, the stop bar timing.
- Unavoidable differences from b9e8dd1: the brush ink is cream at night (asked), and the brush writes the katakana as the new row, not the old column.
- Checked: before/after films aligned to the show's start (film2.mjs, scratchpad), astro check 0, vitest 291, e2e 44/44, skip, reduced motion, hover/tap, cut, bar timing, contrast unchanged.
- Merged into main (524af90) and pushed with Anish's approval; Deploy passed. Checked live in fresh profiles: the full show plays as before and wipes into the serif name (filmed day and night), bar hidden during the show then fades in, skip, reduced motion, katakana hover/tap, the cut slices the name, quick replay on return; no page errors.

### Approved and merged (2026-12-21): the finished name settles into type (branch claude/ink-type)
- Anish: the brush font made the finished name look childlike, brown ink vanished at night, the katakana was thin and ran into the lanterns. Asked: ink settles into Zen Old Mincho, keep the gold glow; cream + white highlights + gold at night, deep ink + gold by day, gold-leaf sheen; katakana bigger, spaced, clean font, in the sky, seal uncovered; keep hover/tap; show day and night screenshots before pushing.
- Done: the brush still writes Yuji Boku, each letter centred on its serif letter (sequence.ts drawGlyphs uses a Range per letter); at handOver the canvas fades while the lockup (.hero__set: katakana row + seal, day name, night copy, sheen) blurs into focus as one group (650 ms), then a CSS gold-leaf sheen (.hero__sheen, background-clip text) runs across. The seal stamps after the settle (timing.ts: seal 3550/1200, settle 3900/1550). Katakana: one row above the name, Zen Old Mincho 700 at 0.27em (phones 0.36em, centred), seal at its end. Night canvas ink is cream (engine.ts NAME_NIGHT); the canvas sheen is off.
- Layers in .hero__set: title z1, katakana z2, night copy z3 (pointer-events none; keeps the seal's place empty), sheen z4. (Bug found and fixed: the day katakana had been painting over the night copy.)
- Edge contrast (letters vs a ring 2-6 px outside them, as rendered over the real 3D scene), median / 90th: desk day name 7.2/4.3, kana 8.3/7.4; desk night name 4.9/4.0, kana 4.6/3.6; phone day 8.7/7.4, 7.8/7.1; phone night 4.6/3.9, 5.2/4.2. All above 3:1 for large text.
- Checked: astro check 0 errors, vitest 291, e2e 44/44, skip, reduced motion, hover ニー lights ni + "nī", phone tap, the cut halves hold the name, quick replay on return, no page errors.
- Anish's follow-ups, done: katakana tightened (sound gap 0.04em, 0.01em inside a sound, the middle dot's sound trimmed by -0.28em each side); row centred over the name (left-aligned crowded the PORTFOLIO line); by day the 湖畔の灯 label is deep ink, bold, in a light halo; the stop bar waits for the first show (sequence.ts sets html[data-ink-shown] once data-ink is done), then fades in once (700 ms), 7 s safety net, and seal replays don't hide it.
- Merged into main (013030c) and pushed with Anish's approval; Deploy passed. Checked live in fresh profiles: full show plays and settles into the serif name, stop bar hidden during the show then fades in (0 to 1 over ~0.8 s after done), skip, reduced motion, katakana hover/tap, the cut slices the new name, quick replay on return; no page errors.

### Live (2026-12-21): the ink animation for the name
- With Anish's approval, claude/ink was fast-forwarded into main (b9e8dd1) and pushed; Deploy run 50860240863 passed. Checked live in fresh profiles (empty cache): the full show plays (worst gap 186-188 ms, at ~3.4 s as the 3D scene arrives; drop starts 0.8-0.9 s after play), skipping by key works, reduced motion fades, katakana hover/tap lights the right letters, the cut slices the finished name and the quick version replays on return; no page errors.
- Noticed live: the stop bar (Stealth · Aurora · ...) appears when the stage starts, which can be during the show's last second. Not changed.

### (History) Approved by Anish (2026-12-21): the ink animation for the name (branch claude/ink)
- Anish approved: lettering B, Yuji Boku (OFL; source TTF in assets-src/fonts/, not committed; `node scripts/subset-fonts.mjs` cuts public/fonts/yuji-boku-name.woff2 from the strings in src/hero/ink/name.ts); katakana アニーシュ・ジョーシー (Hindi anīsh joshī).
- What's built (commits 9b24e8c..00e0a48, merged Codex branches codex/ink-writer and codex/ink-fx):
  - Hero.astro: the name is a real h1 (aria-label "Anish Joshi") split into sound spans; a night copy clipped at the seam; the katakana column (role=img, label "Anish Joshi, in Japanese katakana") with the 灯 seal at its foot; two canvases. index.astro sets html[data-ink] before first paint (full | quick | fade) and preloads the font.
  - src/hero/ink/: timing.ts (FULL ~3.5 s, QUICK ~0.9 s), engine.ts (one clock: fx + writers, drying, sheen, warm-up), ink.worker.ts (OffscreenCanvas worker; posts start/dry/idle), sequence.ts (measures, draws the glyphs exactly as the page, worker or main-thread painter, WAAPI seal/tagline/hint from the 'start' event, skip on wheel/touchmove/key, quick replay on return visits (localStorage aj-ink-seen), back at the hero and on seal hover), kana.ts (hover/tap shows the sound and lights the letters). Codex: strokes.ts + writer.ts (stroke extraction and brush writing), fx.ts (drop, bloom, splash, sweep, flecks, petals), with tests.
  - stage.ts: ink.finish() before the cut; ink.hide() before the closing snapshot; ink.replay() after finishClose. Old wash entrance and mountSealRepaint removed; textfx no longer touches the name.
- First-frame freeze fixed (2026-12-21, after Overwatch closed, GPU free): the cause was the GPU still busy with the warm-up and the page painting the stills when the drop began. src/hero/ink/smoothly.ts now holds the start until 6 smooth frames in a row (< 40 ms apart; 1.5 s at most); the drop begins 0.4-0.8 s after play (stills showing, no name yet). Worst frame gap over the whole show, 20 Mbit/40 ms: 3D off 6-34 ms (6 of 6 runs; was 220-480 ms at the start); 3D on, start clean, one 134-241 ms hitch at 3.4-3.8 s when the 3D scene arrives (name already dry, petals fading).
- Verified: astro check 0 errors; vitest 291; e2e 44/44. Hand-off canvas -> real text: 125 differing pixels of ~355k by day (night differs only in the glow, which crossfades over 350 ms). Skip by key: done in 29 ms, all text visible. Reduced motion: no canvas, CSS fade. Hover/tap lights the right letters (both copies); second tap clears. The cut slices the finished name; closing back replays the quick version. No page errors.
- Done with Anish's OK: public/hero/brush/wash.webp deleted; Codex worktrees and branches codex/ink-writer, codex/ink-fx removed.
- Open:
  1. The 134-241 ms hitch when the 3D scene arrives during the show's fade-out (scene/world loading, not the ink).
  2. scripts/make-brushes.mjs deleted (Anish approved); hover glow stays soft (Anish's choice).
  3. In ?debug the console prints "ink: started N ms after play" and "ink: full, F frames, worst gap ...".

### Known problem in the AI-team coordinator (not portfolio work; do not fix here)
- 2026-12-21: `run --prefer qwen` printed "Starting qwen" and then returned the stored earlier result (identical to the last entry in the coordinator's PROGRESS.md for this project) instead of Qwen's reply to the new brief. Fix it, and check with a fresh brief, before Qwen reviews anything else. Also recorded with `ai_team.py note`.
- Later on 2026-12-21: a fresh check brief (a code word plus 17 + 25) came back correctly from Qwen ("KINGFISHER-4471 42"), and a code review that followed was a genuine new reply. The stored-result problem did not recur; the queue is empty (the count job has run).
- Related: a run started while a game was open paused with "no eligible provider" (exit 75) rather than saying a game was running; `status` shows Qwen "not installed" when the shell's PATH lacks Ollama (the coordinator uses shutil.which), even with the server running. A count-to-10000 test job is still queued and will run once no game is open.
- Do not push until Anish has seen it locally (`npm run build`, `npx astro preview --port 4322`).

### Ready to push, awaiting Anish (2026-12-21): live-site lag and the missing cut (branch claude/live-fix)
- Report: on the live site the first scroll was laggy and the samurai cut didn't play; it landed at Stealth.
- Causes (same on live and a local build under the same network; over a real connection the 3D appears ~4-5 s after the stills, so first scrolls often came before the world was ready):
  1. No hero snapshot in the first 1.2 s of the stage: stage.ts skipped the cut ("straight into the grove").
  2. The first move never waited for the sakura world: it was built and warmed mid-flight (1.5-3.2 s of blocking shader compiles).
  3. world.precompile() drew all six stations in one frame (~1.7 s freeze on the hero on a busy PC).
  4. FrameGovernor sampled the loading stalls (frames capped at 100 ms so its >250 ms exclusion never applied) and downgraded to lite right as the cut started; the switch compiled every shader on the main thread (~2 s), so even after waiting 5 s the cut drew only 36-50 frames in 3.5 s.
  5. public/ files are unhashed with max-age=600 (the fonts changed in place last deploy).
- Fixes (commits 87b44fa, 6f63435, 4a737f5):
  - stops.ts holds the first move off the hero until StopsHost.ready() (world loaded + warmed, snapshot taken); hint shows "One moment, the garden is loading"; scrolling back up cancels; 15 s give-up. Tests in stops.test.ts.
  - stage.ts: snapshot on the first hero frame and again before a held move; warm-up one station per frame (world.precompileStation); governor reset during loading/warm-up/cut, raw frame times, downgrade only at rest with hero.compile()/world.compile() in the background while the picture holds.
  - Codex (worktree ../portfolio-wt/assetver, branch codex/asset-versions, merged): ?v=<sha256 prefix> on every /hero/ and /fonts/ URL (scripts/asset-versions.mjs integration, src/site/assets.ts, LoadingManager URL modifier in scene.ts).
- Numbers (A/B, live vs fixed build, 20 Mbit/40 ms, empty cache, same busy PC, 2 runs each):
  - Scroll 0.4 s after the 3D appears: live: cut skipped both times, 1.5-3.2 s of shader blocking; fixed: cut plays (held 2.5-3.4 s), 54-104 ms.
  - Scroll after 5 s: live: 1.8-2.0 s of shader blocking inside the cut; fixed: 0 ms. Worst hero freeze while waiting 1.66-1.68 s -> 0.55-0.59 s.
- Checks: astro check 0 errors, vitest 258, e2e 44/44 against the build; every /hero/ and /fonts/ request has ?v= and returns 200.
- Still open: each per-station warm-up frame can take ~0.3-0.6 s on a busy GPU (texture uploads on first draw); the models are already meshopt + quantised + WebP (not shrunk further). Codex worktree ../portfolio-wt/assetver and branch codex/asset-versions can be removed once Anish agrees. Not pushed: ask Anish first.

### Live (2026-12-21): the sakura world
- With Anish's approval, `claude/world` was fast-forwarded into `main` (b624bc0) and pushed; the Deploy workflow (check, tests, build, deploy) passed.
- Checked live: homepage 200 and serving this build (desktop full tier, phone lite tier, live 3D and the journey start, no console errors, no tel: link or phone number); verification file 200 and byte-identical; `/stealth/` and `/stealth/privacy.html` 200 (served by the stealth repo); both CVs 200, application/pdf, identical to `public/cv/`.
- Every push to `main` redeploys. Still ask Anish before each push.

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

## Round 8 (2026-12-21): Aurora and Java books, the other transitions, skills and contact, e2e
Anish approved checkpoint 5 and asked for: Aurora's and Java's books built like Stealth's (own covers, an animated painting per step, demo last, facts only); transitions Aurora→Java (sound-wave ribbon, petals pulse to a beat, camera rides it), Java→skills (marked sample papers blow out like petals and lead to the ema), skills→contact (the plaques' paper ribbons stream to the torii, lanterns light one by one); skills and contact stops brought up to the same quality; Codex rewrites the e2e suite. Show him the final checkpoint before merging to main or pushing.
- Done: unused files deleted (byobu, stop dots, storyboard, kakemono, journey.ts) and the 18 old codex/* worktrees and branches removed (all were merged), with his OK. Aurora and Java no longer `preview` (index.astro): full books with the old pictures until the paintings land.
- All built, verified and committed on `claude/world` (latest 58e1313). Nothing merged to main, nothing pushed. Final checkpoint shown to Anish, waiting for his review.
  - Transitions (Claude): `src/world/ribbon.ts` (two passes: hazy veil + crisp lines), `papers.ts`, `streamers.ts` (+ `createLanternRow`); world `beginTransition(kind, from)` / `setTransition(k)`; stage `TRANSITIONS` table keyed by target station. The path steps round the ema rack on the way to the torii (`path.ts` station 4 `via`).
  - Art (Codex, reviewed: facts match `src/data/projects.ts`, no logos, Java's sample mark labelled "Sample"): Aurora and Java paintings and covers; `EmaPainting.astro` in each skills plaque.
  - Skills: plaques 29rem with a painting panel, headings brush in and skills are written one by one (`stopparts.css`, keyed on `[data-shown]`), kept clear of the stop bar (`stops.ts`, `vh - h - 76`).
  - Contact: bigger slips with the handle each leads to; the footer is a paper strip in stops mode.
  - E2E (Codex, fixed up by Claude): 44 tests (desktop + phone). Run `npx playwright test`; with a server already up, `E2E_URL=http://localhost:4322 npx playwright test`. Bugs it found, now fixed: fallback page scrolled sideways (chapter shade; sections clip), fallback demos had 0 height on phones (4:3), phone swipe hint covered Dawn/Night (moved up).
  - Performance: stops out of sight carry `data-away` (set after fading out, removed when a flight to them starts) and run no CSS animations; the book arrow glow fades a layer instead of a filter. At rest per-frame layerize went from ~35% of the main thread to none.
- Verified: astro check 0 errors; 233 unit tests; e2e 44/44 three runs in a row (and again after the last fix); screenshots day/night desktop and phone of skills and contact; screencasts of all three transitions day and night.
- Known / open:
  - Performance pass (2026-12-21, Anish asked for the old numbers before merging). Same-session measurements against the pre-round build 78e0949 (2560x1440, 165 Hz, `lt6`-style walk: one wheel per stop, 3.6 s each):
    - First flight (hero → Stealth) long frames: ~110 + 190 ms; baseline ~107 + 195. Back to baseline.
    - Walk p95 frame interval: 12.2 ms; baseline 12.1. Back to baseline.
    - Still new: preparing each new book costs one GPU raster of ~150-220 ms (Aurora: two frames ~215 + 130 ms while resting at Stealth, and ~155 ms on the flight to Aurora). The baseline already paid this once, for Stealth's painting; it now happens for Aurora and Java too. Raster cost is the paintings' size and detail (not the grain filter, not the animation: both tested). Cutting it would mean pre-rendering each painting's still parts to images and keeping only the moving parts as SVG.
    - How: stops `data-away` (no animations), `data-here` (paintings animate only once reached), `data-ready` (art laid out only once warmed or flown to), per-stop `warmStop` (hero warms Stealth, each later stop warms at the one before), arrival values written only on change and reset at each painting's top.
  - Codex review (`codex review --base 78e0949`) found 8 issues; all fixed in "Fixes from Codex's review of round 8" and checked: skills/contact fit at 1280x720 (scale to fit), Java "Sample" under the mark, stale leave timer, papers' rack spin, pseudo-element animations, smoothstep edges, e2e skip-vs-fail, tel: check.
  - First load (2026-12-21, Anish saw a ~1 s glitch and a slow start). Recorded frame by frame (scratchpad scripts loadrec2/loadwarm). Found and fixed in "First load: no flash, no freezes, stills sooner":
    - Flash: stops faded 1 -> 0 over the hero when data-stops switched on; now instant (`html[data-stops-init]`, stops.ts mountStops).
    - Freezes 1.6 s + 2.3 s: shaders precompiled for the screen, frames draw into the post buffer (other variants), post passes not precompiled. `compileFrame` (src/hero/warmup.ts) compiles the real variants, post and nested passes included, in the background; used by hero scene.ts and world.ts.
    - Dull purple dip at the stills -> 3D hand-over: both layers faded; now only the stills fade (hero.css).
    - WebGL context opened after the stills paint, read for the tier, handed to three (main.ts `ready`, scene.ts `createHeroScene(canvas, seam, ready)`). Downloads start first.
    - Codex review of that (5 issues) fixed in "First load: fixes from Codex's review": tier chosen before any 3D download, by a worker GPU check (src/hero/gpuprobe.ts) or else the hero's own context after the stills; stills as a resolved result; failed load final; guarded data-saver read; compileFrame covers materials attached while drawing; tree cut-outs compiled in the background.
    - Known edge: Chrome started with WebGL disabled by flag still lets workers open WebGL, so it downloads the 3D then shows the stills (no errors). Real GPU blocklists apply to workers too.
    - Measuring note: headful test windows covered by other windows get rAF throttled to 1 Hz (exact ~1001 ms gaps); ignore such runs.
    - Japanese subset fonts regenerated (23 characters).
    - Measured, pre-fix vs now: longest freeze after stills 0.86-1.46 s -> 0.36-0.49 s (in-page rAF gaps, visible windows); live 3D 2.0-2.4 s -> 2.0-2.6 s (the 3D now waits for the GPU check so stills-only devices download nothing).
    - Still there (not new): the browser's first layout of the whole page (~150-320 ms, before first paint); a ~11k-element style recalc when the skills stop activates (~55 ms, both builds). The ~1 s gaps seen in a few recordings were rAF throttling of covered test windows, not the site.
  - Test switch: `?quality=full|lite|static` (`static` = the plain page); `?tier=full|lite|fallback` still works.
  - The hero shows "PORTFOLIO · 2026", the footer "© 2026" and Stealth's demo letter made-up 2027 dates. None is a graduation year; the e2e content test allows years only in those three places.
  - An empty folder `../portfolio-wt/demos` is locked by another process; delete it when free.
- Next steps: Anish reviews the final checkpoint (LAN preview: `npx astro preview --host --port 4322`, serving `dist/`). Only with his OK: merge `claude/world` into main, then push and deploy.
