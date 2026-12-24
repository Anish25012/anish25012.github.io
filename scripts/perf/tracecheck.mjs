// Reads Chrome's own log (a trace) of a move in recorded mode and says, refresh by
// refresh, which frame of the clip Chrome handed to the screen. That is one step nearer
// the glass than anything the page can count, and unlike a film of the screen it does
// not load the graphics card it is measuring (see film.mjs for why the film cannot judge).
//
// What the log holds (Windows, Chrome 14x):
//   the page's video thread    VideoFrameSubmitter::SubmitFrame, with the frame's time in the clip
//   the display compositor     Graphics.Pipeline STEP_RECEIVE_COMPOSITOR_FRAME (a frame arrives,
//                              from the page or from a video), STEP_SURFACE_AGGREGATION (the
//                              picture for the screen is put together from the latest of each)
//   the graphics process       DXGISwapChainImageBacking::Present (that picture goes to the screen)
//   the screen's own beat      ExternalBeginFrameSource::OnBeginFrame (one per refresh)

/** Video frame sinks are numbered from here up (the page's own are small numbers). */
const VIDEO_SINK = 2 ** 31;

const step = (e) => e.args?.chrome_graphics_pipeline?.step ?? '';

/**
 * @param events the trace's events
 * @param options { fps, first, last, refresh, holdLimit }: the clip's rate; the clip frames
 *   that are judged; the screen's rate; a frame is held when it stays this many refreshes.
 * @returns what reached the screen: per judged clip frame how many refreshes it stayed
 *   (`runs`), the frames that never showed (`skipped`), the frames that stayed too long
 *   (`holds`), frames one refresh late (`late`), the speed, the longest time the screen got
 *   no new picture while the clip was moving (`longestGapMs`), and how long after the
 *   click the clip's first frame reached the screen (`startMs`).
 */
export function readMove(events, { fps = 60, first = 0, last = Infinity, refresh = 144, holdLimit = 5 } = {}) {
  const threads = new Map();
  for (const e of events) if (e.ph === 'M' && e.name === 'thread_name') threads.set(`${e.pid}:${e.tid}`, e.args.name);
  const thread = (e) => threads.get(`${e.pid}:${e.tid}`) ?? '';
  const sorted = events.filter((e) => e.ts && (e.ph === 'X' || e.ph === 'I' || e.ph === 'i')).sort((a, b) => a.ts - b.ts);
  const click = sorted.find((e) => e.name === 'EventDispatch' && ['click', 'keydown'].includes(e.args?.data?.type));
  if (!click) throw new Error('No click or key press in the trace');
  const t0 = click.ts;

  // Frames of videos, as the page's video thread sent them: [when, time in the clip (ms)].
  const sent = [];
  for (const e of sorted) {
    if (e.name !== 'VideoFrameSubmitter::SubmitFrame') continue;
    const found = /timestamp:(\d+)/.exec(e.args?.frame ?? '');
    if (found) sent.push({ ts: e.ts, media: Number(found[1]) / 1000 });
  }
  // The same frames arriving at the display compositor, per video.
  const arrived = new Map();
  let s = 0;
  for (const e of sorted) {
    if (e.name !== 'Graphics.Pipeline' || step(e) !== 'STEP_RECEIVE_COMPOSITOR_FRAME') continue;
    const sink = e.args.chrome_graphics_pipeline.frame_sink_id?.frame_sink_id ?? 0;
    if (sink < VIDEO_SINK) continue;
    // (It was sent a moment before: the latest frame sent before it arrived.)
    while (s + 1 < sent.length && sent[s + 1].ts <= e.ts) s++;
    if (!sent.length || sent[s].ts > e.ts || e.ts - sent[s].ts > 4000) continue;
    if (!arrived.has(sink)) arrived.set(sink, []);
    arrived.get(sink).push({ ts: e.ts, media: sent[s].media });
  }
  // The clip is the video that starts from (near) its beginning soonest after the click:
  // its first frames may never arrive, which is one of the faults this looks for.
  let clip = null;
  for (const list of arrived.values()) {
    const from = list.findIndex((f, i) => f.ts >= t0 && f.media < 1000 && (i === 0 || list[i - 1].media > f.media || list[i - 1].ts < t0));
    if (from < 0) continue;
    // (A loop that was already running carries on from where it was: not a start.)
    if (from > 0 && list[from - 1].ts < t0 && list[from].media > list[from - 1].media && list[from].media - list[from - 1].media < 400) continue;
    const frames = [];
    for (let i = from; i < list.length; i++) {
      if (frames.length && list[i].media < frames.at(-1).media) break; // a loop coming round, or the clip rewound
      frames.push(list[i]);
    }
    // (A loop waiting under the clip also shows a first frame at the click, and then holds
    // it: the clip is the one that keeps going.)
    const busy = (list) => list.filter((f) => f.ts < t0 + 1.5e6).length;
    if (frames.length > 5 && (!clip || busy(frames) > busy(clip))) clip = frames;
  }
  if (!clip) throw new Error('No clip started after the click');
  // When the clip's own clock started: the first frame the video thread sent from its beginning.
  const began = sent.find((f) => f.ts >= t0 && f.media < 1000 / fps * 1.5);

  // Each picture put together for the screen, and the moment it was handed over.
  const built = sorted.filter((e) => e.name === 'Graphics.Pipeline' && step(e) === 'STEP_SURFACE_AGGREGATION');
  const handed = sorted.filter((e) => e.name === 'DXGISwapChainImageBacking::Present' || e.name === 'SkiaOutputSurfaceImplOnGpu::SwapBuffers');
  const presents = handed.some((e) => e.name === 'DXGISwapChainImageBacking::Present') ? handed.filter((e) => e.name === 'DXGISwapChainImageBacking::Present') : handed;
  // In step: the n-th picture built is the n-th handed over. Start where that is unmistakable
  // (a picture handed over before the next one is built).
  let b = 0; let p = 0;
  while (b + 1 < built.length && p < presents.length) {
    while (p < presents.length && presents[p].ts < built[b].ts) p++;
    if (p < presents.length && presents[p].ts < built[b + 1].ts) break;
    b++;
  }
  // The screen's beat: its length and phase, from the refreshes the log saw (some arrive a
  // little late, so the phase is taken from the early ones).
  const beats = sorted.filter((e) => e.name === 'ExternalBeginFrameSource::OnBeginFrame' && /Viz/.test(thread(e))).map((e) => e.ts);
  let beat = 1e6 / refresh; let origin = t0;
  if (beats.length > 20) {
    const count = Math.round((beats.at(-1) - beats[0]) / beat);
    beat = (beats.at(-1) - beats[0]) / count;
    const off = beats.map((ts) => { const d = ts - beats[0]; return d - Math.round(d / beat) * beat; }).sort((x, y) => x - y);
    origin = beats[0] + off[Math.floor(off.length / 10)];
  }
  /** The refresh on which a picture shows: the first one after it was handed over. */
  const refreshOf = (e) => Math.floor((e.ts + (e.dur ?? 0) - origin) / beat) + 1;

  const shown = []; // { frame, at (refresh), ts }
  let c = -1;
  for (; b < built.length && p < presents.length; b++, p++) {
    while (c + 1 < clip.length && clip[c + 1].ts <= built[b].ts) c++;
    if (c < 0) continue;
    if (built[b].ts > clip.at(-1).ts + 60000) break;
    const frame = Math.round(clip[c].media * fps / 1000);
    if (!shown.length || shown.at(-1).frame !== frame) shown.push({ frame, at: refreshOf(presents[p]), ts: presents[p].ts });
  }
  if (!shown.length) throw new Error('The clip never reached the screen');
  last = Math.min(last, shown.at(-1).frame - 1);
  const seen = new Set(shown.map((f) => f.frame));
  const skipped = [];
  for (let i = Math.max(first, shown[0].frame + 1); i <= last; i++) if (!seen.has(i)) skipped.push(i);
  const usual = Math.ceil(refresh / fps);
  const holds = []; let late = 0; let worst = 0; const runs = [];
  for (let i = 0; i + 1 < shown.length; i++) {
    const stayed = shown[i + 1].at - shown[i].at;
    if (shown[i].frame < first || shown[i].frame > last) continue;
    runs.push(`${shown[i].frame}x${stayed}`);
    worst = Math.max(worst, stayed);
    if (stayed >= holdLimit) holds.push({ frame: shown[i].frame, refreshes: stayed, ms: +(stayed * 1000 / refresh).toFixed(1) });
    else if (stayed > usual) late++;
  }
  const judged = shown.filter((f) => f.frame >= first && f.frame <= last);
  const span = judged.length > 1 ? (judged.at(-1).ts - judged[0].ts) / 1e6 : 0;
  const speed = span ? (judged.at(-1).frame - judged[0].frame) / fps / span : 0;
  // The fastest quarter second (a clip hurrying to catch up shows here).
  let maxSpeed = 0;
  for (let i = 0; i < judged.length; i++) {
    let j = i; while (j + 1 < judged.length && judged[j + 1].ts - judged[i].ts <= 250000) j++;
    const took = (judged[j].ts - judged[i].ts) / 1e6;
    if (took >= 0.2) maxSpeed = Math.max(maxSpeed, (judged[j].frame - judged[i].frame) / fps / took);
  }
  // While the clip moved: the longest the screen went without a new picture.
  let longestGap = 0;
  if (judged.length > 1) {
    const inSpan = presents.filter((e) => e.ts >= judged[0].ts && e.ts <= judged.at(-1).ts);
    for (let i = 1; i < inSpan.length; i++) longestGap = Math.max(longestGap, inSpan[i].ts - inSpan[i - 1].ts);
  }
  // The long pieces of work on the page's main thread and in the graphics process meanwhile.
  const end = judged.length ? judged.at(-1).ts : t0;
  const work = sorted.filter((e) => e.ph === 'X' && e.dur >= 12000 && e.ts >= t0 - 2000 && e.ts <= end
    && /^(UpdateLayoutTree|Layout|Layerize|Paint|EventDispatch|FireIdleCallback|MajorGC|MinorGC|RasterDecoderImpl::DoEndRasterCHROMIUM::Flush|DXGISwapChainImageBacking::Present)$/.test(e.name))
    .map((e) => `${Math.round((e.ts - t0) / 1000)}ms ${e.name.replace('RasterDecoderImpl::DoEndRasterCHROMIUM::Flush', 'raster').replace('DXGISwapChainImageBacking::', '')} ${Math.round(e.dur / 1000)}`);
  return {
    startMs: +((shown[0].ts - t0) / 1000).toFixed(0), firstFrame: shown[0].frame,
    playMs: began ? +((began.ts - t0) / 1000).toFixed(0) : null,
    frames: judged.length, from: judged[0]?.frame ?? null, to: judged.at(-1)?.frame ?? null,
    skipped, holds, late, worstMs: +(worst * 1000 / refresh).toFixed(1),
    speed: +speed.toFixed(3), maxSpeed: +maxSpeed.toFixed(2), longestGapMs: +(longestGap / 1000).toFixed(1),
    clean: !skipped.length && !holds.length && maxSpeed <= 1.25,
    runs: runs.join(' '), work,
  };
}

/** The longest stretches the screen got no new picture between two moments (ms after the click). */
export function gaps(events, fromMs, toMs, over = 30) {
  const sorted = events.filter((e) => e.ts && e.ph === 'X').sort((a, b) => a.ts - b.ts);
  const click = sorted.find((e) => e.name === 'EventDispatch' && ['click', 'keydown'].includes(e.args?.data?.type));
  if (!click) return [];
  const t0 = click.ts;
  const presents = sorted.filter((e) => e.name === 'DXGISwapChainImageBacking::Present' && e.ts >= t0 + fromMs * 1000 && e.ts <= t0 + toMs * 1000);
  const out = [];
  for (let i = 1; i < presents.length; i++) {
    const gap = (presents[i].ts - presents[i - 1].ts) / 1000;
    if (gap >= over) out.push({ atMs: Math.round((presents[i - 1].ts - t0) / 1000), ms: Math.round(gap) });
  }
  return out;
}
