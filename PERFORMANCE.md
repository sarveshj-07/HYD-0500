# HYD-0500 · Phase 8 measurements

The comparison uses the production build at `8add89a` and the Phase 8 candidate. Both ran on the same four-CPU cloud machine with Chromium 156 and ANGLE Vulkan SwiftShader. No physical GPU was exposed. The numbers describe software rendering on this host. They cannot certify either the 60 fps laptop or the 30 fps phone requirement. See [README](README.md#verify-phase-8) for commands.

## HITEC City

1280 × 800 browser, device pixel ratio 1, 78.383232° E, 17.448967° N, zoom 16.55, pitch 55°, bearing −32°. Cinematic selected, clock at 08:30 IST, full city, traffic on, no camera movement. The test waited for building tiles and traffic to load, closed the controls, waited 5.3 seconds, reset counters and sampled for 6.5 seconds. Counts are from the last completed frame. Traffic routes are sampled, so repeated runs vary.

**High** preserves the original resolution, simulated count and shadow pass. **Auto** lowered this software renderer to Low. Its extra savings include lower resolution, fewer journeys and disabled shadows, atmosphere and pulses.

| Metric | Phase 7 | Phase 8 High | Phase 8 Auto |
| --- | ---: | ---: | ---: |
| Backing surface, px | 1280 × 686 | 1280 × 686 | 921 × 493 |
| Cars + pedestrians | 158 + 71 | 158 + 71 | 55 + 25 |
| Mean fps | 15.16 | 19.68 | 34.74 |
| Frame intervals sampled | 92 | 121 | 219 |
| Median interval, ms | 69.3 | 52.1 | 23.2 |
| 95th percentile interval, ms | 80.8 | 65.7 | 45.0 |
| Draw calls, complete frame | 154 | 152 | 136 |
| Submitted triangles, complete frame | 123,307 | 54,545 | 34,012 |
| Building draw calls including shadows | 24 | 22 | 11 |
| Building triangles including shadows | 97,248 | 30,964 | 15,095 |
| Building footprint fragments submitted | 4,266 | 1,280 | 1,238 |
| Loaded building tiles | 12 | 12 | 12 |
| Median building pass, ms | 13.16 | 10.09 | 4.78 |
| Median traffic pass, ms | 12.15 | 3.43 | 1.28 |
| Full-screen grid and fog passes | 2 | 2 | 0 |
| Settled main-thread tasks over 50 ms | 0 | 0 | 0 |

The submitted footprint count changes because offscreen buildings are culled within each tile. The stored source geometry is unchanged. The monitor counts actual GL submissions including clipping masks. Triangle and pass counts indicate work avoided before rasterization. Fragment overdraw was not measured directly. GPU pass times come from nonblocking timer queries with zero disjoint samples.

A separate 6.5-second Chromium timeline trace compared the same traffic load at High. The higher frame rate also produced more frames to collect allocations from.

| Renderer main thread | Before | High |
| --- | ---: | ---: |
| Frame intervals | 90 | 110 |
| Minor garbage collections | 7 | 8 |
| Minor collections per 100 intervals | 7.78 | 7.27 |
| Longest minor collection, ms | 1.58 | 4.11 |
| Major collections | 0 | 0 |

The largest collection increased in this sample. Neither trace showed a 50 ms collection. Journey slot reuse removes per-trip geometry allocation on path refresh. The test does not establish a universal bound on collection pauses.

## Compact touch layout

A second paired run used the same HITEC location, time and traffic inputs with a 390 × 844 CSS pixel viewport, touch emulation and device pixel ratio 2. Both runs used the default Clean mode and a 585 × 1,059 backing surface. Auto started on Medium with 149 journeys and raised to High with the original 229 journeys before sampling. The old profiler did not record Clean mode frame times, so an independent hook sampled the first indexed draw per animation frame on both builds. The panning test was active in a separate browser during both runs.

| Metric | Phase 7 | Phase 8 Auto |
| --- | ---: | ---: |
| Mean fps | 24.68 | 36.24 |
| Median interval, ms | 31.4 | 22.1 |
| 95th percentile interval, ms | 102.6 | 50.4 |
| Complete frame draws | 106 | 104 |
| Complete frame triangles | 67,697 | 25,085 |
| Building draws | 14 | 12 |
| Building triangles | 50,174 | 10,170 |
| Median building pass, ms | 7.06 | 4.94 |
| Median traffic pass, ms | 11.37 | 3.09 |

## Startup and delivery

| Bytes unless noted | Phase 7 | Phase 8 |
| --- | ---: | ---: |
| Main startup JS, gzip | 247,601 | 245,024 |
| Main startup JS with available compression | 247,601 gzip | 219,035 Brotli and identity |
| Startup workers, gzip | 132,312 | 132,312 |
| Startup JS including workers, gzip | 379,913 | 377,336 |
| Deferred controls, gzip | 19,912 | 21,524 |
| Deferred Three.js and visual passes, gzip | 146,271 | 149,517 |
| Dedicated mesh preparation worker, gzip | 0 | 1,388 |
| Analysis worker entry, gzip | 7,593 | 6,306 |
| Optional traffic, reach and query worker chunks, gzip | Included | 522 / 845 / 704 |
| Web fonts transferred | 0 | 0 |
| Application-managed visited range cache | None | Up to 384 entries |
| Versioned archive and hashed asset max-age | Revalidate | 31,536,000 s |

The build fails at 250,000 gzip bytes on the main thread including the automatic MapLibre import. Counting the two startup workers exceeds that number. The Brotli row uses generated file lengths and the identity size for small files, excluding HTTP headers. Deferred code grew as platform data moved out of startup and geometry, quality and monitoring logic was added.

Three paired cold navigations at 1280 × 800 used a 9 Mbps download, 1.5 Mbps upload and 50 ms latency. Each row reports the median of three values. Timings end 350 ms after the splash becomes hidden. The map mark requires a rendered center and at least 60% of the initial tile requests. Phase 8 also waits for the startup shader queue to drain.

| Fast 4G | Phase 7 | Phase 8 |
| --- | ---: | ---: |
| First meaningful map, ms | 1,549 | 1,725 |
| Map loads, individual runs in ms | 1,482 / 1,788 / 1,549 | 1,994 / 1,725 / 1,566 |
| Initial map completion, ms | 2,004 | 1,728 |
| Tasks over 50 ms per navigation | 6 | 6 |
| Longest task per navigation, ms | 389 | 252 |
| Total duration of long tasks, ms | 1,139 | 754 |

The median first map regressed by 176 ms. All three paired Phase 8 loads were below two seconds, with only 6 ms of margin in one trial. An earlier run during concurrent stress testing reached 2.239 seconds. The 50 ms startup budget remains unmet. Tracing identified WebGL context creation, program linking and the initial MapLibre render as major blocking operations.

## Ten-minute panning test

Both runs used 834 × 560, Clean, reduced motion, the HITEC camera, and a repeated out-and-back path into adjacent tiles. Each used 60 warm-up moves and 600 measured camera updates, one per second. Each step moved 0.002° longitude and −0.0006° latitude. Every 30 steps the camera returned to the origin. At one-minute intervals the test collected garbage, sampled the page heap and DOM through DevTools and recorded WebGL object creations minus deletions. The Phase 8 run used the renderer and tile-disposal changes before the subsequent mesh decoding worker, startup scheduling and minor panel refinements.

| Metric | Phase 7 start → end | Phase 8 start → end |
| --- | ---: | ---: |
| JS heap, KiB | 16,861 → 17,432 | 13,616 → 14,273 |
| Heap change, KiB | +571 | +657 |
| Backing storage, KiB | 27,037 → 27,035 | 15,172 → 15,170 |
| GL buffers | 669 → 669 | 621 → 621 |
| GL vertex arrays | 222 → 222 | 174 → 174 |
| GL textures | 76 → 76 | 76 → 76 |
| GL programs | 19 → 19 | 19 → 19 |
| DOM nodes | 1,616 → 1,616 | 1,659 → 1,659 |
| JS listeners | 179 → 179 | 184 → 184 |

Phase 8 post-GC heap samples in KiB from minute 0 through minute 10 were 13,616, 13,837, 14,053, 14,125, 14,044, 14,088, 14,142, 14,193, 14,258, 14,275 and 14,273. The final heap and backing store were smaller than the baseline. The heap did grow during the trial. Stable GL and DOM counts and the last three samples are encouraging, but do not prove zero growth. These measurements exclude worker heaps, disk cache and driver-internal allocations.

Separate browser checks verified manual quality changes, stored preferences, a synthetic hidden/visible transition and zero extra indexed draws over 1.7 seconds in idle Clean mode. Visited city and building byte ranges replayed while offline with matching status 206, range headers and body checksums. An offline cold load of the whole app is outside the cache's scope.

### Final release repeat

The separate `npm run profile -- pan` check repeated all 600 camera moves on the release build with the new mesh worker. Its private Chromium profile has a different starting heap from the paired automation above. Compare samples within each run.

| Resource | Warm start | Minute 10 |
| --- | ---: | ---: |
| Post-GC JS heap, bytes | 11,837,840 | 12,487,344 |
| Backing storage, bytes | 15,919,437 | 15,917,029 |
| GL buffers / vertex arrays | 621 / 174 | 621 / 174 |
| GL textures / programs | 76 / 19 | 76 / 19 |
| DOM nodes / event listeners | 1,657 / 172 | 1,657 / 172 |
| Active building tiles / outstanding requests | 7 / 0 | 7 / 0 |

The JS heap samples from minute 0 to minute 10 in KiB were 11,560, 11,789, 11,993, 12,048, 11,973, 12,030, 12,075, 12,128, 12,193, 12,201, 12,195. The final change was **+649,504 bytes** (634.3 KiB). All 11 checkpoints had identical GL counts, DOM counts and listener counts. Heap values leveled off in the final two minutes. A zero-growth guarantee remains unverified.

## Lighthouse 13.0.1

The final paired audits loaded the unmodified root URL on fresh local production previews, with the default mobile throttling and the desktop preset. Both builds used the same Chromium software renderer and default visual preferences. The browser flags in this isolated runner were `--headless --no-sandbox --enable-unsafe-swiftshader --use-angle=swiftshader --disable-dev-shm-usage`. The [local commands](README.md#verify-phase-8) leave sandboxing and hardware acceleration at normal settings.

| Metric | Mobile before | Mobile after | Desktop before | Desktop after |
| --- | ---: | ---: | ---: | ---: |
| Performance | 60 | 64 | 48 | 54 |
| Accessibility | 96 | 100 | 96 | 100 |
| Best Practices | 100 | 100 | 100 | 100 |
| First contentful paint, ms | 2,371 | 2,181 | 518 | 488 |
| Largest contentful paint, ms | 2,967 | 2,785 | 2,902 | 2,288 |
| Speed Index, ms | 4,336 | 3,734 | 2,471 | 2,022 |
| Total blocking time, ms | 3,460 | 2,159 | 2,158 | 1,818 |
| Main thread work, ms | 8,786 | 6,029 | 5,042 | 4,054 |
| Bytes recorded in the audit | 4,610,545 | 2,636,048 | 6,452,691 | 3,062,314 |

The altitude meter now sits inside a semantic definition list description, clearing the accessibility failure. The performance score is below 90 on both presets. Much of the remaining time is spent creating a WebGL context and preparing the initial map on SwiftShader. Lighthouse counts resources observed during its own recording window, including partial archive responses. That total is distinct from the JS bundle limit. The loading UI is eligible for paint metrics. Use the separate first-map mark to assess geographic content.

Earlier isolated trials scored 61 → 63 on mobile and 49 → 53 on desktop. The first standalone baseline mobile run scored 63. The table uses the last matched pair for each preset. The shorter before/after comparisons are sensitive to machine load.

## Validation

Browser regression checks covered picking, camera controls, the HUD, overview, mobile bottom sheet, sharing, analysis and recovery from failed local data requests. A separate run verified development mode.

The phase adds six tests for quality decisions, journey slot equivalence against the actual intro asset, partial-response storage and fallback, and cancellation of pending GPU fences. All 44 tests, strict type checking, archive integrity checks, production range checks and the local graph benchmarks passed. The graph benchmark's slowest measured route was 109.7 ms. Its slowest 20-minute isochrone was 81.5 ms. These are warm computations, excluding HTTP and first indexing.
