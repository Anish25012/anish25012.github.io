import { seeded, type Ctx2D, type InkLook, type InkQuality, type MakeCanvas, type Pt, type Rng } from './types';

export interface InkFxOptions {
  quality: InkQuality;
  seed: number;
  makeCanvas: MakeCanvas;
}

interface SweepOptions {
  opacity: number;
  hold: number;
  fade: number;
}

interface Tip extends Pt {
  angle: number;
}

/** The timeline supplies absolute times in milliseconds and positions in CSS pixels. */
export interface InkFx {
  resize(width: number, height: number): void;
  drop(at: Pt, t0: number, size: number): void;
  splash(at: Pt, t0: number, size: number): void;
  sweep(path: Pt[], width: number, t0: number, ms: number, options: SweepOptions): void;
  sweepTip(now: number): Tip | null;
  flecks(at: Pt, dir: Pt, t0: number, strength: number): void;
  petals(at: Pt, dir: Pt, t0: number, count: number): void;
  fadeAll(t0: number, ms: number): void;
  draw(ctx: Ctx2D, now: number, look: InkLook, light: number): void;
  busy(now: number): boolean;
  clear(): void;
}

const TAU = 2 * Math.PI;
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const out = (v: number) => 1 - (1 - clamp(v)) ** 3;
const smooth = (v: number) => clamp(v) ** 2 * (3 - 2 * clamp(v));
type Canvas = ReturnType<MakeCanvas>;

function context(canvas: Canvas): Ctx2D {
  const ctx = canvas.getContext('2d') as Ctx2D | null;
  if (!ctx) throw new Error('Ink effects need a 2D canvas');
  return ctx;
}

// All stamps are centred on (0, 0) with unit radius. The tail points backwards.
function droplet(c: Ctx2D, rim: boolean) {
  c.beginPath();
  if (rim) {
    c.arc(0, 0, 0.86, 3.55, 5.6);
    c.lineWidth = 0.23;
    c.stroke();
    return;
  }
  c.arc(0, 0, 0.98, 0, TAU);
  c.fill();
  c.fillStyle = 'rgba(255,255,255,0.32)';
  c.beginPath();
  c.ellipse(-0.31, -0.55, 0.24, 0.1, -0.5, 0, TAU);
  c.fill();
}

function splat(c: Ctx2D, rim: boolean) {
  c.beginPath();
  c.moveTo(-0.99, 0);
  c.bezierCurveTo(0.34, -0.08, 0.38, -0.4, 0.57, -0.83);
  c.bezierCurveTo(0.66, -1, 0.68, -0.72, 0.75, -0.91);
  c.bezierCurveTo(0.89, -1, 0.96, -0.5, 0.98, -0.2);
  if (rim) {
    c.lineWidth = 0.1;
    c.stroke();
    return;
  }
  c.bezierCurveTo(1, 0.65, 0.8, 1.04, 0.73, 0.84);
  c.bezierCurveTo(0.59, 0.96, 0.56, 0.51, 0.48, 0.43);
  c.quadraticCurveTo(0.29, 0.1, -0.99, 0);
  c.fill();
}

function softBlob(c: Ctx2D) {
  c.fillRect(-1, -1, 2, 2);
  // Mask separately so any CSS ink colour can fade all the way to clear.
  c.globalCompositeOperation = 'destination-in';
  const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, '#000');
  g.addColorStop(0.36, '#000b');
  g.addColorStop(0.7, '#0003');
  g.addColorStop(1, '#0000');
  c.fillStyle = g;
  c.fillRect(-1, -1, 2, 2);
}

function petal(c: Ctx2D) {
  const g = c.createRadialGradient(-0.12, 0.16, 0, 0, 0, 1);
  g.addColorStop(0, '#fff9f1');
  g.addColorStop(0.58, '#ffd4df');
  g.addColorStop(1, '#f696b5');
  c.fillStyle = g;
  c.beginPath();
  c.moveTo(0, -0.69);
  c.bezierCurveTo(0.52, -1.55, 1.15, 0.12, 0, 0.98);
  c.bezierCurveTo(-0.96, 0.27, -0.6, -1.57, 0, -0.69);
  c.fill();
}

function stamp(make: MakeCanvas, paint: (c: Ctx2D, rim: boolean) => void, rim = false) {
  let canvas: Canvas | undefined;
  let colour: string;
  return (ink: string) => {
    if (!canvas || ink !== colour) {
      colour = ink;
      canvas = make(96, 96);
      const c = context(canvas);
      c.setTransform(48, 0, 0, 48, 48, 48);
      c.fillStyle = c.strokeStyle = ink;
      paint(c, rim);
    }
    return canvas;
  };
}

function sprites(make: MakeCanvas) {
  return {
    drop: stamp(make, droplet), gleam: stamp(make, droplet, true),
    spot: stamp(make, splat), edge: stamp(make, splat, true),
    fog: stamp(make, softBlob), flower: stamp(make, petal),
  };
}

interface Frame {
  width: number;
  height: number;
  sprites: ReturnType<typeof sprites>;
  lite: boolean;
}

type Paint = (ctx: Ctx2D, age: number, look: InkLook, light: number, alpha: number) => void;

function bead(c: Ctx2D, f: Frame, look: InkLook, light: number, alpha: number,
  x: number, y: number, angle: number, length: number, r: number, landed = false) {
  const s = f.sprites;
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  // Keep the glint above the bead even as its trajectory turns back down.
  c.scale(length, Math.cos(angle) < 0 ? -r : r);
  c.globalAlpha = alpha;
  c.drawImage(landed ? s.spot(look.ink) : s.drop(look.ink), -1, -1, 2, 2);
  if (light && look.rim) {
    c.globalAlpha = alpha * light * 0.88;
    c.drawImage(landed ? s.edge(look.rim) : s.gleam(look.rim), -1, -1, 2, 2);
  }
  c.restore();
}

// The drop falls and blooms quickly, leaving the brush most of the show (timing.ts).
const FALL = 210;
const BLOOM = 260;
const LINGER = 1600;

function makeDrop(f: Frame, at: Pt, size: number, rng: Rng): Paint {
  const arms = Array.from({ length: f.lite ? 6 : 9 }, (_, i) => ({
    angle: TAU * (i + rng() * 0.65) / (f.lite ? 6 : 9),
    curl: (rng() < 0.5 ? -1 : 1) * (3.9 + 2.4 * rng()),
    reach: 0.65 + rng() * 0.4, girth: 0.8 + 0.5 * rng(),
  }));
  return (c, age, look, light, alpha) => {
    if (age < FALL) {
      const p = age / FALL;
      const r = Math.max(3, size * 0.019);
      const y = at.y - 0.4 * f.height * (1 - p * p);
      bead(c, f, look, light, alpha, at.x, y, Math.PI / 2, r * (1.25 + p), r);
      bead(c, f, look, light, alpha * p, at.x, y - 3.1 * r, Math.PI / 2, r * 0.55, r * 0.38);
      return;
    }
    const t = age - FALL;
    const drift = clamp((t - BLOOM) / LINGER);
    const radius = size * (0.025 + 0.475 * out(t / BLOOM) + 0.07 * drift);
    alpha *= 1 - smooth(drift);
    c.save();
    c.translate(at.x, at.y);
    c.scale(1, 0.28);
    const fog = f.sprites.fog(look.ink);
    c.globalAlpha = alpha * 0.85;
    c.drawImage(fog, -radius, -radius, radius * 2, radius * 2);
    for (let i = 0; i < arms.length; i++) {
      const arm = arms[i];
      c.save();
      c.rotate(arm.angle);
      // Bend the outer part back into a hook. Diffusion softens it as it settles.
      const steps = f.lite ? 12 : 20;
      const twist = arm.curl * (0.42 + 0.58 * out(t / 600) + drift * 0.34);
      let x = 0;
      let y = 0;
      const step = radius * arm.reach * 1.34 / steps;
      for (let j = 0; j < steps; j++) {
        const u = j / steps;
        const a = twist * u ** 4 + 0.2 * Math.sin(10 * u + arm.angle);
        x += Math.cos(a) * step;
        y += Math.sin(a) * step;
        // Larger eddies diffuse around a thinner stream of dark pigment.
        if (j % 3 === 1) {
          const cloud = radius * (0.36 - 0.1 * u + 0.13 * drift);
          c.globalAlpha = alpha * 0.22;
          c.drawImage(fog, x - cloud, y - cloud, 2 * cloud, 2 * cloud);
        }
        const r = radius * arm.girth * (0.26 - 0.2 * u + 0.095 * drift);
        c.globalAlpha = alpha * (0.1 + u * 0.21);
        c.drawImage(fog, x - r, y - r, 2 * r, 2 * r);
      }
      c.restore();
    }
    c.lineWidth = 2.6;
    for (let i = 0; i < 3; i++) {
      const p = (t - i * 95) / 1150;
      if (p < 0 || p >= 1) continue;
      c.beginPath();
      c.arc(0, 0, size * (0.05 + 0.73 * (1 - (1 - p) ** 2)), 0, TAU);
      c.strokeStyle = look.ink;
      c.globalAlpha = alpha * 0.56 * (1 - p) ** 2;
      c.stroke();
      if (light && look.rim) {
        c.strokeStyle = look.rim;
        c.globalAlpha *= light;
        c.beginPath();
        c.arc(0, 0, size * (0.05 + 0.73 * (1 - (1 - p) ** 2)), Math.PI, TAU);
        c.stroke();
      }
    }
    c.restore();
  };
}

function makeSplash(f: Frame, at: Pt, size: number, rng: Rng): Paint {
  const count = f.lite ? 12 : 32;
  const drops = Array.from({ length: count + 3 }, (_, i) => {
    const angle = i < count ? (i + rng()) * TAU / count : (i - count + 0.4 * rng()) * TAU / 3;
    const life = 400 + 300 * rng();
    return {
      life, x: Math.cos(angle), y: Math.sin(angle) * 0.28,
      arc: size * (life / 700) ** 2 * (0.35 + 0.24 * rng()),
      reach: size * (0.3 + 0.47 * rng()),
      r: size * (i >= count ? 0.021 + 0.01 * rng() : 0.004 + rng() ** 2 * 0.01),
    };
  });
  const mist = Array.from({ length: f.lite ? 10 : 28 }, () => {
    const a = TAU * rng();
    return { x: Math.cos(a), y: Math.sin(a) * 0.28, r: 0.002 + rng() * 0.005, reach: 0.34 + 0.31 * rng() };
  });
  return (c, age, look, light, alpha) => {
    for (let i = 0; i < drops.length; i++) {
      const d = drops[i];
      const p = age / d.life;
      if (p >= 1) continue;
      const dist = size * 0.075 + p * d.reach;
      const vx = d.x * d.reach;
      const vy = d.y * d.reach - 4 * d.arc * (1 - 2 * p);
      const stretch = 1 + Math.sqrt(vx * vx + vy * vy) / size * 0.95;
      bead(c, f, look, light, alpha * (1 - smooth((p - 0.72) / 0.28)),
        at.x + d.x * dist, at.y + d.y * dist - d.arc * 4 * p * (1 - p),
        Math.atan2(vy, vx), d.r * stretch, d.r);
    }
    const p = age / 400;
    if (p >= 1) return;
    const image = f.sprites.drop(look.ink);
    c.globalAlpha = alpha * (1 - p * p);
    for (let i = 0; i < mist.length; i++) {
      const m = mist[i];
      const dist = size * (0.06 + m.reach * out(p));
      const r = size * m.r;
      const x = at.x + m.x * dist - r * 2;
      const y = at.y + m.y * dist - r;
      c.drawImage(image, x, y, r * 4, r * 2);
      if (light && look.rim) {
        c.globalAlpha = alpha * (1 - p * p) * light;
        c.drawImage(f.sprites.gleam(look.rim), x, y, r * 4, r * 2);
        c.globalAlpha = alpha * (1 - p * p);
      }
    }
  };
}

function makeFlecks(f: Frame, at: Pt, dir: Pt, strength: number, rng: Rng): Paint {
  const count = (f.lite ? 1 : 3) + Math.round(strength * (f.lite ? 2 : 4));
  const dots = Array.from({ length: count }, () => {
    const angle = Math.atan2(dir.y, dir.x) + (rng() - 0.5) * 1.15;
    const distance = (15 + strength * 78) * (0.32 + rng() * 0.8);
    return {
      angle, dx: Math.cos(angle), dy: Math.sin(angle), distance,
      flight: 105 + rng() * 125, r: 0.75 + rng() ** 2 * (1.4 + strength),
    };
  });
  return (c, age, look, light, alpha) => {
    for (let i = 0; i < dots.length; i++) {
      const d = dots[i];
      const p = age / d.flight;
      const landed = p >= 1;
      // The splat's head is three quarters of a radius ahead in sprite space.
      const travel = d.distance * out(p) - (landed ? 3 * d.r : 0);
      bead(c, f, look, light, alpha, at.x + d.dx * travel, at.y + d.dy * travel,
        d.angle, d.r * (landed ? 4 : 2.6 - 1.6 * p), d.r, landed);
    }
  };
}

function makePetal(f: Frame, at: Pt, dir: Pt, life: number, rng: Rng): Paint {
  const phase = TAU * rng();
  const speed = 60 + rng() * 175;
  const dx = dir.x * speed + (rng() - 0.5) * 175;
  const dy = dir.y * speed - 128 * rng();
  const fall = 58 + rng() * 65;
  const spin = (rng() - 0.5) * 10;
  const flip = 3 + rng() * 5;
  const r = 3.5 + rng() * 3;
  return (c, age, look, light, alpha) => {
    const t = age / 1000;
    const gust = 1 - Math.exp(-3.6 * t);
    const a = phase + t * flip;
    const x = at.x + dx * gust + 16 * (Math.sin(a) - Math.sin(phase));
    const y = at.y + dy * gust + fall * (t - gust / 3.6) + 6 * (Math.cos(a) - Math.cos(phase));
    c.save();
    c.translate(x, y);
    c.rotate(phase + spin * t + 0.55 * Math.sin(a));
    c.scale(r * Math.cos(a), r);
    c.globalAlpha = alpha * (1 - smooth((age / life - 0.71) / 0.29));
    c.drawImage(f.sprites.flower('#fff'), -1, -1, 2, 2);
    c.restore();
  };
}

interface Sample extends Pt {
  distance: number;
  nx: number;
  ny: number;
}

function cubic(a: number, b: number, c: number, d: number, t: number) {
  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
}

// Sample Catmull-Rom by chord length so a long straight and a short turn
// have similar pixel spacing. Motion uses accumulated distance along the curve.
function centreline(path: Pt[], spacing: number) {
  const samples: Sample[] = [];
  let prev = path[0];
  let distance = 0;
  function append(x: number, y: number) {
    distance += Math.hypot(x - prev.x, y - prev.y);
    const point = { x, y, distance, nx: 0, ny: 1 };
    samples.push(point);
    prev = point;
  }
  append(prev.x, prev.y);
  for (let i = 1; i < path.length; i++) {
    const a = path[Math.max(0, i - 2)];
    const b = path[i - 1];
    const c = path[i];
    const d = path[Math.min(i + 1, path.length - 1)];
    const n = Math.max(4, Math.ceil(Math.hypot(c.x - b.x, c.y - b.y) / spacing));
    for (let j = 1; j <= n; j++) {
      append(cubic(a.x, b.x, c.x, d.x, j / n), cubic(a.y, b.y, c.y, d.y, j / n));
    }
  }
  for (let i = 0; i < samples.length; i++) {
    const a = samples[Math.max(0, i - 1)];
    const b = samples[Math.min(samples.length - 1, i + 1)];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len) {
      samples[i].nx = (a.y - b.y) / len;
      samples[i].ny = (b.x - a.x) / len;
    }
  }
  return samples;
}

function position(line: Sample[], progress: number) {
  const distance = line[line.length - 1].distance * smooth(progress);
  let i = 1;
  while (i < line.length && line[i].distance < distance) i++;
  if (i === line.length) return i - 1;
  const start = line[i - 1].distance;
  return i - 1 + (distance - start) / (line[i].distance - start || 1);
}

function tip(line: Sample[], progress: number): Tip {
  const at = position(line, progress);
  const a = line[Math.floor(at)];
  const b = line[Math.ceil(at)];
  const t = at % 1;
  return {
    x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t,
    angle: Math.atan2(-a.nx + (a.nx - b.nx) * t, a.ny + (b.ny - a.ny) * t),
  };
}

interface Ribbon {
  edges: Float32Array;
  alpha: number;
  rim: boolean;
  lag: number;
}

// Each tuft follows the same pressure envelope. As the ink runs out the
// tufts shrink independently, exposing long channels of paper between them.
function brush(line: Sample[], width: number, lite: boolean, rng: Rng) {
  const ribbons: Ribbon[] = [];
  const count = lite ? 24 : 46;
  const length = line[line.length - 1].distance || 1;
  const pressure = line.map(p => {
    const u = p.distance / length;
    return width * (0.48 + 0.055 * Math.sin(8 * u + 0.7) + 0.012 * rng() - 0.19 * smooth((u - 0.68) / 0.32));
  });
  function tuft(offset: number, half: number, alpha: number, end: number, rim = false) {
    const edges = new Float32Array(line.length * 4);
    const split = 0.44 + rng() * 0.28;
    const phase = rng() * TAU;
    const dry = 0.09 + rng() ** 2 * 0.54;
    for (let i = 0; i < line.length; i++) {
      const p = line[i];
      const u = p.distance / length;
      const fade = smooth((u - split) / 0.22);
      const side = rim && p.ny < 0 ? -offset : offset;
      const centre = pressure[i] * (side + 0.012 * Math.sin(u * 24 + phase) + 0.009 * (rng() - 0.5));
      const r = pressure[i] * half * (1 - fade + fade * dry) * (0.78 + rng() * 0.44)
        * smooth((end - u) / 0.06);
      edges[4 * i] = p.x + p.nx * (centre - r);
      edges[4 * i + 1] = p.y + p.ny * (centre - r);
      edges[4 * i + 2] = p.x + p.nx * (centre + r);
      edges[4 * i + 3] = p.y + p.ny * (centre + r);
    }
    const lag = width * (0.21 * offset ** 2 + 0.085 * rng()) * (line.length - 1) / length;
    ribbons.push({ edges, alpha, rim, lag });
  }
  tuft(0, 0.81, 0.88, 0.68);
  for (let i = 0; i < count; i++) {
    const offset = (2 * i + 1) / count - 1;
    tuft(offset, 1.68 / count, 0.76 + 0.24 * rng(), 1.02 - 0.13 * offset ** 2 - 0.16 * rng() ** 2);
  }
  for (let i = 0; i < count / 2; i++) {
    const side = i % 2 ? 1 : -1;
    tuft(side * (0.98 + 0.13 * rng()), 0.003 + 0.012 * rng(), 0.26 + rng() * 0.55, 0.35 + rng() * 0.61);
  }
  tuft(-0.997, 0.013, 0.78, 0.91, true);
  tuft(-0.962, 0.007, 0.48, 0.79, true);
  return ribbons;
}

function fillRibbon(c: Ctx2D, edges: Float32Array, at: number) {
  const last = 4 * Math.floor(at);
  const t = at % 1;
  c.beginPath();
  c.moveTo(edges[0], edges[1]);
  for (let j = 4; j <= last; j += 4) c.lineTo(edges[j], edges[j + 1]);
  if (t) {
    for (let j = last; j <= last + 2; j += 2) {
      c.lineTo(edges[j] + (edges[j + 4] - edges[j]) * t, edges[j + 1] + (edges[j + 5] - edges[j + 1]) * t);
    }
  }
  for (let j = last + 2; j >= 2; j -= 4) c.lineTo(edges[j], edges[j + 1]);
  c.fill();
}

// A pool under the first press, with small beads squeezed past the hairs.
function makePress(f: Frame, start: Sample, r: number, rng: Rng) {
  const pool = Array.from({ length: 100 }, (_, i) => {
    const a = TAU * i / 100;
    const radius = r * (0.95 + 0.045 * Math.sin(a * 5) + 0.06 * rng());
    return { x: 0.92 * radius * Math.cos(a), y: radius * Math.sin(a) };
  });
  const beads = Array.from({ length: f.lite ? 10 : 22 }, () => {
    const a = TAU * rng();
    const d = r * (0.91 + rng() ** 3 * 0.53);
    return { x: d * Math.cos(a), y: d * Math.sin(a), a, r: r * (0.012 + 0.09 * rng() ** 3) };
  });
  return (c: Ctx2D, look: InkLook, light: number) => {
    c.save();
    c.translate(start.x, start.y);
    c.globalAlpha = 0.68;
    c.drawImage(f.sprites.fog(look.ink), -1.3 * r, -1.3 * r, r * 2.6, r * 2.6);
    c.globalAlpha = 1;
    c.fillStyle = look.ink;
    c.beginPath();
    for (let i = 0; i < pool.length; i++) c.lineTo(pool[i].x, pool[i].y);
    c.fill();
    if (look.rim && light) {
      c.globalAlpha = light * 0.73;
      c.strokeStyle = look.rim;
      c.lineWidth = r * 0.027;
      c.beginPath();
      c.ellipse(0, 0, r * 0.89, r * 0.96, 0, 3.66, 5.08);
      c.stroke();
    }
    for (let i = 0; i < beads.length; i++) {
      const b = beads[i];
      bead(c, f, look, light, 0.93, b.x, b.y, b.a, b.r * 1.3, b.r);
    }
    c.restore();
  };
}

/**
 * The part of the stroke's canvas (in its own pixels) where the hairs' tips have moved
 * between two drawings: from the hindmost tip at the first to the foremost at the second,
 * with a margin for the soft edges. Everything behind it stands as it was drawn.
 */
function crossed(ribbons: Ribbon[], samples: number, from: number, fromDrag: number, to: number, toDrag: number,
  place: (x: number, y: number) => [number, number]) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const { edges, lag } of ribbons) {
    const first = Math.max(0, Math.floor(Math.max(0, from - lag * fromDrag)) - 1);
    const last = Math.min(samples - 1, Math.ceil(Math.max(0, to - lag * toDrag)) + 1);
    for (let j = 4 * first; j < 4 * last + 4; j += 2) {
      const [x, y] = place(edges[j], edges[j + 1]);
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  const margin = 3;
  return { x: Math.floor(x0) - margin, y: Math.floor(y0) - margin, width: Math.ceil(x1) - Math.floor(x0) + 2 * margin, height: Math.ceil(y1) - Math.floor(y0) + 2 * margin };
}

// Composite once so even the overlapping wet fibres respect the opacity limit.
function makeSweep(f: Frame, make: MakeCanvas, line: Sample[], width: number,
  ms: number, opts: SweepOptions, rng: Rng): Paint {
  const ribbons = brush(line, width, f.lite, rng);
  const press = makePress(f, line[0], width * 0.55, rng);
  const xs = line.map(p => p.x);
  const ys = line.map(p => p.y);
  const x = Math.floor(Math.min(...xs) - width);
  const y = Math.floor(Math.min(...ys) - width);
  const scale = f.lite ? 0.75 : 1;
  const canvas = make(Math.ceil((Math.max(...xs) + width - x) * scale),
    Math.ceil((Math.max(...ys) + width - y) * scale));
  const c = context(canvas);
  c.setTransform(scale, 0, 0, scale, -x * scale, -y * scale);
  const place = (px: number, py: number): [number, number] => [(px - x) * scale, (py - y) * scale];
  let last = -1;
  let lastDrag = 1;
  let ink: string;
  let rim: string | null;
  let glow: number;
  return (ctx, age, look, light, alpha) => {
    const at = position(line, ms ? age / ms : 1);
    if (last !== at || ink !== look.ink || rim !== look.rim || glow !== light) {
      // Stagger the leading hairs during travel, then let each reach its dry tip.
      const drag = 1 - smooth((at / Math.max(1, line.length - 1) - 0.82) / 0.18);
      // As the brush travels only the hairs' tips move: the stroke behind them stands, so
      // just the strip they crossed is drawn again (the same paths, cut to it). Filling
      // all seventy-odd ribbons whole on every frame kept the graphics process on one
      // frame for up to 69 ms on built-in graphics, as the stroke crossed the screen.
      const strip = last >= 0 && at > last && ink === look.ink && rim === look.rim && glow === light
        ? crossed(ribbons, line.length, last, lastDrag, at, drag, place) : null;
      last = at;
      lastDrag = drag;
      ink = look.ink;
      rim = look.rim;
      glow = light;
      c.save();
      if (strip) {
        // (In the canvas's own pixels, so the strip's edges fall between them.)
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.beginPath();
        c.rect(strip.x, strip.y, strip.width, strip.height);
        c.clip();
        c.clearRect(strip.x, strip.y, strip.width, strip.height);
        c.setTransform(scale, 0, 0, scale, -x * scale, -y * scale);
      } else {
        c.clearRect(x, y, canvas.width / scale, canvas.height / scale);
      }
      press(c, look, light);
      for (let i = 0; i < ribbons.length; i++) {
        const ribbon = ribbons[i];
        if (ribbon.rim && (!light || !rim)) continue;
        c.fillStyle = ribbon.rim && rim ? rim : ink;
        c.globalAlpha = ribbon.alpha * (ribbon.rim ? light : 1);
        fillRibbon(c, ribbon.edges, Math.max(0, at - ribbon.lag * drag));
      }
      c.restore();
    }
    const fading = age - ms - opts.hold;
    ctx.globalAlpha = alpha * opts.opacity * (fading > 0 ? 1 - smooth(fading / opts.fade) : 1);
    ctx.drawImage(canvas, x, y, canvas.width / scale, canvas.height / scale);
  };
}

interface Cue {
  start: number;
  end: number;
  build: () => Paint;
  paint?: Paint;
  petal?: boolean;
  sweep?: { line: Sample[]; ms: number };
  fade?: { start: number; ms: number };
}

/** Schedule deterministic ink effects on a transparent, caller-scaled canvas. */
export function createInkFx({ quality, seed, makeCanvas }: InkFxOptions): InkFx {
  const f: Frame = { width: 0, height: 0, sprites: sprites(makeCanvas), lite: quality === 'lite' };
  const cues: Cue[] = [];
  const rng = seeded(seed);
  const next = () => Math.floor(rng() * 0x100000000);
  let fade: Cue['fade'];

  // Retain the small scheduling recipes for seeking. Release the actual particle
  // data and sweep buffer on expiry, rebuilding from the same seed on rewind.
  function schedule(start: number, duration: number, build: (rng: Rng) => Paint) {
    const key = next();
    const cue: Cue = { start, end: start + duration, build: () => build(seeded(key)) };
    if (fade && start < fade.start + fade.ms) {
      cue.fade = fade;
      cue.end = Math.min(cue.end, fade.start + fade.ms);
    }
    cues.push(cue);
    return cue;
  }

  function petalSlots(time: number) {
    let free = f.lite ? 36 : 140;
    for (const cue of cues) {
      if (cue.petal && cue.start <= time && time < cue.end) free--;
    }
    return free;
  }

  return {
    resize(width, height) {
      f.width = width;
      f.height = height;
    },
    drop(at, t0, size) {
      const origin = { ...at };
      schedule(t0, FALL + BLOOM + LINGER, random => makeDrop(f, origin, size, random));
    },
    splash(at, t0, size) {
      if (size <= 0) return;
      const origin = { ...at };
      schedule(t0, 700, random => makeSplash(f, origin, size, random));
    },
    sweep(path, width, t0, ms, options) {
      if (!path.length || width <= 0) return;
      const line = centreline(path, f.lite ? 18 : 11);
      const opts = { ...options };
      const cue = schedule(t0, ms + opts.hold + opts.fade,
        random => makeSweep(f, makeCanvas, line, width, ms, opts, random));
      cue.sweep = { line, ms };
    },
    sweepTip(now) {
      for (let i = cues.length - 1; i >= 0; i--) {
        const { start, sweep, fade } = cues[i];
        if (fade && now >= fade.start + fade.ms) continue;
        if (sweep && now >= start && now <= start + sweep.ms) {
          return tip(sweep.line, sweep.ms ? (now - start) / sweep.ms : 1);
        }
      }
      return null;
    },
    flecks(at, dir, t0, strength) {
      const origin = { ...at };
      const direction = { ...dir };
      schedule(t0, Infinity, random => makeFlecks(f, origin, direction, clamp(strength), random));
    },
    petals(at, dir, t0, count) {
      const free = petalSlots(t0);
      if (!free) return;
      // If the caller scheduled a later burst first, reserve its places too.
      const future = new Map<number, number>();
      for (const cue of cues) {
        if (cue.petal && cue.start > t0 && cue.start < t0 + 2200 && !future.has(cue.start)) {
          future.set(cue.start, petalSlots(cue.start));
        }
      }
      const origin = { ...at };
      const direction = { ...dir };
      for (let i = 0; i < Math.min(count, free); i++) {
        const life = 1200 + rng() * 1000;
        let fits = true;
        for (const [time, slots] of future) if (!slots && t0 + life > time) fits = false;
        if (!fits) continue;
        for (const [time, slots] of future) if (t0 + life > time) future.set(time, slots - 1);
        schedule(t0, life, random => makePetal(f, origin, direction, life, random)).petal = true;
      }
    },
    fadeAll(t0, ms) {
      fade = { start: t0, ms };
      for (const cue of cues) {
        if (cue.end <= t0) continue;
        cue.fade = fade;
        cue.end = Math.min(cue.end, t0 + ms);
      }
    },
    draw(ctx, now, look, light) {
      ctx.clearRect(0, 0, f.width, f.height);
      ctx.save();
      for (let i = 0; i < cues.length; i++) {
        const cue = cues[i];
        if (now < cue.start || now >= cue.end) {
          cue.paint = undefined;
          continue;
        }
        const fade = cue.fade;
        const alpha = fade && now >= fade.start ? 1 - smooth((now - fade.start) / fade.ms) : 1;
        cue.paint ??= cue.build();
        cue.paint(ctx, now - cue.start, look, clamp(light), alpha);
      }
      ctx.restore();
    },
    busy(now) {
      return cues.some(cue => now >= cue.start && now < cue.end);
    },
    clear() {
      cues.length = 0;
      fade = undefined;
    },
  };
}
