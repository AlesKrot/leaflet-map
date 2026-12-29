import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { NationalPark } from './domain/entities/NationalPark'
import type { ParkShelter, ParkTrail } from './domain/entities/ParkOverview'
import { getNationalParks } from './app/dependencies'
import { filterNationalParks } from './application/use-cases/filterNationalParks'
import { landscapeParks } from './infrastructure/data/landscapeParks'
import { MapCanvas } from './presentation/features/map/MapCanvas'
import { ParkDetails } from './presentation/components/ParkDetails'
import { RailSearchDialog } from './presentation/components/RailSearchDialog'
import { labels, LanguageContext, languageNames, useLabels } from './presentation/i18n'
import type { Language } from './presentation/i18n'
import './App.css'

// three.js is large, so it loads only when the 3D view is opened.
const TerrainDialog = lazy(() => import('./presentation/features/terrain/TerrainDialog'))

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
  const text = useLabels()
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
        <span className="park-region">{park.voivodeships.join(' · ') || text.landscapePark}</span>
      </span>
      {park.category === 'national' && <span className="park-type-badge">{text.national}</span>}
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
        const group = groups.get(text.otherRegions) ?? []
        group.push(park)
        groups.set(text.otherRegions, group)
      }
    }
    return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b, 'pl'))
  }, [text, visibleParks])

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
              <span>{parks.length.toString().padStart(2, '0')} {text.regionCount} · {text.regionNational}: {parks.filter((park) => park.category === 'national').length.toString().padStart(2, '0')}</span>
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
        {visibleParks.length === 0 && <p className="empty-state">{text.noPark} {query}</p>}
      </div>

      <p className="panel-footnote">{text.hint}</p>
    </>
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
  const [railSearch, setRailSearch] = useState<{ to: string } | null>(null)
  const [focusedShelter, setFocusedShelter] = useState<ParkShelter | null>(null)
  const [legendOpen] = useState(() => !window.matchMedia('(max-width: 700px)').matches)
  const [overviewVersion, setOverviewVersion] = useState(0)
  const [selection, setSelection] = useState<ParkSelection | null>(null)
  const [selectedTrail, setSelectedTrail] = useState<ParkTrail | null>(null)
  const [trailsVisible, setTrailsVisible] = useState(false)
  const [terrainOpen, setTerrainOpen] = useState(false)
  const closeTerrain = useCallback(() => setTerrainOpen(false), [])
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
    const handleRailSearch = (event: Event) => setRailSearch({ to: event instanceof CustomEvent ? String(event.detail ?? '') : '' })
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
              onShowTerrain={() => setTerrainOpen(true)}
              onShowShelter={(shelter) => setFocusedShelter({ ...shelter })}
              onShowStation={() => setStationFocusVersion((version) => version + 1)}
            />
          ) : <ParkDirectory selectedPark={selectedPark} onSelect={selectPark} onHoverPark={setHoveredPark} />}
        </div>
      </aside>

      <section className="map-stage" aria-label={labels[language].mapLabel}>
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
          focusedShelter={focusedShelter}
          trailsVisible={trailsVisible}
          onTrailsVisibleChange={setTrailsVisible}
          onSelectPark={selectParkByBoundary}
          onClearSelection={clearSelection}
        />
        <button className={`map-context-card${selection ? ' has-park' : ''}`} type="button" onClick={() => window.dispatchEvent(new Event('szlak:poland-overview'))}>
          <span>{labels[language].atlas}</span>
          <strong>{selectedPark?.name ?? labels[language].overviewCount}</strong>
        </button>
        <details className="map-legend" open={legendOpen}>
          <summary>{labels[language].legend}</summary>
          <div className="legend-items">
            <span><i className="legend-dot" /> {labels[language].legendNational}</span>
            <span><i className="legend-landscape" /> {labels[language].legendLandscape}</span>
            <span><i className="legend-reserve" /> {labels[language].reserves}</span>
            <span><i className="legend-hiking-route" /> {labels[language].legendTrails}</span>
            <span><i className="legend-shelter" /> {labels[language].shelters}</span>
            <span><i className="legend-railway-line" /> {labels[language].railwayLines}</span>
            <span><i className="legend-railway-station" /> {labels[language].railwayStops}</span>
          </div>
        </details>
        <div className="map-source-note">{labels[language].source}</div>
      </section>
      {terrainOpen && selectedPark && (
        <Suspense fallback={<div className="terrain-dialog"><p className="terrain-status" role="status"><span className="spinner" aria-hidden="true" /> {labels[language].loadingTerrain}</p></div>}>
          <TerrainDialog park={selectedPark} selectedTrail={selectedTrail} onSelectTrail={setSelectedTrail} onClose={closeTerrain} />
        </Suspense>
      )}
      {railSearch && <RailSearchDialog destination={railSearch.to} onClose={() => setRailSearch(null)} />}
    </main>
    </LanguageContext.Provider>
  )
}

export default App
