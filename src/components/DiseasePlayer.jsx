// The story of a disease page, step by step next to the moving picture in the 3D view.
import { STEP_LABELS } from '../viewer/diseaseStory.js'
import { useViewer } from '../viewer/store.js'
import { DiseaseButtons, DiseaseSteps } from './DiseaseControls.jsx'
import { DiseaseSentences, DiseaseSource } from './DiseaseSentences.jsx'

/** What the drawing cannot say by itself, in plain words. */
function notesFor(plan, page) {
  const notes = [
    'The moving picture is a simplified drawing: colours, germs and cells are not to scale, and the ways are examples. The sentences come from the source above.',
  ]
  if (plan.example) notes.push('The article names no exact place; the arm is an example.')
  if (plan.movers.length && page.germs?.some(({ form }) => !form)) {
    notes.push('Where the source gives no shape for a germ, it is drawn as a plain symbol.')
  } else if (plan.movers.length && page.group === 'microbes' && !page.germs?.length) {
    notes.push('The article does not name single microbes here; they are drawn as plain dots.')
  }
  return notes
}

export default function DiseasePlayer() {
  const page = useViewer((state) => state.diseasePage)
  const plan = useViewer((state) => state.diseasePlan)
  const studyMode = useViewer((state) => state.studyMode)
  if (!page?.story || !plan) return null
  const { told, step } = plan

  return (
    <section
      aria-label={`${page.name}, step by step`}
      className="mt-4 rounded-card border border-line-2 bg-panel-2 p-3.5"
    >
      <DiseaseSteps />
      <div className="mt-2">
        <DiseaseButtons />
      </div>
      <div aria-live="polite">
        <h4 className="mt-4 font-serif text-brand font-medium text-text">{STEP_LABELS[step]}</h4>
        <DiseaseSentences told={told} className="mt-2 text-body text-text-body" />
      </div>
      {told.mode !== studyMode && (
        <p className="mt-2 text-micro text-text-muted">
          No Basic text for this step yet. Showing the MBBS text.
        </p>
      )}
      <div className="mt-3 space-y-1.5 border-t border-line pt-2.5">
        <DiseaseSource source={page.sources[told.source]} />
        {notesFor(plan, page).map((note) => (
          <p key={note} className="text-micro text-text-muted">
            {note}
          </p>
        ))}
      </div>
    </section>
  )
}
