import type { FeatureCollection, MultiPolygon, Polygon } from 'geojson'
import { nationalParks } from './nationalParks'
import { landscapeParks } from './landscapeParks'

const parkChunks = import.meta.glob<string>('./assets/park-chunks/*.js', {
  import: 'default',
})
const landscapeChunks = import.meta.glob<string>('./assets/landscape-chunks/*.js', {
  import: 'default',
})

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

async function loadGeoJson(loadModule: () => Promise<string>): Promise<ProtectedAreaCollection> {
  const encoded = await loadModule()
  const binary = atob(encoded)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)

  const stream = new Response(bytes.buffer).body?.pipeThrough(new DecompressionStream('gzip'))
  if (!stream) throw new Error('Nie udało się rozpakować granic parku.')
  return await new Response(stream).json() as ProtectedAreaCollection
}

async function loadParkChunks(
  assets: Record<string, () => Promise<string>>,
  directory: 'park-chunks' | 'landscape-chunks',
  boundaryId: string,
): Promise<ProtectedAreaCollection> {
  const parkCode = boundaryId.split('.').at(-1)
  const prefix = `./assets/${directory}/${parkCode}-`
  const urls = Object.entries(assets)
    .filter(([path]) => path.startsWith(prefix))
    .sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }))
    .map(([, loadModule]) => loadModule)

  if (urls.length === 0) throw new Error(`Nie znaleziono plików GeoJSON dla ${boundaryId}`)

  const collections = await Promise.all(urls.map(loadGeoJson))
  return {
    type: 'FeatureCollection',
    features: collections.flatMap((collection) => collection.features),
  }
}

async function loadLayer(parks: typeof nationalParks, assets: Record<string, () => Promise<string>>) {
  const directory = assets === parkChunks ? 'park-chunks' : 'landscape-chunks'
  const areas = await Promise.all(parks.map((park) => loadParkChunks(assets, directory, park.boundaryId)))
  return { type: 'FeatureCollection', features: areas.flatMap((collection) => collection.features) } as ProtectedAreaCollection
}

export async function loadProtectedAreas(): Promise<ProtectedAreaLayers> {
  const [national, landscape] = await Promise.all([
    loadLayer(nationalParks, parkChunks),
    loadLayer(landscapeParks, landscapeChunks),
  ])
  return { national, landscape }
}
