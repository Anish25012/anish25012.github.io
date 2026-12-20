# Anish Joshi · Portfolio

My portfolio site: a 3D lakeside hero that is half dawn and half night, then scroll-driven walkthroughs of the projects I've built.

Live at **https://anish25012.github.io**.

## Stack

- **[Astro](https://astro.build)** with TypeScript (strict). It builds plain static HTML, so the page loads fast and ships little JavaScript.
- **[Three.js](https://threejs.org)** and **[postprocessing](https://github.com/pmndrs/postprocessing)** for the hero: one scene with two lighting states blended per pixel by a moving seam, reflective water, fog, bloom and GPU sakura petals. Three.js is only downloaded on devices that will run the 3D; others get still images rendered from the same scene.
- Plain CSS and small TypeScript modules for everything else. Animations use only `transform` and `opacity`, and respect `prefers-reduced-motion`.
- **Vitest** for unit tests and **Playwright** for end-to-end tests.
- **GitHub Pages**, deployed by GitHub Actions on every push to `main`.

## Running it

```sh
npm install
npm run dev        # development server
npm run build      # static site in dist/
npm run preview    # serve the build
```

Checks:

```sh
npm run check      # Astro and TypeScript
npm test           # unit tests
npm run test:e2e   # end-to-end tests in your installed Google Chrome
```

Useful URL options: `?tier=full|lite|fallback` forces a quality tier, and `?debug` keeps the tier fixed and exposes `window.hero` for inspecting the scene.

## Adding a project

Everything a project shows comes from one file, [`src/data/projects.ts`](src/data/projects.ts). Add an entry:

```ts
{
  id: 'my-project',                 // used for the #anchor
  name: 'My project',
  summary: 'One line on what it is.',
  stack: ['Python', 'SQL'],
  links: [{ label: 'Code on GitHub', href: 'https://github.com/...' }],
  steps: [
    {
      key: 'collect',               // a stable name for this step
      title: 'It collects the data',
      body: 'One or two sentences on what happens.',
      points: ['Short fact', 'Another fact'],
    },
    // ...more steps
  ],
},
```

No layout code changes. The walkthrough picks up the steps, and the picture for each step uses the generic visual (the step number and its `points`).

For custom pictures, add `src/components/visuals/<id>.astro`. It receives `{ project, step, index }` and draws the picture for each `step.key`; it's picked up automatically. See the existing visuals for the pattern: animate from `.walk__panel[data-active]`, use only `transform` and `opacity`, and keep motion inside `@media (prefers-reduced-motion: no-preference)`.

Contact links, the CV and the skills list live in [`src/data/site.ts`](src/data/site.ts).

## Layout of the code

| Path | What's there |
| --- | --- |
| `src/pages/index.astro` | The page |
| `src/components/` | Hero, header, walkthrough, skills and contact sections, project visuals |
| `src/data/` | All the content and its types |
| `src/hero/` | The 3D scene, quality tiers and the day/night controller |
| `src/fx/` | Hover and tap effects on text (cursor light, ripple, petals) |
| `src/site/` | Theme, scroll reveal and walkthrough behaviour |
| `src/styles/` | Theme tokens and shared styles |
| `scripts/` | Asset pipeline: fetches and shrinks the 3D assets, subsets the Japanese font, generates the brush texture |
| `tests/e2e/` | Playwright tests |

## Credits

The 3D assets are CC0 from Poly Haven, and the fonts are under the SIL Open Font License. Every asset is listed in [CREDITS.md](CREDITS.md).
