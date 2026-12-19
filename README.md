# HYD-0500 · Hyderabad

Phase 8 uses strict TypeScript and Vite. MapLibre GL JS renders the city and adaptive labels. Three.js renders extruded buildings, elevated transit and visual effects on the same WebGL 2 canvas. Vercel serves the app and supporting files. Cloudflare R2 serves one versioned PMTiles archive over HTTP byte ranges. A clean local build can use the two bundled archives without any cloud accounts. No live map API, external glyph server, access token or tile server is needed.

**[Deploy to Vercel and Cloudflare R2](DEPLOY.md)** covers the private GitHub repository, first upload, environment variables, CORS, preview URLs, custom domains and data updates.

## Run the map

Use Node.js 24 LTS and npm in the project directory.

```sh
npm install && npm run build
npm run preview
```

Open the local URL printed by Vite. Use `npm run dev` for development with hot reload. It reassembles the snapshot before serving. Use HTTP even for local testing because PMTiles requires range requests. When a reverse proxy preserves a custom Host header, export its exact trusted hostname in `__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS` before starting Vite. Keep host validation enabled.

- Pan by dragging or using arrow keys while the map is focused. Scroll, pinch or use the + and − buttons to zoom. Right-drag vertically to pitch and horizontally to rotate. On touchscreens use two fingers. With the keyboard hold Shift while using the arrow keys.
- The compass levels the view and points north. The target button or Home returns to the initial view near Hussain Sagar. Use ? for shortcuts. The status bar follows the camera. Layers changes the map contents and window lighting. Map info shows live rendering counts. Escape closes either drawer.
- A progress screen covers initialization. A WebGL 2 failure displays recovery instructions. Reduced-motion preferences disable the reveal animation and camera button transitions. Screen width determines the initial longitude to keep the lake in view.

## Phase 8 · Graphics, caching and profiling

See [the measurements](PERFORMANCE.md) for the paired measurements, hardware limits and test conditions. The frame targets are 60 fps on a laptop and 30 on a phone. All quality thresholds, settings, delivery limits and benchmark camera coordinates live in `src/config.mjs`.

### Quality and rendering

Open **Layers → Quality** or press L and Tab to the selector. Auto shows its effective setting beside the label. The choice is local to this browser and is excluded from shared links. Clean and reduced motion still suppress cinematic animation at every quality. Animated routes and an explicitly running simulation can continue to use the renderer.

| Setting | Linear display resolution | Simulated traffic budget | Shadows and Cinematic effects |
| --- | ---: | ---: | --- |
| High | 100% | 100% | Full-resolution projection, grid, haze, road pulses, water and reveal |
| Medium | 86% | 65% | Reduced-resolution projection, road pulses and moving water |
| Low | 72% | 35% | No projected shadows, full-screen passes, moving water or road pulses |

The starting device pixel ratio is capped at 2 on desktop and 1.5 on compact or coarse-pointer displays. The engine projects shadows onto the shared framebuffer, so they use the same linear resolution as the map. Windows, labels, station platforms, roads, selection and route geometry stay available. Simulated counts also depend on hour, connected streets, CPU count and memory hints.

Auto starts on High for desktop and Medium for compact screens. Each sample covers at least eight active frame intervals and 890 ms. Two consecutive windows over 113% of the frame budget lower quality one step. Five consecutive windows within 103.5% raise it one step. The tolerance accommodates vsync jitter. A pause or a gap over 360 ms resets the history. A static map resumes sampling on its next movement or animation. There is no synthetic rendering loop to test for headroom.

- Tile workers merge walls and roofs. They return the source triangle ranges for picking and bounds for culling. A reusable 16- or 32-bit index buffer per visible tile contains just the buildings intersecting the camera frustum including their projected shadows. Exiting tiles drop both the mesh and its picking data. Shared shader materials and the global icon atlas live until renderer teardown. MapLibre manages its own bounded native cache.
- The instanced traffic pass recycles one slot per journey. The current segment is copied only on an edge change. A single short-lived worker decodes the static road and water mesh and packs its culling bounds. Query, isochrone and simulation code load on demand in the analysis worker.
- The build checks the pinned MapLibre source before applying the startup optimizations in `scripts/engine.mjs`. These avoid redundant canvas allocations and defer shader diagnostics and location lookups behind nonblocking WebGL fences while the splash is visible. Recheck the transform and smoke-test a production build when upgrading MapLibre.
- The build uses named Three.js imports and defers the engine, its worker and the profiler. Only the map engine, shader library and immediate shell imports are preloaded. The loading layout is inlined. The UI uses system fonts. MapLibre rasterizes only requested local glyphs into its atlas. There are no downloadable font files to subset or preload.

### Verify Phase 8

1. Run `npm install && npm run build` and `npm run preview`. Visit the printed URL with `?debug=1`. Use `?debug=1&profile=hitec` for the dense benchmark view. The **Frame monitor** heading collapses the panel. Query parameters are removed from copied links for these two switches.
2. Choose each quality, reload, and check the displayed pixel ratio. In Time set 08:30 IST and enable the simulated traffic layer. Switch between High and Low and compare counts, shadows and frame time. Return to Auto and pan or orbit. To test a raise, maintain smooth motion on a faster device.
3. Choose Clean, stop traffic and camera motion, and wait for tile loads to settle. The counter should show idle until a real update. Switch tabs and return. Repainting pauses while hidden and resumes on visibility. The monitor samples twice per second without requesting a frame.
4. The monitor counts submitted GL draws and triangles across MapLibre and Three. Frame time is the mean interval between active frames. Browser JS heap is shown only where exposed. Tile data estimates CPU buffers and picking records. Neither value is total GPU memory. City, building, mesh and search timings include worker round trips. Analysis separates computation from data loading. A dash means that stage has no sample yet.
5. Inspect the Network and Application panels on localhost or HTTPS. Reload after the first service worker activation, then pan away and return. Check the archive revision, `Range`, HTTP 206, `Content-Range`, and entries in the `hyd-ranges:` cache. Keep browser caching enabled. A fresh request with cache disabled intentionally bypasses cached data.

For repeatable tests, keep the production preview running in another terminal. The optional profiler uses Chromium and a private DevTools pipe. Set `CHROME_PATH` if the executable is not named `chromium`. The default origin is `http://127.0.0.1:4173/`. Supply a different local preview URL as the next argument when needed.

```sh
npm run profile -- startup
npm run profile -- high
npm run profile -- auto
npm run profile -- mobile
npm run profile -- pan
```

Startup applies a 9 Mbps download rate and 50 ms latency. High and Auto report the same HITEC view with the 08:30 simulation. Mobile emulates a touch viewport and reports the interval between frames that submitted indexed geometry. Pan runs for ten minutes after its warm-up and prints one JSON row per minute. It forces garbage collection at a repeatable camera position and counts GL objects, DOM nodes, listeners and heap bytes. These are lab checks. Actual hardware and browser configurations matter.

Lighthouse is optional and runs independently of the application dependencies. Run each command against the same preview URL.

```sh
export CHROME_PATH=/usr/bin/chromium
npm exec --yes --package=lighthouse@13.0.1 -- lighthouse http://127.0.0.1:4173/ --only-categories=performance,accessibility,best-practices --chrome-flags="--headless" --output=json --output-path=./work/mobile.json
npm exec --yes --package=lighthouse@13.0.1 -- lighthouse http://127.0.0.1:4173/ --preset=desktop --only-categories=performance,accessibility,best-practices --chrome-flags="--headless" --output=json --output-path=./work/desktop.json
```

### New files in Phase 8

| Files | Purpose |
| --- | --- |
| `scripts/engine.mjs`, `src/core/compile.ts` | MapLibre startup scheduling |
| `src/core/quality.ts`, `src/core/resolution.ts`, `src/core/telemetry.ts` | Frame budgets, persisted settings and worker measurements |
| `src/ui/debug.ts`, `src/ui/debug.css`, `scripts/profile.mjs` | Live readout and local Chromium measurements |
| `src/workers/mesh.ts`, `src/layers/journeys.ts`, `src/utils/camera.ts` | Geometry preparation, simulation slot pool and startup camera parsing |
| `src/workers/ranges.js`, `scripts/compress.mjs`, `scripts/delivery.mjs` | Visited byte ranges, revisioned assets, Brotli and preview headers |
| `test/delivery.test.mjs`, `test/quality.test.mjs`, `PERFORMANCE.md` | Regression checks and results |

## Phase 7 HUD and sharing

Open the plain preview URL on a desktop with Cinematic selected to see the introduction. A shared link, a profiling URL, Clean, a compact or coarse-pointer screen, or a reduced-motion preference skips it. To see it again, select Cinematic and reopen the plain URL without a fragment or query string.

### How to verify

| Control | Check |
| --- | --- |
| Camera instruments | Pan, zoom, tilt, rotate and resize. The footer tracks center latitude and longitude, zoom, pitch, heading clockwise from north, vertical field of view and camera height above the map plane. Reset north with the compass. |
| Altitude ruler and scale | The cyan marker moves along a logarithmic ruler from 10 m to 100 km, with a long tick at each factor of ten. At the same target, zoom and viewport, tilting from 0° to 60° halves camera height. The scale bar samples ground distance at its actual screen row. |
| Overview | Click or tap on the overview to jump. The magenta outline follows the projected viewport. The ring marks the map center and the pointer shows the heading. For keyboard navigation, focus the map inside Overview, move the cross with the arrows and press Enter to jump or Escape to cancel. The header collapses it. |
| Mobile | Start with a fresh mobile browser. Clean is the default, and the legend and overview start collapsed. Tap a feature to open its bottom sheet. Tap the handle or swipe down to collapse it, swipe up to expand it, or swipe down again to dismiss it. Route and Reach can start from the sheet. |
| Intro | With no input, watch Rails, Roads, Buildings, then People and cars. Try dragging the map while the sequence is running. The gesture takes effect immediately. Skip, a pointer press, wheel movement, touch, a key or a camera move ends the sequence. The intro does not move the camera or change saved layer preferences. |
| Share | Pick a feature, change the time and opacity, then use **Share**. Open the link in a second tab. Check the camera, layer settings, IST time, name, card and magenta highlight. Repeat with a trip, reach bands or a query. When clipboard access is unavailable, the button opens a selectable link. |

MapLibre supplies the vertical FOV and camera position. Altitude subtracts the camera target elevation. This is a virtual height above a flat map. The HUD samples at most once per 64 ms during continuous movement, flushes at the end of a move and remeasures on resize. The FOV generally stays constant during zooming. Four unprojected viewport corners map into the same north-up Mercator space as the overview image. The outline clips at the edge of the dataset. The overview is a fixed OSM reference image and remains available even if every main map layer is hidden.

### View links

The address bar updates after camera and control changes using `history.replaceState`. Share takes an immediate snapshot and removes the profiling query. The versioned URL fragment holds the camera, eight layer switches and their slider levels, IST minute, window override, visual mode, simulation playback, selected feature reference and any active analysis inputs. The fragment stays in the browser. Anyone with the link can see its coordinates, including route points. Copying a link does not grant access to a private host.

The receiving tab opens at the saved minute on the current Hyderabad calendar day. Use **Time → Use current time** to resume the clock. Route, reach and query results are recomputed locally. A feature reference stores a numeric ID, type, source zoom and location. The app resolves attributes from its local directory, mapped sites or a worker reading the relevant PMTiles records. A feature does not need to be inside the current viewport to restore its card. Links do not store screenshots, feature names, search text, generated agent positions or panel geometry. Camera bounds and different viewport shapes can change the visible extent. Reduced motion takes priority over animation settings. Invalid parameters fall back to local defaults. A changed dataset can make a saved selection unavailable.

### Loading, empty results and recovery

- The startup screen reports map progress, unsupported WebGL and archive failures. During use, short operations complete silently and slower reads show a loading message. An interrupted read cannot overwrite a more recent selection or analysis request.
- Search distinguishes pending, missing data and no matches. Type again after a failure or open bookmarks. Selecting empty map space, selecting an unavailable shared feature and turning all layers off each show a reason. The building panel distinguishes hidden layers, insufficient zoom, pending tiles, empty geometry and unavailable data.
- Overview can retry a failed image fetch. A road card reports a pending or unavailable full-street highlight. Reselect the street to retry. Failed analysis requests offer **Retry**. A zero-match query suggests changing the filters. The traffic panel distinguishes insufficient zoom, zero opacity, no connected streets and loading failures.
- To exercise these states, block the overview image, search data or drive graph individually in browser developer tools, then unblock and retry. A missing 3D asset leaves the native map available with a warning. Reload after restoring the asset. The application needs a browser supporting WebGL 2, module workers, DecompressionStream and modern AbortSignal APIs.

### Generated assets

| File | Bytes | Source |
| --- | ---: | --- |
| `data/overview.png` | 53,959 | A 448 × 376 local raster derived from OSM arterial roads, metro lines, parks and water |
| `data/intro.bin` | 24,516 | Gzipped, reproducibly sampled trajectories for 152 simulated cars and 68 pedestrians near the initial view |

Both are committed. There are no new dependencies, keys or manual downloads. The opening animation reads a short local sample. The full walking and driving networks remain deferred until needed by an analysis tool or the traffic switch. The intro ends with simulated traffic off. A saved visual preference can override the device default. Mobile rendering caps the pixel ratio at 1.5.

To regenerate just these files, first have `work/city.geojsonl`, `data/snapshot/roads.bin.0` and `data/walk.bin` from the same snapshot. The full `npm run data:generate` command includes this step.

```sh
node src/data/overview.mjs
npm run build
```

### Phase 7 measurements

The production build passed 38 tests. Initial main-thread JavaScript including MapLibre measured **247,601 bytes gzip** against the 250,000-byte limit. Startup workers add 132,312 bytes, bringing the combined figure to 379,913 bytes. The controls, Three.js and selection worker load separately at 19,912, 146,271 and 8,667 bytes gzip respectively.

Chromium at 1280 × 800 with simulated 9 Mbps download and 50 ms latency reported the first meaningful map at 1.477 s and MapLibre load at 1.930 s. The longest observed startup task was 306 ms, above the 50 ms target. At 78.47000° E, 17.41000° N the measured altitude changed from 2,343 m at zoom 15 to 1,171 m at zoom 16, then 586 m after pitching to 60°. A −45° bearing displayed 315°. Resizing to 1100 × 640 changed the last altitude to 443 m.

The HITEC City profile in Cinematic with 08:30 IST shadows and 229 simulated journeys averaged 15.3 fps over 90 intervals using CPU-based Vulkan SwiftShader. The last frame had 154 draws and 123,109 submitted triangles. No main-thread long tasks appeared in the settled sample. Hardware laptop and phone frame targets remain unverified. Touch checks used browser emulation. The ten-minute test in Phase 6 predates these HUD changes.

### New files in Phase 7

- `src/data/overview.mjs` produces the two assets listed above.
- `src/ui/hud.ts`, `src/ui/hud.css`, `src/ui/minimap.ts`, `src/ui/sheet.ts` and `src/ui/intro.ts` handle the instruments and responsive controls.
- `src/ui/share.ts`, `src/ui/feedback.ts`, `src/utils/view.ts`, `src/utils/overview.mjs`, `src/utils/tile.ts` and `src/workers/selection.ts` handle state, status, projection and selection lookup.
- `test/hud.test.mjs` checks coordinate inversion, altitude scaling, real snapshot records, simulated paths, link round trips and malformed inputs.

## Phase 6 analysis tools

All analysis uses the committed snapshot. SunCalc 2.1.4 is the only new dependency. The browser starts a module worker on first use of a graph or query. Computation, graph decompression, connectivity, spatial indexing, pathfinding, field rasterization and agent sampling run there. The UI transfers typed arrays to WebGL, tracks the camera and computes one sun vector per time change. Closing a tool clears its points and results. Changing the time or toggling traffic persists until changed again or the page reloads.

| Tool | How to verify |
| --- | --- |
| **Route** · R | Click two streets or choose **Route from here** on a feature card and pick a destination. Compare Fastest with Shortest and Drive with Walk. Drag a pin, reverse the trip or insert up to four intermediate stops. **Fit** shows as much as the city bounds permit. On long routes an endpoint can fall outside the view. Select its coordinates to zoom to it and choose a replacement. The distance and estimated duration change with the route. The magenta path flows in Cinematic and remains static in Clean. |
| **Reach** · G | Click a street or use **Isochrone from here**. The 5, 10 and 20 minute bands are light pink, magenta and violet. Try the HITEC City bookmark, place the origin near the station and compare Walk with Metro. Metro should add reachable streets near other stops. Drag the origin to recalculate. |
| **Query** · Q | Run the initial hospitals within 500 m of metro stations query. This snapshot returns 243 records. Choose Roads by lanes and select at least four lanes for 1,077 ways. Road bridges returns 1,679 ways. The rest of the map fades. The count covers all of Hyderabad inside the dataset, including results outside the viewport. |
| **Time** · T | At HITEC City, move the IST slider from 08:30 to 16:30 to see shadows reverse direction. At 21:40 inspect the windows with Layers → Windows on Auto. **Use current time** follows the live India clock. Enable **Simulated traffic** to see cars and pedestrians. Compare the counts around 03:00 and 09:00 and try Pause. |

For keyboard placement, tab to the map, move the cursor with W A S D and press Enter. Alternatively, pan with the arrows and activate **Use map center**. Tab to a pin to move it with the arrows, holding Shift for smaller increments. The arrow in the panel heading hides its controls while keeping the result visible. Escape closes the tool. On small screens the controls scroll independently of the result. Reduced motion defaults to Clean, pauses the simulation and disables the Fit animation.

### What the estimates mean

- **Routes** use A* on directed, unsimplified segments. The lower bound uses projected straight-line distance adjusted for latitude and stored edge precision. Time uses the maximum network speed in the heuristic and per-edge speeds in the cost. Each pin snaps to the nearest node in the largest strongly connected component within 1,250 m. The line and duration start at the snapped node. Disconnected roads, turn restrictions, conditional rules and live congestion are outside the model. Walking allows mapped pedestrian streets, paths and stairs, respects foot access and foot-specific directions, and assumes 4.8 km/h or 2.4 km/h on steps. Coverage depends on mapped connections. This tool does not assess sidewalk safety.
- **Reach** uses one 1,200-second Dijkstra search. Reachable nodes and parts of edges seed a 512 × 512 travel-time texture. The shader draws contours over that field. The interpolation allows a final walking connection of up to 110 m for Walk and Metro or 260 m for Drive. It can cross small barriers. Resolution varies with extent. The panel counts reached street nodes.
- **Metro is approximate.** Six ordered OSM route relations supply the directed station sequences. Each stop connects to a walking node within 520 m at walking speed. Travel between consecutive stop positions uses a straight-line distance and 34 km/h. Each boarding adds three minutes, including a change of line. A passenger can only enter or exit at stops. No timetable, frequency, closure or real-time feed is used.
- **Queries** use a spatial grid followed by exact great-circle distance tests between mapped points or POI anchors. A point cannot match itself. Each qualifying source record counts once even if several targets are nearby. Multiple OSM records can describe one institution. Lane and bridge filters require explicit attributes and count OSM ways, including multipart ways once. They cannot infer missing tags.
- **Lighting** uses the current Hyderabad calendar day at UTC+05:30. SunCalc supplies altitude and clockwise azimuth from north. A shader lights walls and roofs and projects the same mesh onto the ground above zoom 14.5. Low sun angles are limited to 12° for shadow length. This approximates ground shadows without a shadow texture or inter-building occlusion. Twilight blends the ambient light, ground and window illumination over solar elevations from −6° to +8°. Most heights are estimated.
- **Traffic is simulated.** A procedural curve with morning, midday and evening peaks scales the sample to a maximum of 90, 260 or 550 journeys according to CPU and memory hints. Traffic is off initially. It requires zoom 12.5 or higher and loads both networks. Cars and pedestrians follow permitted arcs from sampled viewport nodes. A single instanced draw interpolates timed segments. Counts describe generated journeys, some of which can leave the viewport. Samples refresh after camera or time changes. Traffic has no effect on route estimates.

### Static inputs and regeneration

| Input | Bytes | Contents |
| --- | ---: | --- |
| Existing `data/snapshot/roads.bin.0` | 19,134,564 | The build serves the v1 drive graph as `data/roads.bin`. |
| `data/walk.bin` | 11,623,757 | Internal gzip, 675,863 nodes and 770,309 segments. Uses the v1 layout below with magic HYDW, class 0 for ordinary walking and 1 for stairs, speed in tenths of km/h. |
| `data/metro.json` | 3,041 | Six OSM relation IDs with 120 direction-specific stop positions bundled into the worker. |
| `data/query.bin` | 301,104 | Internal gzip, 5,675 category points and 4,388 road ways with lane or bridge attributes. |

No additional downloads are needed for the committed build. The pipeline below includes the analysis compiler. To regenerate only these three new assets, use the existing osmium executable, `work/hyderabad.osm.pbf`, `work/city.geojsonl`, `work/points.geojsonl` and `data/platforms.json` from the same snapshot.

```sh
node --env-file-if-exists=.env src/data/analysis.mjs
npm run build
```

Vite gives the compressed inputs hashed names under `dist/assets/`. Preserve their gzip bytes without adding a Content-Encoding header. The worker opens the files with DecompressionStream. It caches each index in memory and terminates after two minutes without a job. Fresh sessions or worker restarts incur graph loading and indexing costs. New requests replace older queued work for the same consumer. A route is recalculated on pin release, with a short debounce for keyboard input.

### Reproducing the analysis benchmarks

```sh
npm run benchmark
```

This uses Node worker threads to measure the same pathfinding and field code on the committed snapshot. It reports local read and indexing separately and exits nonzero on a missed warm target. Each line covers three locations or pairs, repeated three times. Routes cross the city from northwest to southeast, southwest to northeast and between opposite outskirts. The longest computed drive is 70.18 km. Isochrones start near HITEC City, Charminar and west of Hussain Sagar. The tests in `npm test` also compare A* costs against exhaustive Dijkstra.

In a browser, open Route or Reach, wait for the network loading message to disappear, then place the points. The result shows the elapsed time from dispatch through worker messaging, excluding the next WebGL paint. The analysis panel exposes `data-response`, `data-compute` and `data-load` in milliseconds. Load time includes waiting for the worker's cached data promise. Results that include significant loading time are marked. To test cold loading use a new tab with caching disabled.

### Historical Phase 6 measurements (commit 31e523a)

The production build measured **246,138 bytes** of gzipped initial main-thread JavaScript, including MapLibre. The startup workers add 132,312 bytes for a combined 378,450 bytes. The 250,000-byte limit passes under the project's main-thread accounting. Counting all startup workers together exceeds that figure. Deferred controls measured 15,220 bytes, Three.js and visual passes 145,665 bytes and the analysis worker 7,583 bytes. These figures exclude the graph and other static data.

Chromium on Linux, 1280 × 800, local production preview, Cinematic, SwiftShader. Each row is nine warm round trips to the actual browser worker. The browser test delivered the same cases as the Node harness. Times include posting the request, computation, transferring the geometry or texture and receiving the response. They exclude rendering the next frame.

| Request | Median | Maximum | Target |
| --- | ---: | ---: | ---: |
| Drive, fastest | 112.4 ms | 178.1 ms | <300 ms |
| Drive, shortest | 53.7 ms | 107.9 ms | <300 ms |
| Walk, fastest | 64.7 ms | 89.9 ms | <300 ms |
| Walk, shortest | 61.8 ms | 79.9 ms | <300 ms |
| Drive, 20 min | 93.6 ms | 109.9 ms | <1,000 ms |
| Walk, 20 min | 13.3 ms | 27.4 ms | <1,000 ms |
| Metro, 20 min | 12.6 ms | 39.2 ms | <1,000 ms |

No main-thread long tasks were recorded during this warm benchmark. **Cold loading is additional.** Local worker startup and driving index preparation took 439 ms. Loading the walking network in the existing worker took 567 ms. Network delivery can take much longer. The 300 ms target is only verified for warm two-point routes. Trips with multiple stops perform one search per leg.

A separate end-to-end check used the actual map-center buttons during a second browser's stress test. From 78.25° E, 17.25° N to 78.65° E, 17.55° N, the fastest drive returned 70.18 km in 263 ms and the shortest returned 63.45 km in 107 ms. Dragging, keyboard pin moves, stop insertion and removal, mode changes, card actions, queries and reduced-motion controls can also be checked using the table above. Browser checks covered desktop and emulated touch input, local requests only, failed graph loading followed by retry, and rapid tool changes. Host tests confirmed HTTP byte ranges for both archives.

A separate simulated 9 Mbps download with 50 ms latency reached the first meaningful map at 1.499 s. Main-thread startup tasks reached 329 ms and exceeded the 50 ms budget. The graphics environment uses CPU rendering. Hardware laptop and phone frame budgets remain unverified.

The HITEC City test at 08:30 IST with Cinematic, 158 cars, 71 pedestrians and projected shadows averaged **14.7 fps** in SwiftShader over 86 frame intervals. This missed 60 fps. The last frame submitted 154 draws and 123,071 triangles. Buildings including shadows accounted for 24 draws and 97,248 triangles. Median WebGL timer queries measured 14.36 ms for buildings including shadows and 10.70 ms for the analysis pass, with no disjoint events. The sample had no main-thread long tasks. Append `?profile=hitec`, set Time, enable traffic, close the panel and use the profiler below. Read `effects.analysis` and `effects.buildings` in the report.

A ten-minute Chromium run at 834 × 560 repeatedly applied three times of day and all three query and reach modes, then placed two route pins. Traffic played in Clean. At each one-minute sample after garbage collection, the page held 241 WebGL buffers, 30 textures, 24 programs and 79 vertex arrays. The page's JS heap ranged between 13.27 and 14.32 MiB across minutes 1–10. DOM nodes stayed at 1,504. Worker heaps and driver memory were outside this measurement. These samples show no continuous page-resource growth in that scenario.

### New files in Phase 6

- The analysis compiler is `src/data/analysis.mjs`. Its three new inputs to the browser build are listed above.
- Worker messages and lifecycle use `src/core/analysis.ts` and `src/core/compute.ts`.
- The worker runs `src/workers/analysis.ts`, `network.ts`, `field.ts`, `queries.ts` and `agents.ts`.
- Map overlays use `src/layers/analysis.ts`, `src/shaders/analysis/field.vert`, `field.frag`, `instances.vert`, `instances.frag` and `src/shaders/visual/shadow.vert` and `shadow.frag`.
- Controls and lighting use `src/ui/analysis.html`, `analysis.css`, `analysis.ts`, `pins.ts`, `time.ts` and `src/utils/daylight.ts`.
- The checks are `test/analysis.test.mjs` and `scripts/benchmark.mjs`.

## Phase 5 interactions

Use the regular URL for Hussain Sagar or append `?profile=hitec` to start at HITEC City. These checks work against the production preview.

| Task | Pointer or touch | Keyboard |
| --- | --- | --- |
| Inspect a feature | Pause over a road, building, station or POI. Click or tap to pin it and open Map info. | Tab to the map. Use W A S D to move the cursor, Shift for two-pixel steps and Enter to inspect. Tab through the card actions. |
| Clear selection | Click empty map space or the × in the card. Closing the panel retains the selection. | Escape clears the feature and closes the panel. |
| Set a starting point | Choose **Route from here** or **Isochrone from here**. Choose a destination or explore the travel-time bands. | Activate either action with Enter. Use Escape to leave the tool. |
| Change layers | Open **Layers** and use a switch, opacity slider or preset. | L opens Layers. Space toggles a switch. Arrow keys adjust a slider and Home or End sets its endpoint. I opens Map info. |
| Find a place | Click the search field or bookmark icon. Select a result to fly there. | Press / to search or B for bookmarks. Arrow keys navigate results. Enter selects and Escape dismisses. |
| Change camera | Use the bottom toolbar. Orbit again stops rotation. Dragging the map also stops it. | 1 gives top-down, 2 isometric, 3 street-level and 4 orbit. Escape stops orbit. |

Try `hitec ctiy` and select the area. The bookmarks identify the HITEC City area, the lakes Durgam Cheruvu and Hussain Sagar, and the Charminar landmark. The search worker loads on the first nonempty query. It ranks normalized names, word prefixes, substrings and bounded edit distances for 11,947 local area, station, amenity, park, lake and landmark records. Coverage depends on the snapshot. This is place search without address geocoding. The flight uses a 1.8 s MapLibre arc. The street preset is a pitched 3D map at zoom 19.2 and 68° around the current center. It has no panoramic imagery. With reduced motion, the map jumps to targets and each Orbit press advances 30°.

**Transit** retains amber rail, labels and muted road, water and park context. **Roads only** leaves just the road network over the background and any enabled cinematic effects. **Full city** restores all seven groups at full opacity. Setting a slider to zero removes that group from picking and the legend. A switch preserves its prior nonzero opacity. Turning a switch back on after zero restores full opacity. The controls and shaders share the values in `src/config.mjs`.

In the HITEC view, inspect the metro icon or platform, the clinic just north of the station and the round office tower northwest of it. Pick the roof and wall to confirm that both identify the same building. The card distinguishes reported heights, type defaults and floor-count estimates. Attributes absent from the source are omitted. For an overlap check, switch to Roads only and tap the station location again to inspect the underlying road.

The feature card dispatches `hyd:origin` on the document with `{mode, center: [longitude, latitude], name}`. The analysis panel opens at that location and starts loading the appropriate network.

### Picking and static indexes

Pointer motion restarts a 75 ms debounce. Moving the camera or leaving the map cancels pending hover work. Clicks and taps pick immediately. Native symbol and street hits use MapLibre's rendered-feature spatial index. The Three.js transport geometry uses a local grid of deck spans and station platforms. Building workers index each tile's merged geometry by cell and feature ID, including clipped parts. A screen ray tests only triangles in candidate cells. The renderer highlights matching index ranges on the original mesh. Eviction releases the mesh and its index together. Slider changes share one animation-frame update. Hover uses canvas drawing-buffer dimensions and CSS transforms without DOM layout measurements.

A selected road follows the entire unsimplified OSM way and all identically named ways connected through shared source coordinates. Unnamed ways keep their individual identities. Disconnected carriageways, gaps and changes of name can end a highlight. The first fragment appears immediately. Panning retains the completed geometry across tile boundaries. Try Raj Bhavan Road along the west bank of Hussain Sagar. In the Network panel expect one HTTP 206 response for `street-pages-*.bin` on selection. Rapid selections cancel stale requests.

| Generated input | Snapshot bytes | Use |
| --- | ---: | --- |
| `data/bookmarks.json` | 530 | Four mapped anchors included in the deferred controls |
| `data/interaction.bin` | 60,332 | Compressed road directory, elevated way and station attributes |
| `data/street-pages.bin` | 9,376,992 | 383 independently gzipped pages for 202,246 ways in 195,616 connected groups |
| `data/search.bin` | 234,774 | Compressed place names and coordinates read in the worker |

The browser requests a single page of at most 99,859 compressed bytes in this snapshot. This asset is independent of the Phase 1 routing graph. Vite places these binary inputs under hashed names in `dist/assets/`. With the intermediate city and point sequences, area and site anchors and platform JSON present, run `node src/data/interaction.mjs` to regenerate just these four files. The complete `npm run data:generate` command includes this step. The tests decompress every page, verify the directory and all way memberships, check the four bookmarked names and exercise pitched picking. No additional dependencies or manual downloads are needed to run the committed snapshot.

### Historical Phase 5 measurements (commit 19a498f)

That build reported **245,372 bytes** of initial main-thread JavaScript gzipped, with 132,312 additional startup worker bytes. The controls load separately at 5,953 bytes. The 3D module adds 143,702 bytes, the geometry worker 38,260 and the search worker 1,340. The initial guard counts main-thread code through the first native map frame. Including both startup workers gives 377,684 bytes.

Chromium at 1280 × 800 with Vulkan SwiftShader reached the opening map in 1.481 s and the initial MapLibre load event in 2.103 s with simulated 9 Mbps download and 50 ms latency. The longest observed startup task in that run was 489 ms. The **50 ms startup task budget is missed**.

| HITEC City, Cinematic | FPS | Median frame | p95 frame | Last frame draws | Last frame triangles |
| --- | ---: | ---: | ---: | ---: | ---: |
| Settled, six seconds | 21.9 | 43.9 ms | 62.6 ms | 141 | 71,747 |
| Repeated hover, select and clear | 14.3 | 70.7 ms | 96.7 ms | 142 | 71,749 |

The sample covered 12 building tiles, 4,266 footprint fragments and 48,624 building triangles. The second run moved between nine points on roofs, platforms, symbols and streets, selected each and pressed Escape. The browser recorded no tasks over 50 ms during either measurement window. The **60 fps desktop target was missed on this software renderer**. GPU-backed laptop and phone performance and a ten-minute memory run remain unverified. Touch behavior was checked in mobile emulation.

### New files in Phase 5

- Data generation uses `src/data/interaction.mjs` and the four generated inputs above.
- Shared feature types and picking use `src/core/features.ts`, `src/layers/picking.ts`, `src/layers/streets.ts` and `src/utils/spatial.mjs`.
- Search uses `src/utils/search.ts`, `src/workers/search.ts` and `src/ui/search.ts`.
- Controls use `src/ui/interactions.ts`, `src/ui/interaction.css`, `src/ui/camera.ts` and `src/ui/card.ts`.
- The new tests are in `test/interaction.test.mjs`. Existing real-tile tests also check picking metadata.

## Verify the build

```sh
npm test
npm run typecheck
npm run size
npm run data:verify
```

The build runs tests and strict TypeScript checks, assembles the verified data, service worker and Brotli files, then checks the bundle size. `npm run size` reads the Vite production manifest and sums each separately gzip-compressed main-thread file once. This includes the automatic MapLibre import, even though it uses dynamic import. The build fails at 250,000 bytes. It reports the PMTiles and MapLibre worker scripts separately. They are fetched when the map starts. The controls load after the first map frame and the 3D engine starts after the native map loads. The size check lists deferred controls, visual layers and the on-demand building, search, selection and analysis workers separately.

In developer tools, verify HTTP 206 requests for the versioned file in `VITE_PMTILES_URL`. With that setting blank, the local production build requests `city.pmtiles` and, with buildings enabled at zoom 13 or higher, `buildings.pmtiles` under `data/tiles/<revision>/`. The driving network loads when you open Route or Reach in Drive mode or enable traffic. The Performance API exposes `hyd:map` for the rendered center and at least 60% of the requested tiles, and `hyd:complete` when both the initial MapLibre load and first complete shader pass are ready. The opening fade takes up to 150 ms. The first custom render sets `hyd:visuals`. The most recent effect starts at `hyd:reveal` and ends on the first crisp frame at `hyd:settled`. Test frame pacing and long tasks on hardware-accelerated devices. A software WebGL session cannot certify the laptop or phone budgets.

## Detail layers and HITEC City verification

Open the server URL with `?profile=hitec` to go directly to the benchmark view. The regular URL still opens near Hussain Sagar. No token or manual data download is required.

- **Map info** shows building detail level, visible tile count, footprint fragments, submitted building draw calls, triangles and window lighting. A footprint split across tiles can contribute multiple fragments. Profiling also shows full-frame draws and triangles for both renderers, including clipping masks. These are submitted primitives before rasterization. The camera and enabled layers affect the totals.
- **Layers** switches roads, rail and metro, 3D buildings, water, parks, POIs and labels independently. The collapsible **Legend** follows the enabled layers and zoom thresholds. It lists eligible icon types even when there are no matching POIs in the viewport. On smaller screens the key starts collapsed.
- **Windows** in Layers offers Auto, Day and Night. Auto follows the SunCalc twilight transition at the selected Hyderabad time. Use Night at zoom 17 or closer to see lit windows. Each wall uses procedural, feature-seeded GLSL cells with distance filtering. No textures or live occupancy data are used. Clean keeps the static 3D lighting.
- **Buildings** start at zoom 13. Lower zoom tiles use oriented boxes and omit small footprints. Complex holes and tile-edge footprints retain polygon geometry. Zoom 16 switches to detailed footprints, preserving courtyards. A dedicated worker reads local PMTiles byte ranges, decodes polygon rings, clips tile buffers, triangulates roofs and extrudes walls to the stored height in metres. Each tile transfers one indexed batch. The renderer tests tile prisms against the camera frustum, cancels obsolete requests and disposes evicted geometry. The renderer releases each tile when it leaves the camera cover. Revisited ranges can be served from the browser cache.
- **Height data** comes from the Phase 1 blend. Of 1,650,497 building records, 1,648,608 have a type-based default, 1,717 use floor counts, 170 use Overture heights and 2 use OSM heights. The shader interpolates a muted height ramp at 4, 25 and 90 metres. The estimated heights and local lighting are unsuitable for surveying.
- **POIs and names** use 13 glyphs drawn once into a high-DPI sprite sheet. MapLibre packs the glyphs into its native symbol atlas. Placement uses cross-source collision detection, category priorities, alternate label anchors, high-contrast halos and a minimum configured size of 12 px. Metro symbols start at zoom 12.5, curated landmarks at 12.6, technology parks at 13.5 and hospitals at 14. Secondary categories appear progressively through zoom 17. The temple glyph requires a matching worship-site name. Unclassified places of worship use a generic glyph.
- **Metro** uses the amber elevated network and station labels from OSM. The snapshot has limited explicit platform geometry. The 59 schematic platform markers use the nearest mapped elevated track tangent within 90 metres of a station. They have an illustrative width of 17 m and length of 130 m. The compiler filters under-construction stations from this alignment, omits an unmatched stop, and suppresses four duplicate station records. Distinct named lines at interchanges remain separate.

### Historical Phase 4 benchmark (commit f50bc0e)

The measured desktop viewport was 1280 × 800, with a 1280 × 686 WebGL canvas at pixel ratio 1. HITEC City was centered at 78.383232° E, 17.448967° N, zoom 16.55, pitch 55°, bearing −32°. The night test used Cinematic with all layers enabled and 12 settled building tiles. Chromium 156 reported ANGLE Vulkan SwiftShader on Linux. This is a CPU-based WebGL implementation. **The 60 fps target was missed in this environment. Hardware desktop and phone results remain unverified.**

| Scenario | FPS | Median frame | p95 frame | Full frame draws | Full frame triangles | Building draws | Building triangles |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Settled HITEC City | 19.0 | 53.3 ms | 72.4 ms | 141 | 71,747 | 12 | 48,624 |
| Panning near HITEC City | 18.6 | 54.6 ms | 82.2 ms | 144 | 73,797 | 12 | 48,624 |
| Same center, buildings off | 24.8 | 35.9 ms | 68.6 ms | 132 | 25,183 | 0 | 0 |

Counts are the most recent frame of each sample. The settled measurement used 106 frame intervals and 4,266 footprint fragments. WebGL timer queries measured 9.13 ms median for the building pass and zero disjoint events. The pan sampled 61 intervals while dragging about 107 pixels horizontally and 42 vertically and returning. No long tasks were reported in those measurement windows. A separate simulated 9 Mbps, 50 ms latency startup reached the opening map at 1.587 s and initial MapLibre load at 2.119 s. Startup included tasks up to 412 ms, exceeding the 50 ms target. Ten-minute memory stability remains unverified.

The Phase 4 production build measured 247,182 bytes of initial main-thread JavaScript gzipped. Startup worker scripts add 132,312 bytes. Three.js and visual passes add 139,777 deferred bytes and the building worker adds 37,740 deferred bytes. The size guard applies to the initial main-thread code.

For a hardware check, open `?profile=hitec`, choose Cinematic and Night, wait for tiles to finish, then run the following in the browser console. To reproduce the pan, drag the map during the six-second sample. For a comparison, switch off 3D buildings, call `hydProfile.hitec()` to restore the camera, and repeat.

```js
hydProfile.reset()
await new Promise(resolve => setTimeout(resolve, 6000))
console.log(hydProfile.report())
```

The report includes `renderer`, `fps`, frame percentiles, `submitted`, `buildings` and individual pass timings. Profiling instrumentation runs only with the opt-in parameter. In Clean the idle map does not produce a continuous frame stream.

## Test the visual style

1. On a browser with WebGL 2 and native gzip stream support, start at Hussain Sagar. Cinematic adds small wave highlights on the lake, a faint metric grid, cyan pulses along motorway, trunk and primary ways, and distance fog at an angle. Pitch and rotate to check the ground alignment. Zoom in to see the grid change from 1 km to 100 m and fade at street scale.
2. Hover a road for a magenta preview. Click or tap to pin its complete connected geometry. Cinematic adds a soft halo to the highlight. Tap empty space or press Escape to clear.
3. Switch to Clean. The geometry, structural shading and solid selection remain, while animated pulses, ripples, glow, grid, fog, vignette and reveal are off. There is no continuous repaint in this mode. Switch back to Cinematic for one 800 ms scan with brief color separation. No frame is sampled after the effect ends. Reduced motion starts in Clean and takes effect on a live system preference change. The buttons allow explicit opt-in during that session. A saved Clean choice persists when storage is available.
4. Look along a flyover or the metro at zoom 17 or higher and pitch 60°. Piers and a ground shadow separate the decks from the streets. The positions of piers and approach ramps are schematic. Elevation is based on positive `offset_m`, using the pipeline's OSM layer and bridge rules, with 1.35× vertical exaggeration. There is no terrain model. Nearby elevated ways share endpoint heights. Stations and labels remain native map symbols.
5. In the network panel, check that the map opens before the Three.js chunk and `visual-*.bin` load. If the mesh or the deferred module is unavailable, the native map remains navigable with an effects warning. Use the retry button after a WebGL context loss.

### Rendering and data

MapLibre supplies one WebGL 2 canvas, viewport and camera. A lazy Three.js renderer uses four custom layer insertion points for the ground grid, water, transport and final reveal. The 3D transport pass uses the shared depth buffer with no clear. The normalized Mercator matrix is multiplied by a local metric transform in double precision before uploading to WebGL. The selection, pulse and deck ribbons use the same zoom stops and exponential interpolation as the native lines. The full-screen texture exists only during the reveal. The remaining effects use forward shading. Passes have no constant readback or timer overhead in normal mode.

`data/visual.bin` is a compressed local rendering asset generated from the same OSM ways and water polygons as the city archive. It retains arc length across tile boundaries. It contains 2,126 elevated ways, 3,949 major ways and 41,141 water triangles in this snapshot. The compiler uses Three's polygon triangulation with holes. The application decompresses the HYD3 file once, then submits only batches intersecting the padded viewport. The first 40 bytes contain HYD3 and nine little-endian uint32 array lengths. The payload contains paired vertex and delta-coded triangle index arrays for water, decks, piers and pulses, followed by the elevated road picking table. See `src/data/mesh.mjs` and `src/layers/mesh.ts` for the layout. Native PMTiles still supply street geometry, class attributes, station points, water fills, parks, labels and ground picking.

### Profile on the target machine

Open the preview URL with `?profile=1`. Select Cinematic and wait for the map to settle. The opt-in console API measures the intervals between custom-layer frames. It also issues bounded asynchronous `EXT_disjoint_timer_query_webgl2` queries for each draw pass. Missing timer support produces an empty effects table. Check the reported renderer, timer availability and disjoint count before interpreting results. The queries exclude the other MapLibre passes, JavaScript, compositing and display latency. Compare frame times against 16.67 ms for 60 fps or 33.33 ms for 30 fps.

```js
// Run in the browser console. Pin a road first to include the highlight pass.
hydProfile.reset()
await new Promise(resolve => setTimeout(resolve, 8500))
console.log(hydProfile.report())
console.table(hydProfile.report().effects)
```

Change to Clean, reset the measurements, then select Cinematic to include the one-shot reveal. To profile the close-ups, run one of the following console commands, wait for the tiles to settle, and repeat the measurements.

```js
hydProfile.position([78.4278207, 17.3615117], 17.65, 61, 43) // P.V. Narasimha Rao Flyover
hydProfile.position([78.407036, 17.432], 17.75, 60, 40)       // Blue Line near Jubilee Hills Road No. 36
```

### Historical Phase 3 benchmark (commit a009d0f)

Chromium 156 on Linux used ANGLE Vulkan SwiftShader, a CPU-based WebGL implementation. The canvas measured 1280 × 686 pixels at a device pixel ratio of 1. The production build served all assets locally. These are WebGL execution times from timer queries with zero disjoint events. Hardware GPU costs, sustained 60 fps laptop performance and 30 fps phone performance remain unverified.

| Custom pass | View | Samples | Median ms | p95 ms |
| --- | --- | ---: | ---: | ---: |
| Metric grid | Opening view | 80 | 5.60 | 21.95 |
| Water | Opening view | 80 | 1.14 | 8.93 |
| Ground shadows | Opening view | 80 | 1.56 | 2.26 |
| Road and rail decks | Opening view | 80 | 1.63 | 3.25 |
| Major-road pulses | Opening view | 80 | 2.91 | 6.34 |
| Highlight with glow | Pinned road near Panjagutta | 80 | 0.09 | 0.20 |
| Distance fog | Opening view | 80 | 2.54 | 3.48 |
| Piers | Flyover close-up | 232 | 0.13 | 0.22 |
| Reveal including framebuffer copy | Three mode changes | 30 | 7.77 | 24.32 |

With a road pinned, the opening view averaged 9.8 fps over 75 frame intervals, with median 100.4 ms and p95 132 ms. The flyover close-up averaged 27.6 fps over 228 intervals, with median 31.6 ms and p95 57.9 ms. The measurements include the native map redraw and profiling overhead. The renderer did not meet the frame target in this environment. After the reveal, the framebuffer copy count stopped increasing. Clean stopped idle draws. Five mode cycles returned to the same WebGL resource counts. This short test does not certify ten-minute memory stability.

In a separate simulated fast 4G run at 9 Mbps down and 50 ms latency, the first meaningful map mark was 1.414 s and initial MapLibre load was 1.921 s. Long tasks exceeded the 50 ms target during startup, including one of 402 ms. The initial main-thread JavaScript measured 238,753 bytes gzipped, the two worker scripts 132,312 bytes combined, and the deferred Three.js and visual code 136,613 bytes. The visual mesh was 1,654,750 bytes compressed. First map paint does not wait for either deferred asset.

### Code layout

| Location | Responsibility |
| --- | --- |
| `src/main.ts`, `src/core/` | Startup, progress, WebGL recovery, PMTiles protocol, constrained camera, lazy loading, optional pass timing |
| `src/config.mjs` | Shared bounds, palette, class widths, zoom ranges, camera and performance budgets |
| `src/layers/` | Native paint, label priorities, icon atlas, Three.js passes, tile culling and selection |
| `src/ui/` | Vanilla CSS, shell, input, accessibility and camera readouts |
| `src/shaders/` | Custom GLSL under `visual/` and `analysis/` and packaging of the pinned MapLibre shader sources |
| `src/workers/` | Place search, archive reads, footprint geometry, spatial indexes, graph search, travel fields and traffic |
| `src/data/`, `src/utils/` | Reproducible data processing, mesh compilation, spatial math and verification |
| `scripts/`, `test/` | Bundle accounting, timed benchmarks and tests |

MapLibre is pinned to 5.24.2. Vite consumes the source modules for tree shaking and emits their existing GLSL strings as a single static JSON asset. The Vite plugin checks the generated shader format. When upgrading MapLibre, recheck the source layout, shader format, class-field transform and matching CSP worker in both dev and production. The 3D layers use the public custom layer interface.

## Verify the data snapshot

Phase 1 supplies static vector tiles and a motor-vehicle graph for **78.20° E, 17.20° N to 78.70° E, 17.60° N**. The default local build assembles the verified snapshot into `dist/data/`. With R2 configured this directory contains only the driving graph, snapshot metadata and any compressed sidecars. It checks byte counts and SHA-256 digests before replacing the assembled data. It needs no GIS tools or source download. Git stores snapshot parts of at most 48 MiB.

`npm run data:verify` decompresses the PMTiles v3 directories, walks every tile entry, checks gzip and MVT structure, verifies layer names, IDs, permitted keys, road and building zoom rules, positive heights, provenance, tile byte limits and the graph's bounds, indices, lengths, speeds and directions. It compares the results and SHA-256 digests with `metadata.json`. Use `npm test` for the fast unit tests alone.

## Snapshot sizes and coverage

| File | Bytes | Contents |
| --- | ---: | --- |
| `city.pmtiles` | 25,112,778 | 9,313 tiles, zooms 9–16, up to 110,160 bytes per tile |
| `buildings.pmtiles` | 127,473,795 | 9,293 tiles, zooms 13–16, up to 398,879 bytes per tile |
| `roads.bin` | 19,134,564 | 618,125 nodes, 709,477 segments, 78,220 one-way |
| `metadata.json` | 5,388 | Layer schema, source versions, checksums and counts |

The merged input contains **1,650,497 building footprints**. Overture supplied 170 heights, OSM supplied 2 more, 1,717 use floor counts and 1,648,608 use type defaults. **99.89% use defaults**. These values support visual extrusion, with limited real-world height coverage. No parseable absolute elevation was available for the exported road or rail features. Bridge and layer information supports relative vertical placement.

The largest connected road component contains 610,660 nodes (98.79%) when ignoring one-way directions. Access filters, isolated ways and the bbox boundary can make some routes unreachable.

## Rebuild from source data

Only regeneration requires **osmium-tool 1.18.0**, **DuckDB CLI 1.4.4 with its spatial extension** and **Tippecanoe 2.53.0** with native PMTiles output. The pipeline also uses Node built-ins and the installed Three.js package. Allow about 10 GB of free scratch space and 8–16 GB RAM. The working files live under `work/` and are ignored by Git.

One setup for Debian 13 on x86-64 with Node already installed follows. The download and archive utilities below are only for installing the tools. On a machine with all three commands on PATH, skip installation and ensure DuckDB's matching spatial extension is installed.

```sh
sudo apt-get update
sudo apt-get install -y osmium-tool tippecanoe curl unzip
mkdir -p work/tools
curl -fL --retry 3 https://install.duckdb.org/v1.4.4/duckdb_cli-linux-amd64.zip -o work/tools/duckdb.zip
echo 'ea79eae4233f1aba9a020c8a61877de38a789bc62cdd37485d3589cd77dc0d3e  work/tools/duckdb.zip' | sha256sum -c -
unzip -o work/tools/duckdb.zip -d work/tools
export PATH="$PWD/work/tools:$PATH"
duckdb -batch -bail -c 'INSTALL spatial; LOAD spatial; SELECT ST_Point(78.45,17.4);'
osmium --version
duckdb --version
tippecanoe --version
```

If an HTTPS-only network prevents DuckDB's installer from downloading the extension, the equivalent setup for this CLI version and architecture is below. Keep `DUCKDB_EXTENSION_DIRECTORY` set in the shell or in `.env`.

```sh
export DUCKDB_EXTENSION_DIRECTORY="$PWD/work/extensions"
mkdir -p "$DUCKDB_EXTENSION_DIRECTORY/v1.4.4/linux_amd64"
curl -fL --retry 3 https://extensions.duckdb.org/v1.4.4/linux_amd64/spatial.duckdb_extension.gz -o work/tools/spatial.gz
echo '80be1a15b212b787a4bf75c4b3803c6d896c9ae8dfce1fc983bd8656e4ca7735  work/tools/spatial.gz' | sha256sum -c -
gzip -dc work/tools/spatial.gz > "$DUCKDB_EXTENSION_DIRECTORY/v1.4.4/linux_amd64/spatial.duckdb_extension"
```

Copy `.env.example` to `.env` if executables are outside PATH. The source commands read these optional GIS settings. Put the public tile URL in `.env.local` to test the R2 build locally.

```sh
npm install
npm run data:fetch
npm run data:generate
npm run build
npm run data:verify
```

- **`data:fetch`** downloads the dated [India PBF from Geofabrik](https://download.geofabrik.de/asia/india/india-261201.osm.pbf) and [Overture 2026-12-16.0 STAC index](https://stac.overturemaps.org/2026-12-16.0/collections.parquet). DuckDB selects the building partitions whose extents intersect Hyderabad. Node retrieves the selected public GeoParquet file over HTTPS. DuckDB filters row groups, repairs invalid polygons, intersects boundary footprints with the box and writes `work/hyderabad.parquet`. Input files are pinned in `src/config.mjs`. Downloads resume via HTTP ranges and cached files are rechecked.
- **`data:generate`** requires the fetched inputs. It runs osmium's smart extract with complete ways and multipolygons, then exports filtered GeoJSON sequences. Node assigns zoom priorities and builds the graph before simplification. DuckDB computes point-on-surface positions for area POIs and joins the building sources. Tippecanoe produces both archives, including the final bbox clip of complete OSM ways. The verifier runs before `data/snapshot/` is replaced. The final steps regenerate `data/areas.geojson` and `data/visual.bin` from the original OSM geometry. Single interior anchors prevent duplicate lake and park labels at tile edges. To rebuild the mesh alone with an existing `work/city.geojsonl`, run `node src/data/mesh.mjs`. Recompile it when changing the bounds, class ordering, major roads, metro classes, miter limit, pier spacing or ramp length. The final detail compiler also writes `data/sites.geojson` and `data/platforms.json`. The former contains 21 named OSM polygon anchors selected from landmark and technology park candidates. The latter includes track alignments and duplicate station IDs. Regenerate these two files with `node --env-file-if-exists=.env src/data/details.mjs` using the intermediate OSM, city and point GeoJSON sequences. The interaction compiler generates the four files listed in Phase 5. The analysis compiler writes the three additional assets listed in Phase 6. The overview compiler produces the two assets listed in Phase 7. Commit all thirteen derived assets alongside the snapshot directory with configuration changes.
- **`data:refresh`** runs fetch, generation and build in order. It reuses the pinned cache. Changing the snapshot date is an explicit configuration change. Retain raw inputs for archival work because providers rotate old releases. Tool versions, input dates and checksums matter. Parallel geometry processing or a different tool version may change byte ordering.
- **`build`** assembles and validates deployable files from the committed parts. **`data:verify`** performs full structural checks on the graph and the two input archives. For an R2 build, it reconstructs the input archives in a temporary directory under `work/`. Run **`npm run data`** to build and verify the combined upload after regenerating the snapshot.

### Manual and offline inputs

No manual data download is normally required. To rebuild on an isolated machine, install the tools and spatial extension first, then transfer these exact files from a connected machine. The two large downloads total about 2.21 GB. This is also the recovery path if a provider retires a release. A different file will fail verification.

| Cache path | Download | Approximate bytes |
| --- | --- | ---: |
| `work/raw/india-261201.osm.pbf` | [Geofabrik, 1 December 2026](https://download.geofabrik.de/asia/india/india-261201.osm.pbf) | 1,719,039,466 |
| `work/raw/2026-12-16.0/collections.parquet` | [STAC file index](https://stac.overturemaps.org/2026-12-16.0/collections.parquet) | 151,741 |
| `work/raw/2026-12-16.0/00298.parquet` | [Overture building partition 00298](https://overturemaps-us-west-2.s3.us-west-2.amazonaws.com/release/2026-12-16.0/theme=buildings/type=building/part-00298-f69a266e-418f-530e-8e77-4e3865bcc2c4-c000.zstd.parquet) | 489,304,157 |

```sh
HYD_OFFLINE=1 npm run data:refresh
npm run data:verify
```

A missing source, checksum mismatch or empty output fails the pipeline. There is no synthetic fallback. To use a proxy configured in the shell with Node 24, set `NODE_USE_ENV_PROXY=1` before the download step.

## Data contract

Coordinates in metadata and the graph use longitude first. Tiles use standard Web Mercator XYZ and MVT extent 4096. The PMTiles directories and tile bodies use internal gzip. The cap is **500,000 compressed bytes per tile per archive**. The archives separate buildings so a client can avoid loading them below z13. Higher zooms can overzoom z16.

| Layer | Geometry and priority |
| --- | --- |
| `roads` | Lines from z9. Motorway and trunk at 9, primary at 10, secondary at 11, tertiary at 12, residential at 13, most service roads at 15, footways at 16. Link roads start at 12 or their parent's later zoom. Native IDs equal OSM way IDs. |
| `rail` | Rail and rapid-transit lines from z10. Stations and subway entrances appear as points from z11. The derived `metro` flag uses station classification, subway entrances or a metro name. |
| `water` | Area water and rivers from z9. Smaller channels from z13. |
| `landuse` | Land-use polygons from z11. Includes leisure and vegetated areas with a derived `park` flag for rendering. |
| `pois` | Transit stations from z11, amenities, public transport and bus stops from z14. Polygon POIs get interior points. |
| `places` | Named place points from z9. Lower numeric `rank` has higher priority. |
| `buildings` | Polygon footprints from z13. A deterministic 52-bit feature ID is derived from the Overture ID or unmatched OSM ID. The generator rejects collisions. |

`metadata.json` records the observed zoom range and fields for each layer, tile counts, measured maximum tile bytes, graph schema constants, source information, height statistics and digests. Zoom thresholds, speeds, budgets, tags, default heights and pins live in `src/config.mjs`. Tippecanoe simplifies geometry in zoom-relative tile units and preserves full detail at maximum zoom. In dense tiles it may drop the smallest buildings or thin crowded city features to meet the cap. Tiny footprints may disappear under coordinate quantization. The building statistics refer to source features **before tiling**.

Only the requested OSM keys survive as map attributes. Processing also reads `place` to rank labels, `station` to classify metro stops, `ele` and `tunnel` for vertical data, and direction, area and access tags for routing. Raw processing-only tags are stripped. Numeric lanes and levels are parsed conservatively. Unparseable measurements are omitted.

- **Vertical structure.** `bridge` and numeric `layer` preserve tagged structure. `elevation_m` is present only when OSM provides a parseable elevation. `offset_m` is a relative rendering estimate of 5.5 m per layer. Untagged layers default to +1 for bridges, −1 for tunnels, otherwise zero. The offset cannot establish actual clearance or terrain height.
- **Buildings.** An exact source way/relation ID match takes precedence. A remaining OSM footprint matches spatially when intersection area covers at least 60% of the larger footprint. The strongest spatial match supplies attributes. Unmatched OSM footprints are added. Changes across source dates or differently segmented buildings can leave overlaps. `height` uses positive Overture height, then parseable OSM height, then positive OSM levels or Overture floors × 3.2 m, then a configured type default. `height_source` is `overture`, `osm`, `levels` or `default`. Estimates are unsuitable for surveying.

### Road graph v1

`roads.bin` uses little-endian integers and IEEE-754 float32. Read it with a DataView. The 24-byte header contains ASCII `HYDG` at byte 0, uint16 version at 4, uint16 header length at 6, uint32 node and edge counts at 8 and 12, uint32 coordinate scale at 16 and uint16 node and edge strides at 20 and 22.

Nodes begin at byte 24. Each node is two signed int32 values, longitude then latitude, divided by 10,000,000. Array position is the zero-based node ID. Edges begin at `24 + 8 * nodeCount`.

| Byte offset within edge | Type | Field |
| ---: | --- | --- |
| 0, 4 | uint32 each | From and to node indices |
| 8 | float32 | Segment length in metres, haversine |
| 12 | uint32 | OSM way ID, also the MVT road ID |
| 16 | uint8 | Index into `files["roads.bin"].classes` in metadata |
| 17 | uint8 | Nominal motor speed in km/h by road class |
| 18 | uint8 | 1 for forward only, 0 for both directions |
| 19 | uint8 | Reserved, zero |

Each edge connects consecutive unsimplified way nodes. Shared OSM IDs create junctions. Merely crossing in map space does not. Clipped endpoints get independent boundary nodes. Reverse one-ways are stored in the permitted direction. Explicit two-way tags override implicit motorway and roundabout rules. Motor access exclusions and reversible ways are filtered. Class speeds are estimates. This graph omits turn restrictions, conditional restrictions, traffic, schedules and pedestrian routing. The analysis worker uses this file for driving and reads a separate pedestrian graph for walking and metro access.

## Vercel and R2 hosting

Follow [DEPLOY.md](DEPLOY.md) for the complete walkthrough. Generate the upload separately from the app build.

```sh
npm run data
```

This reconstructs the two SHA-256-verified input archives and combines MVT layers by tile ID in `src/data/combine.mjs`. It checks every output tile against the same layer, zoom, height and size rules before publishing `work/r2/hyd-<content hash>.pmtiles`. It uses the committed snapshot and Node.js. To change the underlying source data, see [Rebuild from source data](#rebuild-from-source-data). The supplied snapshot produced 152,761,252 bytes, 9,541 tiles at zooms 9–16 and a largest tile of 487,334 bytes. At zoom 13 and above, the combined tiles may include building footprints even when building rendering is off.

1. Upload the generated file to a dedicated public R2 bucket. Enable GET and HEAD, permit Range and expose ETag, Content-Length and Content-Range to each allowed app origin. Preserve byte ranges and leave HTTP Content-Encoding unset on the archive.
2. Set **`VITE_PMTILES_URL`** to the full public HTTPS URL in Vercel for Production and Preview. The city, building and shared-selection readers use this one URL. Vite and the service worker use the same environment resolution. Vercel builds fail with a configuration message if the variable is missing. A configured build omits the PMTiles bytes from `dist/`.
3. Deploy through Vercel's GitHub integration. `vercel.json` selects Vite, `npm run build` and `dist/`, sets the security headers and caches hashed assets for one year. HTML, the worker and unversioned data revalidate. Vercel handles compression. Local Vite preview negotiates Brotli sidecars.
4. For a new release, use a new filename, update the environment variable, and redeploy the matching app revision. Preserve the previous file for open tabs and rollback. The build embeds the URL in both the JavaScript and `sw.js`.

### Verify caching and ranges

On HTTPS or localhost the production service worker accepts only exact, bounded ranges on the configured archive URLs. It stores validated slices under the full versioned URL and byte offsets, then reconstructs HTTP 206 responses on cache hits. Changing the R2 filename rotates the cache. Activation deletes older revisions for the same app scope. Limits are 384 entries and 512 KiB per range. Unvisited areas and analysis data may still need connectivity. Disabled storage and quota errors fall back to the network.

For a deployed app, substitute the actual R2 object URL, corresponding local file and app origin. This probes two offsets, verifies the bytes and checks CORS.

```sh
npm run data:check-host -- https://tiles.example.com/hyd-v2.pmtiles work/r2/hyd-v2.pmtiles https://your-project.vercel.app
```

For local development, copy the public URL setting from `.env.example` into `.env.local` and restart Vite. Leave it blank for the bundled snapshot. In the latter case, after `npm run build` and `npm run preview`, run the following in a second terminal with the printed port. This checks the local metadata, canonical files, revisioned paths, sample bytes and immutable cache headers.

```sh
npm run data:check-host -- http://localhost:4173/data/ --production
```

## Credits and distribution

The derived database is available under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Credit [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright) via [Geofabrik](https://download.geofabrik.de/) and the [Overture Maps Foundation](https://docs.overturemaps.org/attribution/). The Overture building inputs include [Google Open Buildings](https://sites.research.google/open-buildings/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) and [Microsoft Global ML Building Footprints](https://github.com/microsoft/GlobalMLBuildingFootprints) under ODbL. These data have been clipped, joined, simplified and enriched with estimates. Keep attribution visible in downstream maps and preserve applicable database share-alike and access obligations when distributing the data.

## Visitor counts

Vercel production builds load `@vercel/analytics` asynchronously. See **Vercel → hyd-0500 → Analytics** for visitors and page views. The page URL omits query strings and shared map fragments. No custom map interaction events are sent. Local and preview builds skip analytics.
