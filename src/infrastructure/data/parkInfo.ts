import type { ParkDescription, Shelter } from '../../domain/entities/ParkOverview'
import type { FeatureCollection, Point } from 'geojson'
import { loadGeoJsonAsset } from './loadGeoJsonAsset'

type DescriptionLanguage = 'pl' | 'be' | 'en'
type Descriptions = Record<string, Omit<ParkDescription, 'language'>>

function cached<T>(filename: string): () => Promise<T> {
  let request: Promise<T> | null = null
  return () => {
    request ??= loadGeoJsonAsset<T>(filename).catch((error: unknown) => {
      request = null
      throw error
    })
    return request
  }
}

const loadDescriptions: Record<DescriptionLanguage, () => Promise<Descriptions>> = {
  pl: cached('park-info/pl.json'),
  be: cached('park-info/be.json'),
  en: cached('park-info/en.json'),
}

/** Falls back to Polish, which covers nearly every park. */
export async function loadParkDescription(boundaryId: string, language: DescriptionLanguage): Promise<ParkDescription | null> {
  for (const candidate of new Set<DescriptionLanguage>([language, 'pl'])) {
    const description = (await loadDescriptions[candidate]())[boundaryId]
    if (description) return { ...description, language: candidate }
  }
  return null
}

const loadShelterCollection = cached<FeatureCollection<Point, Omit<Shelter, 'position'>>>('shelters.geojson')

export async function loadShelters(): Promise<Shelter[]> {
  const { features } = await loadShelterCollection()
  return features.map(({ geometry, properties }) => ({ ...properties, position: geometry.coordinates }))
}
