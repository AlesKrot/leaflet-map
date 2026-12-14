import type { HikingRoute, NationalPark } from '../../domain/entities/NationalPark'
import type { NationalParkRepository } from '../../application/interfaces/NationalParkRepository'
import { nationalParks, starterRoutes } from '../data/nationalParks'

export class StaticNationalParkRepository implements NationalParkRepository {
  getParks(): NationalPark[] {
    return nationalParks
  }

  getRoutes(parkId: string): HikingRoute[] {
    return starterRoutes.filter((route) => route.parkId === parkId)
  }
}
