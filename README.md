# HYD-0500 · Hyderabad

Phase 2 is a strict TypeScript and Vite application. MapLibre GL JS renders the Hyderabad snapshot from a local PMTiles vector archive. The browser fetches byte ranges, worker scripts, map style assets and label anchors from the same static origin. No live map API, external glyph server, access token or tile server is needed.

## Run the map

Use Node.js 24 LTS and npm in the project directory.

```sh
npm install && npm run build
npm run preview
```

Open the local URL printed by Vite. Use `npm run dev` for development with hot reload. It reassembles the snapshot before serving. Use HTTP even for local testing because PMTiles requires range requests.

- Pan by dragging or using arrow keys while the map is focused. Scroll, pinch or use the + and − buttons to zoom. Right-drag vertically to pitch and horizontally to rotate. On touchscreens use two fingers. With the keyboard hold Shift while using the arrow keys.
- The compass levels the view and points north. The target button or Home returns to the initial view near Hussain Sagar. Use ? for shortcuts. The status bar follows the camera. The Layers and Map info drawers open empty as specified for Phase 2. Escape closes them.
- A progress screen covers initialization. A WebGL 2 failure displays recovery instructions. Reduced-motion preferences disable the reveal animation and camera button transitions. Screen width determines the initial longitude to keep the lake in view.

## Verify the foundation

```sh
npm test
npm run typecheck
npm run size
npm run data:verify
```

The build runs the tests, strict TypeScript checks and bundle size check. `npm run size` reads the Vite production manifest and sums each separately gzip-compressed main-thread file once. This includes the automatic MapLibre import, even though it uses dynamic import. The build fails at 250,000 bytes. It reports the PMTiles and MapLibre worker scripts separately. They are fetched when the map starts. The 3D engine is behind an unused dynamic import, so Vite omits it entirely from this phase. No routing, isochrone or query worker starts.

In developer tools, verify that requests for `data/city.pmtiles` return HTTP 206. The buildings archive and graph should have no requests. The Performance API exposes `hyd:map` for the rendered center and at least 60% of the requested tiles, and `hyd:complete` for MapLibre's initial load event. The opening fade takes up to 150 ms. Test frame pacing and long tasks on hardware-accelerated devices. A software WebGL session cannot certify the laptop or phone budgets.

### Code layout

| Location | Responsibility |
| --- | --- |
| `src/main.ts`, `src/core/` | Startup, progress, WebGL recovery, PMTiles protocol, constrained camera, lazy loading |
| `src/config.mjs` | Shared bounds, palette, class widths, zoom ranges, camera and performance budgets |
| `src/layers/` | Native MapLibre paint rules, label placement, grid, water and park textures |
| `src/ui/` | Vanilla CSS, shell, input, accessibility and camera readouts |
| `src/shaders/` | Build-time packaging and runtime loading of the pinned MapLibre GLSL sources |
| `src/workers/` | Archive reads and decompression with transferable buffers and cancellation |
| `src/data/`, `src/utils/` | Reproducible data processing and verification |
| `scripts/budget.mjs`, `test/` | Bundle accounting and tests |

MapLibre is pinned to 5.24.2. Vite consumes the source modules for tree shaking and emits their existing GLSL strings as a single static JSON asset. The Vite plugin checks the generated shader format. When upgrading MapLibre, recheck the source layout, shader format, class-field transform and matching CSP worker in both dev and production. Phase 2 uses the stock MapLibre renderer.

## Verify the data snapshot

Phase 1 supplies static vector tiles and a motor-vehicle graph for **78.20° E, 17.20° N to 78.70° E, 17.60° N**. The clean build assembles the verified snapshot into `dist/data/`. It checks byte counts and SHA-256 digests before replacing the assembled data. It needs no GIS tools or source download. Git stores snapshot parts of at most 48 MiB.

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

Only regeneration requires **osmium-tool 1.18.0**, **DuckDB CLI 1.4.4 with its spatial extension** and **Tippecanoe 2.53.0** with native PMTiles output. The pipeline uses Node built-ins and these tools. Allow about 10 GB of free scratch space and 8–16 GB RAM. The working files live under `work/` and are ignored by Git.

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

Copy `.env.example` to `.env` if executables are outside PATH. Only the source commands read this optional file. The application build uses the snapshot.

```sh
npm install
npm run data:fetch
npm run data:generate
npm run build
npm run data:verify
```

- **`data:fetch`** downloads the dated [India PBF from Geofabrik](https://download.geofabrik.de/asia/india/india-261201.osm.pbf) and [Overture 2026-12-16.0 STAC index](https://stac.overturemaps.org/2026-12-16.0/collections.parquet). DuckDB selects the building partitions whose extents intersect Hyderabad. Node retrieves the selected public GeoParquet file over HTTPS. DuckDB filters row groups, repairs invalid polygons, intersects boundary footprints with the box and writes `work/hyderabad.parquet`. Input files are pinned in `src/config.mjs`. Downloads resume via HTTP ranges and cached files are rechecked.
- **`data:generate`** requires the fetched inputs. It runs osmium's smart extract with complete ways and multipolygons, then exports filtered GeoJSON sequences. Node assigns zoom priorities and builds the graph before simplification. DuckDB computes point-on-surface positions for area POIs and joins the building sources. Tippecanoe produces both archives, including the final bbox clip of complete OSM ways. The verifier runs before `data/snapshot/` is replaced. The final step regenerates `data/areas.geojson` from the original OSM polygons. Single interior anchors prevent duplicate lake and park labels at tile edges. Commit this file and the snapshot directory with configuration changes.
- **`data:refresh`** runs fetch, generation and build in order. It reuses the pinned cache. Changing the snapshot date is an explicit configuration change. Retain raw inputs for archival work because providers rotate old releases. Tool versions, input dates and checksums matter. Parallel geometry processing or a different tool version may change byte ordering.
- **`build`** assembles and validates deployable files from the committed parts. **`data:verify`** performs the full structural checks on those assembled files.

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

Each edge connects consecutive unsimplified way nodes. Shared OSM IDs create junctions. Merely crossing in map space does not. Clipped endpoints get independent boundary nodes. Reverse one-ways are stored in the permitted direction. Explicit two-way tags override implicit motorway and roundabout rules. Motor access exclusions and reversible ways are filtered. Class speeds are estimates. This graph omits turn restrictions, conditional restrictions, traffic, schedules and pedestrian routing. It is a routing input for a later phase.

## Static hosting

Upload the whole `dist/` directory to a static origin. Keep `index.html`, the `assets/` and `data/` directories, and the license files together. Serve JavaScript and worker files with a JavaScript MIME type. Enable gzip or Brotli for JavaScript, CSS, JSON and GeoJSON. If hosting the data separately, keep all four data files under a common versioned prefix and update the archive URL in `src/main.ts`. Keep PMTiles bytes unchanged. Serve archives as `application/vnd.pmtiles` or `application/octet-stream`, the graph as `application/octet-stream` and metadata as `application/json`. Disable HTTP gzip/Brotli transformations on PMTiles. Support GET and HEAD, byte ranges, HTTP 206 and a valid `Content-Range`. For cross-origin use, allow the map's origin and the `Range` request header and expose `Content-Range`, `Content-Length`, `Accept-Ranges` and `ETag`. Cache versioned files immutably and publish all files together.

Replace the example origin with the deployment directory.

```sh
curl -i -r 0-126 https://example.org/hyd/v1/city.pmtiles -o /dev/null -D -
npm run data:check-host -- https://example.org/hyd/v1/
```

The host check compares metadata and two byte ranges in each archive against the local build. A full-file HTTP 200 response to a range request fails. Browser CORS policy must also permit the consuming site.

## Credits and distribution

The derived database is available under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Credit [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright) via [Geofabrik](https://download.geofabrik.de/) and the [Overture Maps Foundation](https://docs.overturemaps.org/attribution/). The Overture building inputs include [Google Open Buildings](https://sites.research.google/open-buildings/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) and [Microsoft Global ML Building Footprints](https://github.com/microsoft/GlobalMLBuildingFootprints) under ODbL. These data have been clipped, joined, simplified and enriched with estimates. Keep attribution visible in downstream maps and preserve applicable database share-alike and access obligations when distributing the data.
