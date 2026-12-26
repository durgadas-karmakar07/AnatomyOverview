// The round of flashcards that is being played.
import { create } from 'zustand'
import { deckFor } from '../../library/decks.js'
import { cardsToDo } from '../../library/flashcards.js'
import { useLibrary } from '../../library/store.js'
import { quizFor } from '../../study/quizzes.js'
import { useViewer } from '../../viewer/store.js'
import { coveredView } from '../covered.js'
import { showTopic } from '../topic.js'

/** A card that was not known comes again in the same round, this often at most. */
const MOST_TIMES = 3

export const useCards = create((set, get) => {
  const show = (entry) => {
    const viewer = useViewer.getState()
    const { layers } = get().deck
    viewer.lightUp(entry.parts, {
      layers: layers.includes(viewer.index.layers.get(entry.parts[0])) ? layers : [],
      flight: { margin: 2, least: 0.45, ...coveredView(0.42) },
    })
  }

  return {
    /** The deck in the link, and what is in it: { title, layers, entries }. */
    place: '',
    deck: null,
    /** 'choose', 'ask', 'told' (the answer shows) or 'done'. */
    phase: 'choose',
    queue: [],
    step: 0,
    /** How many cards were known at the first go. */
    known: 0,

    choose(place) {
      const { index } = useViewer.getState()
      const deck = index ? deckFor(place, index, useLibrary.getState()) : null
      set({ place, deck, phase: 'choose', queue: [], step: 0, known: 0 })
      const topic = quizFor(place)
      if (index && topic) showTopic(topic)
    },

    start() {
      const { deck } = get()
      if (!deck) return
      const queue = cardsToDo(deck.entries, useLibrary.getState().cards, Date.now())
      set({ queue, step: 0, known: 0, phase: queue.length ? 'ask' : 'done' })
      if (queue.length) show(queue[0])
    },

    tell() {
      if (get().phase === 'ask') set({ phase: 'told' })
    },

    answer(knew) {
      const { phase, queue, step, known } = get()
      if (phase !== 'told') return
      const entry = queue[step]
      const seen = queue.slice(0, step + 1).filter(({ id }) => id === entry.id).length
      useLibrary.getState().answerCard(entry.id, knew)
      const next = knew || seen >= MOST_TIMES ? queue : [...queue, entry]
      const done = step + 1 >= next.length
      set({
        queue: next,
        step: step + 1,
        known: known + (knew && seen === 1 ? 1 : 0),
        phase: done ? 'done' : 'ask',
      })
      if (!done) show(next[step + 1])
    },
  }
})
