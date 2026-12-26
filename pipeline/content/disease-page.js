// Turns the chosen sentences of an article into the story that is published with its page:
// the steps with their sentences, the body parts these name (with place in the sentence and
// role), the ways in and through the body, and the sources they come from.

import { roleOf } from './disease-roles.js'
import { LEAST_STEPS, chooseStory, therapiesIn } from './disease-story.js'

/** Each kind once, with the words that say it. */
const once = (list) => [...new Map(list.map(({ kind, words }) => [kind, { kind, words }])).values()]

function publishStep(source, step, sentences, about) {
  const routes = once(sentences.flatMap((sentence) => sentence.routes))
  const ways = once(sentences.flatMap((sentence) => sentence.ways))
  return {
    source,
    sentences: sentences.map(({ text, section, parts }) => ({
      text,
      section,
      ...(parts.length && {
        parts: parts.map((part) => ({
          at: part.at,
          words: part.words,
          ids: part.ids,
          role: roleOf(step, text, part, about),
          ...(part.near && { near: true }),
        })),
      }),
    })),
    ...(routes.length && { routes }),
    ...(ways.length && { ways }),
  }
}

const names = (sentences) =>
  sentences.some(({ parts, ways }) => parts.some(({ aside }) => !aside) || ways.length)
const treats = (sentences) =>
  sentences.some(
    ({ text }) => therapiesIn(text).length || /\b(?:medicines?|medications?|drugs?)\b/i.test(text),
  )

/**
 * The published story of a page, or null when the English article does not tell two steps.
 * `sentences`: { enwiki, simplewiki? } from articleSentences. The Simple English sentences of
 * a step are added when that article has some that show as much in 3D. `about` holds the parts
 * that Wikidata or the name of the page give it.
 */
export function storyOf(kind, sentences, { places, name, about }) {
  const told = chooseStory(kind, sentences.enwiki, { places, name })
  if (told.length < LEAST_STEPS) return null
  const simple = sentences.simplewiki?.length
    ? chooseStory(kind, sentences.simplewiki, { places, name, simple: true })
    : []
  return told.map(({ step, sentences: chosen }) => {
    const other = simple.find((each) => each.step === step)
    const says = step === 'treatment' ? treats : names
    const fits = other && (says(other.sentences) || !says(chosen))
    return {
      id: step,
      mbbs: publishStep('enwiki', step, chosen, about),
      ...(fits && { basic: publishStep('simplewiki', step, other.sentences, about) }),
    }
  })
}

/**
 * The parts a page without places in Wikidata is about: those of the step that says where it
 * starts or lives, else those of the other steps that the introduction (`named`) names too,
 * else all that its story names before the treatment.
 */
export function placesOfStory(story, named) {
  const idsOf = (wanted) => [
    ...new Set(
      (story ?? [])
        .filter(({ id }) => wanted(id))
        .flatMap(({ mbbs }) => mbbs.sentences.flatMap(({ parts = [] }) => parts))
        .filter(({ role }) => role !== 'place')
        .flatMap(({ ids }) => ids),
    ),
  ]
  const home = idsOf((id) => id === 'start' || id === 'home')
  if (home.length) return home
  const inside = idsOf((id) => id !== 'treatment' && id !== 'entry')
  const all = inside.length ? inside : idsOf((id) => id === 'entry')
  const both = all.filter((id) => named.has(id))
  return both.length ? both : all
}

/**
 * The body a page is about, when its first place exists in one body only: 'woman' for the
 * uterus, 'man' for the prostate. A part her body only lacks so far does not count.
 */
export function bodyOf([main], man, woman) {
  const inMan = new Map(man.map((structure) => [structure.id, structure]))
  const inWoman = woman.some((structure) => structure.id === main)
  if (inWoman) return inMan.has(main) ? null : 'woman'
  for (let s = inMan.get(main); s; s = inMan.get(s.parent)) {
    if (s.id === 'male-genital-system') return 'man'
  }
  return null
}
