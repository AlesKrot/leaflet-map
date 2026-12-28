import type { FeatureCollection, MultiLineString, Point } from 'geojson'
import type { RailwayStation } from '../../domain/entities/ParkOverview'
import { loadGeoJsonAsset } from './loadGeoJsonAsset'

export interface RailwayTrackProperties {
  name: string
  feature_count: number
}

export interface RailwayStationProperties {
  name: string
  railway: 'station' | 'halt'
  operator?: string
  network?: string
  wheelchair?: string
  'railway:ref'?: string
  ref?: string
  train?: string
  request_stop?: string
  ele?: string
}

export type RailwayTrackCollection = FeatureCollection<MultiLineString, RailwayTrackProperties>
export type RailwayStationCollection = FeatureCollection<Point, RailwayStationProperties>

const GRID_CELL_DEGREES = 0.01
const MAX_STATION_TRACK_DISTANCE_METERS = 250

interface TrackSegment {
  start: [number, number]
  end: [number, number]
}

function cellKey(x: number, y: number): string {
  return `${x}:${y}`
}

export function keepStationsNearTracks(
  stations: RailwayStationCollection,
  tracks: RailwayTrackCollection,
): RailwayStationCollection {
  const segments: TrackSegment[] = []
  const grid = new Map<string, number[]>()
  const coordinates = tracks.features.flatMap((feature) => feature.geometry.coordinates)

  for (const line of coordinates) {
    for (let index = 1; index < line.length; index += 1) {
      const start = line[index - 1]
      const end = line[index]
      const segmentIndex = segments.push({
        start: [start[0], start[1]],
        end: [end[0], end[1]],
      }) - 1
      const minX = Math.floor(Math.min(start[0], end[0]) / GRID_CELL_DEGREES)
      const maxX = Math.floor(Math.max(start[0], end[0]) / GRID_CELL_DEGREES)
      const minY = Math.floor(Math.min(start[1], end[1]) / GRID_CELL_DEGREES)
      const maxY = Math.floor(Math.max(start[1], end[1]) / GRID_CELL_DEGREES)

      for (let x = minX; x <= maxX; x += 1) {
        for (let y = minY; y <= maxY; y += 1) {
          const key = cellKey(x, y)
          const cellSegments = grid.get(key) ?? []
          cellSegments.push(segmentIndex)
          grid.set(key, cellSegments)
        }
      }
    }
  }

  const features = stations.features.filter((station) => {
    const [longitude, latitude] = station.geometry.coordinates
    const cellX = Math.floor(longitude / GRID_CELL_DEGREES)
    const cellY = Math.floor(latitude / GRID_CELL_DEGREES)
    const candidates = new Set<number>()

    for (let x = cellX - 1; x <= cellX + 1; x += 1) {
      for (let y = cellY - 1; y <= cellY + 1; y += 1) {
        for (const segmentIndex of grid.get(cellKey(x, y)) ?? []) candidates.add(segmentIndex)
      }
    }

    for (const segmentIndex of candidates) {
      const { start, end } = segments[segmentIndex]
      const startX = (start[0] - longitude) * Math.cos(latitude * Math.PI / 180)
      const startY = start[1] - latitude
      const endX = (end[0] - longitude) * Math.cos(latitude * Math.PI / 180)
      const endY = end[1] - latitude
      const dx = endX - startX
      const dy = endY - startY
      const denominator = dx * dx + dy * dy
      const ratio = denominator === 0
        ? 0
        : Math.max(0, Math.min(1, -(startX * dx + startY * dy) / denominator))
      const nearestX = startX + ratio * dx
      const nearestY = startY + ratio * dy
      const distance = Math.hypot(nearestX, nearestY) * 111_320

      if (distance <= MAX_STATION_TRACK_DISTANCE_METERS) return true
    }
    return false
  })

  return { ...stations, features }
}

let tracksRequest: Promise<RailwayTrackCollection> | null = null
let stationsRequest: Promise<RailwayStationCollection> | null = null

export function loadRailwayTracks(): Promise<RailwayTrackCollection> {
  tracksRequest ??= loadGeoJsonAsset<RailwayTrackCollection>('railway-network.geojson.gz')
    .catch((error: unknown) => {
      tracksRequest = null
      throw error
    })
  return tracksRequest
}

export function loadRailwayStations(): Promise<RailwayStationCollection> {
  stationsRequest ??= loadGeoJsonAsset<RailwayStationCollection>('railway-stations.geojson.gz')
    .catch((error: unknown) => {
      stationsRequest = null
      throw error
    })
  return stationsRequest
}

let stationsNearTracksRequest: Promise<RailwayStationCollection> | null = null

export function loadStationsNearTracks(): Promise<RailwayStationCollection> {
  stationsNearTracksRequest ??= Promise.all([loadRailwayStations(), loadRailwayTracks()])
    .then(([stations, tracks]) => keepStationsNearTracks(stations, tracks))
    .catch((error: unknown) => {
      stationsNearTracksRequest = null
      throw error
    })
  return stationsNearTracksRequest
}

export function toRailwayStations(collection: RailwayStationCollection): RailwayStation[] {
  return collection.features.map(({ geometry, properties }) => ({ name: properties.name, position: geometry.coordinates }))
}

const notRegularTrain = /muzeal|wąskotor|metro/i

/**
 * Stations usable for travel by regular train: no metro or heritage narrow-gauge lines.
 * The track data has gaps, so stations with railway attributes count even away from a track.
 */
export async function loadRegularTrainStations(): Promise<RailwayStation[]> {
  const [all, nearTracks] = await Promise.all([loadRailwayStations(), loadStationsNearTracks()])
  const onTracks = new Set(nearTracks.features)
  const features = all.features.filter((feature) => {
    const { name, operator = '', network = '', train, 'railway:ref': code } = feature.properties
    if (notRegularTrain.test(`${name} ${operator} ${network}`)) return false
    return onTracks.has(feature) || train === 'yes' || Boolean(code) || operator.includes('PKP')
  })
  return toRailwayStations({ ...all, features })
}
