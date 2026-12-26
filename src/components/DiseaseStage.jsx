// Keeps the story of a disease page going, whichever panel is open: reads the file of the page,
// opens a page named by a link, and turns to the next step once the one on screen has been
// read. On phones it also shows the player as a small bar over the 3D view.
import { useEffect, useRef, useState } from 'react'
import { lessMotion } from '../lib/settings.js'
import { useDataFile } from '../viewer/content.js'
import { STEP_SECONDS } from '../viewer/diseaseMotion.js'
import { STEP_LABELS, readingTime } from '../viewer/diseaseStory.js'
import { useViewer } from '../viewer/store.js'
import { DiseaseButtons, DiseaseSteps } from './DiseaseControls.jsx'
import { DiseaseSentences } from './DiseaseSentences.jsx'

/** A finished step stays at least this long. */
const LEAST_REST = 1800

/** Opens the page and step that a link names, once the list of pages is there. */
function useLinkedDisease() {
  const pending = useViewer((state) => state.pendingDisease)
  const open = useViewer((state) => state.disease?.id)
  const indexStatus = useViewer((state) => state.indexStatus)
  const wanted = pending && pending.id !== open ? pending.id : null
  const list = useDataFile(wanted ? 'diseases/index.json' : null)

  useEffect(() => {
    if (!wanted || !list.data || indexStatus !== 'ready') return
    const page = list.data.pages.find(({ id }) => id === wanted)
    if (page) useViewer.getState().openDisease(page)
    else useViewer.setState({ pendingDisease: null })
  }, [wanted, list.data, indexStatus])
}

function useStoryClock() {
  const run = useViewer((state) => state.diseaseRun)
  const speed = useViewer((state) => state.diseaseSpeed)
  const reads = useViewer((state) => state.diseasePlaying && state.diseasePhase === 'read')
  const studied = useViewer((state) => state.diseasePlaying && state.selectedIds.length > 0)

  useEffect(() => {
    if (!reads) return
    const { diseasePlan, diseaseRead } = useViewer.getState()
    const still = lessMotion()
    // The sentences are read while things move, too.
    const already = still ? 0 : STEP_SECONDS * 1000
    const rest = Math.max(LEAST_REST, (readingTime(diseasePlan?.told) - already) / speed)
    const timer = setTimeout(diseaseRead, rest)
    return () => clearTimeout(timer)
  }, [reads, run, speed])

  // Someone who picks a part wants to study it.
  useEffect(() => {
    if (studied) useViewer.getState().pauseDisease()
  }, [studied])
}

/**
 * The sentences in the bar on phones. When there is more than fits, the end fades and a button
 * opens the rest; a new step starts at the top and folded again.
 */
function BarText({ told }) {
  const box = useRef(null)
  const [open, setOpen] = useState(false)
  const [isLong, setIsLong] = useState(false)

  useEffect(() => {
    const { scrollHeight, clientHeight } = box.current
    box.current.scrollTop = 0
    setIsLong(scrollHeight > clientHeight + 4)
  }, [told])

  return (
    <>
      <div
        ref={box}
        aria-live="polite"
        className={`mt-1.5 overflow-y-auto text-small text-text-body ${open ? 'max-h-[34vh]' : 'max-h-[60px]'} ${isLong && !open ? 'overflow-hidden [mask-image:linear-gradient(to_bottom,black_45%,transparent)]' : ''}`}
      >
        <DiseaseSentences told={told} />
      </div>
      {isLong && (
        <button
          type="button"
          aria-expanded={open}
          className="relative -mt-3 -mb-2.5 flex h-11 w-full items-center justify-center text-small font-medium text-accent"
          onClick={() => setOpen(!open)}
        >
          {open ? 'Show less' : 'Show all'}
        </button>
      )}
    </>
  )
}

/** The player on phones, above the card with the name of the page. */
function DiseaseBar() {
  const plan = useViewer((state) => (state.selectedIds.length ? null : state.diseasePlan))
  if (!plan) return null
  return (
    <section
      aria-label="Step by step"
      className="glass pointer-events-auto absolute inset-x-3 bottom-[88px] rounded-float px-3 pt-1 pb-2.5 md:hidden"
    >
      <DiseaseSteps compact />
      <div className="flex items-center gap-2">
        <DiseaseButtons compact />
        <h4 className="min-w-0 flex-1 text-right font-serif text-latin leading-tight font-medium text-text">
          {STEP_LABELS[plan.step]}
        </h4>
      </div>
      <BarText key={`${plan.id}.${plan.at}.${plan.told.mode}`} told={plan.told} />
    </section>
  )
}

export default function DiseaseStage() {
  const disease = useViewer((state) => state.disease)
  const tellDisease = useViewer((state) => state.tellDisease)
  const file = useDataFile(disease ? `diseases/${disease.id}.json` : null)
  useLinkedDisease()
  useStoryClock()

  useEffect(() => {
    if (disease && file.data) tellDisease(file.data)
  }, [disease, file.data, tellDisease])

  return (
    <div className="pointer-events-none absolute inset-0">
      <DiseaseBar />
    </div>
  )
}
