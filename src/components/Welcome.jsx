// Three short tips for the first visit. They stand over the 3D view, which stays usable.
import { useState } from 'react'
import { IconHandFinger, IconSchool, IconStack2 } from '@tabler/icons-react'
import { STUDY_PATH } from '../lib/pages.js'
import { keepSaved, loadSaved } from '../lib/saved.js'
import { primaryButton, textButton } from './ui.js'

const KEY = 'ao.welcome'

const TIPS = [
  {
    icon: IconHandFinger,
    title: 'Turn the body',
    text: 'Drag to turn it, scroll or pinch to come closer. Click any part to see its name and read about it.',
  },
  {
    icon: IconStack2,
    title: 'Look inside',
    text: 'Move the Peel slider to take off one layer after another. Layers turns each one on or off, and the search finds every part.',
  },
  {
    icon: IconSchool,
    title: 'Study',
    text: 'Under Study you find guided journeys, picture cards and quizzes. Save parts and notes in your library.',
  },
]

export default function Welcome() {
  // Not over a view that a link brought in.
  const [open, setOpen] = useState(
    () =>
      typeof window !== 'undefined' &&
      !window.location.hash &&
      !loadSaved(KEY, (seen) => seen === true),
  )
  const [at, setAt] = useState(0)
  if (!open) return null
  const close = () => {
    keepSaved(KEY, true)
    setOpen(false)
  }
  const { icon: Icon, title, text } = TIPS[at]
  const last = at === TIPS.length - 1
  return (
    <section
      aria-label="First steps"
      className="glass absolute inset-x-3 bottom-3 z-10 rounded-float p-5 md:inset-x-auto md:right-6 md:bottom-[84px] md:w-[340px]"
    >
      <div aria-live="polite">
        <span
          aria-hidden="true"
          className="grid size-10 place-items-center rounded-control bg-accent-soft text-accent"
        >
          <Icon size={20} stroke={1.5} />
        </span>
        <h2 className="mt-3 font-serif text-brand font-medium text-text">{title}</h2>
        <p className="mt-1.5 text-ui text-text-body">{text}</p>
      </div>
      <div className="mt-4 flex items-center gap-2">
        <p className="flex-1 text-small text-text-muted">
          {at + 1} of {TIPS.length}
        </p>
        {last ? (
          <a href={STUDY_PATH} className={textButton} onClick={close}>
            Open Study
          </a>
        ) : (
          <button type="button" className={textButton} onClick={close}>
            Skip
          </button>
        )}
        <button
          type="button"
          className={primaryButton}
          onClick={() => (last ? close() : setAt(at + 1))}
        >
          {last ? 'Start' : 'Next'}
        </button>
      </div>
    </section>
  )
}
