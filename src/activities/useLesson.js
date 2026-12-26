import { useMemo } from 'react'
import { parseLesson, stepsIn } from '../study/lessons.js'
import { useViewer } from '../viewer/store.js'

/** The open lesson with its steps in the body on screen, and the step that is shown. */
export function useLesson() {
  const at = useViewer((state) => state.activity?.at)
  const index = useViewer((state) => state.index)
  const place = useMemo(() => parseLesson(at), [at])
  const lesson = place?.lesson ?? null
  const steps = useMemo(() => (lesson && index ? stepsIn(lesson, index) : []), [lesson, index])
  const at0 = Math.min(place?.step ?? 0, Math.max(0, steps.length - 1))
  return { lesson, steps, at: at0, step: steps[at0] ?? null }
}
