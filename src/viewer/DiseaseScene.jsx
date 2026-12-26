// The moving picture of a disease page inside the 3D view: stain on the named body parts,
// germs or cells on their way, growing lumps, and a camera that goes to each step's place.
// It draws nothing, and asks for no frames, while no page is open or nothing moves.
import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { roadsFor } from './bodyPoints.js'
import { STEP_SECONDS, cameraFor } from './diseaseMotion.js'
import { prepare } from './diseaseAhead.js'
import { StepDrawing } from './diseaseDrawing.js'
import { pictureOf } from './diseaseRoutes.js'
import { disposeStains, followOpacity } from './diseaseStain.js'
import { planOf } from './diseaseStory.js'
import { LAYER_BY_ID } from './layers.js'
import { isSwitching, useViewer } from './store.js'

/** Whether the models of every layer of the step are there (or could not be loaded). */
const modelsReady = (state, plan = state.diseasePlan) => {
  const { index, systems } = state
  if (!plan || !index || isSwitching(state)) return false
  return plan.layers.every((id) => {
    if (!index.layerParts.get(id)) return true
    return ['ready', 'error'].includes(systems[LAYER_BY_ID.get(id)?.system]?.status)
  })
}

/** The pixels the panels cover (see StageControls and DiseaseBar). */
function coveredBy() {
  const wide = (width) => window.matchMedia(`(min-width: ${width}px)`).matches
  if (wide(1024)) return { left: 110, right: 70, top: 70, bottom: 86 }
  if (wide(768)) return { left: 130, right: 320, top: 80, bottom: 86 }
  return { left: 8, right: 8, top: 100, bottom: 290 }
}

function Picture({ plan, picture, run }) {
  const invalidate = useThree((state) => state.invalidate)
  const camera = useThree((state) => state.camera)
  const canvas = useThree((state) => state.gl.domElement)
  const clock = useRef({ run: -1, share: 0, seconds: 0 })
  const flown = useRef(-1)

  const view = useMemo(
    () =>
      cameraFor(picture.box, {
        width: canvas.clientWidth,
        height: canvas.clientHeight,
        fov: camera.fov,
        covered: coveredBy(),
      }),
    [picture, canvas, camera],
  )
  const drawing = useMemo(
    () => new StepDrawing(plan, picture, view.distance),
    [plan, picture, view],
  )

  useEffect(() => {
    // Shown once more, even when the step stands still.
    clock.current.run = -1
    invalidate()
    return () => drawing.dispose()
  }, [drawing, invalidate])

  useEffect(() => {
    if (flown.current === run) return
    flown.current = run
    const viewer = useViewer.getState()
    if (viewer.diseaseKeepsCamera) {
      useViewer.setState({ diseaseKeepsCamera: false })
      return
    }
    useViewer.setState({ pendingCamera: view })
    viewer.sendCamera('restore')
  }, [run, view])

  // The canvas draws on demand: pressing Play asks for the first frame.
  const playing = useViewer((state) => state.diseasePlaying)
  useEffect(() => {
    if (playing) invalidate()
  }, [playing, invalidate])

  useFrame((_, delta) => {
    const state = useViewer.getState()
    const now = clock.current
    const fresh = now.run !== run
    if (fresh) {
      now.run = run
      now.share = state.diseaseAt
    }
    const moves = state.diseasePlaying && state.diseasePhase !== 'read'
    if (moves) {
      const passed = Math.min(delta, 0.05) * state.diseaseSpeed
      now.seconds += passed
      now.share = Math.min(1, now.share + passed / STEP_SECONDS)
      state.diseaseMoved(now.share)
      invalidate()
    }
    if (moves || fresh) drawing.show(now.share, now.seconds)
    followOpacity()
  })

  return <primitive object={drawing.root} />
}

/** Reading a step leaves time to get the next one ready. */
const AHEAD_MS = 1500

function PictureAndNext({ plan, ...rest }) {
  const three = useThree((state) => state.get)
  useEffect(() => {
    const prepareNext = () => {
      const state = useViewer.getState()
      const { diseasePage: page, studyMode, index } = state
      const next = page && index ? planOf(page, plan.at + 1, studyMode, index) : null
      if (next && modelsReady(state, next)) prepare(next, state, three())
    }
    const timer = setTimeout(prepareNext, AHEAD_MS)
    return () => clearTimeout(timer)
  }, [plan, three])
  return <Picture plan={plan} {...rest} />
}

export default function DiseaseScene() {
  const plan = useViewer((state) => state.diseasePlan)
  const run = useViewer((state) => state.diseaseRun)
  const parts = useViewer((state) => state.parts)
  const phoneLike = useViewer((state) => state.phoneLike)
  const ready = useViewer((state) => modelsReady(state))
  const open = plan !== null

  useEffect(() => {
    if (open) return disposeStains
  }, [open])

  const picture = useMemo(() => {
    if (!plan || !ready) return null
    const { index, shownBody } = useViewer.getState()
    const roads = roadsFor({ body: shownBody, index, parts })
    return pictureOf(plan, roads, { most: phoneLike ? 48 : 84 })
  }, [plan, ready, parts, phoneLike])

  return picture ? <PictureAndNext plan={plan} picture={picture} run={run} /> : null
}
