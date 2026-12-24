// Makes the site's files in public/recorded/ from the films record.mjs saved, so sizes and
// loop lengths can be tried without recording again.
//   - a loop's last half second melts into the half second before it began, so its end runs
//     into its start
//   - a move's last half second (at rest) melts into that of the move the stop's loop was
//     recorded after, so whichever way you arrive, the clip ends right before the loop's start
//   - each loop's first frame is also saved as a still (stop-1.webp and so on)
// Then it prints every file's size and what a full visit forward comes to.
//
//   node scripts/record/encode.mjs [--looks day,night,split] [--only m-1-2,stop-2]
//     [--size 1920x960] [--small 1280x640] [--crf 27] [--crf-move 27] [--crf-loop 27]
//     [--loop <seconds>] [--flight 0.7] [--preset slow] [--out public/recorded]
//     [--no-grade] [--denoise-move <atadenoise settings>|off] [--denoise-loop <...>|off] [--hero] [--resume]
//     [--mezz <folder>] [--codec vp9]
//   --mezz: the films of a trial recording (record.mjs --mezz). --codec vp9: .webm files in VP9
//     (its --crf runs 0 to 63, and about 10 higher than x264's for the same picture).
//   The colour: every film and still of the grove gets the one correction in grade.mjs. The
//   opening is left as recorded, and so is every way back to it (those clips show the opening
//   from their first frame): their files are not made again unless --hero is given. A flight
//   from the opening takes the correction on gradually as the cut opens onto the grove and
//   the camera flies in, so at both ends a clip has exactly the colour of what it joins.
//   --denoise-...: the full-quality scene's film grain changes on every frame, and at these
//     sizes it can only be kept by giving up the petals and the bark; it is averaged out over
//     time (still things keep their detail, moving things are left alone) before the film is
//     packed: over a quarter of a second in a resting scene. Not in a flight: there it takes
//     small moving things with it (it wiped out the petals of the sword cut when tried).
//   As used for the site (the lighter scene, record.mjs --tier lite --scale 1.5 --grain
//   0.008,0.002 --loop 6): every look with `--no-grade --denoise-loop off --crf-loop 18
//   --crf-move 22 --hero --small 1280x640`, and `--flight 0.6` by day, `--flight 0.8` by
//   night (the dark ground goes flat sooner). That scene's colour is the live one already
//   and its grain is fine, so nothing is corrected or averaged out. Chosen on full-size
//   crops against the recordings: a resting scene at 18 cannot be told from one at 16, and
//   flights packed harder than this lose the blossom's texture in mid-air.
//   --flight: the share of the usual bits the fast middle of a flight gets (the camera is
//     moving, so the eye cannot rest on anything); its first sixth of a second and everything
//     from just before the camera arrives keep the full quality.
import { existsSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import sharp from 'sharp';
import { ROOT } from '../perf/lib.mjs';
import { writeCube } from './grade.mjs';
import { COLOR, FPS, REST, STOPS, arg, countFrames, flag, infoOf, mezzOf, planOf, readJson, run } from './plan.mjs';

const LOOKS = arg('looks', 'day,night,split').split(',');
const ONLY = arg('only', '').split(',').filter(Boolean);
const OUT = arg('out', join(ROOT, 'public', 'recorded'));
const CRF = { move: arg('crf-move', arg('crf', '27')), loop: arg('crf-loop', arg('crf', '27')) };
const PRESET = arg('preset', 'slow');
const VP9 = arg('codec', 'h264') === 'vp9';
const EXT = VP9 ? 'webm' : 'mp4';
const LOOP = arg('loop', null);
const HERO = flag('hero');
const ata = (a, b, s) => `0a=${a}:0b=${b}:1a=${a}:1b=${b}:2a=${a}:2b=${b}:s=${s}`;
const DENOISE = { move: arg('denoise-move', 'off'), loop: arg('denoise-loop', ata(0.15, 0.4, 15)) };
// (ffmpeg reads the table's path inside a filter, where a drive's colon would end it: a path from here.)
const CUBE = flag('no-grade') ? null : relative(process.cwd(), writeCube(join(tmpdir(), `portfolio-grade-${process.pid}.cube`))).replaceAll('\\', '/');
/** The opening's own films: the opening at rest, and every way back to it. */
const ofOpening = (name) => name === 'hero' || /^m-\d-0/.test(name);
/**
 * How much of the colour correction a clip gets: none at the opening ('none'), all of it in
 * the grove ('all'), and over a flight in from the opening an even change from none to all
 * that begins as the cut opens and is over before the camera arrives (in seconds).
 */
function gradeOf(c, info) {
  if (!CUBE || ofOpening(c.name)) return { kind: 'none' };
  if (!/^m-0-/.test(c.name)) return { kind: 'all' };
  const from = Math.round(info.landS * FPS * 0.25) / FPS; const to = Math.round(info.landS * FPS * 0.85) / FPS;
  return { kind: 'in', from, over: to - from };
}
const FLIGHT = arg('flight', null);
/** x264's own "zones": fewer bits for the frames in the middle of the flight. */
const X264 = arg('x264', null); // more of x264's own settings, as a:b=c
const zones = (c, info) => {
  const from = 10; const to = Math.round((info.flightS ?? 0) * FPS) - 12;
  const zone = c.kind === 'move' && FLIGHT && to > from + 10 ? `zones=${from},${to},b=${FLIGHT}` : null;
  const all = [zone, X264].filter(Boolean).join(':');
  return all ? ['-x264-params', all] : [];
};
const sets = [{ dir: OUT, size: arg('size', '1920x960') }];
if (arg('small', null)) sets.push({ dir: join(OUT, 'small'), size: arg('small') });

const clips = planOf(LOOKS, 0).flatMap((t) => [t, ...(t.loop ? [{ ...t.loop, after: { look: t.look, name: t.name } }] : [])]).filter((c) => (!ONLY.length || ONLY.includes(c.name)) && (HERO || ONLY.includes(c.name) || !ofOpening(c.name)));
for (const name of ONLY) if (!clips.some((c) => c.name === name)) throw new Error(`No clip is called ${name} in ${LOOKS.join(', ')}.`);

/** The clip's film as it should play: its last REST frames melting into the last REST of `into`. */
function filter(frames, intoFrames, strength, size, grade, denoise) {
  const [w, h] = size.split('x');
  const clean = denoise === 'off' ? '' : `atadenoise=${denoise},`;
  const rgb = `scale=${w}:${h}:flags=lanczos:in_range=tv:in_color_matrix=bt709:out_range=pc,format=gbrp16le`;
  const back = 'scale=in_range=pc:out_range=tv:out_color_matrix=bt709:sws_dither=ed,format=yuv420p';
  const graded = `lut3d=file=${CUBE}:interp=tetrahedral`;
  // (A change over time is ffmpeg's cross-fade between the film as it is and the film corrected:
  // the second film is cut to begin where the fade does, which is how xfade lines the two up.)
  const late = `trim=start=${grade.from},setpts=PTS-STARTPTS`;
  const fade = `xfade=transition=fade:offset=${grade.from}:duration=${grade.over}`;
  const scale = clean + (grade.kind === 'none' ? `scale=${w}:${h}:flags=lanczos,format=yuv420p`
    : grade.kind === 'all' ? `${rgb},${graded},${back}`
      : `${rgb},split[plain][togo];[togo]${graded},${late}[done];[plain][done]${fade},${back}`);
  const cut = (range) => `trim=${range},setpts=N/${FPS}/TB`;
  if (!intoFrames) return `[0:v]${cut(`end_frame=${frames}`)},${scale}[out]`;
  return [
    `[0:v]split[a][b]`,
    `[a]${cut(`end_frame=${frames - REST}`)}[head]`,
    `[b]${cut(`start_frame=${frames - REST}:end_frame=${frames}`)}[tail]`,
    `[1:v]${cut(`start_frame=${intoFrames - REST}:end_frame=${intoFrames}`)}[into]`,
    // (At exactly 1 it is the other film's own frame.)
    `[tail][into]blend=all_expr='A+(B-A)*(N+1)/${strength}':shortest=1[melt]`,
    `[head][melt]concat=n=2:v=1,${scale}[out]`,
  ].join(';');
}

const missing = []; const failed = [];
for (const c of clips) {
  const info = readJson(infoOf(c));
  const into = c.kind === 'loop' ? c.after : c.onto;
  const intoInfo = into ? readJson(infoOf(into)) : null;
  if (!info || !existsSync(mezzOf(c)) || (into && !(intoInfo && existsSync(mezzOf(into))))) { missing.push(`${c.look}/${c.name}`); continue; }
  const frames = c.kind === 'loop' && LOOP ? Math.round(Number(LOOP) * FPS) : info.frames;
  if (frames > info.frames) throw new Error(`${c.look}/${c.name} was recorded for ${info.frames / FPS} s only.`);
  for (const { dir, size } of sets) {
    const file = join(dir, c.look, `${c.name}.${EXT}`);
    const part = join(dir, c.look, `${c.name}.part.${EXT}`);
    mkdirSync(join(dir, c.look), { recursive: true });
    // (--resume: a run that was stopped carries on with the clips it had not made.)
    if (flag('resume') && existsSync(file) && (c.kind !== 'loop' || existsSync(join(dir, c.look, `${c.name}.webp`)))) continue;
    try {
      await run(['-i', mezzOf(c), ...(into ? ['-i', mezzOf(into)] : []),
        '-filter_complex', filter(frames, intoInfo?.frames, c.kind === 'loop' ? REST + 1 : REST, size, gradeOf(c, info), DENOISE[c.kind]), '-map', '[out]', '-r', String(FPS),
        // (One group of pictures a clip: a key frame part-way through shows as a small pulse in a still scene.)
        ...(VP9
          ? ['-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', CRF[c.kind], '-deadline', 'good', '-cpu-used', '2', '-row-mt', '1', '-tile-columns', '2', '-g', String(frames), '-keyint_min', String(frames), '-auto-alt-ref', '1', '-lag-in-frames', '25', ...COLOR]
          : ['-c:v', 'libx264', '-preset', PRESET, '-profile:v', 'high', '-crf', CRF[c.kind], '-g', String(frames), '-keyint_min', String(frames), '-sc_threshold', '0', '-bf', '2', ...zones(c, info), ...COLOR, '-movflags', '+faststart']),
        '-an', part]);
      const got = await countFrames(part);
      if (got !== frames) throw new Error(`${got} frames, not ${frames}`);
      renameSync(part, file);
      if (c.kind === 'loop') {
        const png = join(dir, c.look, `${c.name}.part.png`);
        await run(['-i', mezzOf(c), '-frames:v', '1', '-vf', `scale=${size.replace('x', ':')}:flags=lanczos:in_range=tv:out_range=pc:in_color_matrix=bt709,${gradeOf(c, info).kind === 'all' ? `format=gbrp16le,lut3d=file=${CUBE}:interp=tetrahedral,` : ''}format=rgb24`, png]);
        await sharp(png).webp({ quality: /^stop-[2-5]$/.test(c.name) ? 88 : 86 }).toFile(join(dir, c.look, `${c.name}.webp`));
        rmSync(png);
      }
      console.log(`${file}  ${frames} frames  ${(statSync(file).size / 1024).toFixed(0)} KB`);
    } catch (error) {
      rmSync(part, { force: true });
      failed.push(`${c.look}/${c.name}`);
      console.error(`FAILED ${file}: ${error.message}`);
    }
  }
}

// ---- sizes -----------------------------------------------------------------------------

const mb = (n) => `${(n / 1048576).toFixed(2)} MB`;
for (const { dir, size } of sets) {
  console.log(`\n${size}, in ${dir}`);
  const sizeOf = (look, name) => { const f = join(dir, look, `${name}.${EXT}`); return existsSync(f) ? statSync(f).size : null; };
  for (const look of LOOKS) {
    let total = 0;
    for (const c of planOf([look], 0).flatMap((t) => [t, ...(t.loop ? [t.loop] : [])])) {
      const bytes = sizeOf(look, c.name);
      if (bytes === null) continue;
      total += bytes;
      console.log(`  ${`${look}/${c.name}`.padEnd(20)} ${mb(bytes).padStart(9)}`);
    }
    console.log(`  ${`${look}, all`.padEnd(20)} ${mb(total).padStart(9)}`);
    if (look === 'split') continue;
    const visit = ['hero', ...Array.from({ length: STOPS }, (_, i) => [`m-${i}-${i + 1}`, `stop-${i + 1}`]).flat(), `m-${STOPS}-0`];
    const without = visit.filter((name) => sizeOf(look, name) === null);
    console.log(`  a full forward visit, ${look}: ${mb(visit.reduce((n, name) => n + (sizeOf(look, name) ?? 0), 0))}${without.length ? ` (still without ${without.join(', ')})` : ''}`);
  }
}
if (missing.length) console.log(`\nnot recorded yet: ${missing.join(', ')}`);
if (failed.length) console.log(`\nFAILED: ${failed.join(', ')}`);
process.exit(failed.length || (ONLY.length && missing.length) ? 1 : 0);
