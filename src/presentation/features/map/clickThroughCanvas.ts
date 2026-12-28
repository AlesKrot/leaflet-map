import L from 'leaflet'

// Leaflet has no public hit test for canvas layers, so these internals are typed here.
type CanvasPath = L.Path & { _pxBounds?: L.Bounds; _containsPoint: (point: L.Point) => boolean }
type CanvasInternals = L.Canvas & { _container?: HTMLCanvasElement; _layers?: Record<string, CanvasPath> }

/**
 * A canvas pane covers the whole map and swallows clicks meant for the layers below it.
 * This lets a canvas receive the pointer only while it is over one of its own features.
 */
export function letPointerThroughCanvases(map: L.Map, renderers: L.Canvas[]): () => void {
  const container = map.getContainer()
  const update = (event: PointerEvent) => {
    if (event.type === 'pointermove' && event.buttons !== 0) return
    const point = map.mouseEventToLayerPoint(event)
    for (const renderer of renderers as CanvasInternals[]) {
      const canvas = renderer._container
      if (!canvas) continue
      const hit = Object.values(renderer._layers ?? {}).some((layer) => layer._pxBounds && layer._containsPoint(point))
      canvas.style.pointerEvents = hit ? 'auto' : 'none'
    }
  }
  container.addEventListener('pointermove', update, true)
  container.addEventListener('pointerdown', update, true)
  return () => {
    container.removeEventListener('pointermove', update, true)
    container.removeEventListener('pointerdown', update, true)
  }
}
