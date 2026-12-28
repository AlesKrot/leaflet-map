import { useEffect, useRef, useState } from 'react'
import type { Feature, GeoJsonObject, LineString, Polygon, Position } from 'geojson'
import L from 'leaflet'
import { MapContainer, ZoomControl, useMap } from 'react-leaflet'
import type { ProtectedAreaLayers, ProtectedAreaProperties } from '../../../infrastructure/data/protectedAreas'
import { loadProtectedAreas } from '../../../infrastructure/data/protectedAreas'
import { getHikingRouteColour, loadHikingRoutes, parseHikingRouteTags } from '../../../infrastructure/data/hikingRoutes'
import { keepStationsNearTracks, loadRailwayStations, loadRailwayTracks } from '../../../infrastructure/data/railway'
import { letPointerThroughCanvases } from './clickThroughCanvas'
import { FullScreen } from 'leaflet.fullscreen'
import 'leaflet/dist/leaflet.css'
import 'leaflet.fullscreen/dist/Control.FullScreen.css'
import 'leaflet-polylinedecorator'
import 'leaflet-panel-layers'
import 'leaflet-panel-layers/dist/leaflet-panel-layers.src.css'
import '@raruto/leaflet-elevation/dist/leaflet-elevation.css'

const polandOverview: [number, number] = [52.1, 19.4]
const polandBounds = L.latLngBounds([49, 14.1], [54.9, 24.2])
const railwayStationsMinZoom = 11
// Zoom 8 is the lowest level a selected park is fitted to on a phone, so its trails always show.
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

  useEffect(() => {
    const control = new FullScreen({
      position: 'topright',
      forceSeparateButton: true,
      title: 'Pełny ekran',
      titleCancel: 'Zamknij pełny ekran',
    })

    map.addControl(control)
    return () => {
      control.remove()
    }
  }, [map])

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
  name,
  description,
  source,
  mapPoint,
  selectionVersion,
  onClearSelection,
}: {
  areas: ProtectedAreaLayers | null
  boundaryId?: string
  category?: 'national' | 'landscape'
  name?: string
  description?: string
  source?: 'directory' | 'map'
  mapPoint?: [number, number]
  selectionVersion: number
  onClearSelection: () => void
}) {
  const map = useMap()

  useEffect(() => {
    if (!areas || !boundaryId || !category || !name) {
      map.closePopup()
      return
    }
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
    const content = document.createElement('div')
    content.className = 'park-info-popup'
    const heading = document.createElement('div')
    heading.className = 'park-info-popup-heading'
    const title = document.createElement('strong')
    title.textContent = name
    const close = document.createElement('button')
    close.type = 'button'
    close.className = 'park-info-popup-close'
    close.setAttribute('aria-label', 'Zamknij informacje o parku')
    close.textContent = '×'
    close.addEventListener('click', (event) => {
      event.preventDefault()
      event.stopPropagation()
      onClearSelection()
    })
    heading.append(title, close)
    const kind = document.createElement('span')
    kind.textContent = category === 'national' ? 'Park narodowy' : 'Park krajobrazowy'
    const summary = document.createElement('p')
    summary.textContent = description ?? ''
    content.append(heading, kind, summary)
    L.DomEvent.disableClickPropagation(content)
    const popup = L.popup({ autoPan: false, closeButton: false, closeOnClick: false, offset: [0, -8], className: 'park-info-popup-shell' }).setContent(content)

    const frame = requestAnimationFrame(() => {
      map.invalidateSize({ pan: false })
      let popupPoint: L.LatLng
      if (source === 'map' && mapPoint) {
        popupPoint = L.latLng(mapPoint[0], mapPoint[1])
        // Show the whole park, but do not zoom out if the user is already closer.
        const parkBounds = bounds.contains(popupPoint) ? bounds : L.geoJSON(features).getBounds()
        if (map.getBoundsZoom(parkBounds, false, L.point(84, 84)) > map.getZoom()) {
          map.flyToBounds(parkBounds, { padding: [42, 42], maxZoom: 12, duration: 1.1 })
        } else {
          map.panInside(popupPoint, { paddingTopLeft: [130, 170], paddingBottomRight: [130, 42] })
        }
      } else if (bounds.isValid()) {
        map.flyToBounds(bounds, { padding: [42, 42], maxZoom: 12, duration: 1.1 })
        popupPoint = bounds.getCenter()
      } else return
      popup.setLatLng(popupPoint).openOn(map)
    })

    return () => {
      cancelAnimationFrame(frame)
      map.closePopup(popup)
      halo.remove()
    }
  }, [areas, boundaryId, category, description, map, mapPoint, name, onClearSelection, selectionVersion, source])

  return null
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

type ElevationControl = L.Control & {
  addData: (data: Feature<LineString>) => Promise<unknown>
}

function ParkLayersControl({
  areas,
  selectedBoundaryId,
  selectedCategory,
  hoveredBoundaryId,
  hoveredCategory,
  onSelectPark,
  onClearSelection,
}: {
  areas: ProtectedAreaLayers | null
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
  selectionRef.current = { selectedBoundaryId, selectedCategory, hoveredBoundaryId, hoveredCategory }
  onSelectRef.current = onSelectPark
  onClearRef.current = onClearSelection
  const layersRef = useRef<{ national: L.GeoJSON; landscape: L.GeoJSON } | null>(null)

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
    layersRef.current = { national: nationalLayer, landscape: landscapeLayer }

    const railwayTracks = L.geoJSON(undefined, {
      pane: 'railway-line-pane',
      style: () => {
        const overview = map.getZoom() < detailMinZoom
        return { color: '#347d8d', weight: overview ? 1 : 2.5, opacity: overview ? 0.55 : 0.98, lineCap: 'round', lineJoin: 'round', className: 'railway-track-line' }
      },
      attribution: 'Dane kolejowe: &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> (ODbL)',
    })
    const railwayTrackCasing = L.geoJSON(undefined, {
      pane: 'railway-casing-pane',
      interactive: false,
      style: () => ({ color: '#fffdf4', weight: 5.2, opacity: 0.94, stroke: map.getZoom() >= detailMinZoom, lineCap: 'round', lineJoin: 'round' }),
    })
    const railwayTrackLayer = L.layerGroup([railwayTrackCasing, railwayTracks])
    const stationRenderer = L.canvas({ pane: 'railway-station-pane', tolerance: L.Browser.mobile ? 8 : 2 })
    const railwayStations = L.geoJSON(undefined, {
      pane: 'railway-station-pane',
      attribution: 'Stacje kolejowe: &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> (ODbL)',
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
      for (const layer of [nationalLayer, landscapeLayer, railwayTracks, railwayTrackCasing]) {
        if (layer.options.style) layer.setStyle(layer.options.style)
      }
    }
    map.on('zoomend', syncStylesWithZoom)
    let tracksLoading = false
    let stationsLoading = false
    let stationData: Awaited<ReturnType<typeof loadRailwayStations>> | null = null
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
      void Promise.all([loadRailwayStations(), loadRailwayTracks()])
        .then(([stations, tracks]) => {
          stationData = keepStationsNearTracks(stations, tracks)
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
        color: getHikingRouteColour(parseHikingRouteTags(String(feature?.properties?.other_tags ?? '')).colour),
        renderer: hikingRenderer,
        weight: 3,
        opacity: 0.96,
        lineCap: 'round',
        lineJoin: 'round',
      }),
      onEachFeature: (feature, layer) => {
        const properties = feature.properties as { name?: string; other_tags?: string } | null
        if (!properties) return
        const tags = parseHikingRouteTags(properties.other_tags ?? '')
        const tooltip = document.createElement('div')
        tooltip.className = 'hiking-route-tooltip-content'
        const title = document.createElement('strong')
        title.textContent = properties.name?.trim() || 'Szlak pieszy'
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
      attribution: 'Szlaki piesze: &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> (ODbL)',
    })
    const syncHikingRoutes = () => {
      if (!map.hasLayer(routeLayer) || map.getZoom() < detailMinZoom) {
        closeSelectedRoute()
        routeLayer.clearLayers()
        return
      }
      if (routeData) {
        if (routeLayer.getLayers().length === 0) routeLayer.addData(routeData)
        return
      }
      if (routesLoading) return
      routesLoading = true
      void loadHikingRoutes()
        .then((data) => {
          routeData = data
          if (map.hasLayer(routeLayer) && map.getZoom() >= detailMinZoom) routeLayer.addData(data)
        })
        .catch((error: unknown) => console.error('Nie udało się wczytać szlaków pieszych.', error))
        .finally(() => { routesLoading = false })
    }
    routeLayer.on('add', syncHikingRoutes)
    map.on('zoomend', syncHikingRoutes)
    map.on('parkselection', closeSelectedRoute)

    const osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    })
    const topo = L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
      subdomains: ['a', 'b', 'c'],
      maxZoom: 17,
      attribution: 'Map data: &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors · Map style: &copy; <a href="https://opentopomap.org/">OpenTopoMap</a> (CC-BY-SA)',
    })
    const gugikAttribution = '&copy; <a href="https://www.geoportal.gov.pl/">GUGiK</a>'
    const orthophoto = L.tileLayer('https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMTS/StandardResolution?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTOFOTOMAPA&STYLE=default&FORMAT=image/jpeg&TILEMATRIXSET=EPSG:3857&TILEMATRIX=EPSG:3857:{z}&TILEROW={y}&TILECOL={x}', {
      maxZoom: 19,
      bounds: polandBounds,
      attribution: `Ortofotomapa: ${gugikAttribution}`,
    })
    // This service does not offer EPSG:3857, so tiles are requested in EPSG:4326.
    const gugikTopo = L.tileLayer.wms('https://mapy.geoportal.gov.pl/wss/service/img/guest/TOPO/MapServer/WMSServer', {
      layers: 'Raster',
      format: 'image/png',
      version: '1.3.0',
      crs: L.CRS.EPSG4326,
      maxZoom: 19,
      bounds: polandBounds,
      attribution: `Mapa topograficzna: ${gugikAttribution}`,
    })
    const panel = L.control.panelLayers(
      [
        { name: 'Mapa podstawowa', layer: osm, active: true },
        { name: 'Mapa turystyczna · OpenTopoMap', layer: topo },
        { name: 'Ortofotomapa · GUGiK WMTS', layer: orthophoto },
        { name: 'Mapa topograficzna · GUGiK WMS', layer: gugikTopo },
      ],
      [
        {
          group: 'Granice parków',
          collapsed: true,
          layers: [
            { name: 'Parki narodowe', layer: nationalLayer, active: true, icon: '<span class="panel-layer-mark is-national"></span>' },
            { name: 'Parki krajobrazowe', layer: landscapeLayer, active: true, icon: '<span class="panel-layer-mark is-landscape"></span>' },
          ],
        },
        {
          group: 'Szlaki piesze',
          collapsed: true,
          layers: [
            { name: 'Szlaki turystyczne · kolory PTTK', layer: routeLayer, active: true, icon: '<span class="panel-layer-mark is-hiking-route"></span>' },
          ],
        },
        {
          group: 'Dojazd koleją',
          collapsed: true,
          layers: [
            { name: 'Linie kolejowe', layer: railwayTrackLayer, active: true, icon: '<span class="panel-layer-mark is-railway-line"></span>' },
            { name: 'Stacje i przystanki', layer: railwayStations, active: true, icon: '<span class="panel-layer-mark is-railway-station"></span>' },
          ],
        },
      ],
      { title: 'Warstwy mapy', position: 'topright', collapsed: true, collapsibleGroups: true },
    )
    panel.addTo(map)

    return () => {
      stopPointerPassThrough()
      panel.remove()
      railwayTrackLayer.remove()
      railwayTracks.remove()
      railwayTrackCasing.remove()
      railwayStations.remove()
      routeLayer.remove()
      hikingRenderer.remove()
      stationRenderer.remove()
      map.off('zoomend', syncStylesWithZoom)
      map.off('zoomend', syncStationsWithZoom)
      map.off('zoomend', syncHikingRoutes)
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

  return null
}

function SelectedRouteLayers({ geometry }: { geometry?: Feature<LineString> }) {
  const map = useMap()

  useEffect(() => {
    if (!geometry) return
    const pane = map.getPane('selected-route-pane') ?? map.createPane('selected-route-pane')
    pane.style.zIndex = '440'
    const routeLayer = L.geoJSON(geometry, { pane: 'selected-route-pane', style: { color: '#e3443d', weight: 4, opacity: 0.98 } }).addTo(map)
    const lines: L.Polyline[] = []
    routeLayer.eachLayer((layer) => { if (layer instanceof L.Polyline) lines.push(layer) })
    if (lines.length === 0) {
      routeLayer.remove()
      return
    }
    const decorator = L.polylineDecorator(lines, {
      patterns: [{ offset: '12%', repeat: 72, symbol: L.Symbol.arrowHead({ pixelSize: 9, pathOptions: { pane: 'selected-route-pane', color: '#e3443d', fillOpacity: 1, weight: 1 } }) }],
    }).addTo(map)
    return () => { decorator.remove(); routeLayer.remove() }
  }, [geometry, map])

  useEffect(() => {
    if (!geometry) return
    let active = true
    let control: ElevationControl | null = null
    ;(window as Window & { L?: typeof L }).L = L
    void import('@raruto/leaflet-elevation/src/index.js').then(() => {
      if (!active) return
      const leaflet = L as typeof L & { control: typeof L.control & { elevation: (options: Record<string, unknown>) => ElevationControl } }
      control = leaflet.control.elevation({
        detached: true,
        elevationDiv: '#route-elevation-profile',
        theme: 'lime-theme',
        hotline: false,
        distanceMarkers: false,
        edgeScale: false,
        waypoints: false,
        wptLabels: false,
        handlers: [
          import('@raruto/leaflet-elevation/src/handlers/altitude.js'),
          import('@raruto/leaflet-elevation/src/handlers/distance.js'),
        ],
      }).addTo(map)
      void control.addData(geometry)
    }).catch((error: unknown) => console.error('Nie udało się uruchomić profilu wysokości.', error))
    return () => {
      active = false
      control?.remove()
    }
  }, [geometry, map])

  return null
}

export function MapCanvas({
  overviewVersion,
  selectedBoundaryId,
  selectedCategory,
  selectedName,
  selectedDescription,
  selectionSource,
  selectedMapPoint,
  selectionVersion,
  onClearSelection,
  hoveredBoundaryId,
  hoveredCategory,
  selectedRouteGeometry,
  onSelectPark,
}: {
  overviewVersion: number
  selectedBoundaryId?: string
  selectedCategory?: 'national' | 'landscape'
  selectedName?: string
  selectedDescription?: string
  selectionSource?: 'directory' | 'map'
  selectedMapPoint?: [number, number]
  selectionVersion: number
  onClearSelection: () => void
  hoveredBoundaryId?: string
  hoveredCategory?: 'national' | 'landscape'
  selectedRouteGeometry?: Feature<LineString>
  onSelectPark: (boundaryId: string, category: 'national' | 'landscape', mapPoint: [number, number]) => void
}) {
  const [areas, setAreas] = useState<ProtectedAreaLayers | null>(null)
  const [dataStatus, setDataStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [loadError, setLoadError] = useState('')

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
        aria-label="Mapa Polski"
      >
        <ZoomControl position="topright" />
        <InitialPolandView />
        <PolandOverviewFocus version={overviewVersion} />
        <ParkLayersControl
          areas={areas}
          selectedBoundaryId={selectedBoundaryId}
          selectedCategory={selectedCategory}
          hoveredBoundaryId={hoveredBoundaryId}
          hoveredCategory={hoveredCategory}
          onSelectPark={onSelectPark}
          onClearSelection={onClearSelection}
        />
        <SelectedRouteLayers geometry={selectedRouteGeometry} />
        <SelectedParkFocus
          areas={areas}
          boundaryId={selectedBoundaryId}
          category={selectedCategory}
          name={selectedName}
          description={selectedDescription}
          source={selectionSource}
          mapPoint={selectedMapPoint}
          selectionVersion={selectionVersion}
          onClearSelection={onClearSelection}
        />
        <FullScreenControl />
      </MapContainer>
      {dataStatus === 'loading' && <div className="map-data-status" role="status">Ładowanie granic parków…</div>}
      {dataStatus === 'error' && (
        <div className="map-data-status is-error" role="alert">
          Nie udało się wczytać granic parków. {loadError}
        </div>
      )}
    </div>
  )
}
