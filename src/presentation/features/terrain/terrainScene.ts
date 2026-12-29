import {
  AmbientLight, Box3, BufferAttribute, BufferGeometry, CanvasTexture, Color, DirectionalLight, DoubleSide, Group, LinearFilter, LinearMipmapLinearFilter,
  Mesh, MeshLambertMaterial, PerspectiveCamera, Raycaster, Scene, SRGBColorSpace, Vector2, Vector3, WebGLRenderer,
} from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'
import type { Position } from 'geojson'
import { buildTerrainMesh, drapeLine, isHidden, toWebMercator } from '../../../application/use-cases/terrainMesh'
import type { TerrainGrid, TerrainPlace } from '../../../domain/entities/Terrain'
import { drawOrthophoto, planOrthophoto } from '../../../infrastructure/data/orthophoto'
import { createTerrainLabels } from './terrainLabels'

export interface TerrainLine {
  /** Trail that a click on the line selects. */
  trailId?: string
  lines: Position[][]
  colour: string
  /** Width in pixels. */
  width: number
  /** Higher values are drawn on top. */
  order: number
  opacity?: number
}

export interface TerrainScene {
  setExaggeration: (factor: number) => void
  /** Aerial photo, or colours by height. */
  setPhoto: (visible: boolean) => void
  setKinds: (kinds: ReadonlySet<TerrainPlace['kind']>) => void
  /** Replaces the trails; with `selected` the camera moves to that trail. */
  setTrails: (lines: TerrainLine[], selected?: Position[][]) => void
  setMarker: (position: Position | null) => void
  setTrailClick: (listener: (trailId: string) => void) => void
  showAll: () => void
  dispose: () => void
}

// Colours from the lowest to the highest point of the park.
const heightColours = ['#6f9b62', '#a3ba74', '#d8cd94', '#bd9a6c', '#94806f', '#f1efe9'].map((colour) => new Color(colour))
/** Pixels covered by the panels; the park is fitted into the rest. */
const wideInsets = { left: 350, top: 0, bottom: 0 }
const narrowInsets = { left: 0, top: 150, bottom: 290 }
const largeMeshCells = 150_000
const flightMs = 700
const photoRefreshMs = 600
/** Pixels around a trail that still count as a click on it. */
const clickTolerance = { mouse: 6, touch: 16 }
const dragPixels = 6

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
function mainPartOf(positions: Float32Array, { minimum, maximum }: TerrainGrid): Box3 {
  const range = (axis: number) => {
    const values = new Float32Array(Math.ceil(positions.length / 30))
    for (let index = 0; index < values.length; index += 1) values[index] = positions[index * 30 + axis]
    values.sort()
    return [values[Math.floor(values.length * 0.03)], values[Math.floor((values.length - 1) * 0.97)]]
  }
  const [west, east] = range(0)
  const [north, south] = range(2)
  const middle = (minimum + maximum) / 2
  return new Box3(new Vector3(west, middle, north), new Vector3(east, middle, south))
}

/** Draws the terrain model with lines and names on it. Renders only when something changes. */
export function createTerrainScene(container: HTMLElement, grid: TerrainGrid, places: TerrainPlace[], groundLines: TerrainLine[], panels: () => DOMRect[], strongShading: boolean): TerrainScene {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  container.append(renderer.domElement)
  const labels = createTerrainLabels(container, grid, places, panels)

  const scene = new Scene()
  // A lower sun and less ambient light give gentle slopes visible shadows; flat ground is equally bright in both.
  scene.add(new AmbientLight('#ffffff', strongShading ? 0.6 : 1.3))
  const sun = new DirectionalLight('#fff6e0', strongShading ? 5.5 : 2.4)
  // From the north-west, as on printed relief maps.
  sun.position.set(-1, strongShading ? 0.6 : 1.1, -1)
  scene.add(sun)

  const isPhone = window.matchMedia('(pointer: coarse)').matches
  const step = isPhone && grid.columns * grid.rows > largeMeshCells ? 2 : 1
  const { positions, indices, walls } = buildTerrainMesh(grid, step)
  const mercator = toWebMercator(grid, positions)
  const plan = planOrthophoto(mercator, isPhone ? 60 : 150, Math.min(renderer.capabilities.maxTextureSize, isPhone ? 2560 : 4096))
  const uvs = new Float32Array(mercator.length)
  for (let index = 0; index < mercator.length; index += 2) {
    uvs[index] = (mercator[index] * 2 ** plan.zoom - plan.column) / plan.columns
    uvs[index + 1] = 1 - (mercator[index + 1] * 2 ** plan.zoom - plan.row) / plan.rows
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setAttribute('color', new BufferAttribute(colourByHeight(positions, grid), 3))
  geometry.setAttribute('uv', new BufferAttribute(uvs, 2))
  geometry.setIndex(new BufferAttribute(indices, 1))
  geometry.computeVertexNormals()

  const canvas = document.createElement('canvas')
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.generateMipmaps = false
  texture.minFilter = LinearFilter
  texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())
  // Dark forest hides gentle relief, so in flat parks some of the height colours show through the photo.
  const fullPhoto = strongShading ? 0.6 : 1
  const photoAmount = { value: fullPhoto }
  // Pushed back a little, so that lines on the ground stay visible.
  const material = new MeshLambertMaterial({ vertexColors: true, map: texture, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 })
  // Where the photo is black (abroad) or not loaded yet, the height colours stay.
  material.onBeforeCompile = (shader) => {
    shader.uniforms.photoAmount = photoAmount
    shader.fragmentShader = `uniform float photoAmount;\n${shader.fragmentShader}`
      .replace('#include <map_fragment>', '')
      .replace('#include <color_fragment>', `
        vec3 photo = texture2D(map, vMapUv).rgb;
        float hasPhoto = photoAmount * smoothstep(0.002, 0.008, max(photo.r, max(photo.g, photo.b)));
        diffuseColor.rgb = mix(vColor.rgb, min(photo * 2.0, 1.0), hasPhoto);`)
  }
  const wallGeometry = new BufferGeometry()
  wallGeometry.setAttribute('position', new BufferAttribute(walls, 3))
  wallGeometry.computeVertexNormals()
  const wallMaterial = new MeshLambertMaterial({ color: '#7d6a58', side: DoubleSide })
  const model = new Group()
  model.add(new Mesh(geometry, material), new Mesh(wallGeometry, wallMaterial))
  scene.add(model)

  const toLineObjects = (lines: TerrainLine[]) => lines.flatMap(({ trailId, lines: parts, colour, width, order, opacity = 1 }) => {
    const segments: number[] = []
    for (const part of parts.flatMap((line) => drapeLine(grid, line, grid.cell * step * 0.25))) {
      for (let index = 3; index < part.length; index += 3) segments.push(...part.slice(index - 3, index + 3))
    }
    if (!segments.length) return []
    const line = new LineSegments2(new LineSegmentsGeometry().setPositions(segments), new LineMaterial({ color: colour, linewidth: width, depthWrite: false, transparent: opacity < 1, opacity }))
    line.renderOrder = order
    line.userData.trailId = trailId
    return [line]
  })
  const removeLines = (objects: LineSegments2[]) => {
    for (const line of objects) {
      line.removeFromParent()
      line.geometry.dispose()
      line.material.dispose()
    }
  }
  const groundObjects = toLineObjects(groundLines)
  for (const line of groundObjects) model.add(line)
  let trailObjects: LineSegments2[] = []

  const size = new Box3().setFromArray(positions).getSize(new Vector3())
  const extent = Math.max(size.x, size.z)
  const camera = new PerspectiveCamera(40, 1, extent / 500, extent * 6)
  const controls = new OrbitControls(camera, renderer.domElement)
  controls.maxPolarAngle = Math.PI * 0.48
  controls.minDistance = extent / 40
  controls.maxDistance = extent * 3

  const render = () => {
    const { clientWidth, clientHeight } = container
    if (!clientWidth || !clientHeight) return
    renderer.render(scene, camera)
    labels.update(camera, model, clientWidth, clientHeight)
  }

  const mainPart = mainPartOf(positions, grid)
  let selectedBox: Box3 | null = null
  let flight = 0
  const insets = () => container.clientWidth <= 760 ? narrowInsets : wideInsets
  /** Looks from the south at the selected trail or the whole park. */
  const lookAt = (box: Box3, animated: boolean) => {
    cancelAnimationFrame(flight)
    const whole = box === mainPart
    const halfHeight = Math.tan(camera.fov * Math.PI / 360)
    const view = box.getSize(new Vector3())
    const { left, top, bottom } = insets()
    const freeWidth = (container.clientWidth - left) / container.clientHeight
    const freeHeight = Math.max(1 - (top + bottom) / container.clientHeight, 0.3)
    const distance = Math.max(view.x / (2 * halfHeight * freeWidth), view.z * 0.65 / (2 * halfHeight * freeHeight), whole ? 0 : extent / 12) * (whole ? 1.35 : 1.8)
    const target = model.localToWorld(box.getCenter(new Vector3()))
    const position = target.clone().add(new Vector3(0, distance * 0.56, distance * 0.83))
    if (!animated || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      controls.target.copy(target)
      camera.position.copy(position)
      controls.update()
      render()
      return
    }
    const [fromTarget, fromPosition, start] = [controls.target.clone(), camera.position.clone(), performance.now()]
    const fly = (now: number) => {
      const part = Math.min(Math.max((now - start) / flightMs, 0), 1)
      const eased = part * part * (3 - 2 * part)
      controls.target.lerpVectors(fromTarget, target, eased)
      camera.position.lerpVectors(fromPosition, position, eased)
      controls.update()
      render()
      if (part < 1) flight = requestAnimationFrame(fly)
    }
    flight = requestAnimationFrame(fly)
  }

  let placed = false
  const resize = () => {
    const { clientWidth, clientHeight } = container
    if (!clientWidth || !clientHeight) return
    renderer.setSize(clientWidth, clientHeight)
    camera.aspect = clientWidth / clientHeight
    const { left, top, bottom } = insets()
    camera.setViewOffset(clientWidth, clientHeight, -left / 2, (bottom - top) / 2, clientWidth, clientHeight)
    if (!placed) {
      placed = true
      lookAt(selectedBox ?? mainPart, false)
    } else render()
  }
  controls.addEventListener('change', render)
  controls.addEventListener('start', () => cancelAnimationFrame(flight))
  const observer = new ResizeObserver(resize)
  observer.observe(container)

  // Trails are picked in screen space, so the tolerance is the same at every distance.
  const raycaster = new Raycaster()
  let selectedId: string | undefined
  let onTrailClick: (trailId: string) => void = () => undefined
  const trailAt = ({ clientX, clientY, pointerType }: PointerEvent): string | undefined => {
    const { left, top, width, height } = renderer.domElement.getBoundingClientRect()
    const toPixels = (point: Vector3) => {
      const { x, y } = point.clone().project(camera)
      return new Vector2((x + 1) / 2 * width, (1 - y) / 2 * height)
    }
    const pointer = new Vector2(clientX - left, clientY - top)
    raycaster.params.Line2 = { threshold: 2 * (pointerType === 'mouse' ? clickTolerance.mouse : clickTolerance.touch) }
    raycaster.setFromCamera(new Vector2(pointer.x / width * 2 - 1, 1 - pointer.y / height * 2), camera)
    const eye = model.worldToLocal(camera.position.clone()).toArray()
    const found = raycaster.intersectObjects(trailObjects, false)
      .flatMap(({ object, pointOnLine }) => pointOnLine ? [{ id: object.userData.trailId as string, point: pointOnLine, distance: toPixels(pointOnLine).distanceTo(pointer) }] : [])
      .sort((a, b) => a.distance - b.distance)
      .filter(({ point }) => !isHidden(grid, model.worldToLocal(point.clone()).toArray(), eye))
    // Where trails share a path, another click takes the next one.
    return (found.find(({ id, distance }) => id !== selectedId && distance < found[0].distance + 2) ?? found[0])?.id
  }
  let pressed: { x: number; y: number } | null = null
  let hover = 0
  const press = (event: PointerEvent) => { pressed = event.isPrimary && event.button === 0 ? { x: event.clientX, y: event.clientY } : null }
  const release = (event: PointerEvent) => {
    const isClick = pressed && Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) < dragPixels
    pressed = null
    const id = isClick ? trailAt(event) : undefined
    if (id !== undefined && id !== selectedId) onTrailClick(id)
  }
  const move = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse' || event.buttons) return
    cancelAnimationFrame(hover)
    hover = requestAnimationFrame(() => container.classList.toggle('is-over-trail', trailAt(event) !== undefined))
  }
  renderer.domElement.addEventListener('pointerdown', press)
  renderer.domElement.addEventListener('pointerup', release)
  renderer.domElement.addEventListener('pointermove', move)

  const loading = new AbortController()
  let refresh = 0
  const showPhoto = () => {
    refresh = 0
    texture.needsUpdate = true
    render()
  }
  void drawOrthophoto(canvas, plan, loading.signal, () => { refresh ||= window.setTimeout(showPhoto, photoRefreshMs) }).then((loaded) => {
    if (loading.signal.aborted || !loaded) return
    window.clearTimeout(refresh)
    // The complete photo gets mipmaps, which need a new texture on the graphics card.
    texture.dispose()
    texture.generateMipmaps = true
    texture.minFilter = LinearMipmapLinearFilter
    showPhoto()
  })

  return {
    setExaggeration: (factor) => {
      model.scale.y = factor
      // The middle height of the park stays at the point the camera turns around.
      model.position.y = -(grid.minimum + grid.maximum) / 2 * factor
      model.updateMatrixWorld()
      render()
    },
    setPhoto: (visible) => {
      photoAmount.value = visible ? fullPhoto : 0
      render()
    },
    setKinds: (kinds) => {
      labels.setKinds(kinds)
      render()
    },
    setTrails: (lines, selected) => {
      removeLines(trailObjects)
      trailObjects = toLineObjects(lines)
      for (const line of trailObjects) model.add(line)
      selectedId = selected && lines.at(-1)?.trailId
      labels.setPreferred(selected ?? [])
      const points = (selected ?? []).flatMap((line) => drapeLine(grid, line)).flat()
      selectedBox = points.length ? new Box3().setFromArray(points) : null
      if (placed && selectedBox) lookAt(selectedBox, true)
      else render()
    },
    setMarker: (position) => {
      labels.setMarker(position)
      render()
    },
    setTrailClick: (listener) => { onTrailClick = listener },
    showAll: () => lookAt(mainPart, true),
    dispose: () => {
      loading.abort()
      window.clearTimeout(refresh)
      cancelAnimationFrame(flight)
      cancelAnimationFrame(hover)
      container.classList.remove('is-over-trail')
      observer.disconnect()
      controls.dispose()
      labels.dispose()
      removeLines([...groundObjects, ...trailObjects])
      geometry.dispose()
      wallGeometry.dispose()
      material.dispose()
      wallMaterial.dispose()
      texture.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}
