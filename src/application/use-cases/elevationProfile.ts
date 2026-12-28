import type { Position } from 'geojson'
import type { TerrainGrid } from '../../domain/entities/Terrain'
import { distanceKm, lineLengthKm } from '../../shared/utils/geo'
import { toPl1992 } from '../../shared/utils/pl1992'
import { heightAt } from './terrainMesh'

export interface ProfilePoint {
  position: Position
  /** Along the trail; gaps between its parts are not counted. */
  km: number
  height: number
}

export interface ElevationProfile {
  /** More than one when the trail has gaps or leaves the elevation grid. */
  parts: ProfilePoint[][]
  lengthKm: number
  minimum: number
  maximum: number
  ascent: number
  descent: number
  /** The grid covers the park and its surroundings, so a long trail may be cut. */
  complete: boolean
}

type Sample = Omit<ProfilePoint, 'km'>

const sampleStepKm = 0.02
/** Parts whose ends are this close are one continuous path. */
const joinGapKm = 0.05
/** Smaller changes of direction are noise of the grid, not climbs. */
const minimumClimb = 5

/** Heights every 20 m and at every bend, split where the grid has no data. */
function sampleLine(grid: TerrainGrid, line: Position[]): Sample[][] {
  const parts: Sample[][] = [[]]
  const add = (position: Position) => {
    const height = heightAt(grid, ...toPl1992(position[0], position[1]))
    if (height !== undefined) parts[parts.length - 1].push({ position, height })
    else if (parts[parts.length - 1].length) parts.push([])
  }
  line.forEach((point, index) => {
    if (index > 0) {
      const from = line[index - 1]
      const pieces = Math.ceil(distanceKm(from, point) / sampleStepKm)
      for (let piece = 1; piece < pieces; piece += 1) {
        add([from[0] + (point[0] - from[0]) * piece / pieces, from[1] + (point[1] - from[1]) * piece / pieces])
      }
    }
    add(point)
  })
  return parts.filter((part) => part.length > 1)
}

/** Puts the parts one after another: starts with the longest and always adds the nearest one to either end. */
function chainParts(parts: Sample[][]): Sample[][] {
  const remaining = parts
    .map((part) => ({ part, length: lineLengthKm(part.map(({ position }) => position)) }))
    .sort((a, b) => b.length - a.length)
    .map(({ part }) => part)
  const first = remaining.shift()
  if (!first) return []
  const chain = [[...first]]
  while (remaining.length) {
    const start = chain[0][0].position
    const end = chain[chain.length - 1].at(-1)!.position
    let best = { gap: Infinity, index: 0, atEnd: true, reversed: false }
    remaining.forEach((part, index) => {
      const head = part[0].position
      const tail = part[part.length - 1].position
      for (const option of [
        { gap: distanceKm(end, head), index, atEnd: true, reversed: false },
        { gap: distanceKm(end, tail), index, atEnd: true, reversed: true },
        { gap: distanceKm(start, tail), index, atEnd: false, reversed: false },
        { gap: distanceKm(start, head), index, atEnd: false, reversed: true },
      ]) if (option.gap < best.gap) best = option
    })
    const [next] = remaining.splice(best.index, 1)
    const part = best.reversed ? next.toReversed() : next
    const joined = best.gap <= joinGapKm
    if (best.atEnd) {
      if (joined) chain[chain.length - 1] = [...chain[chain.length - 1], ...part]
      else chain.push(part)
    } else if (joined) chain[0] = [...part, ...chain[0]]
    else chain.unshift(part)
  }
  return chain
}

/** Sums climbs and descents, counting a turn only after the height changes by `minimumClimb`. */
export function sumClimbs(heights: number[]): { ascent: number; descent: number } {
  let ascent = 0
  let descent = 0
  let base = heights[0]
  let extreme = heights[0]
  let direction = 0
  const close = () => {
    if (direction > 0) ascent += extreme - base
    else if (direction < 0) descent += base - extreme
  }
  for (const height of heights) {
    if (direction === 0) {
      if (Math.abs(height - base) >= minimumClimb) {
        direction = Math.sign(height - base)
        extreme = height
      }
    } else if ((height - extreme) * direction >= 0) {
      extreme = height
    } else if (Math.abs(height - extreme) >= minimumClimb) {
      close()
      base = extreme
      extreme = height
      direction = -direction
    }
  }
  close()
  return { ascent, descent }
}

function measure(chain: Sample[][], complete: boolean): ElevationProfile {
  let km = 0
  const parts = chain.map((part) => part.map((sample, index): ProfilePoint => {
    if (index > 0) km += distanceKm(part[index - 1].position, sample.position)
    return { ...sample, km }
  }))
  const heights = parts.flat().map(({ height }) => height)
  const climbs = parts.map((part) => sumClimbs(part.map(({ height }) => height)))
  return {
    parts,
    lengthKm: km,
    minimum: heights.reduce((low, height) => Math.min(low, height), Infinity),
    maximum: heights.reduce((high, height) => Math.max(high, height), -Infinity),
    ascent: climbs.reduce((sum, climb) => sum + climb.ascent, 0),
    descent: climbs.reduce((sum, climb) => sum + climb.descent, 0),
    complete,
  }
}

/** The data has no walking direction, so the profile starts at the lower end. */
export function buildElevationProfile(grid: TerrainGrid, lines: Position[][]): ElevationProfile | null {
  const chain = chainParts(lines.flatMap((line) => sampleLine(grid, line)))
  if (!chain.length) return null
  const totalKm = lines.reduce((sum, line) => sum + lineLengthKm(line), 0)
  const profile = measure(chain, true)
  const complete = totalKm - profile.lengthKm < Math.max(0.1, totalKm * 0.01)
  const result = { ...profile, complete }
  return chain[0][0].height > chain[chain.length - 1].at(-1)!.height ? reverseProfile(result) : result
}

export function reverseProfile(profile: ElevationProfile): ElevationProfile {
  return measure(profile.parts.toReversed().map((part) => part.toReversed()), profile.complete)
}
