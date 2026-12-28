import type { NationalPark } from '../../domain/entities/NationalPark'
import type { NationalParkRepository } from '../../application/interfaces/NationalParkRepository'
import { nationalParks } from '../data/nationalParks'

export class StaticNationalParkRepository implements NationalParkRepository {
  getParks(): NationalPark[] {
    return nationalParks
  }
}
