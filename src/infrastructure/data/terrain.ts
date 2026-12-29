import type { TerrainGrid, TerrainNames } from '../../domain/entities/Terrain'
import { loadAssetBytes, loadGeoJsonAsset } from './loadGeoJsonAsset'

type TerrainIndex = Record<string, Omit<TerrainGrid, 'heights'>>

const heightStep = 0.2
const noData = -32768

let indexRequest: Promise<TerrainIndex> | null = null

function loadTerrainIndex(): Promise<TerrainIndex> {
  indexRequest ??= loadGeoJsonAsset<TerrainIndex>('terrain/index.json').catch((error: unknown) => {
    indexRequest = null
    throw error
  })
  return indexRequest
}

export async function hasTerrain(boundaryId: string): Promise<boolean> {
  return boundaryId in await loadTerrainIndex()
}

/** Reads the format written by `scripts/build-terrain.mjs`. */
export async function loadTerrain(boundaryId: string): Promise<TerrainGrid> {
  const grid = (await loadTerrainIndex())[boundaryId]
  if (!grid) throw new Error(`Brak danych wysokościowych dla ${boundaryId}`)
  const bytes = await loadAssetBytes(`terrain/${boundaryId}.bin.gz`)
  const count = grid.columns * grid.rows
  if (bytes.length !== count * 2) throw new Error(`Uszkodzone dane wysokościowe dla ${boundaryId}`)

  const heights = new Float32Array(count)
  let previous = 0
  for (let index = 0; index < count; index += 1) {
    const stored = (bytes[index] | bytes[count + index] << 8) << 16 >> 16
    if (stored === noData) {
      heights[index] = NaN
    } else {
      previous += stored
      heights[index] = previous * heightStep
    }
  }
  return { ...grid, heights }
}

/** Names from OpenStreetMap, collected by `scripts/build-places.mjs`. */
export function loadTerrainNames(boundaryId: string): Promise<TerrainNames> {
  return loadGeoJsonAsset<TerrainNames>(`terrain/${boundaryId}.places.json`)
}
