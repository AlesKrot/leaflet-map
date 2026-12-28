import type { FeatureCollection, MultiPolygon, Polygon } from 'geojson'
import { loadGeoJsonAsset } from './loadGeoJsonAsset'

export interface ProtectedAreaProperties {
  gid: number
  kodinspire: string
  nazwa: string
}

export type ProtectedAreaCollection = FeatureCollection<MultiPolygon | Polygon, ProtectedAreaProperties>
export interface ProtectedAreaLayers {
  national: ProtectedAreaCollection
  landscape: ProtectedAreaCollection
}

let reservesRequest: Promise<ProtectedAreaCollection> | null = null

/** About 1,700 reserves; loaded only when the layer is switched on. */
export function loadNatureReserves(): Promise<ProtectedAreaCollection> {
  reservesRequest ??= loadGeoJsonAsset<ProtectedAreaCollection>('nature-reserves.geojson.gz').catch((error: unknown) => {
    reservesRequest = null
    throw error
  })
  return reservesRequest
}

let areasRequest: Promise<ProtectedAreaLayers> | null = null

// Boundaries are simplified to a 5 m tolerance, with one feature per park.
export function loadProtectedAreas(): Promise<ProtectedAreaLayers> {
  areasRequest ??= Promise.all([
    loadGeoJsonAsset<ProtectedAreaCollection>('national-parks.geojson.gz'),
    loadGeoJsonAsset<ProtectedAreaCollection>('landscape-parks.geojson.gz'),
  ])
    .then(([national, landscape]) => ({ national, landscape }))
    .catch((error: unknown) => {
      areasRequest = null
      throw error
    })
  return areasRequest
}
