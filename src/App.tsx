import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type { HikingRoute, NationalPark } from './domain/entities/NationalPark'
import { getNationalParks, getRoutesForPark } from './app/dependencies'
import { filterNationalParks } from './application/use-cases/filterNationalParks'
import { landscapeParks } from './infrastructure/data/landscapeParks'
import { MapCanvas } from './presentation/features/map/MapCanvas'
import './App.css'

const nationalParks = getNationalParks.execute()
const allParks = [...nationalParks, ...landscapeParks]
type Language = 'pl' | 'be' | 'en'
const languageNames: Record<Language, string> = { pl: 'POLSKA', be: 'БЕЛАРУСЬ', en: 'ENGLISH' }
const LanguageContext = createContext<Language>('pl')
const labels = {
  pl: { caption: 'PARKI · SZLAKI · KOLEJ', atlas: 'ATLAS PRZYRODY / POLSKA', title: 'Znajdź swój dziki szlak.', intro: '23 parki narodowe i 126 parków krajobrazowych.', search: 'Park lub województwo', protected: 'PARKI CHRONIONE', hint: 'Granice parków włączysz w panelu warstw mapy.', all: 'WSZYSTKIE PARKI', trails: 'Szlaki', rail: 'DOJAZD KOLEJĄ', plan: 'Planuj podróż do parku', searchRail: 'Szukaj połączenia', from: 'Stacja początkowa', to: 'Stacja końcowa', date: 'Data podróży', find: 'Przejdź do KOLEO', railNote: 'KOLEO pokazuje rozkłady i ceny biletów. Wpisz trasę ponownie w ich serwisie; nasz portal nie ma jeszcze autoryzowanego dostępu do wyników.', cancel: 'Anuluj', language: 'Język', legendNational: 'Parki narodowe', legendLandscape: 'Parki krajobrazowe', legendTrails: 'Szlaki piesze · po przybliżeniu' },
  be: { caption: 'ПАРКІ · СЬЦЕЖКІ · ЧЫГУНКА', atlas: 'АТЛАС ПРЫРОДЫ / ПОЛЬШЧА', title: 'Знайдзі свой дзікі маршрут.', intro: '23 нацыянальныя паркі і 126 ляндшафтных паркаў.', search: 'Парк або ваяводзтва', protected: 'АХОЎНЫЯ ПАРКІ', hint: 'Межы паркаў можна ўключыць у сьпісе слаёў мапы.', all: 'УСЕ ПАРКІ', trails: 'Сьцежкі', rail: 'ДАЕЗД ЦЯГНІКОМ', plan: 'Сплянуй паездку ў парк', searchRail: 'Знайсьці цягнік', from: 'Станцыя адпраўленьня', to: 'Станцыя прыбыцьця', date: 'Дата паездкі', find: 'Адкрыць KOLEO', railNote: 'Расклад і кошты квіткоў паказвае KOLEO. Увядзі маршрут у іх сэрвісе яшчэ раз: у парталу пакуль няма аўтарызаванага доступу да вынікаў.', cancel: 'Скасаваць', language: 'Мова', legendNational: 'Нацыянальныя паркі', legendLandscape: 'Ляндшафтныя паркі', legendTrails: 'Пешыя сьцежкі · пры набліжэньні' },
  en: { caption: 'PARKS · TRAILS · RAIL', atlas: 'NATURE ATLAS / POLAND', title: 'Find your wild trail.', intro: '23 national parks and 126 landscape parks.', search: 'Park or voivodeship', protected: 'PROTECTED PARKS', hint: 'Toggle park boundaries in the map layers panel.', all: 'ALL PARKS', trails: 'Trails', rail: 'RAIL ACCESS', plan: 'Plan a trip to the park', searchRail: 'Find a train', from: 'Departure station', to: 'Arrival station', date: 'Travel date', find: 'Continue to KOLEO', railNote: 'KOLEO provides schedules and ticket prices. Re-enter your journey on their site; this portal does not yet have authorized access to live results.', cancel: 'Cancel', language: 'Language', legendNational: 'National parks', legendLandscape: 'Landscape parks', legendTrails: 'Hiking trails · zoom in' },
} as const
function useLabels() { return labels[useContext(LanguageContext)] }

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
  const text = useLabels()
  return (
    <>
      <button className="text-back" type="button" onClick={onBack}>← {text.all}</button>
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
        <h2>{text.plan}</h2>
        <p>{text.railNote}</p>
        <button type="button" className="rail-search" onClick={() => window.dispatchEvent(new Event('szlak:open-rail-search'))}>
          <span>{text.searchRail}</span><span>→</span>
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
  const text = useLabels()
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
        <button type="button" className="rail-search" onClick={() => window.dispatchEvent(new Event('szlak:open-rail-search'))}>
          <span>{text.searchRail}</span><span>→</span>
        </button>
      </div>
      <p className="data-note">Dystans, czas i przewyższenie wymagają źródła.</p>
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
  const [view, setView] = useState<View>('parks')
  const [selection, setSelection] = useState<ParkSelection | null>(null)
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null)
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
      setSelectedRouteId(null)
      setHoveredPark(null)
      setView('parks')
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
    setSelectedRouteId(null)
    selectionVersion.current += 1
    setSelection({ park, source: 'directory', version: selectionVersion.current })
    setView('park')
  }

  const selectParkByBoundary = (boundaryId: string, category: 'national' | 'landscape', mapPoint: [number, number]) => {
    const park = allParks.find((item) => item.boundaryId === boundaryId && item.category === category)
    if (!park) return
    setSelectedRouteId(null)
    selectionVersion.current += 1
    setSelection({ park, source: 'map', mapPoint, version: selectionVersion.current })
    setView('park')
  }

  const clearSelection = useCallback(() => {
    setHoveredPark(null)
    setSelection(null)
    setSelectedRouteId(null)
    setView('parks')
  }, [])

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
    <LanguageContext.Provider value={language}>
    <main className="app-shell">
      <aside className="sidebar">
        <header className="sidebar-header"><Brand /><LanguagePicker value={language} onChange={setLanguage} /></header>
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
          overviewVersion={overviewVersion}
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
          onClearSelection={clearSelection}
        />
        <button className="map-context-card" type="button" onClick={() => window.dispatchEvent(new Event('szlak:poland-overview'))}>
          <span>{labels[language].atlas}</span>
          <strong>{view === 'route' && selectedPark && selectedRouteId
            ? getRoutesForPark.execute(selectedPark.id).find((route) => route.id === selectedRouteId)?.name ?? selectedPark.name
            : selectedPark?.name ?? '23 narodowe · 126 krajobrazowych'}</strong>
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
