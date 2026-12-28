import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type { NationalPark } from './domain/entities/NationalPark'
import type { ParkTrail } from './domain/entities/ParkOverview'
import { getNationalParks, getNearestStation, getParkArea, getParkTrails } from './app/dependencies'
import { filterNationalParks } from './application/use-cases/filterNationalParks'
import { landscapeParks } from './infrastructure/data/landscapeParks'
import { MapCanvas } from './presentation/features/map/MapCanvas'
import { useParkData } from './presentation/hooks/useParkData'
import { formatNumber, labels, LanguageContext, languageNames, useLabels } from './presentation/i18n'
import type { Language } from './presentation/i18n'
import './App.css'

const nationalParks = getNationalParks.execute()
const allParks = [...nationalParks, ...landscapeParks]
type ParkSelection = {
  park: NationalPark
  source: 'directory' | 'map'
  mapPoint?: [number, number]
  version: number
}

function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="10.8" cy="10.8" r="6.4" />
      <path d="m15.5 15.5 4.1 4.1" />
    </svg>
  )
}

function Brand() {
  const text = useLabels()
  return (
    <div className="brand-lockup">
      <div className="brand-mark" aria-hidden="true">S</div>
      <div>
        <div className="brand-name">szlak</div>
        <div className="brand-caption">{text.caption}</div>
      </div>
    </div>
  )
}

function ParkRow({
  park,
  selected,
  onSelect,
  onHover,
}: {
  park: NationalPark
  selected: boolean
  onSelect: () => void
  onHover: (park: NationalPark | null) => void
}) {
  return (
    <button
      type="button"
      className={`park-row${selected ? ' is-selected' : ''}${park.category === 'national' ? ' is-national' : ''}`}
      onClick={onSelect}
      onMouseEnter={() => onHover(park)}
      onMouseLeave={() => onHover(null)}
      onFocus={() => onHover(park)}
      onBlur={() => onHover(null)}
      aria-pressed={selected}
    >
      <span className="park-symbol" aria-hidden="true">✳</span>
      <span className="park-row-copy">
        <span className="park-name">{park.name}</span>
        <span className="park-region">{park.voivodeships.join(' · ') || 'Park krajobrazowy'}</span>
      </span>
      {park.category === 'national' && <span className="park-type-badge">NARODOWY</span>}
      <span className="park-arrow" aria-hidden="true">↗</span>
    </button>
  )
}

function ParkDirectory({
  selectedPark,
  onSelect,
  onHoverPark,
}: {
  selectedPark: NationalPark | null
  onSelect: (park: NationalPark) => void
  onHoverPark: (park: NationalPark | null) => void
}) {
  const text = useLabels()
  const [query, setQuery] = useState('')
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(() => new Set())
  const searchRef = useRef<HTMLInputElement>(null)
  const visibleParks = useMemo(() => filterNationalParks(allParks, query), [query])
  const voivodeshipGroups = useMemo(() => {
    const groups = new Map<string, NationalPark[]>()
    for (const park of visibleParks) {
      for (const voivodeship of park.voivodeships) {
        const group = groups.get(voivodeship) ?? []
        if (!group.some((item) => item.id === park.id)) group.push(park)
        groups.set(voivodeship, group)
      }
      if (park.voivodeships.length === 0) {
        const group = groups.get('Pozostałe') ?? []
        group.push(park)
        groups.set('Pozostałe', group)
      }
    }
    return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b, 'pl'))
  }, [visibleParks])

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if (event.ctrlKey && event.key.toLocaleLowerCase() === 'k') {
        event.preventDefault()
        event.stopPropagation()
        searchRef.current?.focus()
      }
    }
    window.addEventListener('keydown', handleShortcut, true)
    return () => window.removeEventListener('keydown', handleShortcut, true)
  }, [])

  const toggleGroup = (groupId: string) => {
    setCollapsedGroups((previous) => {
      const next = new Set(previous)
      if (next.has(groupId)) next.delete(groupId)
      else next.add(groupId)
      return next
    })
  }

  const groupCollapsed = (groupId: string) => query.trim() === '' && collapsedGroups.has(groupId)

  return (
    <>
      <div className="panel-intro">
        <button className="atlas-home-link eyebrow" type="button" onClick={() => window.dispatchEvent(new Event('szlak:poland-overview'))}>{text.atlas}</button>
        <h1>{text.title}</h1>
        <p className="intro-copy">{text.intro}</p>
      </div>

      <label className="search-box">
        <SearchIcon />
        <input
          ref={searchRef}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => { if (event.key === 'Escape') setQuery('') }}
          placeholder={text.search}
          aria-label={text.search}
        />
        <kbd>Ctrl K</kbd>
      </label>

      <div className="list-heading">
        <span>{text.protected}</span>
      </div>

      <div className="park-groups">
        {voivodeshipGroups.map(([voivodeship, parks]) => (
          <section className="park-group" key={voivodeship}>
            <button type="button" className="region-heading" aria-expanded={!groupCollapsed(voivodeship)} onClick={() => toggleGroup(voivodeship)}>
              <span><span className={`region-caret${groupCollapsed(voivodeship) ? ' is-collapsed' : ''}`}>⌄</span> {voivodeship.toLocaleUpperCase('pl-PL')}</span>
              <span>{parks.length.toString().padStart(2, '0')} PARKI · NARODOWE: {parks.filter((park) => park.category === 'national').length.toString().padStart(2, '0')}</span>
            </button>
            {!groupCollapsed(voivodeship) && parks.map((park) => (
              <ParkRow
                key={`${voivodeship}-${park.id}`}
                park={park}
                selected={park.id === selectedPark?.id}
                onSelect={() => onSelect(park)}
                onHover={onHoverPark}
              />
            ))}
          </section>
        ))}
        {visibleParks.length === 0 && <p className="empty-state">Nie znaleziono parku dla „{query}”.</p>}
      </div>

      <p className="panel-footnote">{text.hint}</p>
    </>
  )
}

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

function ParkDetails({
  park,
  selectedTrailId,
  onBack,
  onSelectTrail,
  onShowStation,
}: {
  park: NationalPark
  selectedTrailId?: string
  onBack: () => void
  onSelectTrail: (trail: ParkTrail | null) => void
  onShowStation: () => void
}) {
  const text = useLabels()
  const language = useContext(LanguageContext)
  const area = useParkData(getParkArea, park.boundaryId)
  const trails = useParkData(getParkTrails, park.boundaryId)
  const station = useParkData(getNearestStation, park.boundaryId)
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
      <div className="section-rule" />
      <p className="detail-lead">{park.description}</p>

      <div className="metric-grid">
        <div><span>{text.area}</span><strong>{metric(area.data, area.failed)} <small>km²</small></strong></div>
        <div><span>{text.trailCount}</span><strong>{metric(trails.data?.length, trails.failed)}</strong></div>
        <div><span>{text.trailLength}</span><strong>{metric(trailsKm, trails.failed)} <small>km</small></strong></div>
      </div>
      <p className="data-note">{text.calculated}</p>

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
          <button type="button" className="rail-search" onClick={() => window.dispatchEvent(new Event('szlak:open-rail-search'))}>{text.searchRail}</button>
        </div>
      </div>

      <div className="section-heading"><h2>{text.trailsInPark}</h2></div>
      {trails.data?.map((trail) => (
        <TrailRow
          key={trail.id}
          trail={trail}
          selected={trail.id === selectedTrailId}
          onSelect={() => onSelectTrail(trail.id === selectedTrailId ? null : trail)}
        />
      ))}
      {!trails.data?.length && (
        <div className="data-placeholder">{trails.failed ? text.loadError : trails.data ? text.noTrails : text.loading}</div>
      )}
    </>
  )
}

function RailSearchDialog({ onClose }: { onClose: () => void }) {
  const text = useLabels()
  const [travelDate, setTravelDate] = useState(() => new Date().toISOString().slice(0, 10))
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    window.open('https://koleo.pl/', '_blank', 'noopener,noreferrer')
  }
  return (
    <div className="dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="rail-dialog" role="dialog" aria-modal="true" aria-labelledby="rail-dialog-title">
        <button className="dialog-close" type="button" aria-label={text.cancel} onClick={onClose}>×</button>
        <p className="eyebrow">{text.rail}</p>
        <h2 id="rail-dialog-title">{text.searchRail}</h2>
        <form onSubmit={submit}>
          <label>{text.from}<input name="from" autoComplete="off" required placeholder="np. Warszawa Centralna" /></label>
          <label>{text.to}<input name="to" autoComplete="off" required placeholder="np. Zakopane" /></label>
          <label>{text.date}<input name="date" type="date" required value={travelDate} min={new Date().toISOString().slice(0, 10)} onChange={(event) => setTravelDate(event.target.value)} /></label>
          <p className="rail-dialog-note">{text.railNote}</p>
          <button type="submit" className="rail-dialog-submit">{text.find} <span>↗</span></button>
        </form>
      </section>
    </div>
  )
}

function LanguagePicker({ value, onChange }: { value: Language; onChange: (language: Language) => void }) {
  const [open, setOpen] = useState(false)
  const pickerRef = useRef<HTMLDivElement>(null)
  const text = useLabels()

  useEffect(() => {
    if (!open) return
    const closeOutside = (event: PointerEvent) => {
      if (!pickerRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', closeOutside, true)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOutside, true)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [open])

  return <div className="language-picker" ref={pickerRef}>
    <button className="edition-chip" type="button" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(!open)}>{languageNames[value]} <span aria-hidden="true">⌄</span></button>
    {open && <div className="language-menu" role="listbox" aria-label={text.language}>
      {(['pl', 'be', 'en'] as const).map((language) => <button key={language} type="button" role="option" aria-selected={value === language} onClick={() => { onChange(language); setOpen(false) }}>{language === 'pl' ? 'Polski' : language === 'be' ? 'Беларуская' : 'English'}{value === language && <span>✓</span>}</button>)}
    </div>}
  </div>
}

function App() {
  const [language, setLanguage] = useState<Language>(() => {
    const stored = localStorage.getItem('szlak-language')
    return stored === 'be' || stored === 'en' ? stored : 'pl'
  })
  const [railSearchOpen, setRailSearchOpen] = useState(false)
  const [overviewVersion, setOverviewVersion] = useState(0)
  const [selection, setSelection] = useState<ParkSelection | null>(null)
  const [selectedTrail, setSelectedTrail] = useState<ParkTrail | null>(null)
  const [trailsVisible, setTrailsVisible] = useState(false)
  const [stationFocusVersion, setStationFocusVersion] = useState(0)
  const [hoveredPark, setHoveredPark] = useState<NationalPark | null>(null)
  const selectionVersion = useRef(0)
  const selectedPark = selection?.park ?? null

  useEffect(() => {
    document.documentElement.lang = language
    localStorage.setItem('szlak-language', language)
  }, [language])

  useEffect(() => {
    const handleOverview = () => {
      setSelection(null)
      setSelectedTrail(null)
      setHoveredPark(null)
      setOverviewVersion((version) => version + 1)
    }
    const handleRailSearch = () => setRailSearchOpen(true)
    window.addEventListener('szlak:poland-overview', handleOverview)
    window.addEventListener('szlak:open-rail-search', handleRailSearch)
    return () => {
      window.removeEventListener('szlak:poland-overview', handleOverview)
      window.removeEventListener('szlak:open-rail-search', handleRailSearch)
    }
  }, [])

  const selectPark = (park: NationalPark) => {
    setHoveredPark(null)
    setSelectedTrail(null)
    selectionVersion.current += 1
    setSelection({ park, source: 'directory', version: selectionVersion.current })
  }

  const selectParkByBoundary = (boundaryId: string, category: 'national' | 'landscape', mapPoint: [number, number]) => {
    const park = allParks.find((item) => item.boundaryId === boundaryId && item.category === category)
    if (!park) return
    setSelectedTrail(null)
    selectionVersion.current += 1
    setSelection({ park, source: 'map', mapPoint, version: selectionVersion.current })
  }

  const clearSelection = useCallback(() => {
    setHoveredPark(null)
    setSelection(null)
    setSelectedTrail(null)
  }, [])

  return (
    <LanguageContext.Provider value={language}>
    <main className="app-shell">
      <aside className="sidebar">
        <header className="sidebar-header"><Brand /><LanguagePicker value={language} onChange={setLanguage} /></header>
        <div className="sidebar-content" key={selectedPark?.id ?? 'parks'}>
          {selectedPark ? (
            <ParkDetails
              park={selectedPark}
              selectedTrailId={selectedTrail?.id}
              onBack={clearSelection}
              onSelectTrail={setSelectedTrail}
              onShowStation={() => setStationFocusVersion((version) => version + 1)}
            />
          ) : <ParkDirectory selectedPark={selectedPark} onSelect={selectPark} onHoverPark={setHoveredPark} />}
        </div>
      </aside>

      <section className="map-stage" aria-label="Interaktywna mapa Polski">
        <MapCanvas
          overviewVersion={overviewVersion}
          selectedBoundaryId={selectedPark?.boundaryId}
          selectedCategory={selectedPark?.category}
          selectionSource={selection?.source}
          selectedMapPoint={selection?.mapPoint}
          selectionVersion={selection?.version ?? 0}
          hoveredBoundaryId={hoveredPark?.boundaryId}
          hoveredCategory={hoveredPark?.category}
          selectedTrail={selectedTrail}
          stationFocusVersion={stationFocusVersion}
          trailsVisible={trailsVisible}
          onTrailsVisibleChange={setTrailsVisible}
          onSelectPark={selectParkByBoundary}
          onClearSelection={clearSelection}
        />
        <button className="map-context-card" type="button" onClick={() => window.dispatchEvent(new Event('szlak:poland-overview'))}>
          <span>{labels[language].atlas}</span>
          <strong>{selectedPark?.name ?? '23 narodowe · 126 krajobrazowych'}</strong>
        </button>
        <div className="map-legend">
          <span className="legend-kicker">LEGENDA</span>
          <span><i className="legend-dot" /> {labels[language].legendNational}</span>
          <span><i className="legend-landscape" /> {labels[language].legendLandscape}</span>
          <span><i className="legend-hiking-route" /> {labels[language].legendTrails}</span>
          <span><i className="legend-railway-line" /> Linie kolejowe</span>
          <span><i className="legend-railway-station" /> Stacje i przystanki</span>
        </div>
        <div className="map-source-note">Parki · przekazany GeoJSON · szlaki i kolej: OpenStreetMap (ODbL)</div>
      </section>
      {railSearchOpen && <RailSearchDialog onClose={() => setRailSearchOpen(false)} />}
    </main>
    </LanguageContext.Provider>
  )
}

export default App
