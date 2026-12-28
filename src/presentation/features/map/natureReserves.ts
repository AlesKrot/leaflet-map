import L from 'leaflet'
import type { Feature } from 'geojson'
import { loadNatureReserves } from '../../../infrastructure/data/protectedAreas'
import type { ProtectedAreaProperties } from '../../../infrastructure/data/protectedAreas'
import { labels } from '../../i18n'
import type { Language } from '../../i18n'

/** Nature reserve boundaries. The data loads when the layer is first switched on. */
export function createNatureReserveLayer(map: L.Map, language: () => Language, onLoadingChange: (loading: boolean) => void): L.GeoJSON {
  const pane = map.getPane('reserve-pane') ?? map.createPane('reserve-pane')
  pane.style.zIndex = '415'
  const style: L.PathOptions = { color: '#7b3f8f', weight: 1.6, opacity: 0.95, fillColor: '#a566b8', fillOpacity: 0.32 }
  const layer = L.geoJSON(undefined, {
    pane: 'reserve-pane',
    style,
    attribution: '&copy; <a href="https://www.gov.pl/web/gdos">GDOŚ</a>',
    bubblingMouseEvents: false,
    onEachFeature: (feature: Feature, reserve) => {
      const { nazwa } = feature.properties as ProtectedAreaProperties
      const describe = () => {
        const content = document.createElement('div')
        content.className = 'park-info-popup'
        const name = document.createElement('strong')
        name.textContent = nazwa
        const kind = document.createElement('span')
        kind.textContent = labels[language()].reserve
        content.append(name, kind)
        return content
      }
      const label = document.createElement('span')
      label.textContent = nazwa
      reserve.bindTooltip(label, { sticky: true, direction: 'top' })
      reserve.bindPopup(describe, { className: 'park-info-popup-shell' })
      if (reserve instanceof L.Path) {
        reserve.on('mouseover', () => reserve.setStyle({ weight: 3, fillOpacity: 0.5 }))
        reserve.on('mouseout', () => reserve.setStyle(style))
      }
    },
  })
  let loading = false
  layer.on('add', () => {
    if (loading || layer.getLayers().length > 0) return
    loading = true
    onLoadingChange(true)
    loadNatureReserves()
      .then((reserves) => { layer.addData(reserves) })
      .catch((error: unknown) => {
        console.error('Nie udało się wczytać rezerwatów przyrody.', error)
        layer.remove()
      })
      .finally(() => {
        loading = false
        onLoadingChange(false)
      })
  })
  return layer
}
