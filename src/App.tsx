import { useEffect, useMemo, useRef, useState } from 'react'
import type { HikingRoute, NationalPark } from './domain/entities/NationalPark'
import { getNationalParks, getRoutesForPark } from './app/dependencies'
import { filterNationalParks } from './application/use-cases/filterNationalParks'
import { landscapeParks } from './infrastructure/data/landscapeParks'
import { MapCanvas } from './presentation/features/map/MapCanvas'
import './App.css'

const nationalParks = getNationalParks.execute()
const allParks = [...nationalParks, ...landscapeParks]

type View = 'parks' | 'park' | 'route'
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
  return (
    <div className="brand-lockup">
      <div className="brand-mark" aria-hidden="true">S</div>
      <div>
        <div className="brand-name">szlak</div>
        <div className="brand-caption">PARKI · SZLAKI · KOLEJ</div>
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
        <p className="eyebrow">ATLAS PRZYRODY / POLSKA</p>
        <h1>Znajdź swój<br />dziki szlak<span>.</span></h1>
        <p className="intro-copy">23 parki narodowe i 126 parków krajobrazowych.</p>
      </div>

      <label className="search-box">
        <SearchIcon />
        <input
          ref={searchRef}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => { if (event.key === 'Escape') setQuery('') }}
          placeholder="Park lub województwo"
          aria-label="Szukaj parku lub województwa"
        />
        <kbd>Ctrl K</kbd>
      </label>

      <div className="list-heading">
        <span>PARKI CHRONIONE</span>
        <span className="count-pill">{visibleParks.length.toString().padStart(2, '0')}</span>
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

      <p className="panel-footnote">Granice parków narodowych i krajobrazowych włączysz osobno w panelu warstw mapy.</p>
    </>
  )
}

function ParkDetails({
  park,
  routes,
  onBack,
  onSelectRoute,
}: {
  park: NationalPark
  routes: HikingRoute[]
  onBack: () => void
  onSelectRoute: (routeId: string) => void
}) {
  return (
    <>
      <button className="text-back" type="button" onClick={onBack}>← WSZYSTKIE PARKI</button>
      <div className="detail-title-block">
        <p className="eyebrow">{park.category === 'national' ? 'PARK NARODOWY' : 'PARK KRAJOBRAZOWY'}{park.voivodeships[0] ? ` / ${park.voivodeships[0].toLocaleUpperCase('pl-PL')}` : ''}</p>
        <h1>{park.name}</h1>
        <p className="location-label">POLSKA · {park.voivodeships.join(' / ')}</p>
      </div>
      <div className="section-rule" />
      <p className="detail-lead">{park.description}</p>
      <p className="detail-description">Granica parku pochodzi z przekazanych danych GeoJSON. Warstwę granic możesz włączyć lub wyłączyć w panelu mapy.</p>

      <div className="section-heading">
        <h2>Szlaki</h2>
        <span>{routes.length.toString().padStart(2, '0')} / DANE WSTĘPNE</span>
      </div>
      {routes.length > 0 ? routes.map((route, index) => (
        <button
          className={`route-row${index === 0 ? ' route-row-featured' : ''}`}
          type="button"
          key={route.id}
          onClick={() => onSelectRoute(route.id)}
        >
          <span className="route-number">0{index + 1}</span>
          <span className="route-row-copy">
            <span>{route.name}</span>
            <small>{index === 0 ? 'WYBRANY SZLAK Z REFERENCJI' : 'SZLAK'}</small>
          </span>
          <span className="park-arrow" aria-hidden="true">↗</span>
        </button>
      )) : (
        <div className="data-placeholder">Zweryfikowane trasy dla tego parku dodamy w kolejnym etapie.</div>
      )}

      <div className="rail-card">
        <p className="eyebrow">DOJAZD KOLEJĄ</p>
        <h2>Planuj podróż do parku</h2>
        <p>Wyszukiwanie połączeń dodamy po wyborze źródła rozkładów.</p>
        <button type="button" className="rail-search" disabled>
          <span>Skąd jedziesz?</span><span>→</span>
        </button>
      </div>
    </>
  )
}

function RouteDetails({
  park,
  routeId,
  onBack,
}: {
  park: NationalPark
  routeId: string
  onBack: () => void
}) {
  const route = getRoutesForPark.execute(park.id).find((item) => item.id === routeId)

  return (
    <>
      <button className="text-back" type="button" onClick={onBack}>← {park.name.toLocaleUpperCase('pl-PL')}</button>
      <div className="detail-title-block route-title-block">
        <p className="eyebrow">SZLAK / TATRY</p>
        <h1>{route?.name ?? 'Szlak'}</h1>
        <p className="location-label">TATRY · ZAKOPANE</p>
      </div>
      <div className="section-rule" />
      <p className="detail-description">Szczegóły trasy uzupełnimy po podłączeniu i sprawdzeniu danych źródłowych.</p>

      <div className="section-heading metric-heading"><h2>Parametry</h2></div>
      <div className="metric-grid">
        <div><span>DYSTANS</span><strong>— <small>km</small></strong></div>
        <div><span>CZAS</span><strong>— <small>h</small></strong></div>
        <div><span>PODEJŚCIE</span><strong>— <small>m</small></strong></div>
      </div>

      <div className="section-heading profile-heading"><h2>Profil wysokości</h2></div>
      {route?.geometry ? (
        <div id="route-elevation-profile" className="route-elevation-profile" aria-label="Profil wysokości trasy" />
      ) : (
        <div className="profile-placeholder">
          <div className="profile-grid-lines"><i /><i /><i /></div>
          <span>Profil pokaże się po dodaniu zweryfikowanej geometrii trasy z danymi wysokości.</span>
        </div>
      )}

      <div className="rail-card route-rail-card">
        <p className="eyebrow">DOJAZD KOLEJĄ</p>
        <h2>Zakopane</h2>
        <p>Wyszukaj połączenie kolejowe do regionu.</p>
        <button type="button" className="rail-search" disabled>
          <span>Wybierz stację początkową</span><span>→</span>
        </button>
      </div>
      <p className="data-note">Dystans, czas i przewyższenie wymagają źródła.</p>
    </>
  )
}

function App() {
  const [view, setView] = useState<View>('parks')
  const [selection, setSelection] = useState<ParkSelection | null>(null)
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null)
  const [hoveredPark, setHoveredPark] = useState<NationalPark | null>(null)
  const selectionVersion = useRef(0)
  const selectedPark = selection?.park ?? null

  const selectPark = (park: NationalPark) => {
    setHoveredPark(null)
    selectionVersion.current += 1
    setSelection({ park, source: 'directory', version: selectionVersion.current })
    setView('park')
  }

  const selectParkByBoundary = (boundaryId: string, category: 'national' | 'landscape', mapPoint: [number, number]) => {
    const park = allParks.find((item) => item.boundaryId === boundaryId && item.category === category)
    if (!park) return
    selectionVersion.current += 1
    setSelection({ park, source: 'map', mapPoint, version: selectionVersion.current })
    setView('park')
  }

  const selectRoute = (routeId: string) => {
    setSelectedRouteId(routeId)
    setView('route')
  }

  const showDirectory = () => {
    setHoveredPark(null)
    setView('parks')
    setSelection(null)
    setSelectedRouteId(null)
  }

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <header className="sidebar-header"><Brand /><span className="edition-chip">POLSKA</span></header>
        <div className="sidebar-content" key={view}>
          {view === 'parks' && <ParkDirectory selectedPark={selectedPark} onSelect={selectPark} onHoverPark={setHoveredPark} />}
          {view === 'park' && selectedPark && (
            <ParkDetails park={selectedPark} routes={getRoutesForPark.execute(selectedPark.id)} onBack={showDirectory} onSelectRoute={selectRoute} />
          )}
          {view === 'route' && selectedPark && selectedRouteId && (
            <RouteDetails park={selectedPark} routeId={selectedRouteId} onBack={() => setView('park')} />
          )}
        </div>
      </aside>

      <section className="map-stage" aria-label="Interaktywna mapa Polski">
        <MapCanvas
          selectedBoundaryId={selectedPark?.boundaryId}
          selectedCategory={selectedPark?.category}
          selectedName={selectedPark?.name}
          selectedDescription={selectedPark?.description}
          selectionSource={selection?.source}
          selectedMapPoint={selection?.mapPoint}
          selectionVersion={selection?.version ?? 0}
          hoveredBoundaryId={hoveredPark?.boundaryId}
          hoveredCategory={hoveredPark?.category}
          selectedRouteGeometry={selectedRouteId ? getRoutesForPark.execute(selectedPark?.id ?? '').find((route) => route.id === selectedRouteId)?.geometry : undefined}
          onSelectPark={selectParkByBoundary}
        />
        <div className="map-context-card">
          <span>ATLAS PRZYRODY / POLSKA</span>
          <strong>{view === 'route' && selectedPark && selectedRouteId
            ? getRoutesForPark.execute(selectedPark.id).find((route) => route.id === selectedRouteId)?.name ?? selectedPark.name
            : selectedPark?.name ?? '23 narodowe · 126 krajobrazowych'}</strong>
        </div>
        <div className="map-legend">
          <span className="legend-kicker">LEGENDA</span>
          <span><i className="legend-dot" /> Parki narodowe</span>
          <span><i className="legend-landscape" /> Parki krajobrazowe</span>
        </div>
        <div className="map-source-note">Dane GeoJSON · wybierz obszar lub użyj panelu warstw</div>
      </section>
    </main>
  )
}

export default App
