import { Fragment, useContext } from 'react'
import type { NationalPark } from '../../domain/entities/NationalPark'
import type { ParkShelter, ParkTrail } from '../../domain/entities/ParkOverview'
import { getNearestStation, getParkArea, getParkDescription, getParkShelters, getParkTrails, hasTerrain } from '../../app/dependencies'
import { useParkData } from '../hooks/useParkData'
import { formatNumber, LanguageContext, useLabels } from '../i18n'
import { openRailSearch } from '../railSearch'
import { shelterKind } from '../shelterKind'
import { TrailProfile } from './TrailProfile'

function TrailRow({ trail, selected, onSelect }: { trail: ParkTrail; selected: boolean; onSelect: () => void }) {
  const text = useLabels()
  const language = useContext(LanguageContext)
  const route = trail.from && trail.to ? `${trail.from} → ${trail.to}` : undefined
  const name = trail.name ?? route ?? text.hikingTrail
  return (
    <button type="button" className={`trail-row${selected ? ' is-selected' : ''}`} aria-pressed={selected} onClick={onSelect}>
      <span className="trail-colour" style={{ background: trail.colour }} aria-hidden="true" />
      <span className="trail-copy">
        <span className="trail-name">{name}</span>
        {route && route !== name && <span className="trail-meta">{route}</span>}
        <span className="trail-meta">
          {[
            `${formatNumber(trail.insideKm, language)} km ${text.inPark}`,
            trail.distanceKm !== undefined && `${text.total} ${formatNumber(trail.distanceKm, language)} km`,
            trail.ref,
          ].filter(Boolean).join(' · ')}
        </span>
      </span>
    </button>
  )
}

function ParkAbout({ park }: { park: NationalPark }) {
  const text = useLabels()
  const language = useContext(LanguageContext)
  const { data, failed } = useParkData(getParkDescription[language], park.boundaryId)

  if (!data) {
    if (data === undefined && !failed) return <p className="detail-description">{text.loading}</p>
    return <p className="detail-lead">{park.description}</p>
  }
  return (
    <div className="park-about">
      {data.language !== language && <p className="data-note">{text.otherLanguage}</p>}
      {data.translated && <p className="data-note">{text.translatedNote}</p>}
      <div lang={data.language}>
        <p>{data.intro}</p>
        {data.sections.map((section) => (
          <details key={section.title}>
            <summary>{section.title}</summary>
            <p>{section.text}</p>
          </details>
        ))}
      </div>
      <a href={data.url} target="_blank" rel="noreferrer">{text.readMore} ↗</a>
      <span className="data-note"> CC BY-SA 4.0</span>
    </div>
  )
}

export function ParkDetails({
  park,
  selectedTrailId,
  onBack,
  onSelectTrail,
  onShowShelter,
  onShowStation,
  onShowTerrain,
}: {
  park: NationalPark
  selectedTrailId?: string
  onBack: () => void
  onSelectTrail: (trail: ParkTrail | null) => void
  onShowShelter: (shelter: ParkShelter) => void
  onShowStation: () => void
  onShowTerrain: () => void
}) {
  const text = useLabels()
  const language = useContext(LanguageContext)
  const area = useParkData(getParkArea, park.boundaryId)
  const trails = useParkData(getParkTrails, park.boundaryId)
  const station = useParkData(getNearestStation, park.boundaryId)
  const shelters = useParkData(getParkShelters, park.boundaryId)
  const terrain = useParkData(hasTerrain, park.boundaryId)
  const trailsKm = trails.data?.reduce((sum, trail) => sum + trail.insideKm, 0)
  const metric = (value: number | undefined, failed: boolean, digits = 0) =>
    value === undefined ? (failed ? '—' : '…') : formatNumber(value, language, digits)

  return (
    <>
      <button className="text-back" type="button" onClick={onBack}>← {text.all}</button>
      <div className="detail-title-block">
        <p className="eyebrow">{(park.category === 'national' ? text.nationalPark : text.landscapePark).toLocaleUpperCase(language)}</p>
        <h1>{park.name}</h1>
        <p className="location-label">{park.voivodeships.join(' / ')}</p>
      </div>

      <div className="metric-grid">
        <div><span>{text.area}</span><strong>{metric(area.data, area.failed)} <small>km²</small></strong></div>
        <div><span>{text.trailCount}</span><strong>{metric(trails.data?.length, trails.failed)}</strong></div>
        <div><span>{text.trailLength}</span><strong>{metric(trailsKm, trails.failed)} <small>km</small></strong></div>
      </div>
      <p className="data-note">{text.calculated}</p>
      {terrain.data && <button className="terrain-open" type="button" onClick={onShowTerrain}>{text.openTerrain} <span aria-hidden="true">→</span></button>}

      <div className="section-heading"><h2>{text.about}</h2></div>
      <ParkAbout key={language} park={park} />

      <div className="rail-card">
        <p className="eyebrow">{text.nearestStation}</p>
        {station.data ? (
          <>
            <h2>{station.data.name}</h2>
            <p>{station.data.distanceKm < 0.05 ? text.insidePark : `${formatNumber(station.data.distanceKm, language)} km ${text.toPark}`}</p>
          </>
        ) : <p>{station.failed ? text.loadError : station.data === null ? text.noStation : text.loading}</p>}
        <div className="rail-actions">
          {station.data && <button type="button" className="rail-search" onClick={onShowStation}>{text.showOnMap}</button>}
          <button type="button" className="rail-search" onClick={() => openRailSearch(station.data?.name)}>{text.searchRail}</button>
        </div>
      </div>

      <div className="section-heading"><h2>{text.shelters}</h2></div>
      {shelters.data && shelters.data.length > 0 && <p className="data-note shelter-note">{text.sheltersInPark}</p>}
      {shelters.data?.map((shelter) => (
        <button key={shelter.id} type="button" className="trail-row" onClick={() => onShowShelter(shelter)}>
          <span className="shelter-mark" aria-hidden="true">⌂</span>
          <span className="trail-copy">
            <span className="trail-name">{shelter.name}</span>
            <span className="trail-meta">
              {[
                shelterKind(shelter, text),
                shelter.elevation !== undefined && `${formatNumber(shelter.elevation, language, 0)} m`,
                shelter.distanceKm > 0 && `${formatNumber(shelter.distanceKm, language)} km ${text.fromBoundary}`,
              ].filter(Boolean).join(' · ')}
            </span>
          </span>
        </button>
      ))}
      {!shelters.data?.length && (
        <div className="data-placeholder">{shelters.failed ? text.loadError : shelters.data ? text.noShelters : text.loading}</div>
      )}

      <div className="section-heading"><h2>{text.trailsInPark}</h2></div>
      {trails.data?.map((trail) => (
        <Fragment key={trail.id}>
          <TrailRow
            trail={trail}
            selected={trail.id === selectedTrailId}
            onSelect={() => onSelectTrail(trail.id === selectedTrailId ? null : trail)}
          />
          {terrain.data && trail.id === selectedTrailId && <TrailProfile trail={trail} boundaryId={park.boundaryId} />}
        </Fragment>
      ))}
      {!trails.data?.length && (
        <div className="data-placeholder">{trails.failed ? text.loadError : trails.data ? text.noTrails : text.loading}</div>
      )}
    </>
  )
}
