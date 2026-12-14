import type { NationalParkRepository } from '../interfaces/NationalParkRepository'

export class GetNationalParks {
  private readonly repository: NationalParkRepository

  constructor(repository: NationalParkRepository) {
    this.repository = repository
  }

  execute() {
    return this.repository.getParks()
  }
}
