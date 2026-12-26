// Addresses of the study cards: their picture, their lesson in the atlas and a quiz.
import { EXPLORE_PATH } from '../lib/pages.js'
import { DATA_URL } from '../viewer/data.js'
import { lessonFor } from './lessons.js'
import { useProgress } from './progress.js'

const inAtlas = (activity, body) =>
  `${EXPLORE_PATH}#v=2${body === 'woman' ? '&body=woman' : ''}&do=${activity}`

export const lessonLink = (id, body) => inAtlas(`tour.${id}`, body)
export const quizLink = (id, body) => inAtlas(`quiz.${id}`, body)
export const motionLink = (id, body) => inAtlas(`motion.${id}`, body)

/** The picture of a card, rendered from our own models by pipeline/plates/render.js. */
export const plateUrl = (id, body) => new URL(`plates/${body}/${id}.webp`, DATA_URL).href

/** How much of a lesson was seen: { seen, total }. */
export function useSeen(id) {
  const steps = useProgress((state) => state.lessons[id])
  const total = lessonFor(id).steps.length
  return { seen: Math.min(steps?.length ?? 0, total), total }
}
