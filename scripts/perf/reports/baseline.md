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

Tier lite; 2 run(s), **1 failed**: throttled window (one frame a second): not a measurement. LCP 12596 ms, CLS 0.0008, slowest interaction 688 ms, first paint 768 ms, 3D at 12111 ms, console messages 0.

| Part of the visit | fps | 95th pct frame (ms) | worst frame (ms) | frames over 50 ms | longest task (ms) |
|---|---|---|---|---|---|
| ink show | 2.8 | 2985.5 | 2985.5 | 18 | 1929 |
| 3D scene arrives | 8 | 2985.5 | 2985.5 | 7 | 1929 |
| world loads and warms under the hero | 13.9 | 395.8 | 1083.1 | 12 | 1065 |
| rest at the hero | 51.1 | 27.7 | 27.8 | 0 | 0 |
| cut and flight to stealth | 9.6 | 368 | 576.2 | 35 | 571 |
| stealth book: every page and the demo | 20.1 | 90.3 | 569.4 | 98 | 506 |
| flight to aurora | 13.8 | 305.4 | 444.3 | 18 | 445 |
| aurora book: every page and the demo | 14.1 | 97.3 | 430.4 | 148 | 352 |
| flight to java-marking-system | 12 | 257.2 | 388.9 | 28 | 375 |
| java-marking-system book: every page and the demo | 18.1 | 90.3 | 513.8 | 83 | 404 |
| flight to skills | 13.2 | 180.6 | 319.4 | 26 | 308 |
| flight to contact | 21.3 | 69.4 | 312.5 | 18 | 299 |
| back to the hero | 20.7 | 90.2 | 298.6 | 19 | 181 |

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

### firefox · desktop · static

Tier fallback; 2 run(s). LCP 790 ms, CLS 0, slowest interaction n/a, first paint n/a, 3D at n/a, console messages 0.

| Part of the visit | fps | 95th pct frame (ms) | worst frame (ms) | frames over 50 ms | longest task (ms) |
|---|---|---|---|---|---|
| scrolling the plain page | 104.4 | 13.9 | 76.4 | 4 | 0 |

### firefox · desktop · visit

Tier lite; 2 run(s). LCP 11797 ms, CLS 0, slowest interaction 232 ms, first paint 773 ms, 3D at 5495 ms, console messages 13.

| Part of the visit | fps | 95th pct frame (ms) | worst frame (ms) | frames over 50 ms | longest task (ms) |
|---|---|---|---|---|---|
| ink show | 3.5 | 2367.6 | 2909.1 | 14 | 0 |
| 3D scene arrives | 4 | 2367.6 | 2548.1 | 6 | 0 |
| world loads and warms under the hero | 3.9 | 1596.9 | 2909.1 | 18 | 0 |
| rest at the hero | 27.4 | 90.3 | 104.9 | 24 | 0 |
| cut and flight to stealth | 18.1 | 118 | 180.5 | 38 | 0 |
| stealth book: every page and the demo | 21.5 | 83.3 | 187.5 | 82 | 0 |
| flight to aurora | 24.3 | 76.4 | 97.2 | 23 | 0 |
| aurora book: every page and the demo | 20.3 | 90.3 | 173.6 | 92 | 0 |
| flight to java-marking-system | 23.2 | 83.3 | 111.1 | 22 | 0 |
| java-marking-system book: every page and the demo | 19 | 90.3 | 236.1 | 64 | 0 |
| flight to skills | 24.9 | 76.4 | 104.1 | 20 | 0 |
| flight to contact | 27.2 | 62.5 | 138.9 | 11 | 0 |
| back to the hero | 23.5 | 90.3 | 104.1 | 29 | 0 |

Messages:
- `warning: [JavaScript Warning: "WEBGL_debug_renderer_info is deprecated in Firefox and will be removed. Please use RENDERER." {file: "http://127.0.0.1:65525/_astro/gpuprobe.worker-C0JKWtqX.js" line: 1}]`
- `warning: [JavaScript Warning: "WebGL context was lost." {file: "http://127.0.0.1:65525/_astro/gpuprobe.worker-C0JKWtqX.js" line: 1}]`
- `warning: THREE.WebGLRenderer: KHR_parallel_shader_compile extension not supported.`
- `warning: [JavaScript Warning: "WebGL warning: generateMipmap: Tex image TEXTURE_CUBE_MAP_POSITIVE_X level 0 is incurring lazy initialization."]`
- `warning: [JavaScript Warning: "WebGL warning: generateMipmap: Tex image TEXTURE_CUBE_MAP_NEGATIVE_X level 0 is incurring lazy initialization."]`
- `warning: [JavaScript Warning: "WebGL warning: generateMipmap: Tex image TEXTURE_CUBE_MAP_POSITIVE_Y level 0 is incurring lazy initialization."]`
- `warning: [JavaScript Warning: "WebGL warning: generateMipmap: Tex image TEXTURE_CUBE_MAP_NEGATIVE_Y level 0 is incurring lazy initialization."]`
- `warning: [JavaScript Warning: "WebGL warning: generateMipmap: Tex image TEXTURE_CUBE_MAP_POSITIVE_Z level 0 is incurring lazy initialization."]`
- `warning: [JavaScript Warning: "WebGL warning: generateMipmap: Tex image TEXTURE_CUBE_MAP_NEGATIVE_Z level 0 is incurring lazy initialization."]`
- `warning: [JavaScript Warning: "WebGL warning: texSubImage: Alpha-premult and y-flip are deprecated for non-DOM-Element uploads."]`
- `warning: [JavaScript Warning: "WebGL warning: generateMipmap: Tex image TEXTURE_2D level 0 is incurring lazy initialization."]`

### firefox · mobile · static

Tier fallback; 2 run(s). LCP 793 ms, CLS 0, slowest interaction n/a, first paint n/a, 3D at n/a, console messages 0.

| Part of the visit | fps | 95th pct frame (ms) | worst frame (ms) | frames over 50 ms | longest task (ms) |
|---|---|---|---|---|---|
| scrolling the plain page | 130.2 | 13.9 | 41.7 | 0 | 0 |

### firefox · mobile · visit

Tier lite; 2 run(s). LCP 18655 ms, CLS 0, slowest interaction 168 ms, first paint 1363 ms, 3D at 8459 ms, console messages 13.

| Part of the visit | fps | 95th pct frame (ms) | worst frame (ms) | frames over 50 ms | longest task (ms) |
|---|---|---|---|---|---|
| ink show | 5.7 | 1089.3 | 3686.8 | 10 | 0 |
| 3D scene arrives | 6.7 | 3436.8 | 3686.8 | 8 | 0 |
| world loads and warms under the hero | 5.9 | 423.5 | 5585.2 | 7 | 0 |
| rest at the hero | 65.3 | 27.8 | 97.2 | 1 | 0 |
| cut and flight to stealth | 27.9 | 83.3 | 132.1 | 24 | 0 |
| stealth book: every page and the demo | 38.5 | 48.6 | 138.9 | 21 | 0 |
| flight to aurora | 43.8 | 48.6 | 118 | 8 | 0 |
| aurora book: every page and the demo | 40.1 | 34.7 | 131.9 | 20 | 0 |
| flight to java-marking-system | 28.3 | 41.7 | 194.4 | 18 | 0 |
| java-marking-system book: every page and the demo | 37.2 | 48.6 | 131.9 | 18 | 0 |
| flight to skills | 42.8 | 34.7 | 76.4 | 7 | 0 |
| flight to contact | 54.4 | 27.8 | 76.4 | 1 | 0 |
| back to the hero | 55.2 | 27.8 | 55.6 | 1 | 0 |

Messages:
- `warning: [JavaScript Warning: "WEBGL_debug_renderer_info is deprecated in Firefox and will be removed. Please use RENDERER." {file: "http://127.0.0.1:65525/_astro/gpuprobe.worker-C0JKWtqX.js" line: 1}]`
- `warning: [JavaScript Warning: "WebGL context was lost." {file: "http://127.0.0.1:65525/_astro/gpuprobe.worker-C0JKWtqX.js" line: 1}]`
- `warning: THREE.WebGLRenderer: KHR_parallel_shader_compile extension not supported.`
- `warning: [JavaScript Warning: "WebGL warning: generateMipmap: Tex image TEXTURE_CUBE_MAP_POSITIVE_X level 0 is incurring lazy initialization."]`
- `warning: [JavaScript Warning: "WebGL warning: generateMipmap: Tex image TEXTURE_CUBE_MAP_NEGATIVE_X level 0 is incurring lazy initialization."]`
- `warning: [JavaScript Warning: "WebGL warning: generateMipmap: Tex image TEXTURE_CUBE_MAP_POSITIVE_Y level 0 is incurring lazy initialization."]`
- `warning: [JavaScript Warning: "WebGL warning: generateMipmap: Tex image TEXTURE_CUBE_MAP_NEGATIVE_Y level 0 is incurring lazy initialization."]`
- `warning: [JavaScript Warning: "WebGL warning: generateMipmap: Tex image TEXTURE_CUBE_MAP_POSITIVE_Z level 0 is incurring lazy initialization."]`
- `warning: [JavaScript Warning: "WebGL warning: generateMipmap: Tex image TEXTURE_CUBE_MAP_NEGATIVE_Z level 0 is incurring lazy initialization."]`
- `warning: [JavaScript Warning: "WebGL warning: texSubImage: Alpha-premult and y-flip are deprecated for non-DOM-Element uploads."]`
- `warning: [JavaScript Warning: "WebGL warning: generateMipmap: Tex image TEXTURE_2D level 0 is incurring lazy initialization."]`

### firefox · reduced · static

Tier fallback; 2 run(s). LCP 869 ms, CLS 0, slowest interaction n/a, first paint n/a, 3D at n/a, console messages 0.

| Part of the visit | fps | 95th pct frame (ms) | worst frame (ms) | frames over 50 ms | longest task (ms) |
|---|---|---|---|---|---|
| scrolling the plain page | 120.4 | 13.9 | 83.3 | 7 | 0 |

### firefox · reduced · visit

Tier lite; 2 run(s). LCP 14393 ms, CLS 0, slowest interaction 152 ms, first paint 1359 ms, 3D at 7199 ms, console messages 13.

| Part of the visit | fps | 95th pct frame (ms) | worst frame (ms) | frames over 50 ms | longest task (ms) |
|---|---|---|---|---|---|
| 3D scene arrives | 6.7 | 3075.8 | 3381.3 | 7 | 0 |
| world loads and warms under the hero | 3.3 | 1694.2 | 3742.3 | 18 | 0 |
| rest at the hero | 23.4 | 55.5 | 125 | 12 | 0 |
| cut and flight to stealth | 19 | 83.3 | 180.5 | 18 | 0 |
| stealth book: every page and the demo | 24.2 | 83.3 | 118.2 | 48 | 0 |
| flight to aurora | 20.4 | 97.2 | 131.9 | 19 | 0 |
| aurora book: every page and the demo | 24.3 | 69.4 | 111.1 | 46 | 0 |
| flight to java-marking-system | 20.9 | 90.3 | 104.2 | 21 | 0 |
| java-marking-system book: every page and the demo | 24 | 69.4 | 118 | 40 | 0 |
| flight to skills | 22.6 | 90.3 | 104.1 | 22 | 0 |
| flight to contact | 25.9 | 76.4 | 97.2 | 10 | 0 |
| back to the hero | 21.9 | 76.4 | 104.1 | 20 | 0 |

Messages:
- `warning: [JavaScript Warning: "WEBGL_debug_renderer_info is deprecated in Firefox and will be removed. Please use RENDERER." {file: "http://127.0.0.1:50388/_astro/gpuprobe.worker-C0JKWtqX.js" line: 1}]`
- `warning: [JavaScript Warning: "WebGL context was lost." {file: "http://127.0.0.1:50388/_astro/gpuprobe.worker-C0JKWtqX.js" line: 1}]`
- `warning: THREE.WebGLRenderer: KHR_parallel_shader_compile extension not supported.`
- `warning: [JavaScript Warning: "WebGL warning: generateMipmap: Tex image TEXTURE_CUBE_MAP_POSITIVE_X level 0 is incurring lazy initialization."]`
- `warning: [JavaScript Warning: "WebGL warning: generateMipmap: Tex image TEXTURE_CUBE_MAP_NEGATIVE_X level 0 is incurring lazy initialization."]`
- `warning: [JavaScript Warning: "WebGL warning: generateMipmap: Tex image TEXTURE_CUBE_MAP_POSITIVE_Y level 0 is incurring lazy initialization."]`
- `warning: [JavaScript Warning: "WebGL warning: generateMipmap: Tex image TEXTURE_CUBE_MAP_NEGATIVE_Y level 0 is incurring lazy initialization."]`
- `warning: [JavaScript Warning: "WebGL warning: generateMipmap: Tex image TEXTURE_CUBE_MAP_POSITIVE_Z level 0 is incurring lazy initialization."]`
- `warning: [JavaScript Warning: "WebGL warning: generateMipmap: Tex image TEXTURE_CUBE_MAP_NEGATIVE_Z level 0 is incurring lazy initialization."]`
- `warning: [JavaScript Warning: "WebGL warning: texSubImage: Alpha-premult and y-flip are deprecated for non-DOM-Element uploads."]`
- `warning: [JavaScript Warning: "WebGL warning: generateMipmap: Tex image TEXTURE_2D level 0 is incurring lazy initialization."]`

### firefox · slow · static

Tier fallback; 2 run(s). LCP 2259 ms, CLS 0, slowest interaction n/a, first paint n/a, 3D at n/a, console messages 0.

| Part of the visit | fps | 95th pct frame (ms) | worst frame (ms) | frames over 50 ms | longest task (ms) |
|---|---|---|---|---|---|
| scrolling the plain page | 75.8 | 48.6 | 145.8 | 59 | 0 |

### firefox · slow · visit

Tier lite; 2 run(s). LCP 41092 ms, CLS 0, slowest interaction 472 ms, first paint 1633 ms, 3D at 27281 ms, console messages 13.

| Part of the visit | fps | 95th pct frame (ms) | worst frame (ms) | frames over 50 ms | longest task (ms) |
|---|---|---|---|---|---|
| ink show | 104 | 20.8 | 132 | 12 | 0 |
| 3D scene arrives | 8 | 3784.1 | 4332.5 | 9 | 0 |
| world loads and warms under the hero | 9.9 | 104.1 | 5734.6 | 90 | 0 |
| rest at the hero | 21.8 | 97.2 | 152.8 | 24 | 0 |
| cut and flight to stealth | 11.3 | 152.8 | 237.9 | 40 | 0 |
| stealth book: every page and the demo | 13.7 | 125.5 | 404.8 | 118 | 0 |
| flight to aurora | 16.3 | 83.3 | 185.7 | 28 | 0 |
| aurora book: every page and the demo | 14.6 | 111.1 | 353.3 | 108 | 0 |
| flight to java-marking-system | 17.6 | 90.3 | 118.1 | 31 | 0 |
| java-marking-system book: every page and the demo | 15.5 | 125 | 388.8 | 68 | 0 |
| flight to skills | 20.6 | 90.3 | 104.1 | 26 | 0 |
| flight to contact | 23.7 | 83.3 | 111.1 | 17 | 0 |
| back to the hero | 20.4 | 97.2 | 138.9 | 34 | 0 |

Messages:
- `warning: [JavaScript Warning: "WEBGL_debug_renderer_info is deprecated in Firefox and will be removed. Please use RENDERER." {file: "http://127.0.0.1:50388/_astro/gpuprobe.worker-C0JKWtqX.js" line: 1}]`
- `warning: [JavaScript Warning: "WebGL context was lost." {file: "http://127.0.0.1:50388/_astro/gpuprobe.worker-C0JKWtqX.js" line: 1}]`
- `warning: THREE.WebGLRenderer: KHR_parallel_shader_compile extension not supported.`
- `warning: [JavaScript Warning: "WebGL warning: generateMipmap: Tex image TEXTURE_CUBE_MAP_POSITIVE_X level 0 is incurring lazy initialization."]`
- `warning: [JavaScript Warning: "WebGL warning: generateMipmap: Tex image TEXTURE_CUBE_MAP_NEGATIVE_X level 0 is incurring lazy initialization."]`
- `warning: [JavaScript Warning: "WebGL warning: generateMipmap: Tex image TEXTURE_CUBE_MAP_POSITIVE_Y level 0 is incurring lazy initialization."]`
- `warning: [JavaScript Warning: "WebGL warning: generateMipmap: Tex image TEXTURE_CUBE_MAP_NEGATIVE_Y level 0 is incurring lazy initialization."]`
- `warning: [JavaScript Warning: "WebGL warning: generateMipmap: Tex image TEXTURE_CUBE_MAP_POSITIVE_Z level 0 is incurring lazy initialization."]`
- `warning: [JavaScript Warning: "WebGL warning: generateMipmap: Tex image TEXTURE_CUBE_MAP_NEGATIVE_Z level 0 is incurring lazy initialization."]`
- `warning: [JavaScript Warning: "WebGL warning: texSubImage: Alpha-premult and y-flip are deprecated for non-DOM-Element uploads."]`
- `warning: [JavaScript Warning: "WebGL warning: generateMipmap: Tex image TEXTURE_2D level 0 is incurring lazy initialization."]`

### undefined · undefined · undefined

Tier n/a; 1 run(s). LCP n/a, CLS n/a, slowest interaction n/a, first paint n/a, 3D at n/a, console messages 0.

| Part of the visit | fps | 95th pct frame (ms) | worst frame (ms) | frames over 50 ms | longest task (ms) |
|---|---|---|---|---|---|

### webkit · desktop · static

Tier fallback; 2 run(s). LCP 2698 ms, CLS 0, slowest interaction n/a, first paint n/a, 3D at n/a, console messages 0.

| Part of the visit | fps | 95th pct frame (ms) | worst frame (ms) | frames over 50 ms | longest task (ms) |
|---|---|---|---|---|---|
| scrolling the plain page | 14.4 | 31 | 215 | 121 | 0 |

### webkit · desktop · visit

Tier n/a; 2 run(s), **2 failed**: locator.click: Timeout 30000ms exceeded.. LCP n/a, CLS n/a, slowest interaction n/a, first paint n/a, 3D at n/a, console messages 0.

| Part of the visit | fps | 95th pct frame (ms) | worst frame (ms) | frames over 50 ms | longest task (ms) |
|---|---|---|---|---|---|

### webkit · mobile · static

Tier fallback; 2 run(s). LCP 2179 ms, CLS 0, slowest interaction n/a, first paint n/a, 3D at n/a, console messages 0.

| Part of the visit | fps | 95th pct frame (ms) | worst frame (ms) | frames over 50 ms | longest task (ms) |
|---|---|---|---|---|---|
| scrolling the plain page | 8.1 | 163 | 217 | 83 | 0 |

### webkit · mobile · visit

Tier lite; 2 run(s). LCP 10500 ms, CLS 0, slowest interaction 352 ms, first paint 1489 ms, 3D at 5249 ms, console messages 0.

| Part of the visit | fps | 95th pct frame (ms) | worst frame (ms) | frames over 50 ms | longest task (ms) |
|---|---|---|---|---|---|
| ink show | 4.1 | 640 | 902 | 29 | 0 |
| 3D scene arrives | 2 | 777 | 902 | 4 | 0 |
| world loads and warms under the hero | 3.6 | 495 | 557 | 17 | 0 |
| rest at the hero | 4 | 345 | 372 | 10 | 0 |
| cut and flight to stealth | 3.4 | 539 | 596 | 16 | 0 |
| stealth book: every page and the demo | 5.1 | 230 | 568 | 59 | 0 |
| flight to aurora | 4.5 | 446 | 565 | 20 | 0 |
| aurora book: every page and the demo | 4.7 | 258 | 449 | 51 | 0 |
| flight to java-marking-system | 4.4 | 398 | 544 | 17 | 0 |
| java-marking-system book: every page and the demo | 4.3 | 254 | 449 | 36 | 0 |
| flight to skills | 4.5 | 268 | 393 | 20 | 0 |
| flight to contact | 5.1 | 202 | 334 | 24 | 0 |
| back to the hero | 4.4 | 218 | 439 | 21 | 0 |

### webkit · reduced · static

Tier fallback; 2 run(s). LCP 1585 ms, CLS 0, slowest interaction n/a, first paint n/a, 3D at n/a, console messages 0.

| Part of the visit | fps | 95th pct frame (ms) | worst frame (ms) | frames over 50 ms | longest task (ms) |
|---|---|---|---|---|---|
| scrolling the plain page | 44.2 | 31 | 202 | 5 | 0 |

### webkit · reduced · visit

Tier lite; 2 run(s). LCP 1618 ms, CLS 0, slowest interaction 168 ms, first paint 1379 ms, 3D at 4544 ms, console messages 0.

| Part of the visit | fps | 95th pct frame (ms) | worst frame (ms) | frames over 50 ms | longest task (ms) |
|---|---|---|---|---|---|
| 3D scene arrives | 2 | 866 | 899 | 3 | 0 |
| world loads and warms under the hero | 3.2 | 634 | 651 | 15 | 0 |
| rest at the hero | 5 | 256 | 285 | 11 | 0 |
| cut and flight to stealth | 4.1 | 438 | 503 | 10 | 0 |
| stealth book: every page and the demo | 6.8 | 190 | 252 | 73 | 0 |
| flight to aurora | 5.1 | 253 | 276 | 14 | 0 |
| aurora book: every page and the demo | 6.9 | 201 | 276 | 70 | 0 |
| flight to java-marking-system | 4.4 | 270 | 314 | 13 | 0 |
| java-marking-system book: every page and the demo | 6.6 | 205 | 274 | 49 | 0 |
| flight to skills | 5.9 | 202 | 203 | 16 | 0 |
| flight to contact | 7 | 219 | 251 | 20 | 0 |
| back to the hero | 5.9 | 207 | 215 | 17 | 0 |

### webkit · slow · static

Tier fallback; 2 run(s). LCP 4139 ms, CLS 0, slowest interaction n/a, first paint n/a, 3D at n/a, console messages 0.

| Part of the visit | fps | 95th pct frame (ms) | worst frame (ms) | frames over 50 ms | longest task (ms) |
|---|---|---|---|---|---|
| scrolling the plain page | 16.5 | 67 | 355 | 153 | 0 |

### webkit · slow · visit

Tier n/a; 2 run(s), **2 failed**: locator.click: Timeout 30000ms exceeded.. LCP n/a, CLS n/a, slowest interaction n/a, first paint n/a, 3D at n/a, console messages 78.

| Part of the visit | fps | 95th pct frame (ms) | worst frame (ms) | frames over 50 ms | longest task (ms) |
|---|---|---|---|---|---|

Messages:
- `error: THREE.GLTFLoader: Couldn't load texture blob:http://127.0.0.1:50388/377f3eb0-80d4-4919-91d3-6aa1baef24bb`
- `error: THREE.GLTFLoader: Couldn't load texture blob:http://127.0.0.1:50388/2ee6f2c9-3014-4150-beb2-31235f073db1`
- `error: THREE.GLTFLoader: Couldn't load texture blob:http://127.0.0.1:50388/53d313de-caf9-4851-8397-78acd7549aab`
- `error: THREE.GLTFLoader: Couldn't load texture blob:http://127.0.0.1:50388/2791f8c0-e782-4e12-bae6-633c13377642`
- `error: THREE.GLTFLoader: Couldn't load texture blob:http://127.0.0.1:50388/201a26f9-a159-4742-a3b7-ba75148a8f5d`
- `error: THREE.GLTFLoader: Couldn't load texture blob:http://127.0.0.1:50388/0ce63915-2e74-49bc-ae44-41a1d157cd78`
- `error: THREE.GLTFLoader: Couldn't load texture blob:http://127.0.0.1:50388/57e651ac-1490-449a-b85f-e5525bf41d1c`
- `error: THREE.GLTFLoader: Couldn't load texture blob:http://127.0.0.1:50388/07e17abc-234d-4952-8467-13dcd4a9b248`
- `error: THREE.GLTFLoader: Couldn't load texture blob:http://127.0.0.1:50388/b44eeb17-543a-4e9b-bb8d-d7f1bb49f367`
- `error: THREE.GLTFLoader: Couldn't load texture blob:http://127.0.0.1:50388/e363caa5-7fa6-4eb2-9305-b2267e804f16`
- `error: THREE.GLTFLoader: Couldn't load texture blob:http://127.0.0.1:50388/f4ab06c1-9cde-4c1e-a822-b9869ac4a5d4`
- `error: THREE.GLTFLoader: Couldn't load texture blob:http://127.0.0.1:50388/6fb580b6-6098-4ae0-bad8-eae7dd291a20`
- `error: THREE.GLTFLoader: Couldn't load texture blob:http://127.0.0.1:50388/b0b1635f-4bbf-42f7-a505-04f9a297dde5`
- `error: THREE.GLTFLoader: Couldn't load texture blob:http://127.0.0.1:50388/74fe3ee0-ab8b-4d56-9504-13cd6b4b9fe9`
- `error: THREE.GLTFLoader: Couldn't load texture blob:http://127.0.0.1:50388/b54fa90f-54b0-4dc2-b10a-7b7df4fbca1b`
- `error: THREE.GLTFLoader: Couldn't load texture blob:http://127.0.0.1:50388/6957aec0-362c-4a08-ab17-81bda69734de`
- `error: THREE.GLTFLoader: Couldn't load texture blob:http://127.0.0.1:50388/4d89a6f1-b7a2-48e0-a8fe-3284c00af92b`
- `error: THREE.GLTFLoader: Couldn't load texture blob:http://127.0.0.1:50388/9d6410b3-012c-47cd-80c3-1a6b499505ab`
- `error: THREE.GLTFLoader: Couldn't load texture blob:http://127.0.0.1:50388/8ff6db66-304f-4f26-9293-f34a5603c2bf`
- `error: THREE.GLTFLoader: Couldn't load texture blob:http://127.0.0.1:50388/15ff3784-27cd-4826-a4d5-6561db0665c3`
