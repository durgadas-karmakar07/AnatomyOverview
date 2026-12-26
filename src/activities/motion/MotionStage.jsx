// Shows an animation in the 3D view, with play, speed and the timeline.
import { useEffect, useRef } from 'react'
import { IconEye, IconPlayerPauseFilled, IconPlayerPlayFilled } from '@tabler/icons-react'
import { iconButton, segment } from '../../components/ui.js'
import { motionFor, motionParts, phaseAt } from '../../motion/motions.js'
import { useViewer } from '../../viewer/store.js'
import ActivityBar from '../ActivityBar.jsx'
import { coveredView } from '../covered.js'
import { onPlainKey } from '../keys.js'
import { useMotion } from './motionState.js'

/** Organs around the moving parts, as glass. */
const AROUND = { breathing: ['skeleton'], blood: ['respiratory', 'urinary'], reflex: ['skeleton'] }
const STEPS = 1000

/** Lights up the parts of the animation and brings the camera to them. */
function useMotionView(motion) {
  const index = useViewer((state) => state.index)
  const inside = useMotion((state) => state.inside)
  const flown = useRef(null)
  useEffect(() => {
    if (flown.current?.motion !== motion) useMotion.getState().start(motion.slow)
  }, [motion])
  useEffect(() => {
    if (!index) return
    const { lit, looks } = motionParts(motion, index, inside)
    // Looking inside keeps the camera where it is.
    const stays = flown.current?.motion === motion && flown.current?.index === index
    flown.current = { motion, index }
    const { turn, margin, narrow = 1, aside = 0, near } = motion
    const covered = coveredView()
    const phone = window.matchMedia('(max-width: 767px)').matches
    useViewer.getState().lightUp(lit, {
      layers: AROUND[motion.id],
      looks,
      flight: stays
        ? null
        : {
            ...covered,
            turn,
            margin: phone ? margin * narrow : margin,
            aside: (covered.aside ?? 0) + aside,
            ...(near && { ids: near }),
          },
    })
  }, [motion, index, inside])
}

/** The slider follows the picture without drawing the page again for every frame. */
function Timeline({ motion }) {
  const input = useRef(null)
  useEffect(() => {
    const follow = ({ share }) => {
      if (input.current) input.current.value = String(Math.round(share * STEPS))
    }
    follow(useMotion.getState())
    return useMotion.subscribe(follow)
  }, [])
  return (
    <input
      ref={input}
      type="range"
      min="0"
      max={STEPS}
      defaultValue="0"
      aria-label={`Timeline: ${motion.title}`}
      className="h-6 min-w-24 flex-1 accent-accent md:w-40"
      onChange={(event) => useMotion.getState().goTo(Number(event.target.value) / STEPS)}
    />
  )
}

export default function MotionStage() {
  const motion = motionFor(useViewer((state) => state.activity?.at))
  const { playing, speed, inside, toggle, nextSpeed, toggleInside } = useMotion()
  const phase = useMotion((state) => phaseAt(motion, state.share))
  useMotionView(motion)
  useEffect(
    () =>
      onPlainKey(({ key }) => {
        if (key !== ' ') return false
        toggle()
        return true
      }),
    [toggle],
  )

  return (
    <div className="pointer-events-none absolute inset-0">
      <ActivityBar
        label={motion.title}
        title={motion.phases[phase].name}
        note={`${motion.title} · ${motion.rate}`}
      >
        <button
          type="button"
          aria-label={playing ? 'Pause' : 'Play'}
          title={playing ? 'Pause (Space)' : 'Play (Space)'}
          className="grid size-11 shrink-0 place-items-center rounded-full bg-accent text-accent-ink transition-[filter,transform] duration-(--duration-fast) hover:brightness-108 active:scale-[0.97] md:size-9"
          onClick={toggle}
        >
          {playing ? (
            <IconPlayerPauseFilled size={18} aria-hidden="true" />
          ) : (
            <IconPlayerPlayFilled size={18} aria-hidden="true" />
          )}
        </button>
        <Timeline motion={motion} />
        <button
          type="button"
          aria-label={`Speed ${speed}×`}
          title="Change the speed"
          className={`${segment} min-w-12 flex-none px-1 tabular-nums`}
          onClick={nextSpeed}
        >
          {speed}×
        </button>
        {motion.canOpen && (
          <button
            type="button"
            aria-pressed={inside}
            title="Look inside"
            aria-label="Look inside"
            className={`${iconButton} aria-pressed:bg-accent-soft aria-pressed:text-accent`}
            onClick={toggleInside}
          >
            <IconEye size={20} stroke={1.5} aria-hidden="true" />
          </button>
        )}
      </ActivityBar>
    </div>
  )
}
