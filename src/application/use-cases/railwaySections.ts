import type { Position } from 'geojson'
import type { RailwayStation } from '../../domain/entities/ParkOverview'
import { boundsOf, distanceKm, distanceToBoundsKm, distanceToLineKm, lineLengthKm } from '../../shared/utils/geo'

/** Junctions closer than this are one node, so sidings and station throats do not split a line. */
const JUNCTION_MERGE_KM = 2
const STATION_TRACK_KM = 0.25
const END_STATION_KM = 2

export interface RailwaySection {
  lines: Position[][]
  lengthKm: number
  /** Both ends of the section; empty for tracks inside a junction. */
  ends: Position[]
}

interface Edge { a: string; b: string; km: number; lines: number[] }

/** Splits the network into sections that run from one railway junction (or line end) to the next. */
export function buildRailwaySections(tracks: Position[][]): RailwaySection[] {
  const positions = new Map<string, Position>()
  const parents = new Map<string, string>()
  const addNode = (position: Position) => {
    const key = position.join()
    positions.set(key, position)
    parents.set(key, key)
    return key
  }
  const root = (key: string): string => {
    let current = key
    while (parents.get(current) !== current) {
      const parent = parents.get(current)!
      parents.set(current, parents.get(parent)!)
      current = parent
    }
    return current
  }

  const insideJunction: Edge[] = []

  /** Merges parallel tracks, then joins edges through nodes that have only two neighbours. */
  const simplify = (input: Edge[]): Edge[] => {
    let edges = input
    for (;;) {
      const parallel = new Map<string, Edge>()
      for (const edge of edges) {
        const a = root(edge.a)
        const b = root(edge.b)
        if (a === b) {
          insideJunction.push(edge)
          continue
        }
        const key = a < b ? `${a}|${b}` : `${b}|${a}`
        const existing = parallel.get(key)
        parallel.set(key, existing
          ? { ...existing, km: Math.min(existing.km, edge.km), lines: existing.lines.concat(edge.lines) }
          : edge)
      }

      const live = new Set(parallel.values())
      const neighbours = new Map<string, Edge[]>()
      for (const edge of live) {
        for (const node of [root(edge.a), root(edge.b)]) {
          const list = neighbours.get(node)
          if (list) list.push(edge)
          else neighbours.set(node, [edge])
        }
      }
      let joined = false
      for (const [node, pair] of neighbours) {
        if (pair.length !== 2) continue
        const [first, second] = pair
        const start = root(first.a) === node ? first.b : first.a
        const end = root(second.a) === node ? second.b : second.a
        if (root(start) === root(end)) continue
        const edge: Edge = { a: start, b: end, km: first.km + second.km, lines: first.lines.concat(second.lines) }
        live.delete(first)
        live.delete(second)
        live.add(edge)
        for (const [outer, previous] of [[start, first], [end, second]] as const) {
          const list = neighbours.get(root(outer))!
          list[list.indexOf(previous)] = edge
        }
        joined = true
      }
      edges = [...live]
      if (!joined) return edges
    }
  }

  let edges = simplify(tracks.map((line, index) => ({
    a: addNode(line[0]), b: addNode(line[line.length - 1]), km: lineLengthKm(line), lines: [index],
  })))
  for (;;) {
    let merged = false
    for (const edge of edges) {
      if (edge.km >= JUNCTION_MERGE_KM || root(edge.a) === root(edge.b)) continue
      parents.set(root(edge.a), root(edge.b))
      merged = true
    }
    if (!merged) break
    edges = simplify(edges)
  }

  const junctions = new Map<string, number[]>()
  for (const edge of insideJunction) {
    const key = root(edge.a)
    junctions.set(key, (junctions.get(key) ?? []).concat(edge.lines))
  }

  // A terminus has a single line leading to it, so its station tracks belong to that line.
  const attached = new Map<string, Edge[]>()
  for (const edge of edges) {
    for (const node of [root(edge.a), root(edge.b)]) attached.set(node, (attached.get(node) ?? []).concat(edge))
  }
  for (const [node, lines] of junctions) {
    const sections = attached.get(node) ?? []
    if (sections.length !== 1) continue
    sections[0].lines = sections[0].lines.concat(lines)
    junctions.delete(node)
  }
  return [
    ...edges.map((edge) => ({
      lines: edge.lines.map((index) => tracks[index]),
      lengthKm: edge.km,
      ends: [positions.get(edge.a)!, positions.get(edge.b)!],
    })),
    ...[...junctions.values()].map((indexes) => {
      const lines = indexes.map((index) => tracks[index])
      return { lines, lengthKm: lines.reduce((sum, line) => sum + lineLengthKm(line), 0), ends: [] }
    }),
  ]
}

export function findSectionAt(sections: RailwaySection[], point: Position): RailwaySection | null {
  let nearest: RailwaySection | null = null
  let nearestKm = Infinity
  for (const section of sections) {
    for (const line of section.lines) {
      if (distanceToBoundsKm(point, boundsOf(line)) >= nearestKm) continue
      const distance = distanceToLineKm(point, line)
      if (distance < nearestKm) {
        nearestKm = distance
        nearest = section
      }
    }
  }
  return nearest
}

function closest(stations: RailwayStation[], point: Position): RailwayStation | undefined {
  return stations.reduce<RailwayStation | undefined>((best, station) =>
    !best || distanceKm(station.position, point) < distanceKm(best.position, point) ? station : best, undefined)
}

/** Stations along the section plus the junction station at each end. `ends` names the section. */
export function findSectionStations(section: RailwaySection, stations: RailwayStation[]) {
  const lines = section.lines.map((line) => ({ line, bounds: boundsOf(line) }))
  const found = new Set(stations.filter(({ position }) => lines.some(({ line, bounds }) =>
    distanceToBoundsKm(position, bounds) <= STATION_TRACK_KM && distanceToLineKm(position, line) <= STATION_TRACK_KM)))
  for (const end of section.ends) {
    const station = closest(stations, end)
    if (station && distanceKm(station.position, end) <= END_STATION_KM) found.add(station)
  }
  const list = [...found]
  const ends = section.ends.map((end) => closest(list, end)?.name).filter((name): name is string => Boolean(name))
  return { stations: list, ends: [...new Set(ends)] }
}
