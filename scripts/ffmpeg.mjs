// The ffmpeg that the recording and filming scripts run (scripts/record, scripts/perf).
// It is not one of the site's dependencies: building, checking and deploying the site
// need no ffmpeg, so nothing is downloaded for it there. To make recordings or films:
//   npm install --no-save ffmpeg-static     (once; a later `npm ci` takes it away again)
// or have an ffmpeg with libx264 on the PATH, or name one in FFMPEG_PATH.
import { createRequire } from 'node:module';

const fromPackage = () => {
  try { return createRequire(import.meta.url)('ffmpeg-static'); } catch { return null; }
};

export default process.env.FFMPEG_PATH || fromPackage() || 'ffmpeg';
