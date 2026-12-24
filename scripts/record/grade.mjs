// The colour of the recordings. The films are recorded from the full-quality scene with every
// tree drawn in full, and its blossom comes out paler and flatter than the grove the live site
// draws: this is the one correction for that, worked out once and applied to every film and
// every still alike as they are encoded (so a flight, the scene it lands on and that scene's
// still keep exactly the same colour where they join). Nothing is done to colour in the page.
//
// It works in Oklab (lightness, and colour as a strength and a hue):
//   - lightness follows a gentle curve: mid tones a little deeper, black and white left where
//     they are, so shadows gain depth and the sky, lanterns and water are not pushed brighter;
//   - colour is strengthened most where it is weak (pale blossom) and hardly at all where it is
//     already strong (lantern light, gold), and more for blossom's pinks and lilacs than for the
//     rest; pale blossom is also made a little deeper, so that it reads as petals and not as haze.
import { writeFileSync } from 'node:fs';

export const GRADE = {
  // Lightness in, lightness out (0 to 1), joined by a smooth curve.
  curve: [[0, 0], [0.2, 0.19], [0.45, 0.415], [0.7, 0.655], [0.88, 0.868], [1, 1]],
  pink: 0.6, // how much stronger blossom's colour gets at its palest
  deep: 0.035, // and how much deeper (lightness, 0 to 1) pale blossom gets
  rest: 0.12, // and every other colour
  strong: 0.16, // colour this strong (Oklab chroma) is left as it is
};

const toLinear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toSrgb = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
function oklab(r, g, b) {
  const R = toLinear(r), G = toLinear(g), B = toLinear(b);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function linearOf(L, a, b) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
}
/** A smooth curve through the points that never turns back (Fritsch and Carlson). */
function curveOf(points) {
  const n = points.length; const d = []; const m = new Array(n);
  for (let i = 0; i < n - 1; i++) d.push((points[i + 1][1] - points[i][1]) / (points[i + 1][0] - points[i][0]));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]);
  return (x) => {
    if (x <= points[0][0]) return points[0][1]; if (x >= points[n - 1][0]) return points[n - 1][1];
    let i = 0; while (x > points[i + 1][0]) i++;
    const h = points[i + 1][0] - points[i][0]; const t = (x - points[i][0]) / h;
    return (2 * t ** 3 - 3 * t * t + 1) * points[i][1] + (t ** 3 - 2 * t * t + t) * h * m[i] + (-2 * t ** 3 + 3 * t * t) * points[i + 1][1] + (t ** 3 - t * t) * h * m[i + 1];
  };
}
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** A grader for one set of numbers: red, green and blue in (0 to 1) to the same, corrected. */
export function grader(p = GRADE) {
  const curve = curveOf(p.curve);
  return (r, g, b) => {
    const [L, a, bb] = oklab(r, g, b);
    const C = Math.hypot(a, bb);
    let L2 = curve(L);
    if (C < 1e-6) { const v = toSrgb(Math.min(1, Math.max(0, L2 ** 3))); return [v, v, v]; }
    const hue = (Math.atan2(bb, a) * 180) / Math.PI; // -180 to 180: blossom's pinks sit around 0, its lilacs around -40
    // Blossom's hues, in full from -55 to 20 degrees and fading out over the 30 either side.
    const pink = smooth(-85, -55, hue) * (1 - smooth(20, 50, hue));
    const pale = (1 - smooth(0.02, p.strong, C)) * smooth(0, 0.012, C);
    const boost = (p.rest + (p.pink - p.rest) * pink) * pale;
    // (Not the brightest: light through the petals and the sky behind them stay as they are.)
    L2 -= (p.deep ?? 0) * pink * pale * (1 - smooth(0.82, 0.95, L)) * smooth(0.15, 0.4, L);
    // (A colour keeps its strength relative to its lightness as the lightness changes.)
    let C2 = C * (1 + boost) * (L > 1e-6 ? Math.min(1.15, L2 / L) : 1);
    // Back to red, green and blue; a colour the screen cannot show gives up strength, not hue or lightness.
    let out = linearOf(L2, (a / C) * C2, (bb / C) * C2);
    if (out.some((v) => v < 0 || v > 1)) {
      let lo = 0, hi = C2;
      for (let i = 0; i < 18; i++) { const mid = (lo + hi) / 2; const t = linearOf(L2, (a / C) * mid, (bb / C) * mid); if (t.some((v) => v < -1e-5 || v > 1 + 1e-5)) hi = mid; else lo = mid; }
      out = linearOf(L2, (a / C) * lo, (bb / C) * lo);
    }
    return out.map((v) => toSrgb(Math.min(1, Math.max(0, v))));
  };
}

/** The correction as a table ffmpeg reads (lut3d): `size` steps a channel. */
export function writeCube(file, p = GRADE, size = 49) {
  const g = grader(p); const lines = ['TITLE "portfolio recordings"', `LUT_3D_SIZE ${size}`];
  for (let b = 0; b < size; b++) for (let gg = 0; gg < size; gg++) for (let r = 0; r < size; r++) lines.push(g(r / (size - 1), gg / (size - 1), b / (size - 1)).map((v) => v.toFixed(6)).join(' '));
  writeFileSync(file, `${lines.join('\n')}\n`);
  return file;
}
