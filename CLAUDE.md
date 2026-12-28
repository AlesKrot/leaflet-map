# Szlak: geoportal of Polish parks, trails and rail

University GIS assignment (Leaflet, static site on GitHub Pages). UI default language: Polish; also `be`, `en`.
Full product vision, roadmap and assignment text: `AGENTS.md` (local, gitignored). Read it only when scope or requirements are in question.

## Commands
- `npm run dev` / `npm run build` (`tsc -b` + Vite) / `npm run lint` (oxlint) / `npm run preview`
- `npm run update:content` re-downloads park descriptions (Wikipedia) and huts (Overpass). Wikipedia rate-limits, so it takes several minutes; `-- --titles` only checks article titles.
- No tests. Validate changes with build + lint. Push to `main` deploys via `.github/workflows/deploy.yml`.
- Vite `base` is `/leaflet-map/`; build asset URLs from `import.meta.env.BASE_URL`.

## Do not read (large or generated)
- `public/data/*.gz` (all geodata), `public/data/shelters.geojson`, `public/data/park-info/`, `package-lock.json`, `dist/`, `node_modules/`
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
| `src/application/use-cases/` | `parkOverview.ts` (area, trails in park, nearest station), `railwaySections.ts` (splits the network between junctions) |
| `src/infrastructure/data/` | Loaders: `protectedAreas.ts`, `hikingRoutes.ts`, `railway.ts`, `loadGeoJsonAsset.ts`; metadata: `nationalParks.ts`, `landscapeParks.ts` |
| `src/app/dependencies.ts` | Use-case wiring; `getParkArea/Trails/NearestStation(boundaryId)`, cached per park |
| `src/domain/entities/NationalPark.ts` | `NationalPark` (also used for landscape parks via `category`); `ParkOverview.ts` has trails and stations |

## How it works
- State is in `App`: `selection` is the chosen park (none = park list), `selectedTrail`, `trailsVisible`. No router or store.
- Park metadata joins geometry by `boundaryId` = GeoJSON `kodinspire`. Boundaries are `public/data/{national,landscape}-parks.geojson.gz`: one feature per park, simplified to 5 m (mapshaper), 5 decimals.
- Park boundaries all load at startup. Below zoom 8 (`detailMinZoom`) is the overview: stronger park fill, thin rail and trails. Trails and huts are off by default. The `trails-toggle` button switches both; the layer panel switches each on its own. Trail data loads on first use (layer or park details); stations render at zoom >= 11 and are filtered to within 250 m of a track.
- Trails and stations draw on canvas; parks and rail are SVG. Any new canvas renderer must be passed to `letPointerThroughCanvases` (`clickThroughCanvas.ts`), or it blocks clicks on parks. Pane z-index: selected park halo 405, parks 410, reserves 415, rail 420/421, selected rail 425, trails 430, selected trail 440, stations 450, selected rail stations 452, huts 453 (dots below zoom 8), nearest station 455.
- The rail data is one MultiLineString without line names and has gaps (e.g. no track to Łeba), so a clicked section is derived from topology: junction to junction, junctions under 2 km merged.
- Nearest station: straight line to the park boundary; metro and heritage lines are excluded by name and tags in `loadRegularTrainStations`.
- Trail attributes are in the OSM `other_tags` string; use `parseHikingRouteTags`.
- Descriptions: `public/data/park-info/{pl,be,en}.json`, Polish text when a language has none. Text is CC BY-SA 4.0, so keep the Wikipedia link and licence next to it.
- Descriptions missing in `be` or `en` are our shortened translations of the Polish article, stored in `scripts/translations/` and merged by `update:content`; `translated: true` shows a note, which CC BY-SA requires.
- Nature reserves (`nature-reserves.geojson.gz`, `natureReserves.ts`, off by default, loaded on first use) come from the GDOŚ WFS `GDOS:Rezerwaty`: mapshaper `-filter '!/otulin/i.test(nazwa)' -dissolve kodinspire copy-fields=nazwa -simplify dp interval=5 keep-shapes` (no `-clean`, it undoes the simplification). The filter drops 453 buffer zones that share the code of their reserve.
- Huts are OSM objects in a park or within 1 km of it.
- Trains come from Transitous (free, non-commercial, open-source projects, best effort). Its terms need the visible link to its sources and a contact (the repo link) in the dialog. Search only on submit: one answer is about 350 KB. KOLEO has no public API, so only link to it.
- The layer panel is rebuilt on language change; layer visibility is read from the map.
- Window events `szlak:poland-overview` and `szlak:open-rail-search` (`openRailSearch(destination)` in `railSearch.ts`) drive reset and the rail dialog; the map event `parkselection` clears station/trail selection.
- Basemaps: OSM (default) and OpenTopoMap (XYZ), GUGiK orthophoto (WMTS, EPSG:3857), GUGiK topo (WMS, EPSG:4326 only). The two GUGiK layers satisfy the assignment's WMS/WMTS requirement; keep them.
- Plugins: `leaflet.fullscreen`, `leaflet-panel-layers`. Types are in `leaflet-plugins.d.ts`.

## Known issues (delete each when fixed)
- Trail data has no elevation, so there is no climb, time or height profile.
- Region names and the short fallback descriptions in `nationalParks.ts` and `landscapeParks.ts` are only in Polish.

## Rules
- Must keep for the assignment: park theme, at least 2 raster basemaps, styled GeoJSON with popup/tooltip, layer control, an extra plugin, GitHub Pages.
- Never invent coordinates, distances, times or elevations. Check the licence and add attribution before adding a data source. No scraping (including mapa-turystyczna.pl).
- Keep changes small and in the existing structure; no new dependency without a clear reason. Strict TypeScript, no `any`.
- Put new user-visible text in `labels` for all three languages.
- Commit messages: `feat:`, `fix:`, `docs:`. Commit or push only when asked.
