import type { NationalPark } from '../../domain/entities/NationalPark'

export function filterNationalParks(parks: NationalPark[], query: string): NationalPark[] {
  const normalizedQuery = query.trim().toLocaleLowerCase('pl-PL')

  if (!normalizedQuery) return parks

  return parks.filter((park) =>
    park.name.toLocaleLowerCase('pl-PL').includes(normalizedQuery)
    || park.voivodeships.some((voivodeship) => voivodeship.toLocaleLowerCase('pl-PL').includes(normalizedQuery)),
  )
}
