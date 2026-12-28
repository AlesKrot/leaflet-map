import type { NationalPark } from '../../domain/entities/NationalPark'

export interface NationalParkRepository {
  getParks(): NationalPark[]
}
