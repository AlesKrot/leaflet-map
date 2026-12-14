import type { HikingRoute, NationalPark } from '../../domain/entities/NationalPark'

export interface NationalParkRepository {
  getParks(): NationalPark[]
  getRoutes(parkId: string): HikingRoute[]
}
