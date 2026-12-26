// The animation in the 3D view: builds the movement once the parts are loaded, and moves it on
// frame by frame while it plays. It draws nothing while no animation is open.
import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { useMotion } from '../activities/motion/motionState.js'
import { motionFor, motionParts } from '../motion/motions.js'
import { MotionDrawing } from './motionDrawing.js'
import { isSwitching, useViewer } from './store.js'

/** A longer pause between two frames is not made up for, in seconds. */
const MOST_PASSED = 0.05

function Running({ motion, plan }) {
  const invalidate = useThree((state) => state.invalidate)
  const scene = useThree((state) => state.scene)
  const parts = useViewer((state) => state.parts)
  const drawing = useRef(null)

  useEffect(() => {
    const { index, shownBody: body, phoneLike } = useViewer.getState()
    const made = new MotionDrawing(motion, plan, { index, body, parts, phoneLike })
    drawing.current = made
    scene.add(made.root)
    made.show(useMotion.getState())
    invalidate()
    // Playing, scrubbing and the speed all change this state.
    const unsubscribe = useMotion.subscribe(() => invalidate())
    return () => {
      unsubscribe()
      drawing.current = null
      scene.remove(made.root)
      made.dispose()
      invalidate()
    }
  }, [motion, plan, parts, scene, invalidate])

  useFrame((_, delta) => {
    const { playing, speed, pass } = useMotion.getState()
    if (playing) {
      pass((Math.min(delta, MOST_PASSED) * speed) / motion.seconds)
      invalidate()
    }
    drawing.current?.show(useMotion.getState())
  })

  return null
}

export default function MotionScene() {
  const at = useViewer((state) => (state.activity?.kind === 'motion' ? state.activity.at : null))
  const index = useViewer((state) => state.index)
  const inside = useMotion((state) => state.inside)
  const motion = at === null ? null : motionFor(at)
  const plan = useMemo(
    () => (motion && index ? motionParts(motion, index, inside) : null),
    [motion, index, inside],
  )
  const ready = useViewer(
    (state) => plan !== null && !isSwitching(state) && plan.lit.every((id) => state.parts.has(id)),
  )
  return ready ? <Running key={at} motion={motion} plan={plan} /> : null
}
