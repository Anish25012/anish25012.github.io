# Performance: baseline → scale2

Measured with `scripts/perf/run.mjs` on the built site. Per group: the runs' median (fps, 95th percentile frame, timings) and worst (worst frame, frames over 50 ms, CLS, interaction).

### chromium · cpu4 · visit

Tier lite; 2 run(s). LCP 12736 ms → 11836 ms, CLS 0.0151 → 0.0151, slowest interaction 1664 ms → 944 ms, first paint 760 ms → 844 ms, 3D at 11882 ms → 11150 ms, console messages 0 → 0.

| Part of the visit | fps | 95th pct frame (ms) | worst frame (ms) | frames over 50 ms | longest task (ms) |
|---|---|---|---|---|---|
| ink show | 2 → 2.7 | 3367.5 → 2978.6 | 3492.3 → 3068.9 | 17 → 18 | 2311 → 2099 |
| 3D scene arrives | 2 → 4 | 3367.5 → 2978.6 | 3492.3 → 3068.9 | 5 → 6 | 2311 → 2099 |
| world loads and warms under the hero | 6 → 9 | 617.8 → 472 | 1312.4 → 1145.5 | 27 → 16 | 1254 → 1069 |
| rest at the hero | 29 → 38 | 34.8 → 27.8 | 117.9 → 90.2 | 2 → 5 | 117 → 89 |
| cut and flight to stealth | 3.7 → 6.3 | 562.4 → 534.6 | 854 → 666.4 | 33 → 34 | 695 → 556 |
| stealth book: every page and the demo | 7.4 → 13.7 | 138.9 → 118 | 1235.9 → 805.4 | 145 → 132 | 1011 → 760 |
| flight to aurora | 5.2 → 12.2 | 354.1 → 256.9 | 541.7 → 423.5 | 22 → 19 | 545 → 420 |
| aurora book: every page and the demo | 5.9 → 11.9 | 194.3 → 118 | 1117.9 → 638.8 | 159 → 124 | 922 → 603 |
| flight to java-marking-system | 8.3 → 11.9 | 305.6 → 229.1 | 437.4 → 368.1 | 30 → 33 | 416 → 354 |
| java-marking-system book: every page and the demo | 8.3 → 13.5 | 152.8 → 118.1 | 1312.3 → 763.8 | 93 → 92 | 1067 → 718 |
| flight to skills | 9.7 → 13.1 | 187.4 → 138.9 | 347.2 → 277.7 | 30 → 31 | 338 → 264 |
| flight to contact | 16 → 22.2 | 118 → 69.5 | 305.6 → 298.5 | 28 → 10 | 302 → 286 |
| back to the hero | 14.4 → 15.5 | 125 → 118 | 368 → 326.3 | 34 → 33 | 250 → 221 |

### chromium · desktop · visit

Tier lite; 2 run(s). LCP 2068 ms → 1276 ms, CLS 0.0151 → 0.0151, slowest interaction 408 ms → 392 ms, first paint 712 ms → 548 ms, 3D at 4037 ms → 3233 ms, console messages 0 → 0.

| Part of the visit | fps | 95th pct frame (ms) | worst frame (ms) | frames over 50 ms | longest task (ms) |
|---|---|---|---|---|---|
| ink show | 9.2 → 8.6 | 291.6 → 201.4 | 2110.8 → 2166.3 | 17 → 17 | 1944 → 1680 |
| 3D scene arrives | 10.7 → 12 | 1819.2 → 486 | 2110.8 → 2166.3 | 8 → 9 | 1944 → 1680 |
| world loads and warms under the hero | 12.3 → 13.6 | 270.9 → 222.2 | 951.2 → 867.9 | 13 → 13 | 374 → 713 |
| rest at the hero | 34.4 → 59.1 | 34.8 → 27.9 | 76.3 → 76.4 | 1 → 2 | 0 → 77 |
| cut and flight to stealth | 21.8 → 36.9 | 55.7 → 41.6 | 180.6 → 145.8 | 20 → 12 | 134 → 91 |
| stealth book: every page and the demo | 33.1 → 48.3 | 48.6 → 20.9 | 180.5 → 222.2 | 17 → 14 | 108 → 108 |
| flight to aurora | 32.5 → 41.9 | 48.6 → 20.9 | 124.8 → 104.1 | 6 → 5 | 122 → 78 |
| aurora book: every page and the demo | 25.6 → 47 | 76.4 → 20.9 | 201.3 → 138.9 | 18 → 14 | 133 → 120 |
| flight to java-marking-system | 32.4 → 49.8 | 41.6 → 20.8 | 270.7 → 256.9 | 5 → 2 | 76 → 0 |
| java-marking-system book: every page and the demo | 30.1 → 49.6 | 55.6 → 20.9 | 222.1 → 97.2 | 11 → 9 | 175 → 82 |
| flight to skills | 27 → 49 | 41.8 → 20.9 | 284.6 → 159.7 | 10 → 4 | 0 → 0 |
| flight to contact | 35.1 → 58.9 | 48.6 → 20.9 | 69.6 → 48.7 | 4 → 0 | 0 → 0 |
| back to the hero | 23.3 → 37.8 | 62.5 → 41.6 | 180.6 → 97.1 | 20 → 10 | 55 → 0 |
