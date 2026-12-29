import type { FeatureCollection, MultiLineString, Position } from 'geojson'
import type { HikingTrail } from '../../domain/entities/ParkOverview'
import { loadGeoJsonAsset } from './loadGeoJsonAsset'

export interface HikingRouteProperties {
  osm_id: string
  name?: string
  ref?: string
  from?: string
  to?: string
  colour?: string
  distance?: string
}

export type HikingRouteCollection = FeatureCollection<MultiLineString, HikingRouteProperties>

/** TopoJSON: paths shared by several routes are stored once, as arcs of delta-encoded integers. */
interface RouteTopology {
  transform: { scale: [number, number]; translate: [number, number] }
  arcs: [number, number][][]
  objects: { routes: { geometries: ({ properties: HikingRouteProperties } & ({ type: 'LineString'; arcs: number[] } | { type: 'MultiLineString'; arcs: number[][] } | { type: null }))[] } }
}

const validRouteColours: Record<string, string> = {
  red: '#e3443d',
  blue: '#3477c5',
  green: '#328653',
  yellow: '#f0c431',
  black: '#292e2b',
  '#ff0000': '#e3443d',
  '#dd0000': '#e3443d',
  '#0000ff': '#3477c5',
  '#0000dd': '#3477c5',
  '#00ff00': '#328653',
  '#008000': '#328653',
  '#ffff00': '#f0c431',
  '#000000': '#292e2b',
}

export function getHikingRouteColour(colour?: string): string {
  if (!colour) return '#55635c'
  const value = colour.trim().toLowerCase()
  if (validRouteColours[value]) return validRouteColours[value]
  if (value.includes('red') || value.includes('czerw')) return validRouteColours.red
  if (value.includes('blue') || value.includes('nieb')) return validRouteColours.blue
  if (value.includes('green') || value.includes('ziel')) return validRouteColours.green
  if (value.includes('yellow') || value.includes('żół') || value.includes('zol')) return validRouteColours.yellow
  if (value.includes('black') || value.includes('czarn')) return validRouteColours.black
  return '#55635c'
}

function toRouteCollection({ transform, arcs, objects }: RouteTopology): HikingRouteCollection {
  const { scale, translate } = transform
  const decoded = arcs.map((arc) => {
    let x = 0
    let y = 0
    return arc.map(([dx, dy]): Position => {
      x += dx
      y += dy
      return [Number((x * scale[0] + translate[0]).toFixed(5)), Number((y * scale[1] + translate[1]).toFixed(5))]
    })
  })
  // A negative number means the arc ~n in the opposite direction.
  const toLine = (line: number[]) => line.flatMap((arc, index) => {
    const points = arc < 0 ? decoded[~arc].toReversed() : decoded[arc]
    return index === 0 ? points : points.slice(1)
  })
  return {
    type: 'FeatureCollection',
    // A trail without a type was too short to keep its shape when the file was simplified.
    features: objects.routes.geometries.flatMap((route) => route.type === null ? [] : [{
      type: 'Feature',
      properties: route.properties,
      geometry: { type: 'MultiLineString', coordinates: route.type === 'LineString' ? [toLine(route.arcs)] : route.arcs.map(toLine) },
    }]),
  }
}

let routesRequest: Promise<HikingRouteCollection> | null = null

export function loadHikingRoutes(): Promise<HikingRouteCollection> {
  routesRequest ??= loadGeoJsonAsset<RouteTopology>('hiking-routes.topojson.gz')
    .then(toRouteCollection)
    .catch((error: unknown) => {
      routesRequest = null
      throw error
    })
  return routesRequest
}

function parseDistanceKm(value?: string): number | undefined {
  const match = value?.trim().match(/^(\d+(?:[.,]\d+)?)(?:\s*km)?$/i)
  return match ? Number(match[1].replace(',', '.')) : undefined
}

export function toHikingTrails(routes: HikingRouteCollection): HikingTrail[] {
  return routes.features.map(({ geometry, properties }) => ({
    id: properties.osm_id,
    name: properties.name,
    ref: properties.ref,
    from: properties.from,
    to: properties.to,
    colour: getHikingRouteColour(properties.colour),
    distanceKm: parseDistanceKm(properties.distance),
    lines: geometry.coordinates,
  }))
}
