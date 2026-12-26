// The text side of a lesson: its numbered steps, and the sourced text of the one on screen.
import { useEffect, useRef } from 'react'
import { IconCheck, IconX } from '@tabler/icons-react'
import PartText from '../../components/PartText.jsx'
import { iconButton } from '../../components/ui.js'
import { lessonPlace } from '../../study/lessons.js'
import { useProgress } from '../../study/progress.js'
import { useViewer } from '../../viewer/store.js'
import SelectedPart from '../SelectedPart.jsx'
import { useLesson } from '../useLesson.js'

function Steps({ lesson, steps, at }) {
  const seen = useProgress((state) => state.lessons[lesson.id]) ?? []
  const list = useRef(null)

  // Only the list moves, never the page around it.
  useEffect(() => {
    const box = list.current
    const current = box?.children[at]
    if (current) box.scrollTop = current.offsetTop - box.clientHeight / 2 + current.offsetHeight / 2
  }, [at])

  return (
    <ol
      ref={list}
      className="relative mt-4 max-h-[232px] overflow-y-auto rounded-card border border-line bg-panel-2 p-1"
    >
      {steps.map((step, i) => (
        <li key={`${step.name}-${i}`}>
          <button
            type="button"
            aria-current={i === at ? 'step' : undefined}
            className="group flex min-h-11 w-full items-center gap-3 rounded-control px-2 text-left text-ui text-text-body hover:text-text aria-[current=step]:bg-accent-soft aria-[current=step]:text-accent md:min-h-9"
            onClick={() => useViewer.getState().moveActivity(lessonPlace(lesson.id, i))}
          >
            <span className="grid size-6 shrink-0 place-items-center rounded-full border border-line-2 text-micro tabular-nums group-aria-[current=step]:border-accent">
              {seen.includes(i) && i !== at ? (
                <IconCheck size={13} stroke={2} aria-label="Seen" />
              ) : (
                i + 1
              )}
            </span>
            <span className="min-w-0 flex-1 truncate">{step.name}</span>
          </button>
        </li>
      ))}
    </ol>
  )
}

/** The things that light up in a step that stands for several, each with its own text. */
function Members({ members }) {
  if (!members.length) return null
  return (
    <ul className="mt-4 flex flex-wrap gap-1.5" aria-label="Parts in this step">
      {members.map(({ id, name }) => (
        <li key={id}>
          <button
            type="button"
            className="min-h-9 rounded-full bg-panel-2 px-3 py-1 text-left text-small text-text-body hover:bg-line hover:text-text md:min-h-7"
            onClick={() => useViewer.getState().select(id)}
          >
            {name}
          </button>
        </li>
      ))}
    </ul>
  )
}

export default function TourSide() {
  const { lesson, steps, at, step } = useLesson()
  const selected = useViewer((state) => state.selectedIds.length > 0)
  const closeActivity = useViewer((state) => state.closeActivity)
  if (!lesson || !step) return <p className="text-small text-text-muted">Loading the lesson…</p>

  if (selected) return <SelectedPart title={lesson.title} />

  return (
    <>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-section text-text-muted uppercase">
            {lesson.kind === 'journey' ? 'Guided journey' : 'Study card'}
          </p>
          <h2 className="mt-2 font-serif text-brand font-medium text-balance text-text">
            {lesson.title}
          </h2>
        </div>
        <button
          type="button"
          aria-label={`Close: ${lesson.title}`}
          title="Close"
          className={`${iconButton} -mt-1 max-md:hidden`}
          onClick={closeActivity}
        >
          <IconX size={18} stroke={1.5} aria-hidden="true" />
        </button>
      </div>
      {steps.length > 1 && <Steps lesson={lesson} steps={steps} at={at} />}
      <div key={at} aria-live="polite" className="mt-6">
        {steps.length > 1 && step.name !== lesson.title && (
          <h3 className="font-serif text-page font-medium text-balance text-text">{step.name}</h3>
        )}
        {step.latin && (
          <p className="mt-1 font-serif text-latin text-text-body italic">{step.latin}</p>
        )}
        <Members members={step.members} />
        {step.about ? (
          <PartText part={step.about} brief />
        ) : (
          <p className="mt-4 text-small text-text-muted">
            Choose one of these parts to read about it.
          </p>
        )}
      </div>
    </>
  )
}
