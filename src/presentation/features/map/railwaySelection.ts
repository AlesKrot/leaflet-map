import L from 'leaflet'
import type { Position } from 'geojson'
import type { RailwayStation } from '../../../domain/entities/ParkOverview'
import { buildRailwaySections, findSectionAt, findSectionStations } from '../../../application/use-cases/railwaySections'
import type { RailwaySection } from '../../../application/use-cases/railwaySections'
import { formatNumber, labels } from '../../i18n'
import type { Language } from '../../i18n'

const selectionColour = '#f07f13'

/** Hides station names that would cover one another; more of them appear while zooming in. */
function hideOverlappingLabels(map: L.Map, markers: L.CircleMarker[]) {
  // The nearest-station label already names its station, so it keeps its place.
  const shown = [...map.getContainer().querySelectorAll('.nearest-station-tooltip')].map((element) => element.getBoundingClientRect())
  for (const marker of markers) {
    const element = marker.getTooltip()?.getElement()
    if (!element) continue
    const box = element.getBoundingClientRect()
    const overlaps = shown.some((other) =>
      box.left < other.right && box.right > other.left && box.top < other.bottom && box.bottom > other.top)
    element.style.visibility = overlaps ? 'hidden' : ''
    if (!overlaps) shown.push(box)
  }
}

export function createRailwaySelection(map: L.Map) {
  map.createPane('railway-selection-pane').style.zIndex = '425'
  map.createPane('railway-selection-station-pane').style.zIndex = '452'
  let sections: RailwaySection[] | null = null
  let layer: L.LayerGroup | null = null
  let popup: L.Popup | null = null
  let markers: L.CircleMarker[] = []
  let labelTimer = 0
  // Leaflet fades a closed label out for 200 ms; wait until the old nearest-station label is gone.
  const updateLabels = () => {
    window.clearTimeout(labelTimer)
    labelTimer = window.setTimeout(() => hideOverlappingLabels(map, markers), 250)
  }

  const clear = () => {
    window.clearTimeout(labelTimer)
    map.off('zoomend moveend', updateLabels)
    layer?.remove()
    if (popup) map.closePopup(popup)
    layer = null
    popup = null
    markers = []
  }

  const select = (latlng: L.LatLng, tracks: Position[][], stations: RailwayStation[], language: Language) => {
    clear()
    sections ??= buildRailwaySections(tracks)
    const section = findSectionAt(sections, [latlng.lng, latlng.lat])
    if (!section) return
    const text = labels[language]
    const found = findSectionStations(section, stations)

    const lines = section.lines.map((line) => line.map(([longitude, latitude]) => L.latLng(latitude, longitude)))
    const shared = { pane: 'railway-selection-pane', interactive: false, lineCap: 'round', lineJoin: 'round' } as const
    markers = found.stations.map(({ name, position }) => L.circleMarker([position[1], position[0]], {
      pane: 'railway-selection-station-pane',
      radius: 6,
      color: '#ffffff',
      weight: 2,
      fillColor: selectionColour,
      fillOpacity: 1,
      bubblingMouseEvents: false,
    }).bindTooltip(name, { permanent: true, direction: 'top', offset: [0, -6], className: 'railway-station-tooltip' }))
    layer = L.layerGroup([
      L.polyline(lines, { ...shared, color: '#ffffff', weight: 10, opacity: 0.95 }),
      L.polyline(lines, { ...shared, color: selectionColour, weight: 5, opacity: 1 }),
      ...markers,
    ]).addTo(map)

    const content = document.createElement('div')
    content.className = 'park-info-popup'
    const title = document.createElement('strong')
    title.textContent = found.ends.join(' – ') || text.railJunction
    const kind = document.createElement('span')
    kind.textContent = section.ends.length ? text.railSection : text.railJunction
    const summary = document.createElement('p')
    summary.textContent = [
      `${text.stations}: ${found.stations.length}`,
      section.ends.length ? `≈ ${formatNumber(section.lengthKm, language, 0)} km` : '',
    ].filter(Boolean).join(' · ')
    content.append(title, kind, summary)
    popup = L.popup({ autoPan: false, closeOnClick: false, className: 'park-info-popup-shell' }).setLatLng(latlng).setContent(content).openOn(map)
    popup.on('remove', clear)

    map.on('zoomend moveend', updateLabels)
    updateLabels()
    const bounds = L.latLngBounds(lines.flat())
    map.flyToBounds(bounds, { paddingTopLeft: [70, 120], paddingBottomRight: [70, 90], maxZoom: 13, duration: 1 })
  }

  return { clear, select }
}
