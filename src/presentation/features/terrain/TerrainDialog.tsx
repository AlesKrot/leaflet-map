import { useContext, useEffect, useRef, useState } from 'react'
import type { NationalPark } from '../../../domain/entities/NationalPark'
import type { ParkTrail } from '../../../domain/entities/ParkOverview'
import type { TerrainGrid } from '../../../domain/entities/Terrain'
import { getParkBoundaryLines, getParkTrails, getTerrain } from '../../../app/dependencies'
import { formatNumber, LanguageContext, useLabels } from '../../i18n'
import { createTerrainScene } from './terrainScene'
import type { TerrainLine, TerrainScene } from './terrainScene'

const exaggerations = [1, 2, 4]

/** Flat parks need more exaggeration for the relief to be visible at all. */
function defaultExaggeration({ minimum, maximum, cell, columns, rows }: TerrainGrid): number {
  const steepness = (maximum - minimum) / (Math.max(columns, rows) * cell)
  return steepness > 0.03 ? 1 : steepness > 0.012 ? 2 : 4
}

export default function TerrainDialog({ park, selectedTrail, onClose }: {
  park: NationalPark
  selectedTrail: ParkTrail | null
  onClose: () => void
}) {
  const text = useLabels()
  const language = useContext(LanguageContext)
  const containerRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const sceneRef = useRef<TerrainScene | null>(null)
  const [terrain, setTerrain] = useState<TerrainGrid | null>(null)
  const [exaggeration, setExaggeration] = useState(1)
  const [failed, setFailed] = useState(false)
  const selectedTrailId = selectedTrail?.id

  useEffect(() => {
    closeRef.current?.focus()
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [onClose])

  useEffect(() => {
    let active = true
    Promise.all([getTerrain(park.boundaryId), getParkBoundaryLines(park.boundaryId), getParkTrails(park.boundaryId)])
      .then(([grid, boundary, trails]) => {
        if (!active || !containerRef.current) return
        const lines: TerrainLine[] = [{ lines: boundary, colour: '#fffdf4', width: 2.5, order: 1 }]
        for (const trail of trails) {
          const selected = trail.id === selectedTrailId
          if (selected) lines.push({ lines: trail.lines, colour: '#ffffff', width: 9, order: 3 })
          lines.push({ lines: trail.lines, colour: trail.colour, width: selected ? 5 : 2.2, order: selected ? 4 : 2, focus: selected })
        }
        const initial = defaultExaggeration(grid)
        sceneRef.current = createTerrainScene(containerRef.current, grid, lines, initial)
        setExaggeration(initial)
        setTerrain(grid)
      })
      .catch((error: unknown) => {
        console.error('Nie udało się pokazać rzeźby terenu.', error)
        if (active) setFailed(true)
      })
    return () => {
      active = false
      sceneRef.current?.dispose()
      sceneRef.current = null
    }
  }, [park.boundaryId, selectedTrailId])

  return (
    <section className="terrain-dialog" role="dialog" aria-modal="true" aria-labelledby="terrain-title">
      <div className="terrain-canvas" ref={containerRef} />
      <header className="terrain-header">
        <p className="eyebrow">{text.terrain}</p>
        <h2 id="terrain-title">{park.name}</h2>
        {selectedTrail && <p>{selectedTrail.name ?? text.hikingTrail}</p>}
        {terrain && <p>{text.modelHeights}: {formatNumber(terrain.minimum, language, 0)}–{formatNumber(terrain.maximum, language, 0)} m</p>}
      </header>
      <button ref={closeRef} className="dialog-close" type="button" aria-label={text.close} onClick={onClose}>×</button>
      {!terrain && <p className="terrain-status" role="status">{failed ? text.terrainError : <><span className="spinner" aria-hidden="true" /> {text.loadingTerrain}</>}</p>}
      {terrain && (
        <footer className="terrain-footer">
          <div className="terrain-exaggeration" role="group" aria-label={text.exaggeration}>
            <span>{text.exaggeration}</span>
            {exaggerations.map((factor) => (
              <button
                key={factor}
                type="button"
                aria-pressed={factor === exaggeration}
                onClick={() => { setExaggeration(factor); sceneRef.current?.setExaggeration(factor) }}
              >×{factor}</button>
            ))}
          </div>
          <p>{text.terrainSource} {terrain.cell} m</p>
        </footer>
      )}
    </section>
  )
}
