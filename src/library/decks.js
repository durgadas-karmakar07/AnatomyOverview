// What can be practised with flashcards: the saved parts, every study set and the topics of the
// quiz.
import { poolOf, topicPool } from '../study/quiz.js'
import { quizFor } from '../study/quizzes.js'

export const MARKS_DECK = 'marks'
export const deckOfSet = (id) => `set-${id}`

/** { title, layers, entries } for the place of a deck in a link, or null when it is gone. */
export function deckFor(place, index, { marks, sets }) {
  if (place === MARKS_DECK) {
    return { title: 'Saved parts', layers: [], entries: poolOf(index, [], marks) }
  }
  const set = sets.find(({ id }) => deckOfSet(id) === place)
  if (set) return { title: set.name, layers: [], entries: poolOf(index, [], set.parts) }
  const topic = quizFor(place)
  if (!topic) return null
  return { title: topic.title, layers: topic.layers, entries: topicPool(index, topic) }
}
