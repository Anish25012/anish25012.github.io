# Performance: base2 → final

Measured with `scripts/perf/run.mjs` on the built site. Per group: the runs' median (fps, 95th percentile frame, timings) and worst (worst frame, frames over 50 ms, CLS, interaction).

### chromium · cpu4 · static

Tier fallback; 2 run(s). LCP 6504 ms → 2496 ms, CLS 0.0151 → 0.0151, slowest interaction n/a → n/a, first paint n/a → n/a, 3D at n/a → n/a, console messages 0 → 0.

| Part of the visit | fps | 95th pct frame (ms) | worst frame (ms) | frames over 50 ms | longest task (ms) |
|---|---|---|---|---|---|
| scrolling the plain page | 28.8 → 64.4 | 104.1 → 30.2 | 222.2 → 492.3 | 356 → 38 | 220 → 235 |

### chromium · cpu4 · visit

Tier lite; 2 run(s). LCP 15016 ms → 9932 ms, CLS 0.0151 → 0.0151, slowest interaction 1800 ms → 584 ms, first paint 888 ms → 612 ms, 3D at 14010 ms → 9425 ms, console messages 0 → 0.

| Part of the visit | fps | 95th pct frame (ms) | worst frame (ms) | frames over 50 ms | longest task (ms) |
|---|---|---|---|---|---|
| ink show | 1.9 → 29.8 | 3374.2 → 62 | 3485.5 → 1008 | 16 → 12 | 2414 → 972 |
| 3D scene arrives | 1.3 → 4.7 | 3374.2 → 2311.7 | 3485.5 → 2603.7 | 3 → 8 | 2414 → 1901 |
| world loads and warms under the hero | 6.4 → 16.1 | 1076.1 → 341.6 | 1256.7 → 1027 | 27 → 13 | 1153 → 959 |
| rest at the hero | 26.4 → 45.3 | 55.6 → 27.9 | 145.8 → 91.3 | 5 → 2 | 142 → 90 |
| cut and flight to stealth | 4.1 → 5.7 | 597.2 → 479.3 | 742.8 → 798.6 | 28 → 28 | 647 → 787 |
| stealth book: every page and the demo | 9.4 → 11.3 | 145.8 → 305.5 | 1721.8 → 624.9 | 144 → 119 | 1349 → 543 |
| flight to aurora | 6.6 → 8.3 | 340.2 → 489.6 | 576.3 → 590.1 | 23 → 17 | 586 → 572 |
| aurora book: every page and the demo | 9.2 → 10.6 | 145.9 → 240.1 | 978.9 → 1342.1 | 157 → 125 | 808 → 362 |
| flight to java-marking-system | 7.1 → 8.6 | 374.9 → 459.8 | 493 → 478.2 | 26 → 22 | 491 → 481 |
| java-marking-system book: every page and the demo | 9 → 11.1 | 152.8 → 270.8 | 1555.4 → 615.8 | 105 → 86 | 1337 → 501 |
| flight to skills | 7.9 → 13.5 | 215.3 → 130.3 | 423.6 → 451.2 | 25 → 32 | 406 → 261 |
| flight to contact | 11 → 24.5 | 138.8 → 59.9 | 395.7 → 282.7 | 33 → 15 | 381 → 273 |
| back to the hero | 10.7 → 19.1 | 152.8 → 91.5 | 381.9 → 254.7 | 36 → 35 | 236 → 151 |

### chromium · desktop · static

Tier fallback; 2 run(s), **1 failed**: page.waitForFunction: Timeout 120000ms exceeded.. LCP 2216 ms → 784 ms, CLS 0.0151 → 0.0151, slowest interaction n/a → n/a, first paint n/a → n/a, 3D at n/a → n/a, console messages 0 → 0.

| Part of the visit | fps | 95th pct frame (ms) | worst frame (ms) | frames over 50 ms | longest task (ms) |
|---|---|---|---|---|---|
| scrolling the plain page | 84.4 → 96.3 | 20.8 → 8.4 | 236 → 469.9 | 8 → 22 | 0 → 0 |

### chromium · desktop · visit

Tier lite; 2 run(s). LCP 2056 ms → 5972 ms, CLS 0.0151 → 0.0151, slowest interaction 424 ms → 232 ms, first paint 924 ms → 384 ms, 3D at 5549 ms → 5841 ms, console messages 0 → 0.

| Part of the visit | fps | 95th pct frame (ms) | worst frame (ms) | frames over 50 ms | longest task (ms) |
|---|---|---|---|---|---|
| ink show | 6.8 → 64.1 | 236 → 23 | 2562.1 → 620.7 | 16 → 10 | 2268 → 164 |
| 3D scene arrives | 10.7 → 22 | 118.2 → 46.2 | 2562.1 → 951.5 | 7 → 4 | 2268 → 883 |
| world loads and warms under the hero | 13.2 → 13.4 | 215.2 → 171.6 | 944.3 → 1214.4 | 11 → 9 | 328 → 242 |
| rest at the hero | 37.9 → 54.7 | 41.7 → 30.6 | 69.5 → 77.5 | 1 → 2 | 0 → 82 |
| cut and flight to stealth | 25.3 → 50.3 | 83.5 → 38.7 | 145.8 → 98.2 | 20 → 11 | 147 → 69 |
| stealth book: every page and the demo | 30.7 → 68.7 | 69.3 → 24.2 | 236.1 → 160.7 | 21 → 16 | 200 → 75 |
| flight to aurora | 34.4 → 70.1 | 55.6 → 23.5 | 104 → 70 | 8 → 4 | 89 → 61 |
| aurora book: every page and the demo | 29.4 → 68.7 | 69.4 → 24 | 180.6 → 115.7 | 24 → 12 | 147 → 57 |
| flight to java-marking-system | 30.4 → 66.8 | 55.5 → 23.6 | 305.5 → 229 | 8 → 4 | 87 → 69 |
| java-marking-system book: every page and the demo | 29.1 → 66.9 | 55.4 → 23.6 | 180.6 → 91.6 | 11 → 7 | 157 → 74 |
| flight to skills | 29.4 → 68.1 | 41.7 → 23.5 | 187.5 → 129.5 | 9 → 2 | 60 → 0 |
| flight to contact | 35.7 → 84.1 | 41.8 → 22.5 | 180.2 → 38.7 | 3 → 0 | 180 → 0 |
| back to the hero | 23.8 → 49.2 | 90.2 → 44.4 | 229.1 → 122.5 | 15 → 5 | 66 → 106 |

### chromium · mobile · static

Tier fallback; 2 run(s). LCP 7532 ms → 2552 ms, CLS 0.0008 → 0.0005, slowest interaction n/a → n/a, first paint n/a → n/a, 3D at n/a → n/a, console messages 0 → 0.

| Part of the visit | fps | 95th pct frame (ms) | worst frame (ms) | frames over 50 ms | longest task (ms) |
|---|---|---|---|---|---|
| scrolling the plain page | 24.4 → 60.7 | 138.9 → 29.8 | 430.5 → 374.9 | 374 → 40 | 434 → 190 |

### chromium · mobile · visit

Tier lite; 2 run(s). LCP 15396 ms → 10040 ms, CLS 0.0008 → 0.0004, slowest interaction 1184 ms → 600 ms, first paint 1404 ms → 644 ms, 3D at 14843 ms → 9678 ms, console messages 0 → 0.

| Part of the visit | fps | 95th pct frame (ms) | worst frame (ms) | frames over 50 ms | longest task (ms) |
|---|---|---|---|---|---|
| ink show | 3.5 → 42.3 | 1666.4 → 45.9 | 3381.3 → 876.3 | 22 → 11 | 2339 → 837 |
| 3D scene arrives | 6 → 12.7 | 3290.9 → 2218 | 3381.3 → 2252.3 | 8 → 7 | 2339 → 1793 |
| world loads and warms under the hero | 11 → 25.2 | 409.6 → 44.6 | 1152.6 → 1016 | 15 → 8 | 1101 → 964 |
| rest at the hero | 42.1 → 64.8 | 34.7 → 22.4 | 104.1 → 23.8 | 1 → 0 | 105 → 0 |
| cut and flight to stealth | 6 → 10.3 | 485.9 → 278.1 | 742.9 → 468.4 | 33 → 36 | 641 → 463 |
| stealth book: every page and the demo | 14.5 → 20 | 124.9 → 97.8 | 972 → 528 | 114 → 93 | 849 → 395 |
| flight to aurora | 5.5 → 13.8 | 548.5 → 212.7 | 972.1 → 452.2 | 18 → 18 | 976 → 442 |
| aurora book: every page and the demo | 10 → 14.6 | 180.5 → 129.4 | 805.3 → 381.5 | 157 → 137 | 597 → 302 |
| flight to java-marking-system | 7.4 → 13.7 | 298.5 → 242.5 | 520.7 → 354.9 | 31 → 27 | 497 → 356 |
| java-marking-system book: every page and the demo | 11.3 → 17.1 | 152.7 → 135.8 | 1020.6 → 451.9 | 96 → 75 | 804 → 367 |
| flight to skills | 6.9 → 13.9 | 305.5 → 106.2 | 645.8 → 517.7 | 23 → 28 | 635 → 523 |
| flight to contact | 17 → 30 | 76.4 → 44.1 | 375 → 276 | 26 → 4 | 362 → 267 |
| back to the hero | 15 → 24.2 | 104.2 → 61.2 | 472.2 → 242.5 | 33 → 20 | 362 → 145 |

### chromium · reduced · static

Tier fallback; 2 run(s). LCP 1436 ms → 392 ms, CLS 0.0105 → 0.0105, slowest interaction n/a → n/a, first paint n/a → n/a, 3D at n/a → n/a, console messages 0 → 0.

| Part of the visit | fps | 95th pct frame (ms) | worst frame (ms) | frames over 50 ms | longest task (ms) |
|---|---|---|---|---|---|
| scrolling the plain page | 131.6 → 135.7 | 7.1 → 7.1 | 444.6 → 90.2 | 10 → 9 | 445 → 86 |

### chromium · reduced · visit

Tier lite; 2 run(s), **1 failed**: throttled window (one frame a second): not a measurement. LCP 1668 ms → 2048 ms, CLS 0.0105 → 0.0105, slowest interaction 504 ms → 192 ms, first paint 912 ms → 368 ms, 3D at 4110 ms → 1988 ms, console messages 0 → 0.

| Part of the visit | fps | 95th pct frame (ms) | worst frame (ms) | frames over 50 ms | longest task (ms) |
|---|---|---|---|---|---|
| 3D scene arrives | 14 → 12.7 | 76.5 → 597.1 | 1374.7 → 597.1 | 10 → 6 | 1117 → 493 |
| world loads and warms under the hero | 13.5 → 31.5 | 333.2 → 62.6 | 666 → 76.3 | 25 → 5 | 693 → 63 |
| rest at the hero | 27.6 → 56 | 55.6 → 28.1 | 62.7 → 76.5 | 10 → 1 | 0 → 83 |
| cut and flight to stealth | 18.4 → 69.6 | 97.5 → 27.8 | 221.9 → 97.3 | 15 → 3 | 222 → 97 |
| stealth book: every page and the demo | 24.8 → 75.6 | 69.4 → 20.9 | 264 → 62.5 | 18 → 5 | 236 → 50 |
| flight to aurora | 25.6 → 67.8 | 90.3 → 34.7 | 145.7 → 104.2 | 11 → 5 | 140 → 75 |
| aurora book: every page and the demo | 25.2 → 74.5 | 55.7 → 20.9 | 381.3 → 97.2 | 20 → 10 | 155 → 57 |
| flight to java-marking-system | 22.6 → 66.8 | 96.9 → 27.8 | 166.5 → 145.7 | 13 → 4 | 130 → 59 |
| java-marking-system book: every page and the demo | 26.9 → 74.5 | 55.9 → 21 | 194.4 → 76.3 | 24 → 5 | 153 → 50 |
| flight to skills | 24.3 → 72.4 | 69.3 → 27.8 | 270.4 → 145.8 | 22 → 2 | 79 → 56 |
| flight to contact | 25.1 → 87.5 | 69.1 → 20.9 | 173.5 → 194.4 | 27 → 1 | 52 → 0 |
| back to the hero | 23.8 → 72.9 | 62.4 → 20.9 | 83.5 → 28 | 29 → 0 | 61 → 0 |

### chromium · slow · static

Tier fallback; 2 run(s). LCP 5216 ms → 3332 ms, CLS 0.0151 → 0.0151, slowest interaction n/a → n/a, first paint n/a → n/a, 3D at n/a → n/a, console messages 0 → 0.

| Part of the visit | fps | 95th pct frame (ms) | worst frame (ms) | frames over 50 ms | longest task (ms) |
|---|---|---|---|---|---|
| scrolling the plain page | 57.7 → 138.1 | 34.8 → 7.2 | 396.6 → 55.5 | 45 → 3 | 147 → 54 |

### chromium · slow · visit

Tier lite; 2 run(s), **1 failed**: throttled window (one frame a second): not a measurement. LCP 47116 ms → 1276 ms, CLS 0.0151 → 0.0021, slowest interaction 592 ms → 192 ms, first paint 1444 ms → 1276 ms, 3D at 46881 ms → 46493 ms, console messages 0 → 0.

| Part of the visit | fps | 95th pct frame (ms) | worst frame (ms) | frames over 50 ms | longest task (ms) |
|---|---|---|---|---|---|
| ink show | 32.3 → 75.4 | 41.7 → 27.8 | 680.3 → 194.4 | 12 → 3 | 684 → 75 |
| 3D scene arrives | 16.7 → 20 | 97.1 → 90.3 | 791.5 → 590.2 | 8 → 5 | 644 → 500 |
| world loads and warms under the hero | 31.7 → 34.6 | 48.5 → 41.8 | 402.7 → 319.5 | 14 → 6 | 406 → 321 |
| rest at the hero | 38.9 → 55 | 41.7 → 27.9 | 104.2 → 83.5 | 1 → 1 | 0 → 82 |
| cut and flight to stealth | 27.7 → 41 | 62.6 → 55.6 | 124.9 → 90.4 | 15 → 10 | 100 → 87 |
| stealth book: every page and the demo | 26.2 → 59.3 | 55.5 → 34.9 | 263.8 → 83.3 | 23 → 12 | 217 → 67 |
| flight to aurora | 27.7 → 64.1 | 84.1 → 27.7 | 138.8 → 69.4 | 12 → 4 | 137 → 66 |
| aurora book: every page and the demo | 23.2 → 60.4 | 90.4 → 27.9 | 257 → 104 | 40 → 14 | 226 → 60 |
| flight to java-marking-system | 21.8 → 59.8 | 83.3 → 27.9 | 166.6 → 69.4 | 19 → 3 | 108 → 67 |
| java-marking-system book: every page and the demo | 22.8 → 59.1 | 118 → 27.8 | 326.5 → 97.3 | 23 → 6 | 261 → 71 |
| flight to skills | 27.3 → 60 | 55.5 → 27.8 | 97.3 → 69.4 | 13 → 3 | 81 → 67 |
| flight to contact | 35.9 → 75.7 | 41.7 → 21 | 125 → 41.7 | 4 → 0 | 121 → 0 |
| back to the hero | 18.5 → 43.8 | 83.5 → 48.6 | 201.5 → 124.9 | 21 → 6 | 184 → 107 |
