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

// Boundaries are simplified to a 5 m tolerance, with one feature per park.
export async function loadProtectedAreas(): Promise<ProtectedAreaLayers> {
  const [national, landscape] = await Promise.all([
    loadGeoJsonAsset<ProtectedAreaCollection>('national-parks.geojson.gz'),
    loadGeoJsonAsset<ProtectedAreaCollection>('landscape-parks.geojson.gz'),
  ])
  return { national, landscape }
}
