// What can take over the 3D view for a while. Each activity brings two parts, loaded when it is
// opened: `Side` stands in the details column (and in the reading sheet on phones), `Stage`
// lies over the 3D view. `quiet` ones hide the names, the search and the layers, which would
// give the answers away.
import { lazy } from 'react'

export const ACTIVITIES = {
  tour: {
    label: 'Lesson',
    Side: lazy(() => import('./tour/TourSide.jsx')),
    Stage: lazy(() => import('./tour/TourStage.jsx')),
  },
  quiz: {
    label: 'Quiz',
    quiet: true,
    Side: lazy(() => import('./quiz/QuizSide.jsx')),
    Stage: lazy(() => import('./quiz/QuizStage.jsx')),
  },
  cards: {
    label: 'Flashcards',
    quiet: true,
    Side: lazy(() => import('./cards/CardsSide.jsx')),
    Stage: lazy(() => import('./cards/CardsStage.jsx')),
  },
  motion: {
    label: 'Animation',
    Side: lazy(() => import('./motion/MotionSide.jsx')),
    Stage: lazy(() => import('./motion/MotionStage.jsx')),
  },
  diagram: {
    label: 'Diagram',
    Side: lazy(() => import('./diagram/DiagramSide.jsx')),
    Stage: lazy(() => import('./diagram/DiagramStage.jsx')),
  },
}
