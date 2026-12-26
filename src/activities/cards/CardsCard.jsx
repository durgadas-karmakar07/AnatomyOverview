// The card of the flashcards: choosing a deck, the question, the answer and the end.
import { useMemo, useState } from 'react'
import { IconCheck, IconRefresh } from '@tabler/icons-react'
import PartText from '../../components/PartText.jsx'
import { primaryButton, textButton } from '../../components/ui.js'
import { MARKS_DECK, deckFor, deckOfSet } from '../../library/decks.js'
import { ROUND, isDue } from '../../library/flashcards.js'
import { useLibrary } from '../../library/store.js'
import { QUIZZES } from '../../study/quizzes.js'
import { useViewer } from '../../viewer/store.js'
import { useCards } from './cardsState.js'

/** Every deck with cards in it: { place, title, cards, due }. */
function useDecks() {
  const index = useViewer((state) => state.index)
  const marks = useLibrary((state) => state.marks)
  const sets = useLibrary((state) => state.sets)
  const cards = useLibrary((state) => state.cards)
  const [now] = useState(() => Date.now())
  return useMemo(() => {
    if (!index) return []
    const places = [
      MARKS_DECK,
      ...sets.map(({ id }) => deckOfSet(id)),
      ...QUIZZES.map(({ id }) => id),
    ]
    return places.flatMap((place) => {
      const deck = deckFor(place, index, { marks, sets })
      if (!deck?.entries.length) return []
      const due = deck.entries.filter(({ id }) => isDue(cards[id], now)).length
      return [{ place, title: deck.title, due }]
    })
  }, [index, marks, sets, cards, now])
}

function Choose() {
  const { deck, place, start } = useCards()
  const decks = useDecks()
  const moveActivity = useViewer((state) => state.moveActivity)
  const due = decks.find((each) => each.place === place)?.due ?? 0
  return (
    <>
      <ul className="flex flex-wrap gap-1.5" aria-label="Deck">
        {decks.map((each) => (
          <li key={each.place}>
            <button
              type="button"
              aria-pressed={place === each.place}
              className="h-11 rounded-full border border-line-2 px-3 text-small text-text-body hover:text-text aria-pressed:border-accent aria-pressed:bg-accent-soft aria-pressed:text-accent md:h-8"
              onClick={() => moveActivity(each.place)}
            >
              {each.title}
            </button>
          </li>
        ))}
      </ul>
      {deck?.entries.length === 0 ? (
        <p className="mt-4 text-small text-text-muted">
          This deck has no cards yet. Save parts in the atlas first, or choose another deck.
        </p>
      ) : (
        <>
          <p className="mt-4 text-small text-text-muted">
            Look at the lit part, say its name, then turn the card. What you knew comes back
            tomorrow, then after longer and longer breaks; what you did not know comes back at once.
            {deck &&
              ` ${due} ${due === 1 ? 'card is' : 'cards are'} waiting; one round has up to ${ROUND}.`}
          </p>
          <button type="button" className={`${primaryButton} mt-4`} disabled={!due} onClick={start}>
            {deck && !due ? 'Nothing to do today' : 'Start'}
          </button>
        </>
      )}
    </>
  )
}

function Card() {
  const { phase, queue, step, tell, answer } = useCards()
  const part = useViewer((state) => state.index?.byId.get(queue[step].id))
  const latinFirst = useViewer((state) => state.studyMode === 'mbbs')
  const { name, latin } = queue[step]
  const [first, second] = latinFirst && latin ? [latin, name] : [name, latin]
  return (
    <>
      <p className="mb-3 text-small text-text-muted">
        Card {step + 1} of {queue.length}
      </p>
      <div aria-live="polite">
        {phase === 'ask' ? (
          <h3 className="font-serif text-brand font-medium text-text">
            What is the lit part called?
          </h3>
        ) : (
          <>
            <h3 className="font-serif text-title font-medium text-balance text-text">{first}</h3>
            {second && (
              <p className="mt-0.5 font-serif text-latin text-text-body italic">{second}</p>
            )}
          </>
        )}
      </div>
      {phase === 'ask' ? (
        <button type="button" className={`${primaryButton} mt-4`} onClick={tell}>
          Turn the card
        </button>
      ) : (
        <>
          <div className="mt-4 flex gap-2">
            <button type="button" className={textButton} onClick={() => answer(false)}>
              Not yet
            </button>
            <button type="button" className={primaryButton} onClick={() => answer(true)}>
              <IconCheck size={18} stroke={1.75} aria-hidden="true" />I knew it
            </button>
          </div>
          {part && <PartText part={part} brief />}
        </>
      )}
    </>
  )
}

function Done() {
  const { queue, known, choose, place } = useCards()
  const asked = new Set(queue.map(({ id }) => id)).size
  return (
    <>
      <h3 className="font-serif text-page font-medium text-text">
        {asked ? `${known} of ${asked} known` : 'Nothing to do today'}
      </h3>
      <p className="mt-2 text-ui text-text-body">
        {asked
          ? 'The cards you knew come back another day.'
          : 'Every card of this deck comes back later.'}
      </p>
      <button type="button" className={`${primaryButton} mt-5`} onClick={() => choose(place)}>
        <IconRefresh size={18} stroke={1.5} aria-hidden="true" />
        Another round
      </button>
    </>
  )
}

export default function CardsCard() {
  const phase = useCards((state) => state.phase)
  if (phase === 'choose') return <Choose />
  return phase === 'done' ? <Done /> : <Card />
}
