// The round of the quiz that is being played.
import { create } from 'zustand'
import { useProgress } from '../../study/progress.js'
import { makeQuiz, randomFrom, resultOf, topicPool } from '../../study/quiz.js'
import { quizFor } from '../../study/quizzes.js'
import { canSeeParts, placeOfParts } from '../../viewer/sight.js'
import { useViewer } from '../../viewer/store.js'
import { coveredView } from '../covered.js'
import { showTopic } from '../topic.js'

/** Room around a lit part, so that its neighbours can be seen. */
const FLIGHT = { margin: 2, least: 0.45 }

export const useQuiz = create((set, get) => {
  const ask = (at) => {
    const { questions, topic } = get()
    set({ at, phase: 'ask' })
    const { kind, target } = questions[at]
    // A part that has to be found needs the whole topic.
    if (kind === 'find') showTopic(topic)
    else light(target, topic)
  }

  const light = (target, topic) =>
    useViewer.getState().lightUp(target.parts, {
      layers: topic.layers,
      flight: { ...FLIGHT, ...coveredView(0.42) },
    })

  return {
    topic: null,
    /** 'choose' before a round, 'load', 'ask', 'told' after an answer, 'done'. */
    phase: 'choose',
    kind: 'mixed',
    questions: [],
    answers: [],
    at: 0,

    /** Another topic, or the same again: back to the start. */
    choose(id) {
      set({ topic: quizFor(id), phase: 'choose', questions: [], answers: [], at: 0 })
      const { topic } = get()
      if (topic && useViewer.getState().index) showTopic(topic)
    },

    setKind: (kind) => set({ kind }),

    /** Starts a round once the models are there; `only` asks just these entries. */
    start(only = null) {
      const { topic, kind } = get()
      if (!topic) return
      set({ phase: 'load', answers: [], at: 0, wanted: only })
      showTopic(topic)
      get().prepare(kind)
    },

    /** Makes the questions as soon as every file of the topic has arrived. */
    prepare() {
      const { phase, topic, kind, wanted } = get()
      if (phase !== 'load') return
      const viewer = useViewer.getState()
      const pool = topicPool(viewer.index, topic)
      const ready = pool.every(({ parts }) => parts.every((id) => viewer.parts.has(id)))
      if (!pool.length || !ready) return
      const names = wanted && new Set(wanted.map(({ name }) => name))
      const asked = names ? pool.filter(({ name }) => names.has(name)) : pool
      const questions = makeQuiz({
        pool: asked.length > 3 ? asked : pool,
        kind,
        placeOf: ({ parts }) => placeOfParts(viewer, parts),
        canSee: ({ parts }) => canSeeParts(viewer, parts),
        random: randomFrom(Date.now()),
        count: names && asked.length > 3 ? asked.length : undefined,
      })
      set({ questions })
      ask(0)
    },

    /** An answer: a part that was clicked, a name that was chosen, or null for "show me". */
    answer({ part = null, entry = null }) {
      const { phase, questions, at, answers, topic } = get()
      if (phase !== 'ask') return
      const { target } = questions[at]
      const right = part ? target.parts.includes(part) : entry?.id === target.id
      const { index } = useViewer.getState()
      const said = part ? index.byId.get(part) : entry
      set({ phase: 'told', answers: [...answers, { right, said: said ?? null }] })
      light(target, topic)
    },

    next() {
      const { phase, at, questions, answers, topic } = get()
      if (phase !== 'told') return
      if (at + 1 < questions.length) {
        ask(at + 1)
        return
      }
      const { percent, missed } = resultOf(questions, answers)
      useProgress.getState().finishedQuiz(
        topic.id,
        percent,
        missed.map(({ id }) => id),
      )
      set({ phase: 'done' })
    },
  }
})
