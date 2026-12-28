import { useContext, useEffect, useRef, useState } from 'react'
import type { Feature, GeoJsonObject, Polygon, Position } from 'geojson'
import L from 'leaflet'
import { MapContainer, ZoomControl, useMap } from 'react-leaflet'
import type { ProtectedAreaLayers, ProtectedAreaProperties } from '../../../infrastructure/data/protectedAreas'
import { loadProtectedAreas } from '../../../infrastructure/data/protectedAreas'
import { getHikingRouteColour, loadHikingRoutes } from '../../../infrastructure/data/hikingRoutes'
import type { HikingRouteProperties } from '../../../infrastructure/data/hikingRoutes'
import { loadRailwayTracks, loadStationsNearTracks, toRailwayStations } from '../../../infrastructure/data/railway'
import type { NearestStation, ParkShelter, ParkTrail } from '../../../domain/entities/ParkOverview'
import { getNearestStation, getShelters } from '../../../app/dependencies'
import { LanguageContext, labels, useLabels } from '../../i18n'
import type { Language } from '../../i18n'
import { NearestStationLayer } from './NearestStationLayer'
import { createNatureReserveLayer } from './natureReserves'
import { ShelterFocus, shelterMarker } from './shelters'
import { createRailwaySelection } from './railwaySelection'
import { SelectedTrailLayer } from './SelectedTrailLayer'
import { letPointerThroughCanvases } from './clickThroughCanvas'
import { FullScreen } from 'leaflet.fullscreen'
import 'leaflet/dist/leaflet.css'
import 'leaflet.fullscreen/dist/Control.FullScreen.css'
import 'leaflet-panel-layers'
import 'leaflet-panel-layers/dist/leaflet-panel-layers.src.css'

const polandOverview: [number, number] = [52.1, 19.4]
// One wording for all OSM layers, so Leaflet shows it once.
const osmAttribution = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> (ODbL)'
const stationWaitMs = 1500
const polandBounds = L.latLngBounds([49, 14.1], [54.9, 24.2])
const railwayStationsMinZoom = 11
// Below this zoom the map is an overview: strong park fill, thin rail and trails.
const detailMinZoom = 8

function InitialPolandView() {
  const map = useMap()

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      map.invalidateSize({ pan: false })
      map.fitBounds(polandBounds, { padding: [28, 28], maxZoom: 6.25, animate: false })
    })
    return () => cancelAnimationFrame(frame)
  }, [map])

  return null
}

function PolandOverviewFocus({ version }: { version: number }) {
  const map = useMap()
  useEffect(() => {
    if (version === 0) return
    map.flyToBounds(polandBounds, { padding: [28, 28], maxZoom: 6.25, duration: 1.1 })
  }, [map, version])
  return null
}

function FullScreenControl() {
  const map = useMap()
  const text = useLabels()

  useEffect(() => {
    const control = new FullScreen({
      position: 'topright',
      forceSeparateButton: true,
      title: text.fullscreen,
      titleCancel: text.exitFullscreen,
    })

    map.addControl(control)
    return () => {
      control.remove()
    }
  }, [map, text])

  return null
}

function polygonArea(coordinates: Polygon['coordinates']) {
  const ringArea = (ring: Position[]) => Math.abs(ring.slice(0, -1).reduce((area, point, index) => {
    const next = ring[index + 1]
    return area + point[0] * next[1] - next[0] * point[1]
  }, 0) / 2)
  return Math.max(0, ringArea(coordinates[0]) - coordinates.slice(1).reduce((sum, ring) => sum + ringArea(ring), 0))
}

function SelectedParkFocus({
  areas,
  boundaryId,
  category,
  source,
  mapPoint,
  selectionVersion,
}: {
  areas: ProtectedAreaLayers | null
  boundaryId?: string
  category?: 'national' | 'landscape'
  source?: 'directory' | 'map'
  mapPoint?: [number, number]
  selectionVersion: number
}) {
  const map = useMap()

  useEffect(() => {
    if (!areas || !boundaryId || !category) return
    const features = areas[category].features.filter((feature) => feature.properties.kodinspire === boundaryId)
    const polygons = features.flatMap((feature) => {
      if (feature.geometry.type === 'Polygon') return [feature.geometry.coordinates]
      if (feature.geometry.type === 'MultiPolygon') return feature.geometry.coordinates
      return []
    })
    const mainPolygon = polygons.sort((a, b) => polygonArea(b) - polygonArea(a))[0]
    if (!mainPolygon) return

    const bounds = L.geoJSON({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: mainPolygon } } as GeoJsonObject).getBounds()
    // Light halo under the park outline, so the selected park stands out on any basemap.
    const haloPane = map.getPane('selected-park-pane') ?? map.createPane('selected-park-pane')
    haloPane.style.zIndex = '405'
    const halo = L.geoJSON(features, {
      pane: 'selected-park-pane',
      interactive: false,
      style: { color: '#e4ff7a', weight: 11, opacity: 0.95, fill: false, lineJoin: 'round' },
    }).addTo(map)
    let active = true
    const show = (station: NearestStation | null) => {
      if (!active) return
      map.invalidateSize({ pan: false })
      const clicked = source === 'map' && mapPoint ? L.latLng(mapPoint[0], mapPoint[1]) : null
      const parkBounds = withStation(map, clicked && !bounds.contains(clicked) ? L.geoJSON(features).getBounds() : bounds, station)
      // The station label stands above its icon and must not be cut off by the edge of the map.
      const top = station && station.position[1] > bounds.getCenter().lat ? 132 : 56
      // After a click on the map, do not zoom out if the user is already closer.
      if (clicked && map.getBoundsZoom(parkBounds, false, L.point(112, top + 56)) <= map.getZoom()) return
      map.flyToBounds(parkBounds, { paddingTopLeft: [56, top], paddingBottomRight: [56, 56], maxZoom: 12, duration: 1.1 })
    }
    // The station decides the view, but slow data must not hold the map back.
    const timeout = new Promise<null>((resolve) => { setTimeout(resolve, stationWaitMs, null) })
    void Promise.race([getNearestStation(boundaryId).catch(() => null), timeout]).then(show)

    return () => {
      active = false
      halo.remove()
    }
  }, [areas, boundaryId, category, map, mapPoint, selectionVersion, source])

  return null
}

/** Includes the station in the view unless that would shrink the park by more than one zoom level. */
function withStation(map: L.Map, parkBounds: L.LatLngBounds, station: NearestStation | null) {
  if (!station) return parkBounds
  const extended = L.latLngBounds(parkBounds.getSouthWest(), parkBounds.getNorthEast()).extend([station.position[1], station.position[0]])
  const padding = L.point(112, 112)
  const parkZoom = Math.min(map.getBoundsZoom(parkBounds, false, padding), 12)
  return map.getBoundsZoom(extended, false, padding) >= parkZoom - 1 ? extended : parkBounds
}

function parkStyle(category: 'national' | 'landscape', selected: boolean, hovered: boolean, overview: boolean) {
  const baseFillOpacity = category === 'national' ? (overview ? 0.75 : 0.32) : (overview ? 0.5 : 0.18)
  return {
    color: selected ? '#183329' : hovered ? '#c5e06b' : category === 'national' ? '#315d4b' : '#866848',
    weight: selected ? 3 : hovered ? 3.1 : category === 'national' ? 2 : 1.7,
    opacity: 1,
    fillColor: selected ? '#c5e06b' : hovered ? '#b5cf62' : category === 'national' ? '#73a77d' : '#d1b987',
    fillOpacity: selected ? 0.42 : hovered ? Math.max(0.34, baseFillOpacity) : baseFillOpacity,
  }
}

function ParkLayersControl({
  areas,
  selectedBoundaryId,
  selectedCategory,
  hoveredBoundaryId,
  hoveredCategory,
  trailsVisible,
  onTrailsVisibleChange,
  onTrailsLoadingChange,
  onReservesLoadingChange,
  onSelectPark,
  onClearSelection,
}: {
  areas: ProtectedAreaLayers | null
  onTrailsLoadingChange: (loading: boolean) => void
  onReservesLoadingChange: (loading: boolean) => void
  trailsVisible: boolean
  onTrailsVisibleChange: (visible: boolean) => void
  selectedBoundaryId?: string
  selectedCategory?: 'national' | 'landscape'
  hoveredBoundaryId?: string
  hoveredCategory?: 'national' | 'landscape'
  onSelectPark: (boundaryId: string, category: 'national' | 'landscape', mapPoint: [number, number]) => void
  onClearSelection: () => void
}) {
  const map = useMap()
  const selectionRef = useRef({ selectedBoundaryId, selectedCategory, hoveredBoundaryId, hoveredCategory })
  const onSelectRef = useRef(onSelectPark)
  const onClearRef = useRef(onClearSelection)
  const language = useContext(LanguageContext)
  const languageRef = useRef(language)
  selectionRef.current = { selectedBoundaryId, selectedCategory, hoveredBoundaryId, hoveredCategory }
  onSelectRef.current = onSelectPark
  onClearRef.current = onClearSelection
  languageRef.current = language
  const showPanelRef = useRef<((language: Language) => void) | null>(null)
  const onReservesLoadingRef = useRef(onReservesLoadingChange)
  onReservesLoadingRef.current = onReservesLoadingChange
  const onTrailsLoadingRef = useRef(onTrailsLoadingChange)
  onTrailsLoadingRef.current = onTrailsLoadingChange
  const onTrailsVisibleRef = useRef(onTrailsVisibleChange)
  onTrailsVisibleRef.current = onTrailsVisibleChange
  const layersRef = useRef<{ national: L.GeoJSON; landscape: L.GeoJSON; trails: L.GeoJSON; shelters: L.LayerGroup } | null>(null)

  useEffect(() => {
    if (selectedBoundaryId) map.fire('parkselection')
  }, [map, selectedBoundaryId, selectedCategory])

  useEffect(() => {
    if (!areas) return

    map.createPane('protected-area-pane').style.zIndex = '410'
    map.createPane('railway-casing-pane').style.zIndex = '420'
    map.createPane('railway-line-pane').style.zIndex = '421'
    map.createPane('hiking-route-pane').style.zIndex = '430'
    map.createPane('railway-station-pane').style.zIndex = '450'

    const makeAreaLayer = (category: 'national' | 'landscape', data: GeoJsonObject) => L.geoJSON(data, {
      pane: 'protected-area-pane',
      style: (feature) => {
        const state = selectionRef.current
        const id = feature?.properties?.kodinspire as string | undefined
        return parkStyle(category, id === state.selectedBoundaryId && state.selectedCategory === category, id === state.hoveredBoundaryId && state.hoveredCategory === category, map.getZoom() < detailMinZoom)
      },
      onEachFeature: (feature, layer) => {
        const properties = feature.properties as ProtectedAreaProperties | null
        if (!properties) return
        if ('bindTooltip' in layer) {
          (layer as L.Layer & { bindTooltip: (content: string, options?: L.TooltipOptions) => L.Layer }).bindTooltip(properties.nazwa, { sticky: true })
        }
        layer.on('click', (event: L.LeafletMouseEvent) => {
          L.DomEvent.stopPropagation(event.originalEvent)
          map.fire('parkselection')
          if ('bringToFront' in layer && typeof layer.bringToFront === 'function') layer.bringToFront()
          onSelectRef.current(properties.kodinspire, category, [event.latlng.lat, event.latlng.lng])
        })
      },
      bubblingMouseEvents: false,
    })

    const nationalLayer = makeAreaLayer('national', areas.national as GeoJsonObject)
    const landscapeLayer = makeAreaLayer('landscape', areas.landscape as GeoJsonObject)

    const railwayTracks = L.geoJSON(undefined, {
      pane: 'railway-line-pane',
      style: () => {
        const overview = map.getZoom() < detailMinZoom
        return { color: '#347d8d', weight: overview ? 1 : 2.5, opacity: overview ? 0.55 : 0.98, lineCap: 'round', lineJoin: 'round', className: 'railway-track-line' }
      },
      attribution: osmAttribution,
    })
    const railwayTrackCasing = L.geoJSON(undefined, {
      pane: 'railway-casing-pane',
      interactive: false,
      style: () => ({ color: '#fffdf4', weight: 5.2, opacity: 0.94, stroke: map.getZoom() >= detailMinZoom, lineCap: 'round', lineJoin: 'round' }),
    })
    // Wide invisible line, so a thin track is easy to click or tap.
    const railwayHitArea = L.geoJSON(undefined, {
      pane: 'railway-line-pane',
      style: () => ({ weight: map.getZoom() < detailMinZoom ? 7 : 16, opacity: 0 }),
      bubblingMouseEvents: false,
    })
    const railwayTrackLayer = L.layerGroup([railwayTrackCasing, railwayTracks, railwayHitArea])
    const railwaySelection = createRailwaySelection(map)
    railwayHitArea.on('click', (event: L.LeafletMouseEvent) => {
      L.DomEvent.stopPropagation(event.originalEvent)
      closeSelectedStation()
      closeSelectedRoute()
      void Promise.all([loadRailwayTracks(), loadStationsNearTracks()])
        .then(([tracks, stations]) => {
          if (!map.hasLayer(railwayHitArea)) return
          railwaySelection.select(
            event.latlng,
            tracks.features.flatMap((feature) => feature.geometry.coordinates),
            toRailwayStations(stations),
            languageRef.current,
          )
        })
        .catch((error: unknown) => console.error('Nie udało się wybrać odcinka kolejowego.', error))
    })
    railwayHitArea.on('remove', railwaySelection.clear)
    map.on('parkselection', railwaySelection.clear)
    const stationRenderer = L.canvas({ pane: 'railway-station-pane', tolerance: L.Browser.mobile ? 8 : 2 })
    const railwayStations = L.geoJSON(undefined, {
      pane: 'railway-station-pane',
      attribution: osmAttribution,
      pointToLayer: (_feature, latlng) => L.circleMarker(latlng, {
        pane: 'railway-station-pane',
        renderer: stationRenderer,
        radius: 3.2,
        color: '#f7f6ee',
        weight: 1.5,
        fillColor: '#416e65',
        fillOpacity: 0.96,
        bubblingMouseEvents: false,
      }),
      onEachFeature: (feature, layer) => {
        const properties = feature.properties as { name?: string } | null
        if (!properties?.name || !(layer instanceof L.CircleMarker)) return
        layer.bindTooltip(properties.name, {
          direction: 'top',
          offset: [0, -5],
          className: 'railway-station-tooltip',
        })
        layer.on('click', (event: L.LeafletMouseEvent) => {
          L.DomEvent.stopPropagation(event.originalEvent)
          if (selectedStation && selectedStation !== layer) closeSelectedStation()
          onClearRef.current()
          selectedStation = layer
          const tooltip = layer.getTooltip()
          if (tooltip) tooltip.options.permanent = true
          layer.openTooltip()
          layer.setRadius(6)
          layer.setStyle({ color: '#ffffff', weight: 2, fillColor: '#c5e06b', fillOpacity: 1 })
          layer.bringToFront()
        })
        layer.on('mouseover', () => {
          if (selectedStation === layer) return
          layer.setRadius(6)
          layer.setStyle({ color: '#ffffff', weight: 2, fillColor: '#c5e06b', fillOpacity: 1 })
          layer.bringToFront()
        })
        layer.on('mouseout', () => {
          if (selectedStation === layer) return
          layer.setRadius(3.2)
          layer.setStyle({ color: '#f7f6ee', weight: 1.5, fillColor: '#416e65', fillOpacity: 0.96 })
        })
      },
    })
    let overviewStyle = map.getZoom() < detailMinZoom
    const syncStylesWithZoom = () => {
      const overview = map.getZoom() < detailMinZoom
      if (overview === overviewStyle) return
      overviewStyle = overview
      for (const layer of [nationalLayer, landscapeLayer, railwayTracks, railwayTrackCasing, railwayHitArea, routeLayer]) {
        if (layer.options.style) layer.setStyle(layer.options.style)
      }
    }
    map.on('zoomend', syncStylesWithZoom)
    let tracksLoading = false
    let stationsLoading = false
    let stationData: Awaited<ReturnType<typeof loadStationsNearTracks>> | null = null
    let selectedStation: L.CircleMarker | null = null
    let selectedRouteLayer: L.Path | null = null
    const closeSelectedRoute = () => {
      if (!selectedRouteLayer) return
      const tooltip = selectedRouteLayer.getTooltip()
      if (tooltip) tooltip.options.permanent = false
      selectedRouteLayer.closeTooltip()
      selectedRouteLayer.setStyle({ weight: 3, opacity: 0.96 })
      selectedRouteLayer = null
    }
    const closeSelectedStation = () => {
      if (!selectedStation) return
      const tooltip = selectedStation.getTooltip()
      if (tooltip) tooltip.options.permanent = false
      selectedStation.closeTooltip()
      selectedStation.setRadius(3.2)
      selectedStation.setStyle({ color: '#f7f6ee', weight: 1.5, fillColor: '#416e65', fillOpacity: 0.96 })
      selectedStation = null
    }
    const syncStationsWithZoom = () => {
      if (!map.hasLayer(railwayStations) || map.getZoom() < railwayStationsMinZoom) {
        closeSelectedStation()
        railwayStations.clearLayers()
        return
      }
      if (stationData) {
        if (railwayStations.getLayers().length === 0) railwayStations.addData(stationData)
        return
      }
      if (stationsLoading) return
      stationsLoading = true
      void loadStationsNearTracks()
        .then((stations) => {
          stationData = stations
          if (map.hasLayer(railwayStations) && map.getZoom() >= railwayStationsMinZoom) {
            railwayStations.addData(stationData)
          }
        })
        .catch((error: unknown) => console.error('Nie udało się wczytać stacji kolejowych.', error))
        .finally(() => { stationsLoading = false })
    }
    railwayTracks.on('add', () => {
      if (tracksLoading || railwayTracks.getLayers().length > 0) return
      tracksLoading = true
      void loadRailwayTracks()
        .then((data) => {
          railwayTrackCasing.addData(data)
          railwayTracks.addData(data)
          railwayHitArea.addData(data)
        })
        .catch((error: unknown) => console.error('Nie udało się wczytać sieci kolejowej.', error))
        .finally(() => { tracksLoading = false })
    })
    railwayStations.on('add', syncStationsWithZoom)
    railwayStations.on('remove', closeSelectedStation)
    map.on('parkselection', closeSelectedStation)
    map.on('zoomend', syncStationsWithZoom)
    const clearSelectionOnMapClick = () => {
      closeSelectedStation()
      closeSelectedRoute()
      railwaySelection.clear()
      onClearRef.current()
    }
    map.on('click', clearSelectionOnMapClick)

    let routeData: Awaited<ReturnType<typeof loadHikingRoutes>> | null = null
    let routesLoading = false
    const hikingRenderer = L.canvas({ pane: 'hiking-route-pane', tolerance: 2 })
    const stopPointerPassThrough = letPointerThroughCanvases(map, [hikingRenderer, stationRenderer])
    const routeLayer = L.geoJSON(undefined, {
      pane: 'hiking-route-pane',
      style: (feature) => ({
        color: getHikingRouteColour((feature?.properties as HikingRouteProperties | undefined)?.colour),
        renderer: hikingRenderer,
        weight: map.getZoom() < detailMinZoom ? 1.6 : 3,
        opacity: 0.96,
        lineCap: 'round',
        lineJoin: 'round',
      }),
      onEachFeature: (feature, layer) => {
        const tags = feature.properties as HikingRouteProperties
        const tooltip = document.createElement('div')
        tooltip.className = 'hiking-route-tooltip-content'
        const title = document.createElement('strong')
        title.textContent = tags.name || labels[languageRef.current].hikingTrail
        tooltip.append(title)
        const metadata = [tags.ref, tags.distance ? `${tags.distance} km` : undefined, tags.from && tags.to ? `${tags.from} → ${tags.to}` : undefined]
          .filter((value): value is string => Boolean(value))
        if (metadata.length) {
          const detail = document.createElement('span')
          detail.textContent = metadata.join(' · ')
          tooltip.append(detail)
        }
        if ('bindTooltip' in layer) {
          (layer as L.Layer & { bindTooltip: (content: HTMLElement, options: L.TooltipOptions) => L.Layer }).bindTooltip(tooltip, {
            sticky: true,
            className: 'hiking-route-tooltip',
          })
        }
        const setRouteWeight = (weight: number, opacity: number) => {
          if (layer instanceof L.Path) {
            layer.setStyle({ weight, opacity })
            if (weight > 2) layer.bringToFront()
          }
        }
        layer.on('click', (event: L.LeafletMouseEvent) => {
          L.DomEvent.stopPropagation(event.originalEvent)
          if (!(layer instanceof L.Path)) return
          if (selectedRouteLayer === layer) {
            closeSelectedRoute()
            return
          }
          closeSelectedRoute()
          selectedRouteLayer = layer
          const routeTooltip = layer.getTooltip()
          if (routeTooltip) routeTooltip.options.permanent = true
          layer.openTooltip(event.latlng)
          layer.setStyle({ weight: 5, opacity: 1 })
          layer.bringToFront()
        })
        layer.on('mouseover', () => setRouteWeight(4.8, 1))
        layer.on('mouseout', () => { if (selectedRouteLayer !== layer) setRouteWeight(3, 0.96) })
      },
      bubblingMouseEvents: false,
      attribution: osmAttribution,
    })
    const showHikingRoutes = () => {
      onTrailsVisibleRef.current(true)
      if (routeData || routesLoading) return
      routesLoading = true
      onTrailsLoadingRef.current(true)
      void loadHikingRoutes()
        .then((data) => {
          routeData = data
          routeLayer.addData(data)
        })
        .catch((error: unknown) => {
          console.error('Nie udało się wczytać szlaków pieszych.', error)
          routeLayer.remove()
        })
        .finally(() => {
          routesLoading = false
          onTrailsLoadingRef.current(false)
        })
    }
    map.on('parkselection', closeSelectedRoute)
    routeLayer.on('add', showHikingRoutes)
    routeLayer.on('remove', () => {
      closeSelectedRoute()
      onTrailsVisibleRef.current(false)
    })

    const osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: osmAttribution,
    })
    const topo = L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
      subdomains: ['a', 'b', 'c'],
      maxZoom: 17,
      attribution: 'Map data: &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors · Map style: &copy; <a href="https://opentopomap.org/">OpenTopoMap</a> (CC-BY-SA)',
    })
    const shelterPane = map.createPane('shelter-pane')
    shelterPane.style.zIndex = '453'
    // Small dots on the overview, full icons closer in.
    const syncSheltersWithZoom = () => { shelterPane.classList.toggle('is-overview', map.getZoom() < detailMinZoom) }
    syncSheltersWithZoom()
    map.on('zoomend', syncSheltersWithZoom)
    const shelterLayer = L.layerGroup([], { attribution: osmAttribution })
    shelterLayer.once('add', () => {
      getShelters()
        .then((shelters) => { for (const shelter of shelters) shelterLayer.addLayer(shelterMarker(shelter, () => languageRef.current)) })
        .catch((error: unknown) => console.error('Nie udało się wczytać schronisk.', error))
    })

    layersRef.current = { national: nationalLayer, landscape: landscapeLayer, trails: routeLayer, shelters: shelterLayer }
    const reserveLayer = createNatureReserveLayer(map, () => languageRef.current, (loading) => onReservesLoadingRef.current(loading))

    const gugikAttribution = '&copy; <a href="https://www.geoportal.gov.pl/">GUGiK</a>'
    const orthophoto = L.tileLayer('https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMTS/StandardResolution?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTOFOTOMAPA&STYLE=default&FORMAT=image/jpeg&TILEMATRIXSET=EPSG:3857&TILEMATRIX=EPSG:3857:{z}&TILEROW={y}&TILECOL={x}', {
      maxZoom: 19,
      bounds: polandBounds,
      attribution: gugikAttribution,
    })
    // This service does not offer EPSG:3857, so tiles are requested in EPSG:4326.
    const gugikTopo = L.tileLayer.wms('https://mapy.geoportal.gov.pl/wss/service/img/guest/TOPO/MapServer/WMSServer', {
      layers: 'Raster',
      format: 'image/png',
      version: '1.3.0',
      crs: L.CRS.EPSG4326,
      maxZoom: 19,
      bounds: polandBounds,
      attribution: gugikAttribution,
    })
    let panel: L.Control | null = null
    const showPanel = (panelLanguage: Language) => {
      const text = labels[panelLanguage]
      const firstTime = !panel
      const isActive = (layer: L.Layer, initially: boolean) => firstTime ? initially : map.hasLayer(layer)
      const base = [
        { name: text.baseMap, layer: osm, active: isActive(osm, true) },
        { name: `${text.outdoorMap} · OpenTopoMap`, layer: topo, active: isActive(topo, false) },
        { name: `${text.orthophoto} · GUGiK WMTS`, layer: orthophoto, active: isActive(orthophoto, false) },
        { name: `${text.topoMap} · GUGiK WMS`, layer: gugikTopo, active: isActive(gugikTopo, false) },
      ]
      const overlay = (name: string, layer: L.Layer, mark: string, initially = true) =>
        ({ name, layer, active: isActive(layer, initially), icon: `<span class="panel-layer-mark is-${mark}"></span>` })
      const groups = [
        { group: text.boundaries, collapsed: true, layers: [overlay(text.legendNational, nationalLayer, 'national'), overlay(text.legendLandscape, landscapeLayer, 'landscape'), overlay(text.reserves, reserveLayer, 'reserve', false)] },
        { group: text.trailsGroup, collapsed: true, layers: [overlay(text.legendTrails, routeLayer, 'hiking-route', false), overlay(text.shelters, shelterLayer, 'shelter', false)] },
        { group: text.railGroup, collapsed: true, layers: [overlay(text.railwayLines, railwayTrackLayer, 'railway-line'), overlay(text.railwayStops, railwayStations, 'railway-station')] },
      ]
      panel?.remove()
      panel = L.control.panelLayers(base, groups, { title: text.layers, position: 'topright', collapsed: true, collapsibleGroups: true })
      panel.addTo(map)
    }
    showPanel(languageRef.current)
    showPanelRef.current = showPanel

    return () => {
      stopPointerPassThrough()
      panel?.remove()
      showPanelRef.current = null
      shelterLayer.remove()
      reserveLayer.remove()
      map.off('zoomend', syncSheltersWithZoom)
      railwayTrackLayer.remove()
      railwayTracks.remove()
      railwayTrackCasing.remove()
      railwayStations.remove()
      routeLayer.remove()
      hikingRenderer.remove()
      stationRenderer.remove()
      map.off('zoomend', syncStylesWithZoom)
      map.off('zoomend', syncStationsWithZoom)
      map.off('parkselection', railwaySelection.clear)
      map.off('parkselection', closeSelectedStation)
      map.off('parkselection', closeSelectedRoute)
      map.off('click', clearSelectionOnMapClick)
      osm.remove()
      topo.remove()
      orthophoto.remove()
      gugikTopo.remove()
      nationalLayer.remove()
      landscapeLayer.remove()
      layersRef.current = null
    }
  }, [areas, map])

  useEffect(() => {
    const layers = layersRef.current
    if (!layers) return
    for (const [category, layer] of [['national', layers.national], ['landscape', layers.landscape]] as const) {
      layer.setStyle((feature) => {
        const id = feature?.properties?.kodinspire as string | undefined
        const selected = id === selectedBoundaryId && selectedCategory === category
        const hovered = id === hoveredBoundaryId && hoveredCategory === category
        return parkStyle(category, selected, hovered, map.getZoom() < detailMinZoom)
      })
      if (hoveredCategory === category && hoveredBoundaryId) {
        layer.eachLayer((featureLayer) => {
          const featurePath = featureLayer as L.Path & { feature?: Feature }
          if (featureLayer instanceof L.Path && (featurePath.feature?.properties?.kodinspire as string | undefined) === hoveredBoundaryId) {
            featureLayer.bringToFront()
          }
        })
      }
    }
  }, [hoveredBoundaryId, hoveredCategory, map, selectedBoundaryId, selectedCategory])

  const shownLanguage = useRef(language)
  useEffect(() => {
    if (shownLanguage.current === language) return
    shownLanguage.current = language
    showPanelRef.current?.(language)
  }, [language])

  useEffect(() => {
    const layers = layersRef.current
    // The layer panel has already switched the trails itself; only the button also switches the huts.
    if (!layers || map.hasLayer(layers.trails) === trailsVisible) return
    for (const layer of [layers.trails, layers.shelters]) {
      if (trailsVisible) layer.addTo(map)
      else layer.remove()
    }
  }, [areas, map, trailsVisible])

  return null
}

export function MapCanvas({
  overviewVersion,
  selectedBoundaryId,
  selectedCategory,
  selectionSource,
  selectedMapPoint,
  selectionVersion,
  onClearSelection,
  hoveredBoundaryId,
  hoveredCategory,
  selectedTrail,
  stationFocusVersion,
  focusedShelter,
  trailsVisible,
  onTrailsVisibleChange,
  onSelectPark,
}: {
  overviewVersion: number
  selectedBoundaryId?: string
  selectedCategory?: 'national' | 'landscape'
  selectionSource?: 'directory' | 'map'
  selectedMapPoint?: [number, number]
  selectionVersion: number
  onClearSelection: () => void
  hoveredBoundaryId?: string
  hoveredCategory?: 'national' | 'landscape'
  selectedTrail: ParkTrail | null
  stationFocusVersion: number
  focusedShelter: ParkShelter | null
  trailsVisible: boolean
  onTrailsVisibleChange: (visible: boolean) => void
  onSelectPark: (boundaryId: string, category: 'national' | 'landscape', mapPoint: [number, number]) => void
}) {
  const text = useLabels()
  const [areas, setAreas] = useState<ProtectedAreaLayers | null>(null)
  const [dataStatus, setDataStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [loadError, setLoadError] = useState('')
  const [trailsLoading, setTrailsLoading] = useState(false)
  const [reservesLoading, setReservesLoading] = useState(false)
  const showsLoading = trailsVisible && trailsLoading

  useEffect(() => {
    let active = true
    loadProtectedAreas()
      .then((data) => {
        if (!active) return
        setAreas(data)
        setDataStatus('ready')
      })
      .catch((error: unknown) => {
        if (!active) return
        console.error('Nie udało się wczytać granic parków.', error)
        setLoadError(error instanceof Error ? error.message : String(error))
        setDataStatus('error')
      })
    return () => { active = false }
  }, [])

  return (
    <div className="map-canvas-shell">
      <MapContainer
        center={polandOverview}
        zoom={5.5}
        minZoom={4.5}
        maxZoom={17}
        zoomControl={false}
        scrollWheelZoom
        className="leaflet-map"
        aria-label={text.mapLabel}
      >
        <ZoomControl key={text.zoomIn} position="topright" zoomInTitle={text.zoomIn} zoomOutTitle={text.zoomOut} />
        <InitialPolandView />
        <PolandOverviewFocus version={overviewVersion} />
        <ParkLayersControl
          areas={areas}
          selectedBoundaryId={selectedBoundaryId}
          selectedCategory={selectedCategory}
          hoveredBoundaryId={hoveredBoundaryId}
          hoveredCategory={hoveredCategory}
          trailsVisible={trailsVisible}
          onTrailsVisibleChange={onTrailsVisibleChange}
          onTrailsLoadingChange={setTrailsLoading}
          onReservesLoadingChange={setReservesLoading}
          onSelectPark={onSelectPark}
          onClearSelection={onClearSelection}
        />
        <SelectedParkFocus
          areas={areas}
          boundaryId={selectedBoundaryId}
          category={selectedCategory}
          source={selectionSource}
          mapPoint={selectedMapPoint}
          selectionVersion={selectionVersion}
        />
        <NearestStationLayer areas={areas} selectedBoundaryId={selectedBoundaryId} focusVersion={stationFocusVersion} />
        <SelectedTrailLayer trail={selectedTrail} />
        <ShelterFocus shelter={focusedShelter} />
        <FullScreenControl />
      </MapContainer>
      <button
        type="button"
        className={`trails-toggle${trailsVisible ? ' is-active' : ''}`}
        aria-pressed={trailsVisible}
        aria-busy={showsLoading}
        disabled={!areas}
        onClick={() => onTrailsVisibleChange(!trailsVisible)}
      >
        <span className={showsLoading ? 'spinner' : 'trails-toggle-mark'} aria-hidden="true" />
        {showsLoading ? text.loadingTrails : trailsVisible ? text.hideTrails : text.showTrails}
      </button>
      {dataStatus === 'loading' && <div className="map-data-status" role="status">{text.loadingAreas}</div>}
      {reservesLoading && dataStatus !== 'error' && <div className="map-data-status" role="status"><span className="spinner" aria-hidden="true" /> {text.loadingReserves}</div>}
      {dataStatus === 'error' && (
        <div className="map-data-status is-error" role="alert">
          {text.areasError} {loadError}
        </div>
      )}
    </div>
  )
}
