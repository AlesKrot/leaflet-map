// Collects names for the 3D view from OpenStreetMap (ODbL): peaks, saddles, lakes, rivers, valleys, settlements, trail junctions.
//   node scripts/build-places.mjs            parks that have an elevation grid but no names yet
//   node scripts/build-places.mjs PN.14      chosen parks, downloaded again
// Importance comes from Wikidata (CC0): the number of Wikipedia articles about the place.
// Output: public/data/terrain/<boundaryId>.places.json = { places: [{ kind, name, position, elevation?, rank }], rivers: [line, …] }
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { toPl1992 } from '../src/shared/utils/pl1992.ts'

const chosen = process.argv.slice(2)
// A public server with fair use limits: one request at a time, a pause after each, and the wait it asks for when it is busy.
const service = 'https://overpass.private.coffee/api/interpreter'
const pauseMs = 15_000
const busyMs = 90_000
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const marginDegrees = 0.012
const limits = { peak: 120, saddle: 60, water: 40, river: 30, junction: 60, settlement: 40, valley: 40 }
/** Places next to a hiking trail matter more. */
const nearTrailKm = 0.1
const nearTrailBonus = 1.2
const root = new URL('../', import.meta.url)
const folder = new URL('public/data/terrain/', root)
const index = JSON.parse(fs.readFileSync(new URL('index.json', folder)))
const parks = ['national', 'landscape'].flatMap((name) => JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL(`public/data/${name}-parks.geojson.gz`, root)))).features)
const round = (value, digits = 5) => Number(value.toFixed(digits))

function readGrid(id) {
  const grid = index[id]
  const bytes = zlib.gunzipSync(fs.readFileSync(new URL(`${id}.bin.gz`, folder)))
  const count = grid.columns * grid.rows
  const heights = new Float32Array(count)
  let previous = 0
  for (let cell = 0; cell < count; cell += 1) {
    const stored = (bytes[cell] | bytes[count + cell] << 8) << 16 >> 16
    if (stored === -32768) heights[cell] = NaN
    else heights[cell] = (previous += stored) * 0.2
  }
  return (position) => {
    const [easting, northing] = toPl1992(...position)
    const column = Math.floor((easting - grid.west) / grid.cell)
    const row = Math.floor((grid.north - northing) / grid.cell)
    return column < 0 || row < 0 || column >= grid.columns || row >= grid.rows ? NaN : heights[row * grid.columns + column]
  }
}

/** Boxes around the parts of the park; overlapping ones are merged. */
function boxesOf(geometry) {
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates
  const boxes = polygons.map(([ring]) => [
    Math.min(...ring.map(([, y]) => y)) - marginDegrees * 0.75, Math.min(...ring.map(([x]) => x)) - marginDegrees * 1.2,
    Math.max(...ring.map(([, y]) => y)) + marginDegrees * 0.75, Math.max(...ring.map(([x]) => x)) + marginDegrees * 1.2,
  ])
  for (let merged = true; merged;) {
    merged = false
    outer: for (let a = 0; a < boxes.length; a += 1) for (let b = a + 1; b < boxes.length; b += 1) {
      if (boxes[a][0] > boxes[b][2] || boxes[b][0] > boxes[a][2] || boxes[a][1] > boxes[b][3] || boxes[b][1] > boxes[a][3]) continue
      boxes[a] = [Math.min(boxes[a][0], boxes[b][0]), Math.min(boxes[a][1], boxes[b][1]), Math.max(boxes[a][2], boxes[b][2]), Math.max(boxes[a][3], boxes[b][3])]
      boxes.splice(b, 1)
      merged = true
      break outer
    }
  }
  return boxes.map((box) => box.map((value) => round(value, 4)).join(','))
}

/** Answers are kept in the temporary folder, so that a run after an error does not ask for them again. */
async function download(id, boxes) {
  const cache = path.join(os.tmpdir(), `szlak-places-${id}.json`)
  if (!chosen.length && fs.existsSync(cache)) return JSON.parse(fs.readFileSync(cache))
  const parts = boxes.map((box) => `node["natural"~"^(peak|saddle|valley)$"]["name"](${box});way["natural"="valley"]["name"](${box});
    node["information"="guidepost"]["name"](${box});wr["natural"="water"]["name"](${box});
    way["waterway"~"^(river|stream|canal)$"]["name"](${box});node["place"~"^(town|village|hamlet)$"]["name"](${box});`)
  const query = `[out:json][timeout:90];(${parts.join('')});out tags geom;`
  const response = await fetch(service, { method: 'POST', body: new URLSearchParams({ data: query }), headers: { 'user-agent': 'polish-parks-geoportal-content-update' }, signal: AbortSignal.timeout(120_000) })
  if (!response.ok) {
    const seconds = Number(response.headers.get('retry-after')) || 0
    if (response.status === 429 && seconds > 200) throw Object.assign(new Error(`blocked for ${seconds} s: ${(await response.text()).replace(/<[^>]*>/g, ' ').slice(-400)}`), { blocked: true })
    throw Object.assign(new Error(`HTTP ${response.status}`), { waitMs: Math.max(seconds * 1000 + 5000, busyMs) })
  }
  const result = await response.json()
  if (result.remark) throw new Error(result.remark)
  fs.writeFileSync(cache, JSON.stringify(result.elements))
  await pause(pauseMs)
  return result.elements
}

const articleCounts = new Map()
let wikidataQueue = Promise.resolve()
/** How many Wikipedia languages describe each Wikidata item. One request at a time, as Wikidata asks. */
function countArticles(ids) {
  return wikidataQueue = wikidataQueue.catch(() => {}).then(() => requestArticles(ids.filter((id) => !articleCounts.has(id))))
}

async function requestArticles(ids) {
  for (let start = 0; start < ids.length; start += 50) {
    const query = new URLSearchParams({ action: 'wbgetentities', format: 'json', props: 'sitelinks', ids: ids.slice(start, start + 50).join('|') })
    for (let attempt = 1; ; attempt += 1) {
      try {
        const response = await fetch(`https://www.wikidata.org/w/api.php?${query}`, { headers: { 'user-agent': 'polish-parks-geoportal-content-update' }, signal: AbortSignal.timeout(20_000) })
        if (response.status === 429) await new Promise((resolve) => setTimeout(resolve, Math.min(Number(response.headers.get('retry-after')) || 30, 120) * 1000))
        if (!response.ok) throw new Error(`Wikidata HTTP ${response.status}`)
        const { entities, error } = await response.json()
        if (error) throw new Error(`Wikidata: ${error.info}`)
        for (const [id, { sitelinks }] of Object.entries(entities)) articleCounts.set(id, Object.keys(sitelinks ?? {}).filter((site) => /^[a-z_]+wiki$/.test(site) && site !== 'commonswiki').length)
        await new Promise((resolve) => setTimeout(resolve, 1500))
        break
      } catch (error) {
        if (attempt === 12) throw error
        await new Promise((resolve) => setTimeout(resolve, attempt * 2000))
      }
    }
  }
}

const distanceKm = (a, b) => Math.hypot((a[0] - b[0]) * Math.cos(a[1] * Math.PI / 180), a[1] - b[1]) * 111.32
const lengthKm = (line) => line.slice(1).reduce((sum, point, at) => sum + distanceKm(line[at], point), 0)

/** Douglas-Peucker, 12 m. */
function simplify(line) {
  if (line.length < 3) return line
  const [start, end] = [line[0], line.at(-1)]
  const scale = Math.cos(start[1] * Math.PI / 180)
  const [dx, dy] = [(end[0] - start[0]) * scale, end[1] - start[1]]
  const length = Math.hypot(dx, dy)
  let [farthest, at] = [0, 0]
  for (let i = 1; i < line.length - 1; i += 1) {
    const [px, py] = [(line[i][0] - start[0]) * scale, line[i][1] - start[1]]
    const distance = length ? Math.abs(px * dy - py * dx) / length : Math.hypot(px, py)
    if (distance > farthest) [farthest, at] = [distance, i]
  }
  return farthest * 111_320 < 12 ? [start, end] : [...simplify(line.slice(0, at + 1)).slice(0, -1), ...simplify(line.slice(at))]
}

/** Trail points at most 50 m apart, in cells of 0.002°, for a quick search around a place. */
function indexTrails() {
  const { arcs, transform: { scale, translate } } = JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL('public/data/hiking-routes.topojson.gz', root))))
  const cells = new Map()
  const keyOf = (x, y) => `${Math.floor(x / 0.002)},${Math.floor(y / 0.002)}`
  for (const arc of arcs) {
    let [x, y, before] = [0, 0, null]
    for (const [dx, dy] of arc) {
      const point = [(x += dx) * scale[0] + translate[0], (y += dy) * scale[1] + translate[1]]
      const pieces = before ? Math.ceil(distanceKm(before, point) / 0.05) : 1
      for (let piece = 1; piece <= pieces; piece += 1) {
        const step = before ? [0, 1].map((axis) => before[axis] + (point[axis] - before[axis]) * piece / pieces) : point
        const key = keyOf(...step)
        if (cells.has(key)) cells.get(key).push(step)
        else cells.set(key, [step])
      }
      before = point
    }
  }
  return ([lon, lat]) => [-1, 0, 1].some((dx) => [-1, 0, 1].some((dy) =>
    cells.get(keyOf(lon + dx * 0.002, lat + dy * 0.002))?.some((point) => distanceKm(point, [lon, lat]) <= nearTrailKm)))
}
const isNearTrail = indexTrails()

async function buildPlaces(id) {
  const heightAt = readGrid(id)
  const elements = await download(id, boxesOf(parks.find(({ properties }) => properties.kodinspire === id).geometry))
  await countArticles([...new Set(elements.flatMap(({ tags }) => !tags.waterway && !tags.place && /^Q\d+$/.test(tags.wikidata ?? '') ? [tags.wikidata] : []))])
  const places = []
  const flows = new Map()
  for (const { type, tags, lon, lat, bounds, geometry } of elements) {
    // Border objects are named in both languages: "Rysy / Rysy".
    const name = (tags['name:pl'] ?? tags.name).split(/ \/ |\//)[0].trim()
    const fame = Math.log2(1 + (articleCounts.get(tags.wikidata) ?? 0)) * 0.9
    if (tags.waterway) {
      let part = []
      const parts = [part]
      for (const { lon: x, lat: y } of geometry ?? []) {
        if (Number.isNaN(heightAt([x, y]))) { if (part.length) parts.push(part = []) } else part.push([round(x), round(y)])
      }
      const flow = flows.get(name) ?? { river: false, lines: [] }
      flow.river ||= tags.waterway === 'river'
      flow.lines.push(...parts.filter((line) => line.length > 1))
      flows.set(name, flow)
      continue
    }
    const position = type === 'node' ? [lon, lat] : [(bounds.minlon + bounds.maxlon) / 2, (bounds.minlat + bounds.maxlat) / 2]
    const ground = heightAt(position)
    if (Number.isNaN(ground)) continue
    const elevation = /^\d+([.,]\d+)?$/.test(tags.ele ?? '') ? Math.round(Number(tags.ele.replace(',', '.'))) : undefined
    const place = { name, position: position.map((value) => round(value)), elevation }
    if (tags.natural === 'peak') places.push({ kind: 'peak', ...place, ground, fame })
    else if (tags.natural === 'saddle') places.push({ kind: 'saddle', ...place, rank: 0.4 + fame })
    else if (tags.natural === 'valley') { if (!/żleb/i.test(name)) places.push({ kind: 'valley', ...place, elevation: undefined, rank: 0.4 + fame }) }
    else if (tags.natural === 'water') {
      const hectares = distanceKm([bounds.minlon, bounds.minlat], [bounds.maxlon, bounds.minlat]) * distanceKm([bounds.minlon, bounds.minlat], [bounds.minlon, bounds.maxlat]) * 100
      if (!/^(river|canal|stream|ditch)$/.test(tags.water ?? '') && (hectares > 1 || fame)) places.push({ kind: 'water', ...place, rank: Math.min(Math.max(1 + Math.log10(hectares), 0.3), 3) + fame * 0.7 })
    } else if (tags.place) places.push({ kind: 'settlement', ...place, elevation: undefined, rank: { town: 3, village: 2 }[tags.place] ?? 0.8 })
    else places.push({ kind: 'junction', ...place, rank: 0.7 })
  }

  // A peak matters when nothing higher is near it.
  const peaks = places.filter(({ kind }) => kind === 'peak')
  const heightOf = ({ elevation, ground }) => elevation ?? ground
  for (const peak of peaks) {
    const isolation = peaks.reduce((nearest, other) => heightOf(other) > heightOf(peak) ? Math.min(nearest, distanceKm(peak.position, other.position)) : nearest, 5)
    peak.rank = isolation * 0.35 + peak.fame
  }

  const rivers = []
  for (const [name, { river, lines }] of flows) {
    const length = lines.reduce((sum, line) => sum + lengthKm(line), 0)
    if (length < (river ? 0.5 : 2)) continue
    rivers.push(...lines.map(simplify))
    const longest = lines.reduce((best, line) => lengthKm(line) > lengthKm(best) ? line : best)
    places.push({ kind: 'river', name, position: longest[longest.length >> 1], rank: (river ? 1 : 0.4) + Math.min(length / 6, 2) })
  }

  for (const place of places) if (['peak', 'saddle', 'water', 'junction'].includes(place.kind) && isNearTrail(place.position)) place.rank += nearTrailBonus

  const kept = []
  const left = { ...limits }
  for (const place of places.sort((a, b) => b.rank - a.rank)) {
    const repeated = kept.some((other) => other.name === place.name && distanceKm(other.position, place.position) < 1.5)
    if (!repeated && left[place.kind]-- > 0) kept.push({ kind: place.kind, name: place.name, position: place.position, elevation: place.elevation, rank: round(place.rank, 2) })
  }
  const text = JSON.stringify({ places: kept, rivers })
  fs.writeFileSync(new URL(`${id}.places.json`, folder), text)
  const counts = Object.entries(Object.groupBy(kept, ({ kind }) => kind)).map(([kind, items]) => `${kind} ${items.length}`).join(', ')
  console.log(`${id}: ${counts}; ${rivers.length} river lines, ${(text.length / 1000).toFixed(0)} KB (${(zlib.gzipSync(text).length / 1000).toFixed(0)} KB gzip)`)
}

const queue = Object.keys(index).filter((id) => chosen.length
  ? chosen.some((code) => id.endsWith(`.${code}`))
  : !fs.existsSync(new URL(`${id}.places.json`, folder)))
for (const id of queue) {
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      await buildPlaces(id)
      break
    } catch (error) {
      console.error(`${id}: ${error.message}`)
      process.exitCode = 1
      if (error.blocked) process.exit(1)
      if (attempt < 3) await pause(error.waitMs ?? busyMs)
    }
  }
}
