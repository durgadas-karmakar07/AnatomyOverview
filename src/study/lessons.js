// A lesson is what the Study page opens in the atlas: a guided journey, or a card of the
// catalogue, whose first step shows all its parts and the next ones each of them.
import { SECTIONS } from './catalogue.js'
import { JOURNEYS } from './journeys.js'
import { partsFor } from './parts.js'

const asStep = (step, { turn = 0, side = null }) => {
  const parts = step.parts ?? step
  return {
    about: step.about ?? parts[0],
    name: step.name ?? null,
    parts,
    side,
    turn: step.turn ?? turn,
  }
}

/** Left and right of the same thing are one step. */
function mergePairs(steps) {
  const known = new Map()
  for (const step of steps) {
    const key = (step.parts ?? step).map((id) => id.replace(/-(left|right)$/, '')).join('+')
    known.set(key, known.has(key) ? [...known.get(key), ...step] : step)
  }
  return [...known.values()]
}

/** The steps of a card: all of it, then each of its parts when there are several. */
function cardSteps(card) {
  const all = { ...asStep(card.parts, card), name: card.title }
  const each = mergePairs(card.steps ?? card.parts.map((part) => [part]))
  return each.length > 1 ? [all, ...each.map((step) => asStep(step, card))] : [all]
}

const LESSONS = new Map([
  ...SECTIONS.flatMap(({ cards }) => cards).map((card) => [
    card.id,
    { ...card, kind: 'card', steps: cardSteps(card) },
  ]),
  ...JOURNEYS.map((journey) => [
    journey.id,
    { ...journey, kind: 'journey', steps: journey.steps.map((step) => asStep(step, journey)) },
  ]),
])

export const lessonFor = (id) => LESSONS.get(id) ?? null

/** Reads the place in a lesson from a link: "blood.3" is the third step. */
export function parseLesson(at) {
  const [, id, step] = /^([\w-]+)(?:\.(\d+))?$/.exec(at ?? '') ?? []
  const lesson = lessonFor(id)
  return lesson ? { lesson, step: Math.max(0, Number(step ?? 1) - 1) } : null
}

export const lessonPlace = (id, step) => (step > 0 ? `${id}.${step + 1}` : id)

/** More names than this are a system, not a list to read. */
const MOST_MEMBERS = 40

/** The different things that light up, each once: [{ id, name }]; both sides count as one. */
function membersOf(parts, index) {
  const named = new Map()
  for (const id of parts) {
    const { name } = index.byId.get(id)
    if (!named.has(name)) named.set(name, { id, name })
  }
  return named.size > 1 && named.size <= MOST_MEMBERS ? [...named.values()] : []
}

/**
 * The steps of a lesson in one body: { name, latin, parts, turn, about, members }. `about` is
 * the structure the step's name and text belong to, or null when it stands for several.
 * Steps the body has no part for are left out.
 */
export function stepsIn(lesson, index) {
  return lesson.steps
    .map((step) => {
      const parts = partsFor(index, step.parts, step.side)
      const members = membersOf(parts, index)
      // A pattern like "tibialis-anterior-muscle-*" stands for one muscle on both sides.
      const about = index.byId.get(step.about) ?? (members.length ? null : index.byId.get(parts[0]))
      const several = step.name && members.length > 0 && !about?.hasContent
      return {
        parts,
        members,
        turn: step.turn,
        name: step.name ?? about?.name ?? '',
        latin: step.name ? null : (about?.latin ?? null),
        about: several ? null : (about ?? null),
      }
    })
    .filter(({ parts }) => parts.length)
}
