import type { Vector3 } from 'three';
import { setChapter } from './chapter';
import { setKakemono } from './kakemono';

/**
 * The projects as places on one walk through the grove (src/components/journey/ProjectPlace.astro).
 *
 * Each place is a tall section with a pinned viewport. Scrolling through it plays its
 * phases, in screen heights of scroll:
 *
 *   walk     the camera walks up the path; the lantern lights and opens as it arrives
 *   title    the chapter title comes in, holds, and goes
 *   unroll   the hanging scroll unrolls from its branch
 *   read     the scroll's scenes pass by, a little over half a screen each
 *   roll     it rolls back up, and the walk carries on to the next place
 *
 * The camera keeps creeping forward through the whole place, so the walk never stops.
 * The title and the scroll hang from points in the 3D scene, projected to the screen
 * every frame after the world has drawn.
 */

export interface JourneyWorld {
  setPlace(index: number, open: number): void;
  placePoints(index: number): { lantern: Vector3; hang: Vector3 } | null;
  project(point: Vector3): { x: number; y: number; ahead: boolean };
}

/** Phase lengths in screen heights. `read` is per scene. */
const WALK = 1.1;
const TITLE = 0.8;
const UNROLL = 0.5;
const READ = 0.6;
const ROLL = 0.4;
/** How far past its station the camera creeps while a place is open (in stations). */
const CREEP = 0.05;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (v: number) => { const k = clamp01(v); return k * k * (3 - 2 * k); };
/** Progress through [a, b] as 0..1. */
const span = (v: number, a: number, b: number) => clamp01((v - a) / Math.max(1e-6, b - a));

interface Place {
  el: HTMLElement;
  index: number;
  title: HTMLElement;
  chapter: HTMLElement;
  holder: HTMLElement;
  scroll: HTMLElement;
  scenes: number;
  /** Phase boundaries in screen heights from the section's top. */
  phases: { walk: number; title: number; unroll: number; read: number; roll: number };
}

export interface Journey {
  /** Where the camera is along the path (a fractional station index) for a scroll position. */
  stationAt(scrollY: number): number;
  /** Position the HTML on the 3D scene. Call after the world has drawn this frame. */
  update(world: JourneyWorld): void;
  /** Screen areas holding text, for the petals and fireflies to keep out of. */
  textRects(): DOMRect[];
}

export function mountJourney(doc: Document = document): Journey | null {
  const win = doc.defaultView;
  if (!win) return null;
  const phone = win.matchMedia('(max-width: 700px)');

  const places: Place[] = [...doc.querySelectorAll<HTMLElement>('[data-place]')].map((el) => {
    const scroll = el.querySelector<HTMLElement>('[data-kakemono]')!;
    const scenes = scroll.querySelectorAll('[data-scene]').length;
    const walk = WALK;
    const title = walk + TITLE;
    const unroll = title + UNROLL;
    const read = unroll + READ * Math.max(1, scenes - 1);
    const roll = read + ROLL;
    return {
      el,
      index: Number(el.dataset.place),
      title: el.querySelector<HTMLElement>('[data-place-title]')!,
      chapter: el.querySelector<HTMLElement>('[data-chapter]')!,
      holder: el.querySelector<HTMLElement>('[data-place-scroll]')!,
      scroll,
      scenes,
      phases: { walk, title, unroll, read, roll },
    };
  });
  if (!places.length) return null;

  // The section is as tall as its phases plus the pinned screen itself.
  const size = () => {
    for (const p of places) p.el.style.height = `${(p.phases.roll + 1) * 100}svh`;
  };
  size();

  /** Screen heights scrolled into a place's section. */
  const into = (p: Place) => -p.el.getBoundingClientRect().top / win.innerHeight;

  // Tabbing into a scroll that isn't open: bring the page to where that part is read.
  for (const p of places) {
    p.scroll.addEventListener('focusin', (e) => {
      const scene = (e.target as Element).closest<HTMLElement>('[data-scene]');
      const scenes = [...p.scroll.querySelectorAll<HTMLElement>('[data-scene]')];
      const i = scene ? Math.max(0, scenes.indexOf(scene)) : 0;
      const at = p.phases.unroll + (p.phases.read - p.phases.unroll) * (scenes.length > 1 ? i / (scenes.length - 1) : 0);
      const now = into(p);
      if (now < p.phases.unroll || now > p.phases.read) {
        win.scrollTo({ top: p.el.getBoundingClientRect().top + win.scrollY + at * win.innerHeight, behavior: 'instant' });
      }
    });
  }

  return {
    stationAt(scrollY) {
      // Anchors (scroll position → station). Before the first place: the great tree.
      const vh = win.innerHeight;
      const anchors: [number, number][] = [];
      const projects = doc.getElementById('projects');
      if (projects) anchors.push([projects.getBoundingClientRect().top + scrollY, 0]);
      const sections = projects ? [...projects.querySelectorAll<HTMLElement>(':scope > section')] : [];
      sections.forEach((s, k) => {
        const r = s.getBoundingClientRect();
        const top = r.top + scrollY;
        const place = places.find((p) => p.el === s);
        const arrive = top + (place ? place.phases.walk * vh : 0);
        anchors.push([arrive, k + 1], [Math.max(arrive + 1, top + r.height - vh), k + 1 + CREEP]);
      });
      for (const [id, station] of [['skills', 4], ['contact', 5]] as const) {
        const s = doc.getElementById(id);
        if (!s) continue;
        const r = s.getBoundingClientRect();
        anchors.push([r.top + scrollY + r.height / 2 - vh / 2, station]);
      }
      if (!anchors.length || scrollY <= anchors[0][0]) return 0;
      for (let i = 0; i < anchors.length - 1; i++) {
        const [y0, t0] = anchors[i];
        const [y1, t1] = anchors[i + 1];
        if (scrollY < y1) return t0 + (t1 - t0) * smooth((scrollY - y0) / Math.max(1, y1 - y0));
      }
      return anchors[anchors.length - 1][1];
    },

    update(world) {
      const vw = win.innerWidth;
      const vh = win.innerHeight;
      for (const p of places) {
        const v = into(p);
        const { walk, title, unroll, read, roll } = p.phases;
        const near = v > -1 && v < roll + 1;
        // The lantern: lights and opens over the last part of the walk, stays lit.
        world.setPlace(p.index, near ? smooth(span(v, walk * 0.45, walk)) : 0);
        if (!near) continue;

        // The chapter title, set onto the scene above the lantern.
        setChapter(p.chapter, { in: span(v, walk * 0.7, walk + TITLE * 0.4), out: span(v, walk + TITLE * 0.7, title + 0.1) });
        const pts = world.placePoints(p.index);
        if (pts) {
          const l = world.project(pts.lantern);
          const ty = Math.min(vh * 0.42, Math.max(vh * 0.14, l.y - vh * 0.42));
          p.title.style.transform = `translate3d(0, ${ty.toFixed(1)}px, 0)`;
        }

        // The hanging scroll: unrolls, is read, rolls up.
        const unrolled = smooth(span(v, title - 0.15, unroll)) * (1 - smooth(span(v, read, roll)));
        setKakemono(p.scroll, { unroll: unrolled, read: span(v, unroll, read) });
        const w = p.scroll.offsetWidth;
        const h = p.scroll.offsetHeight;
        let x: number;
        let y: number;
        if (phone.matches || !pts) {
          x = (vw - w) / 2;
          y = Math.max(64, (vh - h) / 2);
        } else {
          // Hang from its branch, kept whole on screen.
          const a = world.project(pts.hang);
          x = Math.min(vw - w - 24, Math.max(24, a.x - w / 2));
          y = Math.min(vh - h - 16, Math.max(72, a.y));
        }
        p.holder.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
        // The rolled scroll only shows once it is about to unroll, and goes once rolled up.
        p.holder.style.opacity = (span(v, title - 0.45, title - 0.15) * (1 - span(v, roll, roll + 0.25))).toFixed(3);
      }
    },

    textRects() {
      const out: DOMRect[] = [];
      for (const p of places) {
        if (p.chapter.hasAttribute('data-shown')) out.push(p.chapter.getBoundingClientRect());
        if (p.scroll.hasAttribute('data-unrolled') || Number(p.scroll.style.getPropertyValue('--unroll')) > 0.05) {
          out.push(p.scroll.getBoundingClientRect());
        }
      }
      return out.filter((r) => r.bottom > 0 && r.top < win.innerHeight);
    },
  };
}

