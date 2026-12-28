/** Opens the train search with the destination already filled in. */
export function openRailSearch(destination = '') {
  window.dispatchEvent(new CustomEvent('szlak:open-rail-search', { detail: destination }))
}
