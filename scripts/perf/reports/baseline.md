# Performance: baseline

Measured with `scripts/perf/run.mjs` on the built site. Per group: the runs' median (fps, 95th percentile frame, timings) and worst (worst frame, frames over 50 ms, CLS, interaction).

### chromium · cpu4 · static

Tier fallback; 2 run(s). LCP 6056 ms, CLS 0.0151, slowest interaction 1120 ms, first paint n/a, 3D at n/a, console messages 0.

| Part of the visit | fps | 95th pct frame (ms) | worst frame (ms) | frames over 50 ms | longest task (ms) |
|---|---|---|---|---|---|
| scrolling the plain page | 26.8 | 83.3 | 1548.4 | 135 | 1544 |

### chromium · cpu4 · visit

Tier lite; 2 run(s). LCP 12736 ms, CLS 0.0151, slowest interaction 1664 ms, first paint 760 ms, 3D at 11882 ms, console messages 0.

| Part of the visit | fps | 95th pct frame (ms) | worst frame (ms) | frames over 50 ms | longest task (ms) |
|---|---|---|---|---|---|
| ink show | 2 | 3367.5 | 3492.3 | 17 | 2311 |
| 3D scene arrives | 2 | 3367.5 | 3492.3 | 5 | 2311 |
| world loads and warms under the hero | 6 | 617.8 | 1312.4 | 27 | 1254 |
| rest at the hero | 29 | 34.8 | 117.9 | 2 | 117 |
| cut and flight to stealth | 3.7 | 562.4 | 854 | 33 | 695 |
| stealth book: every page and the demo | 7.4 | 138.9 | 1235.9 | 145 | 1011 |
| flight to aurora | 5.2 | 354.1 | 541.7 | 22 | 545 |
| aurora book: every page and the demo | 5.9 | 194.3 | 1117.9 | 159 | 922 |
| flight to java-marking-system | 8.3 | 305.6 | 437.4 | 30 | 416 |
| java-marking-system book: every page and the demo | 8.3 | 152.8 | 1312.3 | 93 | 1067 |
| flight to skills | 9.7 | 187.4 | 347.2 | 30 | 338 |
| flight to contact | 16 | 118 | 305.6 | 28 | 302 |
| back to the hero | 14.4 | 125 | 368 | 34 | 250 |

### chromium · cpu6 · static

Tier fallback; 2 run(s). LCP 10080 ms, CLS 0.0151, slowest interaction 32 ms, first paint n/a, 3D at n/a, console messages 0.

| Part of the visit | fps | 95th pct frame (ms) | worst frame (ms) | frames over 50 ms | longest task (ms) |
|---|---|---|---|---|---|
| scrolling the plain page | 20.4 | 145.7 | 277.8 | 144 | 280 |

### chromium · cpu6 · visit

Tier lite; 2 run(s). LCP 13080 ms, CLS 0.0151, slowest interaction 2096 ms, first paint 812 ms, 3D at 16076 ms, console messages 0.

| Part of the visit | fps | 95th pct frame (ms) | worst frame (ms) | frames over 50 ms | longest task (ms) |
|---|---|---|---|---|---|
| ink show | 2.4 | 2346.7 | 3686.7 | 21 | 2608 |
| 3D scene arrives | 1.3 | 3686.7 | 4443.6 | 4 | 3229 |
| world loads and warms under the hero | 4.2 | 777.6 | 1874.7 | 34 | 1762 |
| rest at the hero | 14.3 | 145.9 | 652.6 | 10 | 656 |
| cut and flight to stealth | 2.3 | 937.4 | 1312.2 | 17 | 1297 |
| stealth book: every page and the demo | 5.6 | 250.1 | 1770.5 | 143 | 1515 |
| flight to aurora | 2.8 | 812.4 | 972 | 15 | 971 |
| aurora book: every page and the demo | 5.5 | 479 | 1430.3 | 138 | 1199 |
| flight to java-marking-system | 3.7 | 347.2 | 770.6 | 19 | 748 |
| java-marking-system book: every page and the demo | 5.7 | 222.2 | 1596.9 | 97 | 1339 |
| flight to skills | 4.4 | 395.7 | 555.4 | 18 | 534 |
| flight to contact | 9.4 | 201.3 | 701.3 | 32 | 697 |
| back to the hero | 7.5 | 222.1 | 569.4 | 31 | 356 |

### chromium · desktop · static

Tier fallback; 2 run(s). LCP 2128 ms, CLS 0.0151, slowest interaction 32 ms, first paint n/a, 3D at n/a, console messages 0.

| Part of the visit | fps | 95th pct frame (ms) | worst frame (ms) | frames over 50 ms | longest task (ms) |
|---|---|---|---|---|---|
| scrolling the plain page | 79.9 | 20.9 | 138.9 | 10 | 71 |

### chromium · desktop · visit

Tier lite; 2 run(s). LCP 2068 ms, CLS 0.0151, slowest interaction 408 ms, first paint 712 ms, 3D at 4037 ms, console messages 0.

| Part of the visit | fps | 95th pct frame (ms) | worst frame (ms) | frames over 50 ms | longest task (ms) |
|---|---|---|---|---|---|
| ink show | 9.2 | 291.6 | 2110.8 | 17 | 1944 |
| 3D scene arrives | 10.7 | 1819.2 | 2110.8 | 8 | 1944 |
| world loads and warms under the hero | 12.3 | 270.9 | 951.2 | 13 | 374 |
| rest at the hero | 34.4 | 34.8 | 76.3 | 1 | 0 |
| cut and flight to stealth | 21.8 | 55.7 | 180.6 | 20 | 134 |
| stealth book: every page and the demo | 33.1 | 48.6 | 180.5 | 17 | 108 |
| flight to aurora | 32.5 | 48.6 | 124.8 | 6 | 122 |
| aurora book: every page and the demo | 25.6 | 76.4 | 201.3 | 18 | 133 |
| flight to java-marking-system | 32.4 | 41.6 | 270.7 | 5 | 76 |
| java-marking-system book: every page and the demo | 30.1 | 55.6 | 222.1 | 11 | 175 |
| flight to skills | 27 | 41.8 | 284.6 | 10 | 0 |
| flight to contact | 35.1 | 48.6 | 69.6 | 4 | 0 |
| back to the hero | 23.3 | 62.5 | 180.6 | 20 | 55 |

### chromium · mobile · static

Tier fallback; 2 run(s). LCP 7388 ms, CLS 0.0008, slowest interaction 112 ms, first paint n/a, 3D at n/a, console messages 0.

| Part of the visit | fps | 95th pct frame (ms) | worst frame (ms) | frames over 50 ms | longest task (ms) |
|---|---|---|---|---|---|
| scrolling the plain page | 23.3 | 145.8 | 291.6 | 145 | 298 |

### chromium · mobile · visit

Tier lite; 2 run(s). LCP 12596 ms, CLS 0.0225, slowest interaction 688 ms, first paint 768 ms, 3D at 12111 ms, console messages 0.

| Part of the visit | fps | 95th pct frame (ms) | worst frame (ms) | frames over 50 ms | longest task (ms) |
|---|---|---|---|---|---|
| ink show | 2.8 | 2950.8 | 2985.5 | 19 | 1945 |
| 3D scene arrives | 3.3 | 2950.8 | 2985.5 | 7 | 1945 |
| world loads and warms under the hero | 10.1 | 395.8 | 1173.4 | 14 | 1136 |
| rest at the hero | 49.6 | 27.7 | 27.9 | 0 | 0 |
| cut and flight to stealth | 9.2 | 368 | 590.1 | 37 | 587 |
| stealth book: every page and the demo | 2.8 | 90.3 | 1020.7 | 98 | 1011 |
| flight to aurora | 1.3 | 305.4 | 1006.9 | 18 | 1009 |
| aurora book: every page and the demo | 1 | 97.3 | 1006.9 | 148 | 1014 |
| flight to java-marking-system | 1.3 | 257.2 | 1006.8 | 28 | 1010 |
| java-marking-system book: every page and the demo | 1 | 90.3 | 1006.8 | 83 | 1012 |
| flight to skills | 1.2 | 180.6 | 1006.9 | 26 | 1008 |
| flight to contact | 1.2 | 69.4 | 1006.8 | 18 | 1012 |
| back to the hero | 0.9 | 90.2 | 1006.8 | 19 | 1022 |

### chromium · reduced · static

Tier fallback; 2 run(s). LCP 632 ms, CLS 0.0105, slowest interaction 24 ms, first paint n/a, 3D at n/a, console messages 0.

| Part of the visit | fps | 95th pct frame (ms) | worst frame (ms) | frames over 50 ms | longest task (ms) |
|---|---|---|---|---|---|
| scrolling the plain page | 131.4 | 7 | 187.5 | 5 | 162 |

### chromium · reduced · visit

Tier lite; 2 run(s). LCP 2000 ms, CLS 0.0105, slowest interaction 272 ms, first paint 580 ms, 3D at 1924 ms, console messages 0.

| Part of the visit | fps | 95th pct frame (ms) | worst frame (ms) | frames over 50 ms | longest task (ms) |
|---|---|---|---|---|---|
| 3D scene arrives | 14 | 270.7 | 513.8 | 6 | 453 |
| world loads and warms under the hero | 32.6 | 55.5 | 83.3 | 3 | 56 |
| rest at the hero | 39.9 | 34.8 | 41.7 | 0 | 0 |
| cut and flight to stealth | 36.5 | 55.6 | 125 | 6 | 70 |
| stealth book: every page and the demo | 38.4 | 27.9 | 97.2 | 12 | 75 |
| flight to aurora | 36.1 | 55.5 | 152.9 | 7 | 59 |
| aurora book: every page and the demo | 36.4 | 27.9 | 125 | 16 | 85 |
| flight to java-marking-system | 38.4 | 41.7 | 249.9 | 4 | 0 |
| java-marking-system book: every page and the demo | 38.7 | 41.6 | 104 | 4 | 58 |
| flight to skills | 40.5 | 41.5 | 374.9 | 2 | 0 |
| flight to contact | 44.3 | 34.8 | 298.5 | 2 | 0 |
| back to the hero | 41 | 34.8 | 41.7 | 0 | 0 |

### chromium · slow · static

Tier fallback; 2 run(s). LCP 3416 ms, CLS 0.0151, slowest interaction 32 ms, first paint n/a, 3D at n/a, console messages 0.

| Part of the visit | fps | 95th pct frame (ms) | worst frame (ms) | frames over 50 ms | longest task (ms) |
|---|---|---|---|---|---|
| scrolling the plain page | 100.9 | 14 | 131.9 | 3 | 0 |

### chromium · slow · visit

Tier lite; 2 run(s). LCP 46708 ms, CLS 0.0151, slowest interaction 416 ms, first paint 1444 ms, 3D at 46528 ms, console messages 0.

| Part of the visit | fps | 95th pct frame (ms) | worst frame (ms) | frames over 50 ms | longest task (ms) |
|---|---|---|---|---|---|
| ink show | 40.7 | 34.8 | 534.8 | 5 | 520 |
| 3D scene arrives | 18 | 69.4 | 624.9 | 8 | 521 |
| world loads and warms under the hero | 31.5 | 41.7 | 444.4 | 11 | 447 |
| rest at the hero | 38.4 | 41.6 | 41.8 | 0 | 0 |
| cut and flight to stealth | 23 | 90.2 | 159.7 | 19 | 153 |
| stealth book: every page and the demo | 30.4 | 69.4 | 243.2 | 21 | 196 |
| flight to aurora | 30.9 | 55.5 | 90.3 | 8 | 92 |
| aurora book: every page and the demo | 31.6 | 55.6 | 145.9 | 21 | 119 |
| flight to java-marking-system | 34.7 | 42 | 90.2 | 4 | 53 |
| java-marking-system book: every page and the demo | 31.6 | 69.5 | 145.8 | 16 | 138 |
| flight to skills | 35.5 | 41.7 | 63 | 7 | 0 |
| flight to contact | 34.7 | 41.6 | 69.5 | 7 | 0 |
| back to the hero | 25.4 | 69.5 | 173.5 | 22 | 53 |
