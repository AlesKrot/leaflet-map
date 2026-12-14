import { useEffect, useRef, useState } from 'react'
import type { Feature, GeoJsonObject, LineString, Polygon, Position } from 'geojson'
import L from 'leaflet'
import { MapContainer, ZoomControl, useMap } from 'react-leaflet'
import type { ProtectedAreaLayers, ProtectedAreaProperties } from '../../../infrastructure/data/protectedAreas'
import { loadProtectedAreas } from '../../../infrastructure/data/protectedAreas'
import { FullScreen } from 'leaflet.fullscreen'
import 'leaflet/dist/leaflet.css'
import 'leaflet.fullscreen/dist/Control.FullScreen.css'
import 'leaflet-polylinedecorator'
import 'leaflet-panel-layers'
import 'leaflet-panel-layers/dist/leaflet-panel-layers.src.css'
import '@raruto/leaflet-elevation/dist/leaflet-elevation.css'

const polandOverview: [number, number] = [52.1, 19.4]
const polandBounds = L.latLngBounds([49, 14.1], [54.9, 24.2])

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
}: {
  areas: ProtectedAreaLayers | null
  boundaryId?: string
  category?: 'national' | 'landscape'
  name?: string
  description?: string
  source?: 'directory' | 'map'
  mapPoint?: [number, number]
  selectionVersion: number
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
    const content = document.createElement('div')
    content.className = 'park-info-popup'
    const title = document.createElement('strong')
    title.textContent = name
    const kind = document.createElement('span')
    kind.textContent = category === 'national' ? 'Park narodowy' : 'Park krajobrazowy'
    const summary = document.createElement('p')
    summary.textContent = description ?? ''
    content.append(title, kind, summary)
    const popup = L.popup({ autoPan: false, closeButton: false, closeOnClick: false, offset: [0, -8], className: 'park-info-popup-shell' }).setContent(content)

    const frame = requestAnimationFrame(() => {
      map.invalidateSize({ pan: false })
      let popupPoint: L.LatLng
      if (source === 'map' && mapPoint) {
        popupPoint = L.latLng(mapPoint[0], mapPoint[1])
        map.flyTo(popupPoint, Math.max(map.getZoom(), 12), { duration: 1.1 })
      } else if (bounds.isValid()) {
        map.flyToBounds(bounds, { padding: [42, 42], maxZoom: 12, duration: 1.1 })
        popupPoint = bounds.getCenter()
      } else return
      popup.setLatLng(popupPoint).openOn(map)
    })

    return () => {
      cancelAnimationFrame(frame)
      map.closePopup(popup)
    }
  }, [areas, boundaryId, category, description, map, mapPoint, name, selectionVersion, source])

  return null
}

function parkStyle(category: 'national' | 'landscape', selected: boolean, hovered: boolean) {
  return {
    color: selected ? '#183329' : hovered ? '#c5e06b' : category === 'national' ? '#315d4b' : '#866848',
    weight: selected ? 4.5 : hovered ? 4.5 : category === 'national' ? 2 : 1.7,
    opacity: 1,
    fillColor: selected ? (category === 'national' ? '#73a77d' : '#d1b987') : hovered ? '#b5cf62' : category === 'national' ? '#73a77d' : '#d1b987',
    fillOpacity: selected ? 0.2 : hovered ? 0.42 : category === 'national' ? 0.32 : 0.18,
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
}: {
  areas: ProtectedAreaLayers | null
  selectedBoundaryId?: string
  selectedCategory?: 'national' | 'landscape'
  hoveredBoundaryId?: string
  hoveredCategory?: 'national' | 'landscape'
  onSelectPark: (boundaryId: string, category: 'national' | 'landscape', mapPoint: [number, number]) => void
}) {
  const map = useMap()
  const selectionRef = useRef({ selectedBoundaryId, selectedCategory, hoveredBoundaryId, hoveredCategory })
  const onSelectRef = useRef(onSelectPark)
  selectionRef.current = { selectedBoundaryId, selectedCategory, hoveredBoundaryId, hoveredCategory }
  onSelectRef.current = onSelectPark
  const layersRef = useRef<{ national: L.GeoJSON; landscape: L.GeoJSON } | null>(null)

  useEffect(() => {
    if (!areas) return

    const makeAreaLayer = (category: 'national' | 'landscape', data: GeoJsonObject) => L.geoJSON(data, {
      style: (feature) => {
        const state = selectionRef.current
        const id = feature?.properties?.kodinspire as string | undefined
        return parkStyle(category, id === state.selectedBoundaryId && state.selectedCategory === category, id === state.hoveredBoundaryId && state.hoveredCategory === category)
      },
      onEachFeature: (feature, layer) => {
        const properties = feature.properties as ProtectedAreaProperties | null
        if (!properties) return
        if ('bindTooltip' in layer) {
          (layer as L.Layer & { bindTooltip: (content: string, options?: L.TooltipOptions) => L.Layer }).bindTooltip(properties.nazwa, { sticky: true })
        }
        layer.on('click', (event: L.LeafletMouseEvent) => {
          L.DomEvent.stopPropagation(event.originalEvent)
          if ('bringToFront' in layer && typeof layer.bringToFront === 'function') layer.bringToFront()
          onSelectRef.current(properties.kodinspire, category, [event.latlng.lat, event.latlng.lng])
        })
      },
      bubblingMouseEvents: false,
    })

    const nationalLayer = makeAreaLayer('national', areas.national as GeoJsonObject)
    const landscapeLayer = makeAreaLayer('landscape', areas.landscape as GeoJsonObject)
    layersRef.current = { national: nationalLayer, landscape: landscapeLayer }

    const osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    })
    const topo = L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
      subdomains: ['a', 'b', 'c'],
      maxZoom: 17,
      attribution: 'Map data: &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors · Map style: &copy; <a href="https://opentopomap.org/">OpenTopoMap</a> (CC-BY-SA)',
    })
    const panel = L.control.panelLayers(
      [
        { name: 'Mapa podstawowa', layer: osm, active: true },
        { name: 'Mapa topograficzna', layer: topo },
      ],
      [
        {
          group: 'Granice parków',
          collapsed: false,
          layers: [
            { name: 'Parki narodowe', layer: nationalLayer, active: true, icon: '<span class="panel-layer-mark is-national"></span>' },
            { name: 'Parki krajobrazowe', layer: landscapeLayer, active: true, icon: '<span class="panel-layer-mark is-landscape"></span>' },
          ],
        },
      ],
      { title: 'Warstwy mapy', position: 'bottomright', collapsed: true, collapsibleGroups: true, selectorGroup: true },
    )
    panel.addTo(map)

    return () => {
      panel.remove()
      osm.remove()
      topo.remove()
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
        return parkStyle(category, selected, hovered)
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
  }, [hoveredBoundaryId, hoveredCategory, selectedBoundaryId, selectedCategory])

  return null
}

function SelectedRouteLayers({ geometry }: { geometry?: Feature<LineString> }) {
  const map = useMap()

  useEffect(() => {
    if (!geometry) return
    const routeLayer = L.geoJSON(geometry, { style: { color: '#d87f5a', weight: 4, opacity: 0.95 } }).addTo(map)
    const lines: L.Polyline[] = []
    routeLayer.eachLayer((layer) => { if (layer instanceof L.Polyline) lines.push(layer) })
    if (lines.length === 0) {
      routeLayer.remove()
      return
    }
    const decorator = L.polylineDecorator(lines, {
      patterns: [{ offset: '12%', repeat: 72, symbol: L.Symbol.arrowHead({ pixelSize: 9, pathOptions: { color: '#d87f5a', fillOpacity: 1, weight: 1 } }) }],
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
  selectedBoundaryId,
  selectedCategory,
  selectedName,
  selectedDescription,
  selectionSource,
  selectedMapPoint,
  selectionVersion,
  hoveredBoundaryId,
  hoveredCategory,
  selectedRouteGeometry,
  onSelectPark,
}: {
  selectedBoundaryId?: string
  selectedCategory?: 'national' | 'landscape'
  selectedName?: string
  selectedDescription?: string
  selectionSource?: 'directory' | 'map'
  selectedMapPoint?: [number, number]
  selectionVersion: number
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
        <ParkLayersControl
          areas={areas}
          selectedBoundaryId={selectedBoundaryId}
          selectedCategory={selectedCategory}
          hoveredBoundaryId={hoveredBoundaryId}
          hoveredCategory={hoveredCategory}
          onSelectPark={onSelectPark}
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
