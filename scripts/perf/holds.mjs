// Scratch: where in a filmed move the screen held one picture, and for how long.
// node scripts/perf/holds.mjs <folder> [minMs] [to|back] [fromMs] [toMs]   (clips to-N.mp4, back-N.mp4: LEAD 1 s before the click, 144 pictures a second)
// With fromMs and toMs: also counts the moves with a hold of minMs or more that starts inside that window (a visible skip).
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { decode, difference } from './filmcheck.mjs';
const [folder, min = '45', which = 'to', from, to] = process.argv.slice(2);
let withSkip = 0; let judged = 0;
const R = 144;
for (const kind of [which]) for (let n = 1; n <= 10; n++) {
  const file = join(folder, `${kind}-${n}.mp4`);
  if (!existsSync(file)) continue;
  let list; try { list = decode(file, null); } catch { continue; }
  const change = list.map((f, i) => (i ? difference(f, list[i - 1]) : 0));
  const click = R; const holds = []; let run = 1; let start = 0; let first = -1; let last = -1;
  for (let i = click; i < list.length; i++) {
    if (change[i] >= 0.12) { if (first < 0) first = i; last = i; }
    if (change[i] < 0.12) { if (run === 1) start = i - 1; run++; } else { if (run * 1000 / R >= Number(min)) holds.push([start, run]); run = 1; }
  }
  const ms = (i) => Math.round((i - click) * 1000 / R);
  // Pictures a second in each 300 ms slice after the click.
  const slices = []; for (let t = 0; t < 3000; t += 300) { let c = 0; for (let i = click + Math.round(t * R / 1000); i < click + Math.round((t + 300) * R / 1000) && i < list.length; i++) if (change[i] >= 0.12) c++; slices.push(Math.round(c / 0.3)); }
  const inside = from === undefined ? [] : holds.filter(([s2]) => ms(s2) >= Number(from) && ms(s2) <= Number(to));
  judged++; if (inside.length) withSkip++;
  console.log(`${kind}-${n}: ${from === undefined ? '' : `IN WINDOW: ${inside.map(([s2, r]) => `${ms(s2)}x${Math.round(r * 1000 / R)}`).join(' ') || 'none'}; `}first change ${ms(first)} ms, last ${ms(last)} ms; holds >= ${min} ms (start ms x length ms): ${holds.filter(([s]) => s >= first && s < last).map(([s, r]) => `${ms(s)}x${Math.round(r * 1000 / R)}`).join(' ') || 'none'}; pictures/s by 300 ms: ${slices.join(' ')}`);
}
if (from !== undefined) console.log(`MOVES WITH A HOLD OF ${min} ms OR MORE BETWEEN ${from} AND ${to} ms: ${withSkip} of ${judged}`);
