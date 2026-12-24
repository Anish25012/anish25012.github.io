// Checks a film of the screen against the clip that was playing: every refresh of the
// screen is matched to a frame of the clip, which shows what a frame counter in the page
// cannot: a frame of the clip that never reached the screen, one that stayed too long, or
// the clip running fast to catch up.
//   node scripts/perf/filmcheck.mjs --film film.mp4 --clip clip.mp4 [--film-crop x:y:w:h]
//        [--clip-crop x:y:w:h] [--refresh 144] [--first 20] [--last 119] [--json out.json] [--verbose]
import { execFileSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import ffmpeg from '../ffmpeg.mjs';

const pixels = 96 * 54;

/** Small grey frames of (a part of) a video; `from` and `seconds` take a stretch of it. */
export function decode(path, crop, { from, seconds } = {}) {
  const filters = [];
  if (crop) {
    if (!/^\d+:\d+:\d+:\d+$/.test(crop)) throw new Error('Expected crop x:y:w:h');
    const [x, y, w, h] = crop.split(':');
    filters.push(`crop=${w}:${h}:${x}:${y}`);
  }
  filters.push('scale=96:54:flags=area', 'format=gray');
  const data = execFileSync(ffmpeg, [
    '-v', 'error', ...(from ? ['-ss', String(from)] : []), ...(seconds ? ['-t', String(seconds)] : []),
    '-i', path, '-an', '-vf', filters.join(','),
    '-fps_mode', 'passthrough', '-f', 'rawvideo', '-',
  ], { maxBuffer: 1024 ** 3 });
  if (!data.length || data.length % pixels) throw new Error('Invalid decoded video');
  return Array.from({ length: data.length / pixels }, (_, i) =>
    data.subarray(i * pixels, (i + 1) * pixels));
}

export function difference(a, b) {
  let sum = 0;
  for (let i = 0; i < pixels; i++) sum += Math.abs(a[i] - b[i]);
  return sum / pixels;
}

function matchFrames(frames, source) {
  let previous;
  return frames.map(frame => {
    // Black padding can otherwise lock the search onto a dark frame late in the clip.
    const padding = previous === undefined && frame.every(value => value === 0);
    const low = previous === undefined ? 0 : Math.max(0, previous - 2);
    const high = previous === undefined ? source.length : Math.min(source.length, previous + 41);
    let score = Infinity;
    let index = low;
    for (let i = low; i < high; i++) {
      const distance = difference(frame, source[i]);
      if (distance < score) {
        score = distance;
        index = i;
      }
    }
    if (!padding || score === 0) previous = index;
    return { index, score, padding: previous === undefined };
  });
}

/**
 * `first` and `last` bound the clip frames that are judged (say, from where the picture
 * starts to move to where the move is over): before `first` a film of a page at rest
 * matches the clip's opening frames by chance.
 * Returns what was seen: `skipped` (frames of the clip that never showed), `holds` (frames
 * that stayed `holdLimit` refreshes or more), `late` (frames that stayed one refresh longer
 * than the clip's rate needs), the speed overall and the fastest quarter second.
 */
export async function checkFilm({
  film, clip, filmCrop, clipCrop, refresh = 144, clipFps = 60, holdLimit = 5, minMotion = 1.2,
  first = 0, last = Infinity, from, seconds,
}) {
  if (!(refresh > 0 && clipFps > 0)) throw new Error('Expected positive frame rates');
  const frames = decode(film, filmCrop, { from, seconds });
  const source = decode(clip, clipCrop);
  const end0 = source.length - 1;
  last = Math.min(last, end0);
  const motion = source.map((frame, i) => i < end0 ? difference(frame, source[i + 1]) : 0);
  if (end0) motion[end0] = motion[end0 - 1];
  const moves = i => motion[i - 1] >= minMotion || motion[i] >= minMotion;
  const matches = matchFrames(frames, source);
  const begin = Math.max(first, 2);
  const start = matches.findIndex(({ index, padding }, at) => {
    if (padding || index < begin || at + 5 >= matches.length) return false;
    for (let i = at + 1; i <= at + 5; i++) {
      if (matches[i].index < matches[i - 1].index) return false;
    }
    return true;
  });
  if (start < 0) throw new Error('No playback span found');
  let end = start;
  while (end < frames.length - 1 && matches[end].index < last) end++;

  const runs = [];
  let total = 0;
  let maxSpeed = 0;
  const window = Math.round(refresh / 4);
  const ratio = (delta, elapsed) => elapsed ? delta * refresh / (clipFps * elapsed) : 0;
  for (let at = start; at <= end; at++) {
    const match = matches[at];
    total += match.score;
    const prior = runs.at(-1);
    if (at < end && prior?.index === match.index + 1 && matches[at + 1].index >= prior.index) {
      match.index = prior.index;
    }
    const { index } = match;
    if (prior?.index === index) prior.refreshes++;
    else runs.push({ index, refreshes: 1, at });
    if (at >= start + window && moves(index)) {
      const before = matches[at - window].index;
      if (moves(before)) maxSpeed = Math.max(maxSpeed, ratio(index - before, window));
    }
  }

  const seen = new Set(runs.map(run => run.index));
  const firstIndex = runs[0].index;
  const lastIndex = runs.at(-1).index;
  const skipped = [];
  for (let i = firstIndex + 1; i < lastIndex; i++) {
    if (!seen.has(i) && moves(i)) skipped.push(i);
  }
  const holds = [];
  let late = 0;
  let worstHoldMs = 0;
  // The clip's rate needs this many refreshes a frame at most (3 for 60 fps on a 144 Hz screen).
  const usual = Math.ceil(refresh / clipFps);
  // (The first run began before the judged span, and the last may not be over.)
  for (const { index, refreshes, at } of runs.slice(1, -1)) {
    if (!moves(index)) continue;
    const ms = refreshes * 1000 / refresh;
    worstHoldMs = Math.max(worstHoldMs, ms);
    if (refreshes >= holdLimit) holds.push({ index, refreshes, ms, at });
    else if (refreshes > usual) late++;
  }
  return {
    filmFrames: frames.length, clipFrames: source.length, start, end, shown: seen.size,
    firstIndex, lastIndex, skipped, holds, late, worstHoldMs,
    speed: ratio(lastIndex - firstIndex, end - start),
    maxSpeed, meanScore: total / (end - start + 1),
    runs: runs.map(run => `${run.index}x${run.refreshes}`).join(' '),
    clean: !skipped.length && !holds.length && maxSpeed <= 1.25,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const string = { type: 'string' };
  const { values } = parseArgs({ options: {
    film: string, clip: string, 'film-crop': string, 'clip-crop': string,
    refresh: string, first: string, last: string, json: string, verbose: { type: 'boolean' },
  } });
  const result = await checkFilm({
    film: values.film, clip: values.clip, filmCrop: values['film-crop'],
    clipCrop: values['clip-crop'], refresh: Number(values.refresh ?? 144),
    first: Number(values.first ?? 0), last: values.last ? Number(values.last) : Infinity,
  });
  if (values.json) await writeFile(values.json, JSON.stringify(result, null, 2) + '\n');
  const { skipped, holds, runs, ...summary } = result;
  console.log(JSON.stringify(values.verbose ? result : {
    ...summary, skipped: skipped.length, holds: holds.length,
  }));
}
