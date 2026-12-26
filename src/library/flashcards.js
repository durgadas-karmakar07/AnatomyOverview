// When a flashcard comes back: soon when it was not known, and after longer and longer breaks
// when it was (the boxes of Sebastian Leitner).
import { shuffled } from '../study/quiz.js'

const DAY = 86_400_000
/** Days until a card comes back, by box. */
export const WAITS = [0, 1, 3, 7, 16, 35]
/** Cards in one round. */
export const ROUND = 20

export function nextCard(card, knew, now) {
  const box = knew ? Math.min((card?.box ?? 0) + 1, WAITS.length - 1) : 0
  return { box, due: now + WAITS[box] * DAY }
}

export const isDue = (card, now) => !card || card.due <= now

/** The cards for a round: the ones that wait longest first, then new ones, in a mixed order. */
export function cardsToDo(entries, cards, now, random = Math.random) {
  const due = entries.filter(({ id }) => isDue(cards[id], now))
  const known = due.filter(({ id }) => cards[id]).sort((a, b) => cards[a.id].due - cards[b.id].due)
  const fresh = shuffled(
    due.filter(({ id }) => !cards[id]),
    random,
  )
  return shuffled([...known, ...fresh].slice(0, ROUND), random)
}
