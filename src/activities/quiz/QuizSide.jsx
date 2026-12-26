import { SideFrame } from '../Frames.jsx'
import QuizCard from './QuizCard.jsx'
import { useQuiz } from './quizState.js'

/** The quiz in the details column. Phones have it on the 3D view (see QuizStage.jsx). */
export default function QuizSide() {
  const title = useQuiz((state) => state.topic?.title)
  return (
    <SideFrame label="Quiz" title={title}>
      <QuizCard />
    </SideFrame>
  )
}
