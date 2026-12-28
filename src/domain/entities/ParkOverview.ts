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

export interface ParkDescription {
  /** A shortened translation of the Polish article instead of an article in this language. */
  translated?: boolean
  /** Language of the text; differs from the interface when there is no translation. */
  language: 'pl' | 'be' | 'en'
  url: string
  intro: string
  sections: { title: string; text: string }[]
}

export interface Shelter {
  id: string
  name: string
  kind: 'mountain' | 'unstaffed' | 'hostel'
  operator?: string
  elevation?: number
  website?: string
  phone?: string
  position: Position
}

export interface ParkShelter extends Shelter {
  /** Straight line to the park boundary; 0 when inside. */
  distanceKm: number
}
