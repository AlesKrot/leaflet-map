import type { FeatureCollection, MultiLineString } from 'geojson'
import type { HikingTrail } from '../../domain/entities/ParkOverview'
import { loadGeoJsonAsset } from './loadGeoJsonAsset'

export interface HikingRouteProperties {
  osm_id: string
  name?: string
  type: 'route'
  other_tags: string
}

export type HikingRouteCollection = FeatureCollection<MultiLineString, HikingRouteProperties>

export interface HikingRouteTags {
  colour?: string
  description?: string
  distance?: string
  from?: string
  network?: string
  operator?: string
  ref?: string
  route?: string
  to?: string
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

export function parseHikingRouteTags(serialized: string): HikingRouteTags {
  const tags: HikingRouteTags = {}
  const pairPattern = /"((?:\\.|[^"])*)"=>"((?:\\.|[^"])*)"/g
  for (const match of serialized.matchAll(pairPattern)) {
    const key = match[1].replace(/\\"/g, '"').replace(/\\\\/g, '\\')
    const value = match[2].replace(/\\"/g, '"').replace(/\\\\/g, '\\')
    if (key in { colour: 1, description: 1, distance: 1, from: 1, network: 1, operator: 1, ref: 1, route: 1, to: 1 }) {
      tags[key as keyof HikingRouteTags] = value
    }
  }
  return tags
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

let routesRequest: Promise<HikingRouteCollection> | null = null

export function loadHikingRoutes(): Promise<HikingRouteCollection> {
  routesRequest ??= loadGeoJsonAsset<HikingRouteCollection>('hiking-routes.geojson.gz')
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
  return routes.features.map(({ geometry, properties }) => {
    const tags = parseHikingRouteTags(properties.other_tags ?? '')
    return {
      id: properties.osm_id,
      name: properties.name?.trim() || undefined,
      ref: tags.ref,
      from: tags.from,
      to: tags.to,
      colour: getHikingRouteColour(tags.colour),
      distanceKm: parseDistanceKm(tags.distance),
      lines: geometry.coordinates,
    }
  })
}
