// Runs the quiz in the 3D view: a click on a part is the answer to "Find it". On phones the card
// stands at the foot of the view.
import { useEffect } from 'react'
import { useViewer } from '../../viewer/store.js'
import { StageFrame } from '../Frames.jsx'
import { onPlainKey } from '../keys.js'
import QuizCard from './QuizCard.jsx'
import { useQuiz } from './quizState.js'

function useClicks() {
  useEffect(
    () =>
      useViewer.subscribe((state, previous) => {
        if (state.parts !== previous.parts) useQuiz.getState().prepare()
        const { selectedId } = state
        if (!selectedId || selectedId === previous.selectedId) return
        const { phase, questions, at, answer } = useQuiz.getState()
        useViewer.getState().select(null)
        if (phase === 'ask' && questions[at].kind === 'find') answer({ part: selectedId })
      }),
    [],
  )
}

/** 1 to 4 choose a name, Enter goes on. */
function onKey({ key, target }) {
  const { phase, questions, at, answer, next } = useQuiz.getState()
  const entry = phase === 'ask' ? questions[at].choices[Number(key) - 1] : null
  if (entry) answer({ entry })
  else if (key === 'Enter' && phase === 'told' && !target.closest?.('button, a')) next()
  else return false
  return true
}

export default function QuizStage() {
  const topic = useViewer((state) => state.activity?.at)
  const index = useViewer((state) => state.index)
  const title = useQuiz((state) => state.topic?.title)
  useClicks()
  useEffect(() => onPlainKey(onKey), [])

  // A new topic, or the other body, starts from the beginning.
  useEffect(() => {
    useQuiz.getState().choose(topic)
  }, [topic, index])

  return (
    <StageFrame label="Quiz" title={title}>
      <QuizCard />
    </StageFrame>
  )
}
