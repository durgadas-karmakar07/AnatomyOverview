// Shows the steps of a lesson in the 3D view, with the buttons to go through them.
import { useEffect, useState } from 'react'
import {
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerSkipBackFilled,
  IconPlayerSkipForwardFilled,
} from '@tabler/icons-react'
import { iconButton } from '../../components/ui.js'
import { lessMotion } from '../../lib/settings.js'
import { lessonPlace } from '../../study/lessons.js'
import { useProgress } from '../../study/progress.js'
import { useViewer } from '../../viewer/store.js'
import ActivityBar from '../ActivityBar.jsx'
import { coveredView } from '../covered.js'
import { useLesson } from '../useLesson.js'

/** How long a step stays while the lesson plays by itself. */
const STEP_MS = 9000
/** Room around a part, so that its neighbours can be seen; small parts get more. */
const FLIGHT = { margin: 1.5, least: 0.34 }

/** Lights up the step on screen, and remembers that it was seen. */
function useStepView({ lesson, step, at }) {
  const body = useViewer((state) => state.body)
  useEffect(() => {
    const viewer = useViewer.getState()
    if (!lesson) {
      // An old or mistyped link.
      viewer.closeActivity()
      viewer.showToast("This lesson isn't available.")
      return
    }
    if (lesson.only && lesson.only !== body) {
      viewer.setBody(lesson.only)
      return
    }
    if (!step) return
    const whole = Boolean(lesson.whole) && at === 0
    viewer.lightUp(step.parts, {
      layers: lesson.kind === 'journey' ? lesson.layers : [],
      flight: { ...FLIGHT, ...coveredView(), turn: step.turn, whole },
    })
    useProgress.getState().sawStep(lesson.id, at)
  }, [lesson, step, at, body])
}

export default function TourStage() {
  const { lesson, steps, at, step } = useLesson()
  const [playing, setPlaying] = useState(false)
  const studied = useViewer((state) => state.selectedIds.length > 0)
  useStepView({ lesson, step, at })
  const last = at >= steps.length - 1

  const go = (next) => {
    if (next < 0 || next >= steps.length) return
    useViewer.getState().moveActivity(lessonPlace(lesson.id, next))
  }

  useEffect(() => {
    if (!playing || studied) return
    const timer = setTimeout(() => (last ? setPlaying(false) : go(at + 1)), STEP_MS)
    return () => clearTimeout(timer)
  })

  useEffect(() => {
    const onKey = (event) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return
      if (event.target.closest?.('input, textarea, select, button, a, summary, dialog')) return
      if (event.key === 'ArrowRight') go(at + 1)
      else if (event.key === 'ArrowLeft') go(at - 1)
      else if (event.key === ' ') setPlaying((now) => !now)
      else return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (!lesson || !step) return null
  const several = steps.length > 1
  return (
    <div className="pointer-events-none absolute inset-0">
      <ActivityBar
        label={lesson.title}
        title={step.name}
        note={several ? `${lesson.title} · ${at + 1} of ${steps.length}` : 'Study card'}
      >
        {several && (
          <>
            <button
              type="button"
              aria-label="Previous step"
              title="Previous (←)"
              disabled={at === 0}
              className={`${iconButton} disabled:opacity-40`}
              onClick={() => go(at - 1)}
            >
              <IconPlayerSkipBackFilled size={16} aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label={playing ? 'Pause' : 'Play'}
              title={playing ? 'Pause (Space)' : 'Play (Space)'}
              className="grid size-11 shrink-0 place-items-center rounded-full bg-accent text-accent-ink transition-[filter,transform] duration-(--duration-fast) hover:brightness-108 active:scale-[0.97] md:size-9"
              onClick={() => {
                if (!playing && last) go(0)
                setPlaying(!playing)
              }}
            >
              {playing ? (
                <IconPlayerPauseFilled size={18} aria-hidden="true" />
              ) : (
                <IconPlayerPlayFilled size={18} aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              aria-label="Next step"
              title="Next (→)"
              disabled={last}
              className={`${iconButton} disabled:opacity-40`}
              onClick={() => go(at + 1)}
            >
              <IconPlayerSkipForwardFilled size={16} aria-hidden="true" />
            </button>
          </>
        )}
        {playing && !lessMotion() && (
          <span
            key={`${lesson.id}.${at}`}
            aria-hidden="true"
            className="absolute inset-x-4 bottom-0 h-0.5 origin-left animate-[fill-up_9s_linear] rounded-full bg-accent"
          />
        )}
      </ActivityBar>
    </div>
  )
}
