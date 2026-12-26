// Renders the pictures of the study cards from the app's own 3D view: a body of glass with the
// parts of the card in full colour.
//
// Start the app first (npm run dev), then:
//   node pipeline/plates/render.js --data ../AnatomyOverview-data [--app http://localhost:5173]
//     [--body man|woman] [--only liver,heart]
// Writes plates/<body>/<card>.webp. Pages of a card and their pictures share one name; the
// pictures of the animations are called motion-<animation>.webp.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { MOTIONS } from '../../src/motion/motions.js'
import { SECTIONS } from '../../src/study/catalogue.js'
import { JOURNEYS } from '../../src/study/journeys.js'
import { openBrowser, sleep } from './browser.js'

export const PLATE = { width: 420, height: 560, bytes: 26_000 }
/** The view is larger than the picture, so that the view cube stays outside of it. */
const VIEW = { width: 680, height: 820 }
const CLIP = {
  x: (VIEW.width - PLATE.width) / 2,
  y: (VIEW.height - PLATE.height) / 2,
  width: PLATE.width,
  height: PLATE.height,
  scale: 1,
}
/** The angle of the app's camera, as in Viewer.jsx. */
const FOV = 35
const QUALITIES = [86, 78, 68, 56]
/** Room around the parts: 1 fills the picture. */
const ROOM = 1.16
/** Small parts are not shown closer than this many metres of the body's height. */
const LEAST_HEIGHT = 0.16

const MOTION = 'motion-'

/** Every card with a picture, for one body. */
export const platesOf = (body) => [
  ...[...SECTIONS.flatMap(({ cards }) => cards), ...JOURNEYS]
    .filter(({ only }) => !only || only === body)
    .map(({ id }) => id),
  ...MOTIONS.map(({ id }) => `${MOTION}${id}`),
]

// The development server can add a time stamp to the address of a module; asking for it without
// would load a second copy. So each module is taken from the address the page itself used; as
// long as the page has not asked for a module, `addressOf` is undefined.
export const MODULES = `
  performance.setResourceTimingBufferSize(4000)
  window.addressOf = (path) =>
    performance
      .getEntriesByType('resource')
      .map(({ name }) => name)
      .filter((name) => name.includes(path))
      .pop()
  window.moduleOf = (path) => import(addressOf(path) ?? path)
`

const SETUP = `
  const style = document.createElement('style')
  style.textContent =
    'body *{visibility:hidden} .stage,canvas{visibility:visible!important}' +
    '.stage{position:fixed!important;inset:0;z-index:9;background:radial-gradient(ellipse at 50% 42%,#1b2b3d,#0b1017 72%)!important}' +
    '.stage::before{display:none!important}'
  document.head.append(style)
  const { useViewer } = await moduleOf('/src/viewer/store.js')
  const { useSettings } = await moduleOf('/src/lib/settings.js')
  useSettings.setState({ motion: 'less' })
  useViewer.getState().setQuality('high')
`

const TOOLS = `
  const { useViewer } = await moduleOf('/src/viewer/store.js')
  const { LAYER_BY_ID } = await moduleOf('/src/viewer/layers.js')
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const loaded = async () => {
    for (let i = 0; i < 300; i += 1) {
      const { index, layers, models } = useViewer.getState()
      const files = Object.values(layers)
        .filter((layer) => layer.visible && index.layerParts.get(layer.id))
        .map((layer) => LAYER_BY_ID.get(layer.id).system)
      if (files.every((file) => models[file])) return
      await wait(100)
    }
  }
  /** Points the camera at the space between two corners. */
  const frame = async (low, high, turn) => {
    const [x, y, z] = high.map((n, i) => n - low[i])
    const azimuth = (turn * Math.PI) / 180
    const across = Math.abs(x * Math.cos(azimuth)) + Math.abs(z * Math.sin(azimuth))
    const deep = Math.abs(z * Math.cos(azimuth)) + Math.abs(x * Math.sin(azimuth))
    const tall = Math.max(y, across * ${PLATE.height / PLATE.width}, ${LEAST_HEIGHT}) * ${ROOM}
    const half = (tall / 2) * ${VIEW.height / PLATE.height}
    const distance = half / Math.tan((${FOV} * Math.PI) / 360) + deep / 2
    useViewer.setState({
      pendingCamera: {
        target: low.map((n, i) => (n + high[i]) / 2),
        azimuth,
        polar: Math.PI / 2 - 0.06,
        distance,
      },
    })
    useViewer.getState().sendCamera('restore')
    await wait(650)
  }
  const low = [9, 9, 9]
  const high = [-9, -9, -9]
  const hold = (place) =>
    place.forEach((n, i) => {
      low[i] = Math.min(low[i], n)
      high[i] = Math.max(high[i], n)
    })
`

/** Lights up a card in the page, waits for its models and points the camera at it. */
const showCard = (id) => `${TOOLS}
  const { lessonFor, stepsIn } = await moduleOf('/src/study/lessons.js')
  const { index, lightUp } = useViewer.getState()
  const lesson = lessonFor(${JSON.stringify(id)})
  const steps = stepsIn(lesson, index)
  const ids = lesson.kind === 'card' ? steps[0].parts : steps.flatMap((step) => step.parts)
  const parts = [...new Set(ids)]
  lightUp(parts, { flight: null })
  await loaded()
  for (const part of parts) {
    for (const mesh of useViewer.getState().parts.get(part).meshes) {
      mesh.updateWorldMatrix(true, false)
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox()
      const box = mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld)
      hold(box.min.toArray())
      hold(box.max.toArray())
    }
  }
  await frame(low, high, steps[0].turn)
  return parts.length
`

/** Opens an animation in the page, moves it to its best moment and looks at what moves. */
const showMotion = (id) => `${TOOLS}
  const { motionFor } = await moduleOf('/src/motion/motions.js')
  const { useMotion } = await moduleOf('/src/activities/motion/motionState.js')
  const { stage } = await moduleOf('/src/viewer/stage.js')
  const motion = motionFor(${JSON.stringify(id)})
  // The controls start the animation from its beginning once they are there. With less motion
  // it then stands still, which shows that they have.
  useMotion.setState({ playing: true })
  useViewer.getState().openActivity('motion', motion.id)
  for (let i = 0; i < 100 && useMotion.getState().playing; i += 1) await wait(100)
  await loaded()
  if (motion.canOpen) useMotion.setState({ inside: true })
  let moving = []
  for (let i = 0; i < 100 && !moving.length; i += 1) {
    await wait(100)
    stage.get().scene.traverse((mesh) => {
      if (mesh.isMesh && mesh.morphTargetInfluences) moving.push(mesh)
    })
  }
  useMotion.getState().goTo(motion.still)
  await wait(400)
  moving = moving.filter((mesh) => mesh.parent)
  if (motion.id === 'blood') {
    // The whole round is shown, not only the heart.
    const { focus, parts } = useViewer.getState()
    moving = focus.ids.flatMap((part) => parts.get(part).meshes)
  }
  for (const mesh of moving) {
    const { count } = mesh.geometry.attributes.position
    const at = mesh.position.clone()
    for (let i = 0; i < count; i += 7) {
      hold(mesh.getVertexPosition(i, at).applyMatrix4(mesh.matrixWorld).toArray())
    }
  }
  await frame(low, high, motion.turn)
  return moving.length
`

const show = (id) => (id.startsWith(MOTION) ? showMotion(id.slice(MOTION.length)) : showCard(id))

async function main() {
  const { values } = parseArgs({
    options: {
      data: { type: 'string' },
      app: { type: 'string', default: 'http://localhost:5173' },
      body: { type: 'string' },
      only: { type: 'string' },
    },
  })
  if (!values.data) throw new Error('Name the data repository with --data')
  const wanted = values.only ? new Set(values.only.split(',')) : null
  const { send, run, close } = await openBrowser()
  try {
    await send('Page.enable')
    await send('Page.addScriptToEvaluateOnNewDocument', { source: MODULES })
    await send('Emulation.setDeviceMetricsOverride', {
      ...VIEW,
      deviceScaleFactor: 1,
      mobile: false,
    })
    for (const body of values.body ? [values.body] : ['man', 'woman']) {
      const folder = join(values.data, 'plates', body)
      mkdirSync(folder, { recursive: true })
      await send('Page.navigate', { url: 'about:blank' })
      await send('Page.navigate', { url: `${values.app}/explore#v=2&body=${body}&on=skin` })
      await sleep(2500)
      for (let i = 0; i < 200; i += 1) {
        const ready = await run(
          `if (!addressOf('/src/viewer/store.js')) return false
          const { useViewer } = await moduleOf('/src/viewer/store.js')
          return useViewer.getState().cameraView !== null`,
        )
        if (ready) break
        await sleep(200)
      }
      await run(SETUP)
      for (const id of platesOf(body)) {
        if (wanted && !wanted.has(id)) continue
        const parts = await run(show(id))
        let picture = null
        for (const quality of QUALITIES) {
          const { data } = await send('Page.captureScreenshot', {
            format: 'webp',
            quality,
            clip: CLIP,
          })
          picture = Buffer.from(data, 'base64')
          if (picture.length <= PLATE.bytes) break
        }
        writeFileSync(join(folder, `${id}.webp`), picture)
        console.log(`${body} ${id}: ${parts} parts, ${(picture.length / 1000).toFixed(1)} KB`)
      }
    }
  } finally {
    await close()
  }
}

if (process.argv[1]?.replaceAll('\\', '/').endsWith('plates/render.js')) await main()
