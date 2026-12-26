// The text side of an animation: its phases, the parts at work, sourced text, and the others.
import PartText from '../../components/PartText.jsx'
import { textButton } from '../../components/ui.js'
import { MOTIONS, motionFor, motionParts, phaseAt, phaseParts } from '../../motion/motions.js'
import { useViewer } from '../../viewer/store.js'
import { SideFrame } from '../Frames.jsx'
import SelectedPart from '../SelectedPart.jsx'
import { useMotion } from './motionState.js'

function Phases({ motion, now }) {
  const index = useViewer((state) => state.index)
  return (
    <ol className="rounded-card border border-line bg-panel-2 p-1">
      {motion.phases.map((phase, i) => {
        const parts = index ? phaseParts(motion, phase, index) : []
        const names = [...new Map(parts.map((part) => [part.name, part])).values()]
        return (
          <li key={phase.name} className="border-b border-line last:border-0">
            <button
              type="button"
              aria-current={i === now ? 'step' : undefined}
              className="min-h-11 w-full rounded-control px-3 py-1.5 text-left text-ui text-text-body hover:text-text aria-[current=step]:text-accent md:min-h-9"
              onClick={() => {
                const next = motion.phases[i + 1]?.at ?? 1
                useMotion.getState().goTo(phase.at + (next - phase.at) * 0.45)
              }}
            >
              {phase.name}
            </button>
            {names.length > 0 && (
              <ul className="flex flex-wrap gap-1.5 px-3 pb-2.5" aria-label="Parts at work">
                {names.map(({ id, name }) => (
                  <li key={id}>
                    <button
                      type="button"
                      className="min-h-9 rounded-full bg-panel px-3 py-1 text-left text-small text-text-body hover:bg-line hover:text-text md:min-h-7"
                      onClick={() => useViewer.getState().select(id)}
                    >
                      {name}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </li>
        )
      })}
    </ol>
  )
}

export default function MotionSide() {
  const motion = motionFor(useViewer((state) => state.activity?.at))
  const index = useViewer((state) => state.index)
  const selected = useViewer((state) => state.selectedIds.length > 0)
  const moveActivity = useViewer((state) => state.moveActivity)
  const now = useMotion((state) => phaseAt(motion, state.share))
  if (selected) return <SelectedPart title={motion.title} />
  const about = index?.byId.get(motion.about) ?? null
  const missing = index !== null && motionParts(motion, index).moving.length === 0

  return (
    <SideFrame label="Animation" title={motion.title}>
      <p className="-mt-3 mb-4 text-small text-text-muted">{motion.rate}</p>
      {missing ? (
        <p className="text-small text-text-muted">This body has no parts for this animation.</p>
      ) : (
        <Phases motion={motion} now={now} />
      )}
      <p className="mt-3 text-micro text-text-muted">
        The movement is a simplified drawing made for learning. It is not a measurement.
      </p>
      {about && (
        <>
          <h3 className="mt-6 font-serif text-latin font-medium text-text">{about.name}</h3>
          <PartText part={about} brief />
        </>
      )}
      <h3 className="mt-7 mb-2 text-section text-text-muted uppercase">More animations</h3>
      <div className="flex flex-wrap gap-2">
        {MOTIONS.filter(({ id }) => id !== motion.id).map(({ id, title }) => (
          <button key={id} type="button" className={textButton} onClick={() => moveActivity(id)}>
            {title}
          </button>
        ))}
      </div>
    </SideFrame>
  )
}
