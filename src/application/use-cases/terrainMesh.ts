import type { Position } from 'geojson'
import type { TerrainGrid } from '../../domain/entities/Terrain'
import { fromPl1992, toPl1992 } from '../../shared/utils/pl1992'

export interface TerrainMesh {
  /** x east, y up, z south, in metres from the centre of the grid; y is metres above sea level. */
  positions: Float32Array
  indices: Uint32Array
  /** Sides that go down from the edges of the model to its base, as separate triangles. */
  walls: Float32Array
}

const centreOf = ({ west, north, cell, columns, rows }: TerrainGrid) => ({
  easting: west + columns * cell / 2,
  northing: north - rows * cell / 2,
})

/** Height of the flat bottom of the model. */
export const baseHeight = ({ minimum, maximum }: TerrainGrid) => minimum - Math.max(25, (maximum - minimum) * 0.12)

/** Typical difference between the highest and the lowest point within a square kilometre. */
export function localRelief({ cell, columns, rows, heights }: TerrainGrid): number {
  const size = Math.max(1, Math.round(1000 / cell))
  const differences: number[] = []
  for (let top = 0; top + size <= rows; top += size) {
    for (let left = 0; left + size <= columns; left += size) {
      let [lowest, highest] = [Infinity, -Infinity]
      for (let row = top; row < top + size; row += 1) {
        for (let column = left; column < left + size; column += 1) {
          const height = heights[row * columns + column]
          if (height < lowest) lowest = height
          if (height > highest) highest = height
        }
      }
      if (highest >= lowest) differences.push(highest - lowest)
    }
  }
  differences.sort((a, b) => a - b)
  return differences[Math.floor(differences.length / 2)] ?? 0
}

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
  // Per vertex: how many triangles use the edge to its east, south and (from the east vertex) south-west neighbour.
  const edgeUse = new Uint8Array(width * depth * 3)
  const addTriangle = (a: number, b: number, c: number, edges: [number, number, number]) => {
    if (a < 0 || b < 0 || c < 0) return
    indices.push(a, b, c)
    for (const edge of edges) edgeUse[edge] += 1
  }
  for (let row = 0; row + 1 < depth; row += 1) {
    for (let column = 0; column + 1 < width; column += 1) {
      const at = row * width + column
      const northWest = vertexAt[at]
      const northEast = vertexAt[row * width + column + 1]
      const southWest = vertexAt[(row + 1) * width + column]
      const southEast = vertexAt[(row + 1) * width + column + 1]
      addTriangle(northWest, southWest, northEast, [at * 3, at * 3 + 1, at * 3 + 2])
      addTriangle(northEast, southWest, southEast, [at * 3 + 2, (at + width) * 3, (at + 1) * 3 + 1])
    }
  }

  // An edge with a triangle on one side only is the edge of the model.
  const base = baseHeight(grid)
  const walls: number[] = []
  edgeUse.forEach((uses, edge) => {
    if (uses !== 1) return
    const at = Math.floor(edge / 3)
    const [from, to] = [[at, at + 1], [at, at + width], [at + 1, at + width]][edge % 3].map((cellAt) => vertexAt[cellAt] * 3)
    const [x1, y1, z1, x2, y2, z2] = [...positions.slice(from, from + 3), ...positions.slice(to, to + 3)]
    walls.push(x1, y1, z1, x1, base, z1, x2, y2, z2, x2, y2, z2, x1, base, z1, x2, base, z2)
  })
  return { positions: new Float32Array(positions), indices: new Uint32Array(indices), walls: new Float32Array(walls) }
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

/** WGS84 point on the ground in mesh coordinates, or undefined outside the data. */
export function toMeshPoint(grid: TerrainGrid, [longitude, latitude]: Position): [x: number, y: number, z: number] | undefined {
  const [easting, northing] = toPl1992(longitude, latitude)
  const height = heightAt(grid, easting, northing)
  const centre = centreOf(grid)
  return height === undefined ? undefined : [easting - centre.easting, height, centre.northing - northing]
}

/** True when the ground hides a mesh point from the eye; both in mesh coordinates. */
export function isHidden(grid: TerrainGrid, point: [number, number, number], eye: [number, number, number]): boolean {
  const centre = centreOf(grid)
  const [dx, dy, dz] = [eye[0] - point[0], eye[1] - point[1], eye[2] - point[2]]
  const length = Math.hypot(dx, dz)
  for (let distance = grid.cell * 3; distance < length; distance += Math.max(grid.cell, distance * 0.06)) {
    const part = distance / length
    const sight = point[1] + dy * part
    if (sight > grid.maximum) return false
    const ground = heightAt(grid, centre.easting + point[0] + dx * part, centre.northing - point[2] - dz * part)
    if (ground !== undefined && ground > sight + 8) return true
  }
  return false
}

/** Web Mercator coordinates (0–1, y to the south) of mesh vertices as x, y pairs. Exact at every 16th cell, linear between. */
export function toWebMercator(grid: TerrainGrid, positions: Float32Array): Float64Array {
  const spacing = grid.cell * 16
  const columns = Math.ceil(grid.columns / 16) + 2
  const rows = Math.ceil(grid.rows / 16) + 2
  const nodes = new Float64Array(columns * rows * 2)
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const [longitude, latitude] = fromPl1992(grid.west + column * spacing, grid.north - row * spacing)
      nodes[(row * columns + column) * 2] = (longitude + 180) / 360
      nodes[(row * columns + column) * 2 + 1] = (1 - Math.asinh(Math.tan(latitude * Math.PI / 180)) / Math.PI) / 2
    }
  }
  const result = new Float64Array(positions.length / 3 * 2)
  for (let vertex = 0; vertex < positions.length / 3; vertex += 1) {
    const x = (positions[vertex * 3] + grid.columns * grid.cell / 2) / spacing
    const y = (positions[vertex * 3 + 2] + grid.rows * grid.cell / 2) / spacing
    const column = Math.floor(x)
    const row = Math.floor(y)
    for (const axis of [0, 1]) {
      const at = (row * columns + column) * 2 + axis
      const north = nodes[at] * (1 - (x - column)) + nodes[at + 2] * (x - column)
      const south = nodes[at + columns * 2] * (1 - (x - column)) + nodes[at + columns * 2 + 2] * (x - column)
      result[vertex * 2 + axis] = north * (1 - (y - row)) + south * (y - row)
    }
  }
  return result
}
