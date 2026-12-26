// The controls of a disease story: the row of steps, previous, play or pause, next, again and
// speed. The panel of the page and the bar on phones share them.
import { useEffect, useRef } from 'react'
import {
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerSkipBackFilled,
  IconPlayerSkipForwardFilled,
  IconRotate2,
} from '@tabler/icons-react'
import { useSettings } from '../lib/settings.js'
import { useMediaQuery } from '../lib/useMediaQuery.js'
import { STEP_SECONDS } from '../viewer/diseaseMotion.js'
import { STEP_LABELS, STEP_NAMES } from '../viewer/diseaseStory.js'
import { useViewer } from '../viewer/store.js'
import { iconButton } from './ui.js'

/** The bar of a step: full once it is over, filling while things move in the 3D view. */
function Fill({ current }) {
  const bar = useRef(null)
  const run = useViewer((state) => state.diseaseRun)
  const moves = useViewer((state) => state.diseasePlaying && state.diseasePhase === 'move')
  const at = useViewer((state) => (state.diseasePhase === 'read' ? 1 : state.diseaseAt))
  const speed = useViewer((state) => state.diseaseSpeed)
  const colour = useViewer((state) => state.diseasePlan?.colour)

  useEffect(() => {
    if (!current || !moves) return
    const filling = bar.current.animate(
      [{ transform: `scaleX(${at})` }, { transform: 'scaleX(1)' }],
      { duration: ((1 - at) * STEP_SECONDS * 1000) / speed, fill: 'forwards' },
    )
    return () => filling.cancel()
  }, [current, moves, at, speed, run])

  return (
    <span
      ref={bar}
      className="block h-full w-full origin-left rounded-full"
      style={{ backgroundColor: colour, transform: `scaleX(${current ? at : 1})` }}
    />
  )
}

/** The steps with their names. The bar over the current one fills while things move. */
export function DiseaseSteps({ compact = false }) {
  const story = useViewer((state) => state.diseasePage?.story)
  const step = useViewer((state) => state.diseaseStep)
  const goToStep = useViewer((state) => state.goToStep)
  if (!story) return null

  return (
    <ol className="flex gap-1.5" aria-label="Steps">
      {story.map(({ id }, i) => (
        <li key={id} className="min-w-0 flex-1">
          <button
            type="button"
            aria-current={i === step ? 'step' : undefined}
            aria-label={`Step ${i + 1} of ${story.length}: ${STEP_LABELS[id]}`}
            title={STEP_LABELS[id]}
            className={`group flex w-full flex-col justify-center gap-1.5 rounded-badge text-left ${compact ? 'h-11' : 'h-11 md:h-9'}`}
            onClick={() => goToStep(i)}
          >
            <span className="block h-1 w-full overflow-hidden rounded-full bg-line-2 group-hover:bg-text-dim">
              {i <= step && <Fill current={i === step} />}
            </span>
            <span
              className={`block truncate text-micro ${i === step ? 'font-medium text-text' : 'text-text-muted group-hover:text-text'}`}
            >
              {STEP_NAMES[id]}
            </span>
          </button>
        </li>
      ))}
    </ol>
  )
}

export function DiseaseButtons({ compact = false }) {
  const story = useViewer((state) => state.diseasePage?.story)
  const step = useViewer((state) => state.diseaseStep)
  const playing = useViewer((state) => state.diseasePlaying)
  const speed = useViewer((state) => state.diseaseSpeed)
  const goToStep = useViewer((state) => state.goToStep)
  const toggleDisease = useViewer((state) => state.toggleDisease)
  const setDiseaseSpeed = useViewer((state) => state.setDiseaseSpeed)
  const byDevice = useMediaQuery('(prefers-reduced-motion: reduce)')
  const still = useSettings((state) => state.motion === 'less') || byDevice
  if (!story) return null

  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        aria-label={playing ? 'Pause' : 'Play'}
        title={playing ? 'Pause (Space)' : 'Play (Space)'}
        className={`grid shrink-0 place-items-center rounded-full bg-accent text-accent-ink transition-[filter,transform] duration-(--duration-fast) ease-standard hover:brightness-108 active:scale-[0.97] ${compact ? 'size-11' : 'size-12'}`}
        onClick={toggleDisease}
      >
        {playing ? (
          <IconPlayerPauseFilled size={22} aria-hidden="true" />
        ) : (
          <IconPlayerPlayFilled size={22} aria-hidden="true" />
        )}
      </button>
      <button
        type="button"
        aria-label="Previous step"
        title="Previous step"
        disabled={step === 0}
        className={`${iconButton} ${compact ? '' : 'ml-1'} disabled:pointer-events-none disabled:text-text-dim`}
        onClick={() => goToStep(step - 1)}
      >
        <IconPlayerSkipBackFilled size={18} aria-hidden="true" />
      </button>
      <button
        type="button"
        aria-label="Next step"
        title="Next step"
        disabled={step === story.length - 1}
        className={`${iconButton} disabled:pointer-events-none disabled:text-text-dim`}
        onClick={() => goToStep(step + 1)}
      >
        <IconPlayerSkipForwardFilled size={18} aria-hidden="true" />
      </button>
      {!compact && (
        <button
          type="button"
          aria-label="Play this step again"
          title="Play this step again"
          className={iconButton}
          onClick={() => goToStep(step, { playing: true })}
        >
          <IconRotate2 size={18} stroke={1.5} aria-hidden="true" />
        </button>
      )}
      {!compact && !still && (
        <button
          type="button"
          aria-pressed={speed < 1}
          title="Play at half speed"
          className="ml-auto h-11 rounded-control border border-line-2 px-3 text-small text-text-body hover:border-text-dim hover:text-text aria-pressed:border-transparent aria-pressed:bg-accent-soft aria-pressed:text-accent md:h-8"
          onClick={() => setDiseaseSpeed(speed < 1 ? 1 : 0.5)}
        >
          Slow
        </button>
      )}
    </div>
  )
}
