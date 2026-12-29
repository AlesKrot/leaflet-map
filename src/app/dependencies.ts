import type { Position } from 'geojson'
import type { NearestStation, ParkShelter, ParkTrail } from '../domain/entities/ParkOverview'
import { GetNationalParks } from '../application/use-cases/GetNationalParks'
import { calculateParkArea, findNearestStation, findParkShelters, findParkTrails } from '../application/use-cases/parkOverview'
import { loadHikingRoutes, toHikingTrails } from '../infrastructure/data/hikingRoutes'
import { loadParkDescription, loadShelters } from '../infrastructure/data/parkInfo'
import { loadProtectedAreas } from '../infrastructure/data/protectedAreas'
import { loadRegularTrainStations } from '../infrastructure/data/railway'
import { loadTerrain, loadTerrainNames } from '../infrastructure/data/terrain'
import { StaticNationalParkRepository } from '../infrastructure/repositories/StaticNationalParkRepository'
import { polygonsOf } from '../shared/utils/geo'

export const getNationalParks = new GetNationalParks(new StaticNationalParkRepository())

function cachedByPark<T>(load: (boundaryId: string) => Promise<T>) {
  const cache = new Map<string, Promise<T>>()
  return (boundaryId: string): Promise<T> => {
    const cached = cache.get(boundaryId)
    if (cached) return cached
    const request = load(boundaryId).catch((error: unknown) => {
      cache.delete(boundaryId)
      throw error
    })
    cache.set(boundaryId, request)
    return request
  }
}

async function loadBoundary(boundaryId: string) {
  const { national, landscape } = await loadProtectedAreas()
  const feature = [...national.features, ...landscape.features].find(({ properties }) => properties.kodinspire === boundaryId)
  if (!feature) throw new Error(`Brak granicy parku ${boundaryId}`)
  return feature.geometry
}

export const getParkArea = cachedByPark<number>(async (boundaryId) => calculateParkArea(await loadBoundary(boundaryId)))

export const getParkTrails = cachedByPark<ParkTrail[]>(async (boundaryId) => {
  const [boundary, routes] = await Promise.all([loadBoundary(boundaryId), loadHikingRoutes()])
  return findParkTrails(boundary, toHikingTrails(routes))
})

export const getNearestStation = cachedByPark<NearestStation | null>(async (boundaryId) => {
  const [boundary, stations] = await Promise.all([loadBoundary(boundaryId), loadRegularTrainStations()])
  return findNearestStation(boundary, stations)
})

/** All rings of the park boundary, for drawing it as lines. */
export const getParkBoundaryLines = cachedByPark<Position[][]>(async (boundaryId) => polygonsOf(await loadBoundary(boundaryId)).flat())

export const getParkShelters = cachedByPark<ParkShelter[]>(async (boundaryId) => {
  const [boundary, shelters] = await Promise.all([loadBoundary(boundaryId), loadShelters()])
  return findParkShelters(boundary, shelters)
})

export const getTerrain = cachedByPark(loadTerrain)
export const getTerrainNames = cachedByPark(loadTerrainNames)

export const getParkDescription = {
  pl: (boundaryId: string) => loadParkDescription(boundaryId, 'pl'),
  be: (boundaryId: string) => loadParkDescription(boundaryId, 'be'),
  en: (boundaryId: string) => loadParkDescription(boundaryId, 'en'),
}

export { loadShelters as getShelters } from '../infrastructure/data/parkInfo'
export { loadRegularTrainStations as getTrainStations } from '../infrastructure/data/railway'
export { hasTerrain } from '../infrastructure/data/terrain'
export { searchTrains } from '../infrastructure/api/transitous'
