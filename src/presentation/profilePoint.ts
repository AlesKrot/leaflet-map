import type { Position } from 'geojson'

const eventName = 'szlak:profile-point'

/** Shows the place under the cursor of the elevation profile on the map; null hides it. */
export function showProfilePoint(position: Position | null) {
  window.dispatchEvent(new CustomEvent(eventName, { detail: position }))
}

export function onProfilePoint(listener: (position: Position | null) => void) {
  const handle = (event: Event) => listener((event as CustomEvent<Position | null>).detail)
  window.addEventListener(eventName, handle)
  return () => window.removeEventListener(eventName, handle)
}
