import type { Position } from 'geojson'
import type { TerrainGrid } from '../../domain/entities/Terrain'
import { toPl1992 } from '../../shared/utils/pl1992'

export interface TerrainMesh {
  /** x east, y up, z south, in metres from the centre of the grid; y is metres above sea level. */
  positions: Float32Array
  indices: Uint32Array
}

const centreOf = ({ west, north, cell, columns, rows }: TerrainGrid) => ({
  easting: west + columns * cell / 2,
  northing: north - rows * cell / 2,
})

/** Triangulates the grid and leaves out cells without data. `step` 2 uses every second cell. */
export function buildTerrainMesh(grid: TerrainGrid, step = 1): TerrainMesh {
  const { cell, columns, rows, heights } = grid
  const width = Math.ceil(columns / step)
  const depth = Math.ceil(rows / step)
  const vertexAt = new Int32Array(width * depth).fill(-1)
  const positions: number[] = []
  for (let row = 0; row < depth; row += 1) {
    for (let column = 0; column < width; column += 1) {
      const height = heights[row * step * columns + column * step]
      if (Number.isNaN(height)) continue
      vertexAt[row * width + column] = positions.length / 3
      positions.push((column * step + 0.5 - columns / 2) * cell, height, (row * step + 0.5 - rows / 2) * cell)
    }
  }
  const indices: number[] = []
  const addTriangle = (a: number, b: number, c: number) => { if (a >= 0 && b >= 0 && c >= 0) indices.push(a, b, c) }
  for (let row = 0; row + 1 < depth; row += 1) {
    for (let column = 0; column + 1 < width; column += 1) {
      const northWest = vertexAt[row * width + column]
      const northEast = vertexAt[row * width + column + 1]
      const southWest = vertexAt[(row + 1) * width + column]
      const southEast = vertexAt[(row + 1) * width + column + 1]
      addTriangle(northWest, southWest, northEast)
      addTriangle(northEast, southWest, southEast)
    }
  }
  return { positions: new Float32Array(positions), indices: new Uint32Array(indices) }
}

/** Height between the four nearest cell centres, or undefined where the grid has no data. */
export function heightAt(grid: TerrainGrid, easting: number, northing: number): number | undefined {
  const x = (easting - grid.west) / grid.cell - 0.5
  const y = (grid.north - northing) / grid.cell - 0.5
  const column = Math.floor(x)
  const row = Math.floor(y)
  if (column < 0 || row < 0 || column + 1 >= grid.columns || row + 1 >= grid.rows) return undefined
  const at = row * grid.columns + column
  const north = grid.heights[at] * (1 - (x - column)) + grid.heights[at + 1] * (x - column)
  const south = grid.heights[at + grid.columns] * (1 - (x - column)) + grid.heights[at + grid.columns + 1] * (x - column)
  const height = north * (1 - (y - row)) + south * (y - row)
  return Number.isNaN(height) ? undefined : height
}

/** Lays a WGS84 line on the terrain. Returns flat xyz arrays in mesh coordinates, split where there is no data. */
export function drapeLine(grid: TerrainGrid, line: Position[], lift = 0): number[][] {
  const centre = centreOf(grid)
  const parts: number[][] = []
  let part: number[] = []
  const finish = () => {
    if (part.length > 3) parts.push(part)
    part = []
  }
  const add = (easting: number, northing: number) => {
    const height = heightAt(grid, easting, northing)
    if (height === undefined) finish()
    else part.push(easting - centre.easting, height + lift, centre.northing - northing)
  }
  const points = line.map(([longitude, latitude]) => toPl1992(longitude, latitude))
  points.forEach(([easting, northing], index) => {
    if (index > 0) {
      // Extra points in between, so that a long segment follows the ground.
      const [fromEasting, fromNorthing] = points[index - 1]
      const pieces = Math.ceil(Math.hypot(easting - fromEasting, northing - fromNorthing) / grid.cell)
      for (let piece = 1; piece < pieces; piece += 1) {
        add(fromEasting + (easting - fromEasting) * piece / pieces, fromNorthing + (northing - fromNorthing) * piece / pieces)
      }
    }
    add(easting, northing)
  })
  finish()
  return parts
}
