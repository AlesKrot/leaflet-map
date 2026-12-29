import type { Position } from 'geojson'

/** Elevation grid of one park in PL-1992 metres (EPSG:2180). */
export interface TerrainGrid {
  /** Outer edges of the north-west cell. */
  west: number
  north: number
  /** Cell size in metres. */
  cell: number
  columns: number
  rows: number
  minimum: number
  maximum: number
  /** Metres above sea level, row by row from the north-west; NaN where there is no data. */
  heights: Float32Array
}

export interface TerrainPlace {
  kind: 'peak' | 'saddle' | 'water' | 'river' | 'junction' | 'settlement' | 'valley' | 'shelter'
  name: string
  position: Position
  /** Metres above sea level, as given in OpenStreetMap. */
  elevation?: number
  /** Higher values are labelled first. */
  rank: number
}

export interface TerrainNames {
  places: TerrainPlace[]
  rivers: Position[][]
}
