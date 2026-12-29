/** Aerial photos of GUGiK (WMTS, free), joined into one picture for the 3D view. */
const tileUrl = (zoom: number, column: number, row: number) =>
  'https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMTS/StandardResolution?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0'
  + `&LAYER=ORTOFOTOMAPA&STYLE=default&FORMAT=image/jpeg&TILEMATRIXSET=EPSG:3857&TILEMATRIX=EPSG:3857:${zoom}&TILEROW=${row}&TILECOL=${column}`

const tileSize = 256
const maxZoom = 15
const parallelRequests = 8

export interface OrthophotoPlan {
  zoom: number
  /** First tile of the picture. */
  column: number
  row: number
  columns: number
  rows: number
  tiles: [column: number, row: number][]
}

/** Picks the sharpest zoom whose tiles fit the limits. `points` holds x, y pairs in Web Mercator scaled to 0–1. */
export function planOrthophoto(points: Float64Array, maxTiles: number, maxPixels: number): OrthophotoPlan {
  for (let zoom = maxZoom; ; zoom -= 1) {
    const count = 2 ** zoom
    const keys = new Set<number>()
    for (let index = 0; index < points.length; index += 2) {
      keys.add(Math.floor(points[index] * count) * count + Math.floor(points[index + 1] * count))
    }
    const tiles = [...keys].map((key): [number, number] => [Math.floor(key / count), key % count])
    const column = Math.min(...tiles.map(([x]) => x))
    const row = Math.min(...tiles.map(([, y]) => y))
    const columns = Math.max(...tiles.map(([x]) => x)) - column + 1
    const rows = Math.max(...tiles.map(([, y]) => y)) - row + 1
    if (zoom === 0 || (tiles.length <= maxTiles && Math.max(columns, rows) * tileSize <= maxPixels)) return { zoom, column, row, columns, rows, tiles }
  }
}

async function loadTile(url: string, signal: AbortSignal): Promise<ImageBitmap | null> {
  for (let attempt = 0; attempt < 3 && !signal.aborted; attempt += 1) {
    try {
      const response = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]) })
      if (response.ok) return await createImageBitmap(await response.blob())
    } catch {
      // The service sometimes does not answer; ask again.
    }
  }
  return null
}

/** Draws the tiles on the canvas as they arrive. Returns how many of them loaded. */
export async function drawOrthophoto(canvas: HTMLCanvasElement, plan: OrthophotoPlan, signal: AbortSignal, onProgress: () => void): Promise<number> {
  canvas.width = plan.columns * tileSize
  canvas.height = plan.rows * tileSize
  const context = canvas.getContext('2d')
  if (!context) return 0
  const queue = [...plan.tiles]
  let loaded = 0
  await Promise.all(Array.from({ length: parallelRequests }, async () => {
    for (let tile = queue.shift(); tile && !signal.aborted; tile = queue.shift()) {
      const [column, row] = tile
      const image = await loadTile(tileUrl(plan.zoom, column, row), signal)
      if (!image || signal.aborted) continue
      context.drawImage(image, (column - plan.column) * tileSize, (row - plan.row) * tileSize)
      image.close()
      loaded += 1
      onProgress()
    }
  }))
  return loaded
}
