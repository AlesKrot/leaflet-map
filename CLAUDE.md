# Szlak: geoportal of Polish parks, trails and rail

University GIS assignment (Leaflet, static site on GitHub Pages). UI default language: Polish; also `be`, `en`.
Full product vision, roadmap and assignment text: `AGENTS.md` (local, gitignored). Read it only when scope or requirements are in question.

## Commands
- `npm run dev` / `npm run build` (`tsc -b` + Vite) / `npm run lint` (oxlint) / `npm run preview`
- `npm run update:content` re-downloads park descriptions (Wikipedia) and huts (Overpass). Wikipedia rate-limits, so it takes several minutes; `-- --titles` only checks article titles.
- `scripts/build-trails.py` rebuilds the hiking trails (needs Python with `osmium` and a 2 GB extract kept outside the repository).
- `node scripts/build-terrain.mjs` builds elevation grids for parks (national and landscape) missing from `public/data/terrain/index.json` (about a minute per park, saved one by one); with codes (`PK.90 PN.14`) it rebuilds those parks.
- `node scripts/build-places.mjs` collects names for the 3D view (Overpass + Wikidata) for parks without a `*.places.json`; with codes it downloads those parks again. The Overpass server has fair use limits: the script asks slowly and stops when blocked. Never run two at once, retry quickly or switch servers to get around a block; run it again later to resume (answers are cached in the temp folder).
- No tests. Validate changes with build + lint. Push to `main` deploys via `.github/workflows/deploy.yml`.
- Vite `base` is `/leaflet-map/`; build asset URLs from `import.meta.env.BASE_URL`.

## Do not read (large or generated)
- `public/data/*.gz` (all geodata), `public/data/terrain/`, `public/data/shelters.geojson`, `public/data/park-info/`, `package-lock.json`, `dist/`, `node_modules/`
- `src/infrastructure/data/landscapeParks.ts` (41 KB, 126 uniform records): grep for one park instead.
- To inspect geodata, decompress it in a short Node script and print only counts or a sample.

## Where things are
Stack: React 19, TypeScript, Vite 8, Leaflet 1.9, react-leaflet 5. Dependencies point presentation → application → domain.

| File | Contents |
|---|---|
| `src/App.tsx` | App state, park list, language picker, legend |
| `src/presentation/components/` | `ParkDetails.tsx` (left panel: facts, description, station, huts, trails), `RailSearchDialog.tsx` (train search with results) |
| `src/infrastructure/api/transitous.ts` | Train connections; the link to KOLEO is built in `src/shared/utils/koleoLink.ts` |
| `src/presentation/i18n.ts` | `labels` (pl/be/en), `useLabels`, `formatNumber` |
| `src/App.css` | All component styles, including Leaflet control overrides; breakpoints 1050 / 700 px |
| `src/presentation/features/map/MapCanvas.tsx` | Everything on the map: `ParkLayersControl` (all layers, layer panel, basemaps), `SelectedParkFocus` (zoom + halo). Next to it: `NearestStationLayer.tsx`, `SelectedTrailLayer.tsx`, `shelters.ts`, `railwaySelection.ts` |
| `src/presentation/features/terrain/` | 3D view of a park: `TerrainDialog.tsx` (lazy chunk with three.js), `terrainScene.ts` (mesh, photo, lines, camera), `terrainLabels.ts` (HTML names, collisions, profile marker) |
| `src/application/use-cases/` | `parkOverview.ts` (area, trails in park, nearest station), `terrainMesh.ts` (`buildTerrainMesh`, `heightAt`, `drapeLine`), `elevationProfile.ts`, `railwaySections.ts` (splits the network between junctions) |
| `src/infrastructure/data/` | Loaders: `protectedAreas.ts`, `hikingRoutes.ts`, `railway.ts`, `terrain.ts`, `orthophoto.ts` (GUGiK WMTS tiles joined into one texture), `loadGeoJsonAsset.ts`; metadata: `nationalParks.ts`, `landscapeParks.ts` |
| `src/app/dependencies.ts` | Use-case wiring; `getParkArea/Trails/NearestStation(boundaryId)`, cached per park |
| `src/domain/entities/NationalPark.ts` | `NationalPark` (also used for landscape parks via `category`); `ParkOverview.ts` has trails and stations |

## How it works
- State is in `App`: `selection` is the chosen park (none = park list), `selectedTrail`, `trailsVisible`. No router or store.
- Park metadata joins geometry by `boundaryId` = GeoJSON `kodinspire`. Boundaries are `public/data/{national,landscape}-parks.geojson.gz`: one feature per park, simplified to 5 m (mapshaper), 5 decimals.
- Park boundaries all load at startup. Below zoom 8 (`detailMinZoom`) is the overview: stronger park fill, thin rail and trails. Trails and huts are off by default. The `trails-toggle` button switches both; the layer panel switches each on its own. Trail data loads on first use (layer or park details); stations render at zoom >= 11 and are filtered to within 250 m of a track.
- Trails and stations draw on canvas; parks and rail are SVG. Any new canvas renderer must be passed to `letPointerThroughCanvases` (`clickThroughCanvas.ts`), or it blocks clicks on parks. Pane z-index: selected park halo 405, parks 410, reserves 415, rail 420/421, selected rail 425, trails 430, selected trail 440, stations 450, selected rail stations 452, huts 453 (dots below zoom 8), nearest station 455.
- The rail data is one MultiLineString without line names and has gaps (e.g. no track to Łeba), so a clicked section is derived from topology: junction to junction, junctions under 2 km merged.
- Nearest station: straight line to the park boundary; metro and heritage lines are excluded by name and tags in `loadRegularTrainStations`.
- Trails: `hiking-routes.topojson.gz`, decoded to GeoJSON in `hikingRoutes.ts`. Properties are only `osm_id, name, ref, from, to, colour, distance`. Made by `scripts/build-trails.py` from the Geofabrik extract of Poland (steps in its header): routes tagged hiking, foot or walking that lie in Poland, sections joined into whole trails, simplified to 5 m.
- Terrain: `terrain/<boundaryId>.bin.gz` is an int16 grid in EPSG:2180 (delta-coded, 0.2 m steps, low bytes then high bytes, -32768 = no data), with a 1 km margin around the park; `index.json` has origin, cell size (at least 10 m, chosen for about 300,000 cells) and min/max of the whole grid. The "3D" button shows only for parks in the index. Mesh coordinates: x east, y up, z south, metres from the grid centre; convert WGS84 with `toPl1992`.
- Detached plots over 3 km from the rest and under 1 % of the park are left out of the grid (Kampinos had one 90 km away), so trails there have no profile. Kampinos has a denser grid (30 m) for its dunes.
- Flat parks: `localRelief` (median height difference within 1 km²) under 25 m gives ×10 exaggeration, a lower sun and a photo mixed with height colours; under 60 m gives at least ×4.
- 3D view: the photo is loaded from GUGiK WMTS in the browser (CORS is open; at most 150 tiles, 60 on phones); black or missing pixels keep the height colours. The scene is created once per park; `setTrails`, `setKinds`, `setPhoto` and `setMarker` change it. It renders only on change, so call `render` after a new kind of change.
- Names: `terrain/<boundaryId>.places.json` (`rank` = Wikipedia language count from Wikidata, isolation of peaks, lake size, nearness to a trail). Labels are placed by rank; those within 150 m of the selected trail go first; labels that collide, lie under a panel or behind a mountain are hidden.
- Terrain source: GUGiK WCS `NMT/GRID1` (free). It often hangs and returns empty data for large windows, so the script asks for small windows and retries. There is no data beyond the border. About a fifth of Podlaski Przełom Bugu is empty in this layer although GUGiK has the heights; do not fill it from `GetHByPointList`, which mixes up heights between points (`GetHByXY`, one point at a time, is right).
- Descriptions: `public/data/park-info/{pl,be,en}.json`, Polish text when a language has none. Text is CC BY-SA 4.0, so keep the Wikipedia link and licence next to it.
- Descriptions missing in `be` or `en` are our shortened translations of the Polish article, stored in `scripts/translations/` and merged by `update:content`; `translated: true` shows a note, which CC BY-SA requires.
- Nature reserves (`nature-reserves.geojson.gz`, `natureReserves.ts`, off by default, loaded on first use) come from the GDOŚ WFS `GDOS:Rezerwaty`: mapshaper `-filter '!/otulin/i.test(nazwa)' -dissolve kodinspire copy-fields=nazwa -simplify dp interval=5 keep-shapes` (no `-clean`, it undoes the simplification). The filter drops 453 buffer zones that share the code of their reserve.
- Huts are OSM objects in a park or within 1 km of it.
- Trains come from Transitous (free, non-commercial, open-source projects, best effort). Its terms need the visible link to its sources and a contact (the repo link) in the dialog. Search only on submit: one answer is about 350 KB. KOLEO has no public API, so only link to it.
- The layer panel is rebuilt on language change; layer visibility is read from the map.
- Trail profile: `elevationProfile.ts` (samples the grid every 20 m, orders the trail's parts, counts climbs of at least 5 m; within 0–33 m of GUGiK 1 m heights on 8 trails) and `TrailProfile.tsx` under the selected trail. The data has no walking direction, so it starts at the lower end. `profilePoint.ts` carries the hovered place to `SelectedTrailLayer`.
- Window events `szlak:poland-overview` and `szlak:open-rail-search` (`openRailSearch(destination)` in `railSearch.ts`) drive reset and the rail dialog; the map event `parkselection` clears station/trail selection.
- Basemaps: OSM (default) and OpenTopoMap (XYZ), GUGiK orthophoto (WMTS, EPSG:3857), GUGiK topo (WMS, EPSG:4326 only). The two GUGiK layers satisfy the assignment's WMS/WMTS requirement; keep them.
- Plugins: `leaflet.fullscreen`, `leaflet-panel-layers`. Types are in `leaflet-plugins.d.ts`.

## Known issues (delete each when fixed)
- Height profiles exist only in parks that have an elevation grid; there is no walking time.
- Region names and the short fallback descriptions in `nationalParks.ts` and `landscapeParks.ts` are only in Polish.

## Rules
- Must keep for the assignment: park theme, at least 2 raster basemaps, styled GeoJSON with popup/tooltip, layer control, an extra plugin, GitHub Pages.
- Never invent coordinates, distances, times or elevations. Check the licence and add attribution before adding a data source. No scraping (including mapa-turystyczna.pl).
- Keep changes small and in the existing structure; no new dependency without a clear reason. Strict TypeScript, no `any`.
- Put new user-visible text in `labels` for all three languages.
- Commit messages: `feat:`, `fix:`, `docs:`. Commit or push only when asked.
