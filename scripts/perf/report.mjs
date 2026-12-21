// Turns the runs of one label into a summary (JSON + Markdown), or compares two labels.
//
//   node scripts/perf/report.mjs --label baseline            → scripts/perf/reports/baseline.{json,md}
//   node scripts/perf/report.mjs --label after --against baseline
//
// Per engine, profile and scenario it takes the runs' median and worst. A "window" is one
// part of the visit (the ink show, a flight, a book...); see run.mjs.
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { RESULTS, ROOT } from './lib.mjs';

const args = Object.fromEntries(process.argv.slice(2).join(' ').split('--').filter(Boolean).map((a) => {
  const [k, ...v] = a.trim().split(/\s+/);
  return [k, v.join(' ') || true];
}));
const OUT = join(ROOT, 'scripts', 'perf', 'reports');

const median = (values) => {
  const v = values.filter((x) => x != null).sort((a, b) => a - b);
  return v.length ? v[Math.floor((v.length - 1) / 2)] : null;
};
const worst = (values) => { const v = values.filter((x) => x != null); return v.length ? Math.max(...v) : null; };

export async function summarise(label) {
  const dir = join(RESULTS, label);
  const files = (await readdir(dir)).filter((f) => f.endsWith('.json') && !f.startsWith('lighthouse'));
  const groups = new Map();
  for (const file of files) {
    const run = JSON.parse(await readFile(join(dir, file), 'utf8'));
    // Messages caused by the measuring script itself (code it evaluates in the page).
    if (run.log) run.log.console = run.log.console.filter((m) => !/debugger eval code/.test(m.text));
    // A window the system throttled to one frame a second measured nothing: leave the run out.
    const second = Object.values(run.windows ?? {}).filter((w) => Math.abs(w.p50 - 1000) < 30).length;
    if (second >= 3) { run.error = 'throttled window (one frame a second): not a measurement'; }
    const key = `${run.engine} · ${run.profile} · ${run.scenario}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(run);
  }
  const summary = {};
  for (const [key, runs] of [...groups].sort()) {
    const good = runs.filter((r) => !r.error && r.windows);
    const names = [...new Set(good.flatMap((r) => Object.keys(r.windows)))];
    summary[key] = {
      runs: runs.length,
      failed: runs.filter((r) => r.error).map((r) => r.error),
      tier: [...new Set(good.map((r) => r.outcome?.tier))].join('/'),
      renderer: good[0]?.renderer ?? null,
      lcp: median(good.map((r) => r.lcp?.time)),
      cls: worst(good.map((r) => r.cls)),
      inp: worst(good.map((r) => r.inp?.worst)),
      firstPaint: median(good.map((r) => r.timeline?.firstPaint)),
      sceneArrives: median(good.map((r) => r.timeline?.sceneArrives)),
      worldWarm: median(good.map((r) => r.timeline?.worldWarm)),
      console: worst(runs.map((r) => (r.log?.console.length ?? 0) + (r.log?.errors.length ?? 0) + (r.log?.failed.length ?? 0))),
      messages: [...new Set(runs.flatMap((r) => [...(r.log?.console ?? []).map((m) => `${m.type}: ${m.text}`), ...(r.log?.errors ?? []).map((e) => `uncaught: ${e}`), ...(r.log?.failed ?? []).map((e) => `request: ${e}`)]))].slice(0, 20),
      heap: good[0]?.outcome?.samples ?? undefined,
      windows: Object.fromEntries(names.map((name) => {
        const w = good.map((r) => r.windows[name]).filter(Boolean);
        return [name, {
          fps: median(w.map((x) => x.fps)), p95: median(w.map((x) => x.p95)), max: worst(w.map((x) => x.max)),
          maxMedian: median(w.map((x) => x.max)), over50: worst(w.map((x) => x.over50)), longestTask: worst(w.map((x) => x.longestTask)),
        }];
      })),
    };
  }
  return summary;
}

const cell = (v, unit = '') => (v == null ? 'n/a' : `${v}${unit}`);

function table(summary, before) {
  const lines = [];
  for (const [key, s] of Object.entries(summary)) {
    const b = before?.[key];
    const vs = (now, then, unit = '') => (b ? `${cell(then, unit)} → ${cell(now, unit)}` : cell(now, unit));
    lines.push(`### ${key}`, '');
    lines.push(`Tier ${s.tier || 'n/a'}; ${s.runs} run(s)${s.failed.length ? `, **${s.failed.length} failed**: ${s.failed[0]}` : ''}. `
      + `LCP ${vs(s.lcp, b?.lcp, ' ms')}, CLS ${vs(s.cls, b?.cls)}, slowest interaction ${vs(s.inp, b?.inp, ' ms')}, `
      + `first paint ${vs(s.firstPaint, b?.firstPaint, ' ms')}, 3D at ${vs(s.sceneArrives, b?.sceneArrives, ' ms')}, `
      + `console messages ${vs(s.console, b?.console)}.`, '');
    lines.push('| Part of the visit | fps | 95th pct frame (ms) | worst frame (ms) | frames over 50 ms | longest task (ms) |', '|---|---|---|---|---|---|');
    for (const [name, w] of Object.entries(s.windows)) {
      const o = b?.windows?.[name];
      lines.push(`| ${name} | ${vs(w.fps, o?.fps)} | ${vs(w.p95, o?.p95)} | ${vs(w.max, o?.max)} | ${vs(w.over50, o?.over50)} | ${vs(w.longestTask, o?.longestTask)} |`);
    }
    if (s.messages.length) lines.push('', 'Messages:', ...s.messages.map((m) => `- \`${m.replace(/`/g, "'")}\``));
    if (s.heap) lines.push('', 'Heap (MB) and DOM elements per lap: ' + s.heap.map((h) => `${h.heapMB ?? 'n/a'} / ${h.nodes}`).join(', '));
    lines.push('');
  }
  return lines.join('\n');
}

if (process.argv[1]?.endsWith('report.mjs')) {
  const label = args.label ?? 'run';
  const summary = await summarise(label);
  const before = typeof args.against === 'string' ? await summarise(args.against) : null;
  await mkdir(OUT, { recursive: true });
  await writeFile(join(OUT, `${label}.json`), JSON.stringify(summary, null, 1));
  const title = before ? `# Performance: ${args.against} → ${label}` : `# Performance: ${label}`;
  const note = 'Measured with `scripts/perf/run.mjs` on the built site. Per group: the runs\' median (fps, 95th percentile frame, timings) and worst (worst frame, frames over 50 ms, CLS, interaction).';
  await writeFile(join(OUT, `${label}${before ? `-vs-${args.against}` : ''}.md`), `${title}\n\n${note}\n\n${table(summary, before)}`);
  console.log(`Wrote scripts/perf/reports/${label}${before ? `-vs-${args.against}` : ''}.md (${Object.keys(summary).length} groups)`);
}
