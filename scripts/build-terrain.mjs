// Builds one elevation grid per park from the GUGiK 1 m terrain model (WCS, free and without restrictions).
//   node scripts/build-terrain.mjs                 parks that have no grid yet, national ones first
//   node scripts/build-terrain.mjs PK.90 PN.14     chosen parks, rebuilt even when they exist
// Output: public/data/terrain/index.json (grid position and size) and <boundaryId>.bin.gz (see encode()).
import fs from 'node:fs'
import zlib from 'node:zlib'
import { toPl1992 } from '../src/shared/utils/pl1992.ts'

const service = 'https://mapy.geoportal.gov.pl/wss/service/PZGIK/NMT/GRID1/WCS/DigitalTerrainModelFormatTIFF'
const targetCells = 300_000
// Kampinos: its dunes are narrow and disappear in a coarser grid.
const denserParks = { 'PL.ZIPOP.1393.PN.9': 800_000 }
const marginMetres = 1000
// Tiny plots far from the park (Kampinos has one 90 km away) would stretch the model, so they are left out.
const detachedMetres = 3000
const detachedShare = 0.01
// For a large window the service silently returns only a part of the data, so windows stay small.
const maxWindowMetres = 4000
const maxWindowCells = 200
const parallelRequests = 4
// About half of the requests never get an answer, good ones take 2-5 s: give up early and ask again.
const timeoutMs = 9_000
const maxAttempts = 20
const heightStep = 0.2
const noData = -32768

const root = new URL('../', import.meta.url)
const output = new URL('public/data/terrain/', root)
const readGeoJson = (name) => JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL(`public/data/${name}.geojson.gz`, root)))).features

function readTiff(buffer) {
  if (buffer.toString('latin1', 0, 2) !== 'II') throw new Error(`Not a TIFF: ${buffer.toString('utf8', 0, 200)}`)
  const directory = buffer.readUInt32LE(4)
  const tags = new Map()
  for (let index = 0; index < buffer.readUInt16LE(directory); index += 1) {
    const entry = directory + 2 + index * 12
    const type = buffer.readUInt16LE(entry + 2)
    const count = buffer.readUInt32LE(entry + 4)
    const size = { 3: 2, 4: 4 }[type]
    if (!size) continue
    const start = size * count <= 4 ? entry + 8 : buffer.readUInt32LE(entry + 8)
    tags.set(buffer.readUInt16LE(entry), Array.from({ length: count }, (_, item) => size === 2 ? buffer.readUInt16LE(start + item * 2) : buffer.readUInt32LE(start + item * 4)))
  }
  if (tags.get(259)?.[0] !== 1 || tags.get(258)?.[0] !== 32 || !tags.has(273)) throw new Error('Unexpected TIFF layout')
  const data = Buffer.concat(tags.get(273).map((start, index) => buffer.subarray(start, start + tags.get(279)[index])))
  return { width: tags.get(256)[0], height: tags.get(257)[0], at: (index) => data.readFloatLE(index * 4) }
}

async function fetchWindow(west, south, size, cell) {
  const count = size / cell
  const url = `${service}?SERVICE=WCS&VERSION=2.0.1&REQUEST=GetCoverage&COVERAGEID=DTM_PL-KRON86-NH_TIFF&FORMAT=image/tiff`
    + `&SUBSET=x(${west},${west + size})&SUBSET=y(${south},${south + size})&SCALESIZE=x(${count}),y(${count})`
  for (let attempt = 1; ; attempt += 1) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const tiff = readTiff(Buffer.from(await response.arrayBuffer()))
      if (tiff.width !== count || tiff.height !== count) throw new Error(`Got ${tiff.width}x${tiff.height}, expected ${count}`)
      return tiff
    } catch (error) {
      if (attempt === maxAttempts) throw error
      await new Promise((resolve) => setTimeout(resolve, Math.min(attempt * 500, 5000)))
    }
  }
}

async function runAll(jobs) {
  const queue = [...jobs]
  await Promise.all(Array.from({ length: parallelRequests }, async () => { while (queue.length) await queue.shift()() }))
}

/** Marks cells inside the polygons (even-odd rule, cell centres). */
function rasterize(polygons, { west, north, cell, columns, rows }) {
  const mask = new Uint8Array(columns * rows)
  for (let row = 0; row < rows; row += 1) {
    const y = north - (row + 0.5) * cell
    for (const polygon of polygons) {
      const crossings = []
      for (const ring of polygon) {
        for (let index = 1; index < ring.length; index += 1) {
          const [x1, y1] = ring[index - 1]
          const [x2, y2] = ring[index]
          if ((y1 > y) !== (y2 > y)) crossings.push(x1 + (y - y1) / (y2 - y1) * (x2 - x1))
        }
      }
      crossings.sort((a, b) => a - b)
      for (let index = 0; index + 1 < crossings.length; index += 2) {
        const first = Math.max(0, Math.ceil((crossings[index] - west) / cell - 0.5))
        const last = Math.min(columns - 1, Math.floor((crossings[index + 1] - west) / cell - 0.5))
        for (let column = first; column <= last; column += 1) mask[row * columns + column] = 1
      }
    }
  }
  return mask
}

function grow(mask, { columns, rows, cell }) {
  const radius = Math.round(marginMetres / cell)
  const pass = (source, length, count, at) => {
    const result = new Uint8Array(source.length)
    for (let line = 0; line < count; line += 1) {
      let last = -Infinity
      for (let item = 0; item < length; item += 1) { if (source[at(line, item)]) last = item; if (item - last <= radius) result[at(line, item)] = 1 }
      last = Infinity
      for (let item = length - 1; item >= 0; item -= 1) { if (source[at(line, item)]) last = item; if (last - item <= radius) result[at(line, item)] = 1 }
    }
    return result
  }
  return pass(pass(mask, columns, rows, (row, column) => row * columns + column), rows, columns, (column, row) => row * columns + column)
}

function createGrid(polygons, cell) {
  let [west, south, east, north] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const [ring] of polygons) for (const [x, y] of ring) { west = Math.min(west, x); east = Math.max(east, x); south = Math.min(south, y); north = Math.max(north, y) }
  west = Math.floor((west - marginMetres) / cell) * cell
  north = Math.ceil((north + marginMetres) / cell) * cell
  return { west, north, cell, columns: Math.ceil((east + marginMetres - west) / cell), rows: Math.ceil((north - south + marginMetres) / cell) }
}

/** Averages the neighbours for empty cells that are nearly surrounded by data. Larger holes stay empty. */
function fillSmallGaps(heights, mask, { columns, rows }) {
  let filled = 0
  for (let pass = 0; pass < 3; pass += 1) {
    const found = []
    for (let row = 1; row < rows - 1; row += 1) {
      for (let column = 1; column < columns - 1; column += 1) {
        const index = row * columns + column
        if (!mask[index] || heights[index] !== noData) continue
        const around = [-columns - 1, -columns, -columns + 1, -1, 1, columns - 1, columns, columns + 1].map((step) => heights[index + step]).filter((height) => height !== noData)
        if (around.length >= 5) found.push([index, Math.round(around.reduce((sum, height) => sum + height, 0) / around.length)])
      }
    }
    for (const [index, height] of found) heights[index] = height
    filled += found.length
  }
  return filled
}

/** Differences to the neighbouring cell (the previous one with data), with low and high bytes stored apart: compresses well. */
function encode(heights, { columns, rows }) {
  const low = Buffer.alloc(heights.length)
  const high = Buffer.alloc(heights.length)
  let previous = 0
  for (let index = 0; index < columns * rows; index += 1) {
    let stored = noData
    if (heights[index] !== noData) {
      stored = heights[index] - previous
      previous = heights[index]
    }
    low[index] = stored & 0xff
    high[index] = (stored >> 8) & 0xff
  }
  return zlib.gzipSync(Buffer.concat([low, high]), { level: 9 })
}

const ringArea = (ring) => Math.abs(ring.reduce((sum, [x, y], index) => {
  const [nextX, nextY] = ring[(index + 1) % ring.length]
  return sum + x * nextY - nextX * y
}, 0)) / 2

/** Leaves out groups of polygons that are both far from the rest and tiny. */
function withoutDetachedPlots(polygons) {
  const isNear = ([first], [second]) => first.some(([x1, y1]) => second.some(([x2, y2]) => Math.hypot(x1 - x2, y1 - y2) <= detachedMetres))
  const areaOf = (group) => group.reduce((sum, [ring]) => sum + ringArea(ring), 0)
  const total = areaOf(polygons)
  let left = polygons
  const groups = []
  while (left.length) {
    const group = [left[0]]
    left = left.slice(1)
    for (const member of group) {
      const near = new Set(left.filter((polygon) => isNear(member, polygon)))
      group.push(...near)
      left = left.filter((polygon) => !near.has(polygon))
    }
    groups.push(group)
  }
  return groups.filter((group) => areaOf(group) >= total * detachedShare).flat()
}

async function buildPark({ geometry, properties }) {
  const polygons = withoutDetachedPlots((geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates)
    .map((polygon) => polygon.map((ring) => ring.map(([longitude, latitude]) => toPl1992(longitude, latitude)))))
  const coarse = createGrid(polygons, 100)
  const area = grow(rasterize(polygons, coarse), coarse).reduce((sum, value) => sum + value, 0) * 100 * 100
  const cell = Math.max(10, Math.ceil(Math.sqrt(area / (denserParks[properties.kodinspire] ?? targetCells)) / 5) * 5)
  const grid = createGrid(polygons, cell)
  const inside = rasterize(polygons, grid)
  const mask = grow(inside, grid)
  const heights = new Int16Array(grid.columns * grid.rows).fill(noData)

  const load = async (column, row, count) => {
    const cells = []
    for (let y = row; y < Math.min(row + count, grid.rows); y += 1) for (let x = column; x < Math.min(column + count, grid.columns); x += 1) if (mask[y * grid.columns + x]) cells.push([x, y])
    if (!cells.length) return
    const size = count * cell
    const tiff = await fetchWindow(grid.west + column * cell, grid.north - row * cell - size, size, cell)
    let gaps = 0
    for (const [x, y] of cells) {
      const height = tiff.at((y - row) * count + x - column)
      const index = y * grid.columns + x
      // The service marks missing data with 0.
      if (height !== 0 && height > -100 && height < 2600) heights[index] = Math.round(height / heightStep)
      else if (inside[index]) gaps += 1
    }
    // Try again in quarters: the window may still have been too large. Single empty cells are normal.
    if (gaps > cells.length * 0.02 && count * cell > 500 && count % 2 === 0) {
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) await load(column + dx * count / 2, row + dy * count / 2, count / 2)
    }
  }
  const count = Math.floor(Math.min(maxWindowCells, maxWindowMetres / cell) / 4) * 4
  const jobs = []
  for (let row = 0; row < grid.rows; row += count) for (let column = 0; column < grid.columns; column += count) jobs.push(() => load(column, row, count))
  await runAll(jobs)

  const filled = fillSmallGaps(heights, mask, grid)
  let [missing, total, minimum, maximum] = [0, 0, Infinity, -Infinity]
  heights.forEach((height, index) => {
    if (inside[index]) { total += 1; if (height === noData) missing += 1 }
    if (height !== noData) { minimum = Math.min(minimum, height); maximum = Math.max(maximum, height) }
  })
  const data = encode(heights, grid)
  fs.writeFileSync(new URL(`${properties.kodinspire}.bin.gz`, output), data)
  console.log(`${properties.nazwa}: ${cell} m, ${grid.columns}x${grid.rows}, ${(data.length / 1000).toFixed(0)} KB, ${(minimum * heightStep).toFixed(0)}-${(maximum * heightStep).toFixed(0)} m, missing in park ${(missing / total * 100).toFixed(2)}%, interpolated cells ${filled}`)
  return { ...grid, minimum: Math.round(minimum * heightStep), maximum: Math.round(maximum * heightStep) }
}

fs.mkdirSync(output, { recursive: true })
const indexFile = new URL('index.json', output)
const index = fs.existsSync(indexFile) ? JSON.parse(fs.readFileSync(indexFile)) : {}
const chosen = process.argv.slice(2)
const allParks = [...readGeoJson('national-parks'), ...readGeoJson('landscape-parks')]
const parks = allParks.filter(({ properties: { kodinspire } }) => chosen.length ? chosen.some((id) => kodinspire.endsWith(`.${id}`)) : !index[kodinspire])
for (const park of parks) {
  try {
    index[park.properties.kodinspire] = await buildPark(park)
    fs.writeFileSync(indexFile, JSON.stringify(index))
  } catch (error) {
    // The next run tries this park again.
    console.error(`${park.properties.nazwa}: ${error.message}`)
    process.exitCode = 1
  }
}
