import type { Feature, LineString } from 'geojson'

export interface NationalPark {
  id: string
  name: string
  boundaryId: string
  voivodeships: string[]
  category: 'national' | 'landscape'
  description: string
}

export interface HikingRoute {
  id: string
  name: string
  parkId: string
  distanceKm?: number
  durationHours?: number
  ascentMeters?: number
  geometry?: Feature<LineString>
}
