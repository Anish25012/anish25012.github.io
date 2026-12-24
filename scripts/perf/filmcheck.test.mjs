import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import ffmpeg from 'ffmpeg-static';
import { checkFilm } from './filmcheck.mjs';

test('60 fps playback at 144 Hz', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'filmcheck-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const clip = join(dir, 'clip.mp4');
  function encode(path, ...args) {
    execFileSync(ffmpeg, ['-v', 'error', ...args, '-c:v', 'libx264', '-crf', '18', path]);
  }
  encode(clip, '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=60', '-t', '2');

  function record(name, before = '', after = '') {
    const film = join(dir, name + '.mp4');
    encode(film, '-i', clip, '-vf', before + 'fps=144,tpad=start=72:color=black' + after);
    // (The test pattern moves little at this size: every frame counts as moving.)
    return checkFilm({ film, clip, minMotion: 0.05 });
  }

  await t.test('perfect playback after black padding', async () => {
    const result = await record('perfect');
    assert.deepEqual(result.skipped, []);
    assert.ok(result.speed > 0.97 && result.speed < 1.03, String(result.speed));
    assert.equal(result.clean, true);
  });

  await t.test('missing clip frame 60', async () => {
    const result = await record('skip', 'select=not(eq(n\\,60)),setpts=N/60/TB,');
    assert.ok(result.skipped.some(i => Math.abs(i - 60) <= 1), JSON.stringify(result));
    assert.equal(result.clean, false);
  });

  await t.test('eight extra refreshes at clip frame 40', async () => {
    const start = 72 + 40 * 144 / 60;
    const result = await record('freeze', '', ',loop=loop=8:size=1:start=' + start);
    assert.ok(result.holds.some(h => Math.abs(h.index - 40) <= 1 && h.refreshes >= 8),
      JSON.stringify(result));
    assert.equal(result.clean, false);
  });
});
