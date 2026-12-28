import { useContext, useEffect } from 'react'
import L from 'leaflet'
import { useMap } from 'react-leaflet'
import type { ParkShelter, Shelter } from '../../../domain/entities/ParkOverview'
import { formatNumber, labels, LanguageContext } from '../../i18n'
import type { Language } from '../../i18n'
import { shelterKind } from '../../shelterKind'

function shelterPopup(shelter: Shelter, language: Language): HTMLElement {
  const text = labels[language]
  const content = document.createElement('div')
  content.className = 'park-info-popup'
  const name = document.createElement('strong')
  name.textContent = shelter.name
  const kind = document.createElement('span')
  kind.textContent = shelterKind(shelter, text)
  content.append(name, kind)
  const details = [
    shelter.elevation === undefined ? undefined : `${formatNumber(shelter.elevation, language, 0)} m`,
    shelter.operator,
    shelter.phone,
  ].filter(Boolean)
  if (details.length) {
    const summary = document.createElement('p')
    summary.textContent = details.join(' · ')
    content.append(summary)
  }
  if (shelter.website) {
    const link = document.createElement('a')
    link.href = shelter.website
    link.target = '_blank'
    link.rel = 'noreferrer'
    link.textContent = `${text.website} ↗`
    content.append(link)
  }
  return content
}

const popupOptions: L.PopupOptions = { className: 'park-info-popup-shell', offset: [0, -8] }

export function shelterMarker(shelter: Shelter, language: () => Language): L.Marker {
  return L.marker([shelter.position[1], shelter.position[0]], {
    pane: 'shelter-pane',
    title: shelter.name,
    alt: shelter.name,
    icon: L.divIcon({
      className: `shelter-icon is-${shelter.kind}`,
      iconSize: [24, 24],
      html: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12 12 4l9 8M6 10v10h12V10M10 20v-6h4v6"/></svg>',
    }),
  }).bindPopup(() => shelterPopup(shelter, language()), popupOptions)
}

/** Flies to a shelter chosen in the park panel and opens its popup. */
export function ShelterFocus({ shelter }: { shelter: ParkShelter | null }) {
  const map = useMap()
  const language = useContext(LanguageContext)

  useEffect(() => {
    if (!shelter) return
    const position = L.latLng(shelter.position[1], shelter.position[0])
    map.flyTo(position, Math.max(map.getZoom(), 14), { duration: 1 })
    const popup = L.popup({ ...popupOptions, autoPan: false }).setLatLng(position).setContent(shelterPopup(shelter, language)).openOn(map)
    return () => { map.closePopup(popup) }
  }, [language, map, shelter])

  return null
}
