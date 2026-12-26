// What someone has studied, kept in this browser and, for people who sign in, in their account:
// the steps seen of each lesson and the results of each quiz.
import { create } from 'zustand'
import { keepSaved, loadSaved, onSavedElsewhere } from '../lib/saved.js'

export const PROGRESS_KEY = 'ao.progress'
const MOST_MISSED = 60
/** Lessons, and quizzes: more than the site will ever have. */
const MOST = 200

const isId = (text) => typeof text === 'string' && /^[a-z0-9][\w-]{0,79}$/i.test(text)
const count = (value, most) => (Number.isInteger(value) && value >= 0 ? Math.min(value, most) : 0)
const entries = (value) => (value && typeof value === 'object' ? Object.entries(value) : [])

/** The parts of a saved file that make sense. */
export function readProgress(saved) {
  const lessons = entries(saved?.lessons)
    .filter(([id, seen]) => isId(id) && Array.isArray(seen))
    .slice(0, MOST)
    .map(([id, seen]) => [
      id,
      [...new Set(seen.filter((n) => Number.isInteger(n) && n >= 0 && n < 60))],
    ])
  const quizzes = entries(saved?.quizzes)
    .filter(([id, result]) => isId(id) && result && typeof result === 'object')
    .slice(0, MOST)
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

/** Two progresses as one: every step seen and the best results of both. */
export function mergeProgress(mine, other) {
  const lessons = { ...mine.lessons }
  for (const [id, seen] of Object.entries(other.lessons)) {
    lessons[id] = [...new Set([...(lessons[id] ?? []), ...seen])]
  }
  const quizzes = { ...mine.quizzes }
  for (const [id, result] of Object.entries(other.quizzes)) {
    const own = quizzes[id]
    quizzes[id] = own
      ? {
          ...own,
          best: Math.max(own.best, result.best),
          times: Math.max(own.times, result.times),
        }
      : result
  }
  return { lessons, quizzes }
}

/** Only what is saved, without the functions of the store. */
export const plainProgress = ({ lessons, quizzes }) => ({ lessons, quizzes })

export const useProgress = create((set, get) => {
  const change = (patch) => {
    set(patch)
    keepSaved(PROGRESS_KEY, plainProgress(get()))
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

    /** Adds the progress of a file. */
    addProgress: (saved) => change(mergeProgress(plainProgress(get()), readProgress(saved))),

    /** Takes the place of everything saved. */
    replaceProgress: (saved) => change(readProgress(saved)),
  }
})

onSavedElsewhere(PROGRESS_KEY, readProgress, (progress) => useProgress.setState(progress))
