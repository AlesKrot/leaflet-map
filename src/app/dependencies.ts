import { GetNationalParks } from '../application/use-cases/GetNationalParks'
import { GetRoutesForPark } from '../application/use-cases/GetRoutesForPark'
import { StaticNationalParkRepository } from '../infrastructure/repositories/StaticNationalParkRepository'

const nationalParkRepository = new StaticNationalParkRepository()

export const getNationalParks = new GetNationalParks(nationalParkRepository)
export const getRoutesForPark = new GetRoutesForPark(nationalParkRepository)
