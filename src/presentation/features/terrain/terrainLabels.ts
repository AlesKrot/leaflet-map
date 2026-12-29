import type { Position } from 'geojson'
import { Vector3 } from 'three'
import type { Camera, Object3D } from 'three'
import { isHidden, toMeshPoint } from '../../../application/use-cases/terrainMesh'
import type { TerrainGrid, TerrainPlace } from '../../../domain/entities/Terrain'

type MeshPoint = [number, number, number]

interface Label {
  place: TerrainPlace
  point: MeshPoint
  element: HTMLElement
  width: number
  height: number
  boosted: boolean
}

export interface TerrainLabels {
  update: (camera: Camera, model: Object3D, width: number, height: number) => void
  setKinds: (kinds: ReadonlySet<TerrainPlace['kind']>) => void
  /** Places next to these lines are labelled first. */
  setPreferred: (lines: Position[][]) => void
  setMarker: (position: Position | null) => void
  dispose: () => void
}

/** These names lie flat on the ground, without a card on a stem. */
const groundKinds = new Set<TerrainPlace['kind']>(['water', 'river', 'valley'])
const stemHeight = 26
const gap = 4
const nearTrailMetres = 150

function createElement(place: TerrainPlace): HTMLElement {
  const element = document.createElement('div')
  element.className = `terrain-label is-${place.kind}`
  const card = document.createElement('span')
  card.className = 'terrain-label-card'
  const name = document.createElement('b')
  name.textContent = place.name
  card.append(name)
  if (place.elevation !== undefined && place.kind !== 'river') {
    const elevation = document.createElement('small')
    elevation.textContent = `${place.elevation} m`
    card.append(elevation)
  }
  element.append(card)
  return element
}

/** HTML names over the 3D view: the most important ones that fit and are not behind a mountain. */
export function createTerrainLabels(container: HTMLElement, grid: TerrainGrid, places: TerrainPlace[], panels: () => DOMRect[]): TerrainLabels {
  const layer = document.createElement('div')
  layer.className = 'terrain-labels'
  layer.setAttribute('aria-hidden', 'true')
  const marker = document.createElement('div')
  marker.className = 'terrain-marker'
  const labels = places.flatMap((place): Label[] => {
    const point = toMeshPoint(grid, place.position)
    return point ? [{ place, point, element: createElement(place), width: 0, height: 0, boosted: false }] : []
  }).sort((a, b) => b.place.rank - a.place.rank)
  layer.append(...labels.map(({ element }) => element), marker)
  container.append(layer)
  for (const label of labels) {
    const card = label.element.firstElementChild as HTMLElement
    label.width = card.offsetWidth
    label.height = card.offsetHeight
  }

  let order = labels
  let kinds: ReadonlySet<TerrainPlace['kind']> = new Set()
  let markerPoint: MeshPoint | undefined
  const projected = new Vector3()

  return {
    update: (camera, model, width, height) => {
      const local = model.worldToLocal(camera.position.clone())
      const eye: MeshPoint = [local.x, local.y, local.z]
      const project = (point: MeshPoint) => {
        projected.set(...point).applyMatrix4(model.matrixWorld).project(camera)
        return { x: (projected.x + 1) / 2 * width, y: (1 - projected.y) / 2 * height, visible: projected.z < 1 }
      }
      const limit = width < 700 ? 12 : 30
      const taken = panels().map(({ left, top, right, bottom }): [left: number, top: number, right: number, bottom: number] => [left, top, right, bottom])
      const last = taken.length + limit
      for (const label of order) {
        let shown = false
        if (taken.length < last && kinds.has(label.place.kind)) {
          const { x, y, visible } = project(label.point)
          const flat = groundKinds.has(label.place.kind)
          const bottom = flat ? y + label.height / 2 : y - stemHeight
          const box: (typeof taken)[number] = [x - label.width / 2 - gap, bottom - label.height - gap, x + label.width / 2 + gap, (flat ? bottom : y) + gap]
          shown = visible && box[0] > 0 && box[2] < width && box[1] > 0 && box[3] < height
            && !taken.some((other) => box[0] < other[2] && other[0] < box[2] && box[1] < other[3] && other[1] < box[3])
            && !isHidden(grid, label.point, eye)
          if (shown) {
            taken.push(box)
            label.element.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`
          }
        }
        label.element.classList.toggle('is-shown', shown)
      }
      marker.classList.toggle('is-shown', markerPoint !== undefined)
      if (markerPoint) {
        const { x, y } = project(markerPoint)
        marker.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`
        marker.classList.toggle('is-behind', isHidden(grid, markerPoint, eye))
      }
    },
    setKinds: (next) => { kinds = next },
    setPreferred: (lines) => {
      const points = lines.flat().map((position) => toMeshPoint(grid, position)).filter((point) => point !== undefined)
      for (const label of labels) label.boosted = points.some(([x, , z]) => Math.hypot(x - label.point[0], z - label.point[2]) < nearTrailMetres)
      order = labels.toSorted((a, b) => Number(b.boosted) - Number(a.boosted) || b.place.rank - a.place.rank)
      for (const label of labels) label.element.classList.toggle('is-on-trail', label.boosted)
    },
    setMarker: (position) => { markerPoint = position ? toMeshPoint(grid, position) : undefined },
    dispose: () => layer.remove(),
  }
}
