import { useEffect } from 'react'
import L from 'leaflet'
import { useMap } from 'react-leaflet'
import type { ParkTrail } from '../../../domain/entities/ParkOverview'

export function SelectedTrailLayer({ trail }: { trail: ParkTrail | null }) {
  const map = useMap()

  useEffect(() => {
    if (!trail) return
    const pane = map.getPane('selected-trail-pane') ?? map.createPane('selected-trail-pane')
    pane.style.zIndex = '440'
    const lines = trail.lines.map((line) => line.map(([longitude, latitude]) => L.latLng(latitude, longitude)))
    const shared = { pane: 'selected-trail-pane', interactive: false, lineCap: 'round', lineJoin: 'round' } as const
    const layer = L.layerGroup([
      L.polyline(lines, { ...shared, color: '#ffffff', weight: 11, opacity: 0.95 }),
      L.polyline(lines, { ...shared, color: trail.colour, weight: 6, opacity: 1 }),
    ]).addTo(map)
    const [west, south, east, north] = trail.insideBounds
    map.closePopup()
    map.flyToBounds([[south, west], [north, east]], { padding: [56, 56], maxZoom: 14, duration: 0.9 })
    return () => { layer.remove() }
  }, [map, trail])

  return null
}
