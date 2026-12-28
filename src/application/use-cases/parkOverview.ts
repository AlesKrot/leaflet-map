import type { MultiPolygon, Polygon, Position } from 'geojson'
import type { HikingTrail, NearestStation, ParkTrail, RailwayStation } from '../../domain/entities/ParkOverview'
import { boundsOf, distanceKm, distanceToBoundsKm, distanceToLineKm, polygonsAreaKm2, polygonsContain, polygonsOf } from '../../shared/utils/geo'

type Boundary = Polygon | MultiPolygon
const MIN_TRAIL_INSIDE_KM = 0.1

export function calculateParkArea(boundary: Boundary): number {
  return polygonsAreaKm2(polygonsOf(boundary))
}

/** Trails crossing the park, longest inside part first. */
export function findParkTrails(boundary: Boundary, trails: HikingTrail[]): ParkTrail[] {
  const polygons = polygonsOf(boundary)
  const [west, south, east, north] = boundsOf(polygons.flatMap(([outer]) => outer))
  const result: ParkTrail[] = []

  for (const trail of trails) {
    let insideKm = 0
    const insidePoints: Position[] = []
    for (const line of trail.lines) {
      for (let index = 1; index < line.length; index += 1) {
        const start = line[index - 1]
        const end = line[index]
        const middle = [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2]
        if (middle[0] < west || middle[0] > east || middle[1] < south || middle[1] > north) continue
        if (!polygonsContain(polygons, middle)) continue
        insideKm += distanceKm(start, end)
        insidePoints.push(start, end)
      }
    }
    if (insideKm >= MIN_TRAIL_INSIDE_KM) result.push({ ...trail, insideKm, insideBounds: boundsOf(insidePoints) })
  }
  return result.sort((a, b) => b.insideKm - a.insideKm)
}

export function findNearestStation(boundary: Boundary, stations: RailwayStation[]): NearestStation | null {
  const polygons = polygonsOf(boundary)
  const bounds = boundsOf(polygons.flatMap(([outer]) => outer))
  const candidates = stations
    .map((station) => ({ station, minimum: distanceToBoundsKm(station.position, bounds) }))
    .sort((a, b) => a.minimum - b.minimum)

  let nearest: NearestStation | null = null
  for (const { station, minimum } of candidates) {
    if (nearest && minimum >= nearest.distanceKm) break
    const distance = polygonsContain(polygons, station.position)
      ? 0
      : Math.min(...polygons.map(([outer]) => distanceToLineKm(station.position, outer)))
    if (!nearest || distance < nearest.distanceKm) nearest = { ...station, distanceKm: distance }
  }
  return nearest
}
