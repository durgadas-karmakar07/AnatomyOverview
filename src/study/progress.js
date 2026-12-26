// What someone has studied, kept in this browser: the steps seen of each lesson and the results
// of each quiz.
import { create } from 'zustand'
import { keepSaved, loadSaved } from '../lib/saved.js'

export const PROGRESS_KEY = 'ao.progress'
const MOST_MISSED = 60

const isId = (text) => typeof text === 'string' && /^[a-z0-9][\w-]{0,79}$/i.test(text)
const count = (value, most) => (Number.isInteger(value) && value >= 0 ? Math.min(value, most) : 0)
const entries = (value) => (value && typeof value === 'object' ? Object.entries(value) : [])

/** The parts of a saved file that make sense. */
export function readProgress(saved) {
  const lessons = entries(saved?.lessons)
    .filter(([id, seen]) => isId(id) && Array.isArray(seen))
    .map(([id, seen]) => [
      id,
      [...new Set(seen.filter((n) => Number.isInteger(n) && n >= 0 && n < 60))],
    ])
  const quizzes = entries(saved?.quizzes)
    .filter(([id, result]) => isId(id) && result && typeof result === 'object')
    .map(([id, result]) => [
      id,
      {
        best: count(result.best, 100),
        last: count(result.last, 100),
        times: count(result.times, 1e6),
        missed: (Array.isArray(result.missed) ? result.missed : [])
          .filter(isId)
          .slice(0, MOST_MISSED),
      },
    ])
  return { lessons: Object.fromEntries(lessons), quizzes: Object.fromEntries(quizzes) }
}

export const useProgress = create((set, get) => {
  const change = (patch) => {
    set(patch)
    const { lessons, quizzes } = get()
    keepSaved(PROGRESS_KEY, { lessons, quizzes })
  }
  return {
    ...loadSaved(PROGRESS_KEY, readProgress),

    /** A step of a lesson was on screen. */
    sawStep(id, step) {
      const { lessons } = get()
      const seen = lessons[id] ?? []
      if (!seen.includes(step)) change({ lessons: { ...lessons, [id]: [...seen, step] } })
    },

    /** A quiz is finished. `percent` is the share of right answers, `missed` the wrong ones. */
    finishedQuiz(id, percent, missed) {
      const { quizzes } = get()
      const before = quizzes[id] ?? { best: 0, times: 0 }
      const result = {
        best: Math.max(before.best, percent),
        last: percent,
        times: before.times + 1,
        missed: missed.slice(0, MOST_MISSED),
      }
      change({ quizzes: { ...quizzes, [id]: result } })
    },

    /** Adds the progress of a file: every step seen and the best results of both. */
    addProgress(saved) {
      const { lessons, quizzes } = get()
      const more = readProgress(saved)
      const steps = Object.entries(more.lessons).map(([id, seen]) => [
        id,
        [...new Set([...(lessons[id] ?? []), ...seen])],
      ])
      const results = Object.entries(more.quizzes).map(([id, result]) => {
        const mine = quizzes[id]
        return [id, mine ? { ...mine, best: Math.max(mine.best, result.best) } : result]
      })
      change({
        lessons: { ...lessons, ...Object.fromEntries(steps) },
        quizzes: { ...quizzes, ...Object.fromEntries(results) },
      })
    },

    /** Takes the place of everything saved, for deleting it all. */
    replaceProgress: (saved) => change(readProgress(saved)),
  }
})
