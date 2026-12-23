# Performance: loop1-before → loop1-after

Measured with `scripts/perf/run.mjs` on the built site. Per group: the runs' median (fps, 95th percentile frame, timings) and worst (worst frame, frames over 50 ms, CLS, interaction).

### chromium · desktop · visit

Tier lite; 2 run(s). LCP 9804 ms → 8524 ms, CLS 0.0151 → 0.0151, slowest interaction 952 ms → 576 ms, first paint 1400 ms → 1120 ms, 3D at 9289 ms → 8211 ms, console messages 0 → 0.

| Part of the visit | fps | 95th pct frame (ms) | worst frame (ms) | frames over 50 ms | longest task (ms) |
|---|---|---|---|---|---|
| ink show | 2.6 → 31.7 | 97.2 → 34.8 | 8067.8 → 576.2 | 23 → 33 | 8043 → 355 |
| 3D scene arrives | 6.7 → 8 | 944.4 → 756.7 | 1256.5 → 1013.8 | 6 → 6 | 1024 → 773 |
| world loads and warms under the hero | 12.3 → 11.2 | 499.8 → 353.9 | 1173.2 → 1090.1 | 13 → 14 | 533 → 580 |
| rest at the hero | 33.3 → 43.6 | 41.8 → 27.9 | 55.6 → 145.6 | 3 → 2 | 0 → 135 |
| cut and flight to stealth | 14.2 → 19.2 | 159.8 → 90.2 | 298.5 → 249.9 | 20 → 21 | 180 → 178 |
| stealth book: every page and the demo | 18 → 24.9 | 104.2 → 62.4 | 465.4 → 388.9 | 37 → 49 | 331 → 242 |
| flight to aurora | 27.6 → 39.5 | 55.6 → 27.9 | 152.5 → 173.5 | 12 → 12 | 144 → 161 |
| aurora book: every page and the demo | 15.5 → 25.8 | 69.4 → 34.8 | 360.8 → 333.2 | 75 → 33 | 307 → 194 |
| flight to java-marking-system | 12.1 → 24.2 | 62.5 → 55.6 | 652.5 → 576.3 | 26 → 12 | 169 → 175 |
| java-marking-system book: every page and the demo | 14.5 → 27.8 | 97 → 76.4 | 402.8 → 284.6 | 66 → 29 | 349 → 171 |
| flight to skills | 13.4 → 31.6 | 62.5 → 55.5 | 361.4 → 340.3 | 31 → 13 | 94 → 132 |
| flight to contact | 19.8 → 54.1 | 41.5 → 27.6 | 131.8 → 97.2 | 31 → 2 | 94 → 53 |
| back to the hero | 14.2 → 30.2 | 69.4 → 55.6 | 319.5 → 208.4 | 29 → 14 | 90 → 63 |
