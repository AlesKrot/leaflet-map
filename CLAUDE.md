# Szlak: geoportal of Polish parks, trails and rail

University GIS assignment (Leaflet, static site on GitHub Pages). UI default language: Polish; also `be`, `en`.
Full product vision, roadmap and assignment text: `AGENTS.md` (local, gitignored). Read it only when scope or requirements are in question.

## Commands
- `npm run dev` / `npm run build` (`tsc -b` + Vite) / `npm run lint` (oxlint) / `npm run preview`
- No tests. Validate changes with build + lint. Push to `main` deploys via `.github/workflows/deploy.yml`.
- Vite `base` is `/leaflet-map/`; build asset URLs from `import.meta.env.BASE_URL`.

## Do not read (large or generated)
- `public/data/*.gz` (all geodata), `package-lock.json`, `dist/`, `node_modules/`
- `src/infrastructure/data/landscapeParks.ts` (41 KB, 126 uniform records): grep for one park instead.
- To inspect geodata, decompress it in a short Node script and print only counts or a sample.

## Where things are
Stack: React 19, TypeScript, Vite 8, Leaflet 1.9, react-leaflet 5. Dependencies point presentation → application → domain.

| File | Contents |
|---|---|
| `src/App.tsx` | All sidebar UI (park list, park details with trail list), app state, rail dialog |
| `src/presentation/i18n.ts` | `labels` (pl/be/en), `useLabels`, `formatNumber` |
| `src/App.css` | All component styles, including Leaflet control overrides; breakpoints 1050 / 700 px |
| `src/presentation/features/map/MapCanvas.tsx` | Everything on the map: `ParkLayersControl` (all layers, layer panel, basemaps), `SelectedParkFocus` (zoom + halo). Next to it: `NearestStationLayer.tsx`, `SelectedTrailLayer.tsx`, `railwaySelection.ts` |
| `src/application/use-cases/` | `parkOverview.ts` (area, trails in park, nearest station), `railwaySections.ts` (splits the network between junctions) |
| `src/infrastructure/data/` | Loaders: `protectedAreas.ts`, `hikingRoutes.ts`, `railway.ts`, `loadGeoJsonAsset.ts`; metadata: `nationalParks.ts`, `landscapeParks.ts` |
| `src/app/dependencies.ts` | Use-case wiring; `getParkArea/Trails/NearestStation(boundaryId)`, cached per park |
| `src/domain/entities/NationalPark.ts` | `NationalPark` (also used for landscape parks via `category`); `ParkOverview.ts` has trails and stations |

## How it works
- State is in `App`: `selection` is the chosen park (none = park list), `selectedTrail`, `trailsVisible`. No router or store.
- Park metadata joins geometry by `boundaryId` = GeoJSON `kodinspire`. Boundaries are `public/data/{national,landscape}-parks.geojson.gz`: one feature per park, simplified to 5 m (mapshaper), 5 decimals.
- Park boundaries all load at startup. Below zoom 8 (`detailMinZoom`) is the overview: stronger park fill, thin rail and trails. The trail layer is off by default; the `trails-toggle` button and the layer panel both switch it. Trail data loads on first use (layer or park details); stations render at zoom >= 11 and are filtered to within 250 m of a track.
- Trails and stations draw on canvas; parks and rail are SVG. Any new canvas renderer must be passed to `letPointerThroughCanvases` (`clickThroughCanvas.ts`), or it blocks clicks on parks. Pane z-index: selected park halo 405, parks 410, rail 420/421, selected rail 425, trails 430, selected trail 440, stations 450, selected rail stations 452, nearest station 455.
- The rail data is one MultiLineString without line names and has gaps (e.g. no track to Łeba), so a clicked section is derived from topology: junction to junction, junctions under 2 km merged.
- Nearest station: straight line to the park boundary; metro and heritage lines are excluded by name and tags in `loadRegularTrainStations`.
- Trail attributes are in the OSM `other_tags` string; use `parseHikingRouteTags`.
- Window events `szlak:poland-overview` and `szlak:open-rail-search` drive reset and the rail dialog; the map event `parkselection` clears station/trail selection.
- Basemaps: OSM (default) and OpenTopoMap (XYZ), GUGiK orthophoto (WMTS, EPSG:3857), GUGiK topo (WMS, EPSG:4326 only). The two GUGiK layers satisfy the assignment's WMS/WMTS requirement; keep them.
- Plugins: `leaflet.fullscreen`, `leaflet-panel-layers`. Types are in `leaflet-plugins.d.ts`.

## Known issues (delete each when fixed)
- Trail data has no elevation, so there is no climb, time or height profile.
- Many UI strings, and all map strings, are hardcoded in Polish outside `labels`.

## Rules
- Must keep for the assignment: park theme, at least 2 raster basemaps, styled GeoJSON with popup/tooltip, layer control, an extra plugin, GitHub Pages.
- Never invent coordinates, distances, times or elevations. Check the licence and add attribution before adding a data source. No scraping (including mapa-turystyczna.pl).
- Keep changes small and in the existing structure; no new dependency without a clear reason. Strict TypeScript, no `any`.
- Put new user-visible text in `labels` for all three languages.
- Commit messages: `feat:`, `fix:`, `docs:`. Commit or push only when asked.
