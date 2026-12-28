import type { MultiPolygon, Polygon, Position } from 'geojson'

const EARTH_RADIUS_KM = 6371.0088
const KM_PER_DEGREE = 111.32
const toRadians = (degrees: number) => degrees * Math.PI / 180

export type Bounds = [west: number, south: number, east: number, north: number]

export function polygonsOf(geometry: Polygon | MultiPolygon): Position[][][] {
  return geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates
}

export function boundsOf(points: Position[]): Bounds {
  const bounds: Bounds = [Infinity, Infinity, -Infinity, -Infinity]
  for (const [x, y] of points) {
    bounds[0] = Math.min(bounds[0], x)
    bounds[1] = Math.min(bounds[1], y)
    bounds[2] = Math.max(bounds[2], x)
    bounds[3] = Math.max(bounds[3], y)
  }
  return bounds
}

export function distanceKm(a: Position, b: Position): number {
  return Math.hypot((a[0] - b[0]) * Math.cos(toRadians((a[1] + b[1]) / 2)), a[1] - b[1]) * KM_PER_DEGREE
}

export function lineLengthKm(line: Position[]): number {
  let length = 0
  for (let index = 1; index < line.length; index += 1) length += distanceKm(line[index - 1], line[index])
  return length
}

export function distanceToSegmentKm(point: Position, start: Position, end: Position): number {
  const scale = Math.cos(toRadians(point[1]))
  const startX = (start[0] - point[0]) * scale
  const startY = start[1] - point[1]
  const dx = (end[0] - point[0]) * scale - startX
  const dy = end[1] - point[1] - startY
  const lengthSquared = dx * dx + dy * dy
  const ratio = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, -(startX * dx + startY * dy) / lengthSquared))
  return Math.hypot(startX + ratio * dx, startY + ratio * dy) * KM_PER_DEGREE
}

export function distanceToLineKm(point: Position, line: Position[]): number {
  let distance = Infinity
  for (let index = 1; index < line.length; index += 1) {
    distance = Math.min(distance, distanceToSegmentKm(point, line[index - 1], line[index]))
  }
  return distance
}

/** Lower bound for the distance to anything inside the bounds; 0 when the point is within them. */
export function distanceToBoundsKm(point: Position, [west, south, east, north]: Bounds): number {
  return distanceKm(point, [Math.max(west, Math.min(east, point[0])), Math.max(south, Math.min(north, point[1]))])
}

function ringContains([x, y]: Position, ring: Position[]): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

export function polygonsContain(polygons: Position[][][], point: Position): boolean {
  return polygons.some(([outer, ...holes]) => ringContains(point, outer) && !holes.some((hole) => ringContains(point, hole)))
}

function ringAreaKm2(ring: Position[]): number {
  let sum = 0
  for (let index = 1; index < ring.length; index += 1) {
    const [x1, y1] = ring[index - 1]
    const [x2, y2] = ring[index]
    sum += toRadians(x2 - x1) * (2 + Math.sin(toRadians(y1)) + Math.sin(toRadians(y2)))
  }
  return Math.abs(sum) * EARTH_RADIUS_KM ** 2 / 2
}

export function polygonsAreaKm2(polygons: Position[][][]): number {
  return polygons.reduce((total, [outer, ...holes]) =>
    total + ringAreaKm2(outer) - holes.reduce((sum, hole) => sum + ringAreaKm2(hole), 0), 0)
}
