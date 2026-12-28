import { useContext, useEffect, useState } from 'react'
import L from 'leaflet'
import { useMap, useMapEvents } from 'react-leaflet'
import type { NearestStation } from '../../../domain/entities/ParkOverview'
import type { ProtectedAreaLayers } from '../../../infrastructure/data/protectedAreas'
import { getNearestStation } from '../../../app/dependencies'
import { polygonsContain, polygonsOf } from '../../../shared/utils/geo'
import { formatNumber, LanguageContext, useLabels } from '../../i18n'
import { openRailSearch } from '../../railSearch'

const parkUnderCentreMinZoom = 10

/** Marks the railway station nearest to the selected park, or to the park in the middle of a zoomed-in map. */
export function NearestStationLayer({ areas, selectedBoundaryId, focusVersion }: {
  areas: ProtectedAreaLayers | null
  selectedBoundaryId?: string
  focusVersion: number
}) {
  const map = useMap()
  const text = useLabels()
  const language = useContext(LanguageContext)
  const [centreBoundaryId, setCentreBoundaryId] = useState<string>()
  const [nearest, setNearest] = useState<{ boundaryId: string; station: NearestStation | null }>()
  const boundaryId = selectedBoundaryId ?? centreBoundaryId
  const station = nearest && nearest.boundaryId === boundaryId ? nearest.station : null

  useMapEvents({
    moveend: () => {
      if (!areas || map.getZoom() < parkUnderCentreMinZoom) {
        setCentreBoundaryId(undefined)
        return
      }
      const { lat, lng } = map.getCenter()
      const park = [...areas.national.features, ...areas.landscape.features]
        .find(({ geometry }) => polygonsContain(polygonsOf(geometry), [lng, lat]))
      setCentreBoundaryId(park?.properties.kodinspire)
    },
  })

  useEffect(() => {
    if (!boundaryId) return
    let active = true
    getNearestStation(boundaryId)
      .then((result) => { if (active) setNearest({ boundaryId, station: result }) })
      .catch((error: unknown) => console.error('Nie udało się znaleźć najbliższej stacji.', error))
    return () => { active = false }
  }, [boundaryId])

  useEffect(() => {
    if (!station) return
    const pane = map.getPane('nearest-station-pane') ?? map.createPane('nearest-station-pane')
    pane.style.zIndex = '455'
    const label = document.createElement('div')
    const kicker = document.createElement('span')
    kicker.textContent = text.nearestStation
    const name = document.createElement('strong')
    name.textContent = station.name
    const distance = document.createElement('span')
    distance.textContent = station.distanceKm < 0.05 ? text.insidePark : `${formatNumber(station.distanceKm, language)} km ${text.toPark}`
    const travel = document.createElement('button')
    travel.type = 'button'
    travel.textContent = `${text.travel} →`
    travel.addEventListener('click', () => openRailSearch(station.name))
    label.append(kicker, name, distance, travel)
    L.DomEvent.disableClickPropagation(label)
    const marker = L.marker([station.position[1], station.position[0]], {
      pane: 'nearest-station-pane',
      keyboard: false,
      interactive: false,
      icon: L.divIcon({
        className: 'nearest-station-icon',
        iconSize: [30, 30],
        html: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="3" width="12" height="14" rx="3"/><path d="M6 11h12M9.5 14h.01M14.5 14h.01M8.5 17 6.5 21M15.5 17l2 4"/></svg>',
      }),
    }).bindTooltip(label, { permanent: true, interactive: true, direction: 'top', offset: [0, -16], className: 'nearest-station-tooltip' }).addTo(map)
    return () => { marker.remove() }
  }, [language, map, station, text])

  useEffect(() => {
    if (focusVersion === 0 || !station) return
    map.closePopup()
    map.flyTo([station.position[1], station.position[0]], 13, { duration: 1 })
    // Only a new request should move the map, not a newly found station.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [focusVersion])

  return null
}
