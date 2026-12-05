// Model check page: loads one exported system, measures load time and frame rate,
// and names the part that is tapped. Query: ?model=skeletal&v=phone|desktop (any system id)
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'

const params = new URLSearchParams(location.search)
const model = params.get('model') ?? 'skeletal'
const coarse = matchMedia('(pointer: coarse)').matches
const version = params.get('v') ?? (coarse ? 'phone' : 'desktop')
const url = `/${model}-${version}.glb`

const canvas = document.getElementById('view')
const picked = document.getElementById('picked')
const statsList = document.getElementById('stats')
const statCells = new Map()

for (const link of document.querySelectorAll('nav a')) {
  link.href = `?model=${encodeURIComponent(model)}&v=${link.dataset.version}`
  if (link.dataset.version === version) link.setAttribute('aria-current', 'page')
}

function show(label, value) {
  if (!statCells.has(label)) {
    const dt = document.createElement('dt')
    const dd = document.createElement('dd')
    dt.textContent = label
    statsList.append(dt, dd)
    statCells.set(label, dd)
  }
  statCells.get(label).textContent = value
}

const ms = (value) => `${Math.round(value)} ms`

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
renderer.setPixelRatio(Math.min(devicePixelRatio, 2))

const scene = new THREE.Scene()
scene.background = new THREE.Color('#090c11')
scene.add(new THREE.HemisphereLight('#ffffff', '#2a2f36', 1.6))

const camera = new THREE.PerspectiveCamera(35, 1, 0.01, 20)
const keyLight = new THREE.DirectionalLight('#ffffff', 2.2)
keyLight.position.set(0.5, 1, 1)
camera.add(keyLight)
scene.add(camera)

const controls = new OrbitControls(camera, canvas)
controls.enableDamping = true

function resize() {
  const width = canvas.clientWidth
  const height = canvas.clientHeight
  renderer.setSize(width, height, false)
  camera.aspect = width / height
  camera.updateProjectionMatrix()
}
new ResizeObserver(resize).observe(canvas)
resize()

function frameObject(object) {
  const box = new THREE.Box3().setFromObject(object)
  const size = box.getSize(new THREE.Vector3())
  const center = box.getCenter(new THREE.Vector3())
  const distance = (size.y / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) * 1.15
  controls.target.copy(center)
  camera.position.set(center.x, center.y, center.z + distance)
  camera.near = distance / 100
  camera.far = distance * 10
  camera.updateProjectionMatrix()
  controls.update()
}

// The glTF loader strips dots and spaces from object names, so the original node name
// is read back from the file through the loader's associations.
let nodeName = () => null
const parts = []

function partOf(object) {
  for (let o = object; o; o = o.parent) {
    const name = nodeName(o)
    if (name) return { object: o, name }
  }
  return null
}

const highlight = new THREE.MeshStandardMaterial({ color: '#5ee6d6', emissive: '#0b3d38' })
let selected = null

function setHighlight(object, on) {
  object.traverse((child) => {
    if (!child.isMesh) return
    if (on) {
      child.userData.material = child.material
      child.material = highlight
    } else if (child.userData.material) {
      child.material = child.userData.material
    }
  })
}

function select(part, pickMs) {
  if (selected) setHighlight(selected.object, false)
  selected = part
  if (part) setHighlight(part.object, true)
  picked.textContent = part ? part.name : 'Nothing there. Tap a part.'
  show('Pick', ms(pickMs))
}

const raycaster = new THREE.Raycaster()
const pointer = new THREE.Vector2()
const activePointers = new Set()
let tapStart = null

canvas.addEventListener('pointerdown', (event) => {
  activePointers.add(event.pointerId)
  tapStart = activePointers.size === 1 ? { x: event.clientX, y: event.clientY } : null
})
canvas.addEventListener('pointercancel', (event) => activePointers.delete(event.pointerId))
canvas.addEventListener('pointerup', (event) => {
  activePointers.delete(event.pointerId)
  if (!tapStart || Math.hypot(event.clientX - tapStart.x, event.clientY - tapStart.y) > 6) return
  tapStart = null
  const rect = canvas.getBoundingClientRect()
  pointer.set(
    ((event.clientX - rect.left) / rect.width) * 2 - 1,
    -((event.clientY - rect.top) / rect.height) * 2 + 1,
  )
  const start = performance.now()
  raycaster.setFromCamera(pointer, camera)
  const hit = raycaster.intersectObjects(parts, false)[0]
  select(hit ? partOf(hit.object) : null, performance.now() - start)
})

let frames = 0
let windowStart = performance.now()

function loop(now) {
  controls.update()
  renderer.render(scene, camera)
  frames += 1
  if (now - windowStart >= 1000) {
    show('Frame rate', `${Math.round((frames * 1000) / (now - windowStart))} fps`)
    frames = 0
    windowStart = now
  }
  requestAnimationFrame(loop)
}

function gpuName() {
  const gl = renderer.getContext()
  const info = gl.getExtension('WEBGL_debug_renderer_info')
  return gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)
}

async function load() {
  show('File', `${model}-${version}.glb`)
  const start = performance.now()
  const response = await fetch(url, { cache: 'no-store' })
  if (!response.ok) throw new Error(`Could not load ${url} (HTTP ${response.status})`)
  const buffer = await response.arrayBuffer()
  const downloaded = performance.now()

  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const gltf = await loader.parseAsync(buffer, '')
  const decoded = performance.now()

  const { json, associations } = gltf.parser
  nodeName = (object) => json.nodes[associations.get(object)?.nodes]?.name ?? null

  // The exported materials come from the source file's display shaders and do not translate
  // to glTF (white emission, black parts), so one plain bone colour is used here.
  const bone = new THREE.MeshStandardMaterial({ color: '#eee4cf', roughness: 0.7 })
  let triangles = 0
  gltf.scene.traverse((object) => {
    if (!object.isMesh) return
    object.material = bone
    parts.push(object)
    const geometry = object.geometry
    triangles += (geometry.index ? geometry.index.count : geometry.attributes.position.count) / 3
  })
  const names = new Set(parts.map((mesh) => partOf(mesh)?.name).filter(Boolean))

  scene.add(gltf.scene)
  frameObject(gltf.scene)
  renderer.compile(scene, camera)
  renderer.render(scene, camera)
  const ready = performance.now()

  show('Size', `${(buffer.byteLength / 1_000_000).toFixed(2)} MB`)
  show('Download', ms(downloaded - start))
  show('Decode', ms(decoded - downloaded))
  show('First frame', ms(ready - decoded))
  show('Ready after', `${ms(ready)} from page open`)
  show('Parts', names.size.toLocaleString('en'))
  show('Triangles', Math.round(triangles).toLocaleString('en'))
  show('Screen', `${canvas.clientWidth}×${canvas.clientHeight} at ${renderer.getPixelRatio()}x`)
  show('GPU', gpuName())
  picked.textContent = 'Tap a part to see its name'
  requestAnimationFrame(loop)
}

load().catch((error) => {
  picked.textContent = error.message
  picked.classList.add('error')
})
