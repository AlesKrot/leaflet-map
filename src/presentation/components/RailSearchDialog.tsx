import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import type { RailwayStation } from '../../domain/entities/ParkOverview'
import type { TrainConnection } from '../../domain/entities/TrainConnection'
import { getTrainStations, searchTrains } from '../../app/dependencies'
import { koleoLink } from '../../shared/utils/koleoLink'
import { formatPolishTime, fromPolishTime, polishNow } from '../../shared/utils/polishTime'
import { useLabels } from '../i18n'

const maxSuggestions = 12
const normalize = (value: string) =>
  value.trim().toLocaleLowerCase('pl-PL').replaceAll('ł', 'l').normalize('NFD').replace(/[\u0300-\u036f]/g, '')

function duration({ departure, arrival }: TrainConnection): string {
  const minutes = Math.round((arrival.getTime() - departure.getTime()) / 60_000)
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')} min`
}

function StationInput({ id, label, example, value, stations, autoFocus, onChange }: {
  id: string
  label: string
  example: string
  value: string
  stations: RailwayStation[]
  autoFocus?: boolean
  onChange: (value: string) => void
}) {
  const suggestions = useMemo(() => {
    const query = normalize(value)
    if (query.length < 2) return []
    const names = [...new Set(stations.map(({ name }) => name))].filter((name) => normalize(name).includes(query))
    return names
      .sort((a, b) => Number(normalize(b).startsWith(query)) - Number(normalize(a).startsWith(query)) || a.localeCompare(b, 'pl'))
      .slice(0, maxSuggestions)
  }, [stations, value])
  return (
    <label>
      {label}
      <input list={id} autoComplete="off" required autoFocus={autoFocus} placeholder={example} value={value} onChange={(event) => onChange(event.target.value)} />
      <datalist id={id}>{suggestions.map((name) => <option key={name} value={name} />)}</datalist>
    </label>
  )
}

type SearchState =
  | { status: 'idle' | 'searching' | 'failed' }
  | { status: 'unknown'; name: string }
  | { status: 'done'; connections: TrainConnection[] }

export function RailSearchDialog({ destination, onClose }: { destination: string; onClose: () => void }) {
  const text = useLabels()
  const [now] = useState(polishNow)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState(destination)
  const [date, setDate] = useState(now.date)
  const [time, setTime] = useState(now.time)
  const [stations, setStations] = useState<RailwayStation[]>([])
  const [search, setSearch] = useState<SearchState>({ status: 'idle' })
  const link = koleoLink(from, to, date, time)

  useEffect(() => {
    getTrainStations().then(setStations).catch((error: unknown) => {
      console.error('Nie udało się wczytać stacji.', error)
      setSearch({ status: 'failed' })
    })
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [onClose])

  /** Any edit makes the shown results outdated. */
  const edit = (update: (value: string) => void) => (value: string) => {
    update(value)
    setSearch({ status: 'idle' })
  }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const find = (name: string) => stations.find((station) => normalize(station.name) === normalize(name))
    const start = find(from)
    const end = find(to)
    if (!start || !end) {
      setSearch({ status: 'unknown', name: start ? to : from })
      return
    }
    setSearch({ status: 'searching' })
    searchTrains(start, end, fromPolishTime(date, time))
      .then((connections) => setSearch({ status: 'done', connections }))
      .catch((error: unknown) => {
        console.error('Nie udało się wyszukać połączeń.', error)
        setSearch({ status: 'failed' })
      })
  }

  return (
    <div className="dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="rail-dialog" role="dialog" aria-modal="true" aria-labelledby="rail-dialog-title">
        <button className="dialog-close" type="button" aria-label={text.close} onClick={onClose}>×</button>
        <p className="eyebrow">{text.rail}</p>
        <h2 id="rail-dialog-title">{text.searchRail}</h2>
        <form onSubmit={submit}>
          <fieldset disabled={search.status === 'searching'}>
            <StationInput id="stations-from" label={text.from} example={`${text.example} Warszawa Centralna`} value={from} stations={stations} autoFocus onChange={edit(setFrom)} />
            <StationInput id="stations-to" label={text.to} example={`${text.example} Zakopane`} value={to} stations={stations} onChange={edit(setTo)} />
            <div className="rail-dialog-when">
              <label>{text.date}<input type="date" required value={date} min={now.date} onChange={(event) => edit(setDate)(event.target.value)} /></label>
              <label>{text.time}<input type="time" required value={time} onChange={(event) => edit(setTime)(event.target.value)} /></label>
            </div>
            <button type="submit" className="rail-dialog-submit">{search.status === 'searching' ? text.searching : text.searchTrains} <span>→</span></button>
          </fieldset>
        </form>

        <div aria-live="polite">
          {search.status === 'unknown' && <p className="rail-dialog-message">{text.unknownStation} {search.name}</p>}
          {search.status === 'failed' && <p className="rail-dialog-message">{text.trainsError}</p>}
          {search.status === 'done' && search.connections.length === 0 && <p className="rail-dialog-message">{text.noTrains}</p>}
          {search.status === 'done' && search.connections.length > 0 && (
            <ol className="train-list">
              {search.connections.map((connection) => (
                <li key={`${connection.departure.getTime()}-${connection.legs.map(({ name }) => name).join()}`}>
                  <div className="train-times">
                    <strong>{formatPolishTime(connection.departure)} – {formatPolishTime(connection.arrival)}</strong>
                    <span>{duration(connection)}</span>
                  </div>
                  <span className="train-changes">{connection.legs.length === 1 ? text.direct : `${text.changes}: ${connection.legs.length - 1}`}</span>
                  {connection.legs.map((leg) => (
                    <p key={`${leg.name}-${leg.departure.getTime()}`}>
                      <b>{leg.name}</b> {leg.operator}<br />
                      {formatPolishTime(leg.departure)} {leg.from} → {formatPolishTime(leg.arrival)} {leg.to}
                    </p>
                  ))}
                </li>
              ))}
            </ol>
          )}
        </div>

        {(search.status === 'done' || search.status === 'failed') && (
          <a className="rail-dialog-koleo" href={link} target="_blank" rel="noreferrer">{text.buy} <span>↗</span></a>
        )}
        <p className="rail-dialog-note">
          {text.trainNote}<br />
          {text.trainSource} (<a href="https://transitous.org/sources/" target="_blank" rel="noreferrer">{text.sources}</a>)
          {' · '}<a href="https://github.com/AlesKrot/leaflet-map" target="_blank" rel="noreferrer">{text.project}</a>
        </p>
      </section>
    </div>
  )
}
