import type { RailwayStation } from '../../domain/entities/ParkOverview'
import type { TrainConnection } from '../../domain/entities/TrainConnection'

// Transitous (MOTIS API): free for open-source, non-commercial use, about 720 searches a day.
// Search only when the user asks, and keep the link to https://transitous.org/sources/ visible.
const planUrl = 'https://api.transitous.org/api/v5/plan'
const timeoutMs = 20_000

interface MotisLeg {
  mode: string
  displayName?: string
  routeShortName?: string
  agencyName?: string
  startTime: string
  endTime: string
  cancelled?: boolean
  from: { name: string }
  to: { name: string }
}

const place = ({ position: [longitude, latitude] }: RailwayStation) => `${latitude},${longitude}`

export async function searchTrains(from: RailwayStation, to: RailwayStation, departure: Date): Promise<TrainConnection[]> {
  const parameters = new URLSearchParams({
    fromPlace: place(from),
    toPlace: place(to),
    time: departure.toISOString(),
    transitModes: 'RAIL',
    numItineraries: '5',
    detailedTransfers: 'false',
  })
  const response = await fetch(`${planUrl}?${parameters}`, { signal: AbortSignal.timeout(timeoutMs) })
  if (!response.ok) throw new Error(`Transitous: ${response.status}`)
  const { itineraries } = await response.json() as { itineraries: { legs: MotisLeg[] }[] }

  return itineraries.flatMap(({ legs }) => {
    const trains = legs.filter(({ mode }) => mode !== 'WALK')
    if (trains.length === 0 || trains.some(({ cancelled }) => cancelled)) return []
    return [{
      departure: new Date(trains[0].startTime),
      arrival: new Date(trains[trains.length - 1].endTime),
      legs: trains.map((leg) => ({
        name: leg.displayName ?? leg.routeShortName ?? '',
        operator: leg.agencyName,
        from: leg.from.name,
        to: leg.to.name,
        departure: new Date(leg.startTime),
        arrival: new Date(leg.endTime),
      })),
    }]
  })
}
