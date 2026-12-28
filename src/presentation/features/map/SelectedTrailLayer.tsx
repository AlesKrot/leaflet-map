import { useEffect } from 'react'
import L from 'leaflet'
import { useMap } from 'react-leaflet'
import type { ParkTrail } from '../../../domain/entities/ParkOverview'
import { onProfilePoint } from '../../profilePoint'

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
    const marker = L.circleMarker([0, 0], { pane: 'selected-trail-pane', interactive: false, radius: 8, color: '#183329', weight: 3, fillColor: '#c5e06b', fillOpacity: 1 })
    const stopFollowing = onProfilePoint((position) => {
      if (position) marker.setLatLng([position[1], position[0]]).addTo(map).bringToFront()
      else marker.remove()
    })
    return () => {
      stopFollowing()
      marker.remove()
      layer.remove()
    }
  }, [map, trail])

  return null
}
