import { useContext, useEffect, useRef, useState } from 'react'
import type { NationalPark } from '../../../domain/entities/NationalPark'
import type { ParkTrail } from '../../../domain/entities/ParkOverview'
import type { TerrainGrid, TerrainNames, TerrainPlace } from '../../../domain/entities/Terrain'
import { getParkBoundaryLines, getParkShelters, getParkTrails, getTerrain, getTerrainNames } from '../../../app/dependencies'
import { localRelief } from '../../../application/use-cases/terrainMesh'
import { TrailProfile } from '../../components/TrailProfile'
import { formatNumber, LanguageContext, useLabels } from '../../i18n'
import { onProfilePoint } from '../../profilePoint'
import { createTerrainScene } from './terrainScene'
import type { TerrainLine, TerrainScene } from './terrainScene'

const exaggerations = [1, 2, 4, 10]
/** Metres within a square kilometre; parks below this also get stronger shading. */
const flatRelief = 25
const shelterRank = 3.5

const labelGroups = {
  peaks: ['peak', 'saddle'],
  waters: ['water', 'river'],
  shelters: ['shelter'],
  junctions: ['junction'],
  settlements: ['settlement', 'valley'],
} as const satisfies Record<string, TerrainPlace['kind'][]>
type LabelGroup = keyof typeof labelGroups
const groupNames = Object.keys(labelGroups) as LabelGroup[]

/** Flat parks need more exaggeration for the relief to be visible at all. */
function defaultExaggeration({ minimum, maximum, cell, columns, rows }: TerrainGrid, relief: number): number {
  if (relief < flatRelief) return 10
  if (relief < 60) return 4
  const steepness = (maximum - minimum) / (Math.max(columns, rows) * cell)
  return steepness > 0.03 && relief >= 130 ? 1 : steepness > 0.012 ? 2 : 4
}

export default function TerrainDialog({ park, selectedTrail, onSelectTrail, onClose }: {
  park: NationalPark
  selectedTrail: ParkTrail | null
  onSelectTrail: (trail: ParkTrail | null) => void
  onClose: () => void
}) {
  const text = useLabels()
  const language = useContext(LanguageContext)
  const containerRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const trailRef = useRef<HTMLSelectElement>(null)
  const [scene, setScene] = useState<TerrainScene | null>(null)
  const [terrain, setTerrain] = useState<TerrainGrid | null>(null)
  const [trails, setTrails] = useState<ParkTrail[]>([])
  const [exaggeration, setExaggeration] = useState(1)
  const [photo, setPhoto] = useState(true)
  const [groups, setGroups] = useState<ReadonlySet<LabelGroup>>(new Set(groupNames))
  const [failed, setFailed] = useState(false)
  const [settingsOpen] = useState(() => !window.matchMedia('(max-width: 700px)').matches)

  useEffect(() => {
    closeRef.current?.focus()
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [onClose])

  useEffect(() => {
    let active = true
    let created: TerrainScene | null = null
    // The view is useful without names, so their absence is not an error.
    const names = getTerrainNames(park.boundaryId).catch((): TerrainNames => ({ places: [], rivers: [] }))
    const shelters = getParkShelters(park.boundaryId).catch(() => [])
    Promise.all([getTerrain(park.boundaryId), getParkBoundaryLines(park.boundaryId), getParkTrails(park.boundaryId), names, shelters])
      .then(([grid, boundary, parkTrails, { places, rivers }, huts]) => {
        if (!active || !containerRef.current) return
        const hutPlaces = huts.map(({ name, position, elevation }): TerrainPlace => ({ kind: 'shelter', name, position, elevation, rank: shelterRank }))
        const relief = localRelief(grid)
        const lines: TerrainLine[] = [
          { lines: rivers, colour: '#9be4ff', width: 1.4, order: 1, opacity: 0.65 },
          { lines: boundary, colour: '#fffdf4', width: 2, order: 1 },
        ]
        const panels = () => [...document.querySelectorAll('.terrain-header, .terrain-settings, .terrain-profile, .terrain-dialog .dialog-close')].map((panel) => panel.getBoundingClientRect())
        created = createTerrainScene(containerRef.current, grid, [...places, ...hutPlaces], lines, panels, relief < flatRelief)
        setExaggeration(defaultExaggeration(grid, relief))
        setTrails(parkTrails)
        setTerrain(grid)
        setScene(created)
      })
      .catch((error: unknown) => {
        console.error('Nie udało się pokazać rzeźby terenu.', error)
        if (active) setFailed(true)
      })
    return () => {
      active = false
      created?.dispose()
      setScene(null)
    }
  }, [park.boundaryId])

  useEffect(() => scene?.setExaggeration(exaggeration), [scene, exaggeration])
  useEffect(() => scene?.setPhoto(photo), [scene, photo])
  useEffect(() => scene?.setKinds(new Set([...groups].flatMap((group) => labelGroups[group]))), [scene, groups])
  useEffect(() => {
    if (!scene) return
    const others = trails.filter(({ id }) => id !== selectedTrail?.id)
      .map((trail): TerrainLine => ({ trailId: trail.id, lines: trail.lines, colour: trail.colour, order: 2, ...(selectedTrail ? { width: 1.6, opacity: 0.35 } : { width: 2.6 }) }))
    scene.setTrails(selectedTrail ? [
      ...others,
      { trailId: selectedTrail.id, lines: selectedTrail.lines, colour: '#ffffff', width: 11, order: 3 },
      { trailId: selectedTrail.id, lines: selectedTrail.lines, colour: selectedTrail.colour, width: 6, order: 4 },
    ] : others, selectedTrail?.lines)
  }, [scene, trails, selectedTrail])
  useEffect(() => scene?.setTrailClick((id) => onSelectTrail(trails.find((trail) => trail.id === id) ?? null)), [scene, trails, onSelectTrail])
  useEffect(() => scene ? onProfilePoint(scene.setMarker) : undefined, [scene])

  const toggleGroup = (group: LabelGroup) => setGroups((current) => {
    const next = new Set(current)
    if (!next.delete(group)) next.add(group)
    return next
  })
  const nameOf = (trail: ParkTrail) => trail.name ?? (trail.from && trail.to ? `${trail.from} → ${trail.to}` : text.hikingTrail)
  const groupLabels: Record<LabelGroup, string> = {
    peaks: text.peaks, waters: text.waters, shelters: text.shelters, junctions: text.junctions, settlements: text.settlements,
  }

  return (
    <section className="terrain-dialog" role="dialog" aria-modal="true" aria-labelledby="terrain-title">
      <div className="terrain-canvas" ref={containerRef} />
      <header className="terrain-header">
        <p className="eyebrow">{text.terrain}</p>
        <h2 id="terrain-title">{park.name}</h2>
        {terrain && trails.length > 0 && (
          <label className="terrain-trail">
            <span>{text.chosenTrail}</span>
            <select ref={trailRef} value={selectedTrail?.id ?? ''} onChange={(event) => onSelectTrail(trails.find(({ id }) => id === event.target.value) ?? null)}>
              <option value="">{text.noTrailChosen}</option>
              {trails.map((trail) => <option key={trail.id} value={trail.id}>{nameOf(trail)} · {formatNumber(trail.insideKm, language)} km</option>)}
            </select>
          </label>
        )}
      </header>
      <button ref={closeRef} className="dialog-close" type="button" aria-label={text.close} onClick={onClose}>×</button>
      {!terrain && <p className="terrain-status" role="status">{failed ? text.terrainError : <><span className="spinner" aria-hidden="true" /> {text.loadingTerrain}</>}</p>}
      {terrain && (
        <div className="terrain-bottom">
          <details className="terrain-settings" open={settingsOpen}>
            <summary>{text.viewSettings}</summary>
            <div className="terrain-options" role="group" aria-label={text.surface}>
              <span>{text.surface}</span>
              <button type="button" aria-pressed={photo} onClick={() => setPhoto(true)}>{text.aerialPhoto}</button>
              <button type="button" aria-pressed={!photo} onClick={() => setPhoto(false)}>{text.heightColours}</button>
            </div>
            <div className="terrain-options" role="group" aria-label={text.exaggeration}>
              <span>{text.exaggeration}</span>
              {exaggerations.map((factor) => (
                <button key={factor} type="button" aria-pressed={factor === exaggeration} onClick={() => setExaggeration(factor)}>×{factor}</button>
              ))}
            </div>
            <div className="terrain-options" role="group" aria-label={text.placeNames}>
              <span>{text.placeNames}</span>
              {groupNames.map((group) => (
                <button key={group} type="button" aria-pressed={groups.has(group)} onClick={() => toggleGroup(group)}>{groupLabels[group]}</button>
              ))}
            </div>
            <button type="button" className="terrain-reset" onClick={() => scene?.showAll()}>⟲ {text.wholePark}</button>
            <p>{text.modelHeights}: {formatNumber(terrain.minimum, language, 0)}–{formatNumber(terrain.maximum, language, 0)} m</p>
            <p>{text.terrainSource} {terrain.cell} m · {text.terrainCredits}</p>
          </details>
          {selectedTrail && (
            <div className="terrain-profile">
              <TrailProfile key={selectedTrail.id} trail={selectedTrail} boundaryId={park.boundaryId} />
              <button type="button" className="profile-close" aria-label={text.deselectTrail} title={text.deselectTrail} onClick={() => { trailRef.current?.focus(); onSelectTrail(null) }}>×</button>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
