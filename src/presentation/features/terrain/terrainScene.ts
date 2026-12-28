import {
  AmbientLight, Box3, BufferAttribute, BufferGeometry, Color, DirectionalLight, DoubleSide, Group, Mesh, MeshLambertMaterial,
  PerspectiveCamera, Scene, Vector3, WebGLRenderer,
} from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'
import type { Position } from 'geojson'
import { buildTerrainMesh, drapeLine } from '../../../application/use-cases/terrainMesh'
import type { TerrainGrid } from '../../../domain/entities/Terrain'

export interface TerrainLine {
  lines: Position[][]
  colour: string
  /** Width in pixels. */
  width: number
  /** Higher values are drawn on top. */
  order: number
  /** The view opens on this line instead of the whole park. */
  focus?: boolean
}

export interface TerrainScene {
  setExaggeration: (factor: number) => void
  dispose: () => void
}

// Colours from the lowest to the highest point of the park.
const heightColours = ['#6f9b62', '#a3ba74', '#d8cd94', '#bd9a6c', '#94806f', '#f1efe9'].map((colour) => new Color(colour))
const largeMeshCells = 150_000

function colourByHeight(positions: Float32Array, { minimum, maximum }: TerrainGrid): Float32Array {
  const colours = new Float32Array(positions.length)
  const colour = new Color()
  for (let index = 0; index < positions.length; index += 3) {
    const place = Math.min(Math.max((positions[index + 1] - minimum) / Math.max(maximum - minimum, 1), 0), 1) * (heightColours.length - 1)
    const lower = Math.min(Math.floor(place), heightColours.length - 2)
    colour.copy(heightColours[lower]).lerp(heightColours[lower + 1], place - lower).toArray(colours, index)
  }
  return colours
}

/** Bounds without the outermost 3% of points: a small detached part (Kampinos has one far to the south) must not shrink the view. */
function mainPartOf(positions: Float32Array): Box3 {
  const range = (axis: number) => {
    const values = new Float32Array(Math.ceil(positions.length / 30))
    for (let index = 0; index < values.length; index += 1) values[index] = positions[index * 30 + axis]
    values.sort()
    return [values[Math.floor(values.length * 0.03)], values[Math.floor((values.length - 1) * 0.97)]]
  }
  const [west, east] = range(0)
  const [north, south] = range(2)
  return new Box3(new Vector3(west, 0, north), new Vector3(east, 0, south))
}

/** Draws the terrain mesh with lines laid on it. Renders only when something changes. */
export function createTerrainScene(container: HTMLElement, grid: TerrainGrid, lines: TerrainLine[], exaggeration: number): TerrainScene {
  const renderer = new WebGLRenderer({ antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  container.append(renderer.domElement)

  const scene = new Scene()
  scene.background = new Color('#dfe9e6')
  scene.add(new AmbientLight('#ffffff', 1.1))
  const sun = new DirectionalLight('#fff6e0', 2.6)
  // From the north-west, as on printed relief maps.
  sun.position.set(-1, 1.1, -1)
  scene.add(sun)

  const step = window.matchMedia('(pointer: coarse)').matches && grid.columns * grid.rows > largeMeshCells ? 2 : 1
  const { positions, indices } = buildTerrainMesh(grid, step)
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setAttribute('color', new BufferAttribute(colourByHeight(positions, grid), 3))
  geometry.setIndex(new BufferAttribute(indices, 1))
  geometry.computeVertexNormals()
  // Pushed back a little, so that lines on the ground stay visible.
  const material = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 })
  const model = new Group()
  model.add(new Mesh(geometry, material))

  const focus = new Box3()
  const lineObjects = lines.flatMap(({ lines: parts, colour, width, order, focus: focused }) => {
    const segments: number[] = []
    for (const part of parts.flatMap((line) => drapeLine(grid, line, grid.cell * step * 0.25))) {
      for (let index = 3; index < part.length; index += 3) segments.push(...part.slice(index - 3, index + 3))
    }
    if (!segments.length) return []
    const line = new LineSegments2(new LineSegmentsGeometry().setPositions(segments), new LineMaterial({ color: colour, linewidth: width, depthWrite: false }))
    line.renderOrder = order
    if (focused) focus.setFromArray(segments)
    return [line]
  })
  if (lineObjects.length) model.add(...lineObjects)
  scene.add(model)

  const size = new Box3().setFromArray(positions).getSize(new Vector3())
  const extent = Math.max(size.x, size.z)
  const camera = new PerspectiveCamera(40, 1, extent / 500, extent * 6)
  const controls = new OrbitControls(camera, renderer.domElement)
  controls.maxPolarAngle = Math.PI * 0.48
  controls.minDistance = extent / 40
  controls.maxDistance = extent * 3

  const render = () => renderer.render(scene, camera)
  const setExaggeration = (factor: number) => {
    model.scale.y = factor
    // The middle height of the park stays at the point the camera turns around.
    model.position.y = -(grid.minimum + grid.maximum) / 2 * factor
    model.updateMatrixWorld()
    render()
  }
  let placed = false
  const resize = () => {
    const { clientWidth, clientHeight } = container
    if (!clientWidth || !clientHeight) return
    renderer.setSize(clientWidth, clientHeight)
    camera.aspect = clientWidth / clientHeight
    camera.updateProjectionMatrix()
    if (!placed) {
      placed = true
      const halfHeight = Math.tan(camera.fov * Math.PI / 360)
      const mainPart = mainPartOf(positions)
      const view = (focus.isEmpty() ? mainPart : focus).getSize(new Vector3())
      const distance = Math.max(view.x / (2 * halfHeight * camera.aspect), view.z * 0.75 / (2 * halfHeight), focus.isEmpty() ? 0 : extent / 12) * (focus.isEmpty() ? 1.45 : 1.8)
      if (focus.isEmpty()) mainPart.getCenter(controls.target)
      else model.localToWorld(focus.getCenter(controls.target))
      camera.position.copy(controls.target).add(new Vector3(0, distance * 0.66, distance * 0.75))
      controls.update()
    }
    render()
  }
  controls.addEventListener('change', render)
  const observer = new ResizeObserver(resize)
  observer.observe(container)
  setExaggeration(exaggeration)

  return {
    setExaggeration,
    dispose: () => {
      observer.disconnect()
      controls.dispose()
      geometry.dispose()
      material.dispose()
      for (const line of lineObjects) {
        line.geometry.dispose()
        line.material.dispose()
      }
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}
