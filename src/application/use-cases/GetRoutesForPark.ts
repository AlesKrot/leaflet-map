import type { NationalParkRepository } from '../interfaces/NationalParkRepository'

export class GetRoutesForPark {
  private readonly repository: NationalParkRepository

  constructor(repository: NationalParkRepository) {
    this.repository = repository
  }

  execute(parkId: string) {
    return this.repository.getRoutes(parkId)
  }
}
