import type { Position } from 'geojson'
import type { Bounds } from '../../shared/utils/geo'

export interface HikingTrail {
  id: string
  name?: string
  ref?: string
  from?: string
  to?: string
  /** Colour used both on the map and in lists. */
  colour: string
  /** Full length declared by the data source, when present. */
  distanceKm?: number
  lines: Position[][]
}

export interface ParkTrail extends HikingTrail {
  /** Calculated from the geometry. */
  insideKm: number
  insideBounds: Bounds
}

export interface RailwayStation {
  name: string
  position: Position
}

export interface NearestStation extends RailwayStation {
  /** Straight line to the park boundary; 0 when the station is inside the park. */
  distanceKm: number
}
