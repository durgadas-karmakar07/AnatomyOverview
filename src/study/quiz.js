// Makes the questions of a quiz from the parts of the body on screen. No 3D in here: where a part
// lies and whether it can be seen come in as functions, so it can be tested as plain data.

export const QUESTIONS = 10
export const KINDS = ['mixed', 'find', 'name']
/** A name that stands for more parts than this is a system, not a thing to point at. */
const MOST_PARTS = 40
/** So is a name like these: what lies in a cavity would be a wrong answer. */
const NO_THING = /\b(system|cavity|division)\b/i
const CHOICES = 4
/** Wrong names are taken from this many neighbours. */
const NEAR = 8

/** The same numbers for the same seed (mulberry32), so that tests can repeat a quiz. */
export function randomFrom(seed) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function shuffled(list, random) {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/**
 * Everything a quiz can ask in these layers: [{ id, name, latin, parts }]. Left and right of the
 * same thing are one entry, and a click on either is right. `only` limits it to these parts.
 */
export function poolOf(index, layers, only = null) {
  const wanted = new Set(layers)
  const chosen = only ? new Set(only) : null
  const named = new Map()
  for (const structure of index.byId.values()) {
    const { id, name, latin } = structure
    if (!chosen && !structure.hasContent) continue
    if (chosen && !structure.mesh) continue
    const parts = structure.mesh ? [id] : index.ownParts(id)
    if (!parts.length || parts.length > MOST_PARTS) continue
    if (!chosen && (index.innerDetails.has(id) || NO_THING.test(name))) continue
    if (chosen ? !chosen.has(id) : !parts.every((part) => wanted.has(index.layers.get(part))))
      continue
    const known = named.get(name)
    if (known) known.parts.push(...parts)
    else named.set(name, { id, name, latin: latin ?? null, parts: [...parts] })
  }
  return [...named.values()]
}

const isLeftOut = (index, { leaveOut = [] }, id) => leaveOut.includes(index.byId.get(id).kind)

/** What a topic (see quizzes.js) asks: everything in its layers but the kinds it leaves out. */
export const topicPool = (index, topic) =>
  poolOf(index, topic.layers).filter(
    ({ parts }) => !parts.every((id) => isLeftOut(index, topic, id)),
  )

/** The view of a topic: the parts that fill it, and the lymph nodes that are not shown. */
export function topicView(index, topic) {
  const shown = topic.frame ? index.partsUnder(topic.frame) : []
  const small = topic.leaveOut?.includes('lymph') ? [...index.layers.keys()] : []
  return {
    ids: shown.filter((id) => topic.layers.includes(index.layers.get(id))),
    hidden: small.filter((id) => index.byId.get(id).kind === 'lymph'),
  }
}

const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

/** Four names for a lit part: its own and those of near parts that do not hold it. */
export function choicesFor(target, pool, placeOf, random) {
  const own = new Set(target.parts)
  const here = placeOf(target)
  const others = pool
    .filter((each) => each !== target && !each.parts.some((part) => own.has(part)))
    .map((each) => ({ each, far: here ? distance(here, placeOf(each) ?? [9, 9, 9]) : random() }))
    .sort((a, b) => a.far - b.far)
    .slice(0, NEAR)
    .map(({ each }) => each)
  return shuffled([target, ...shuffled(others, random).slice(0, CHOICES - 1)], random)
}

/**
 * The questions of one round: [{ kind: 'find' | 'name', target, choices }]. `canSee(entry)` says
 * whether a part can be clicked from outside; one that cannot is asked by name instead.
 */
export function makeQuiz({ pool, kind = 'mixed', placeOf, canSee, random, count = QUESTIONS }) {
  const targets = shuffled(pool, random).slice(0, count)
  return targets.flatMap((target, i) => {
    const choices = choicesFor(target, pool, placeOf, random)
    const canName = choices.length > 1
    const wish = kind === 'mixed' ? (i % 2 ? 'name' : 'find') : kind
    const asked = wish === 'find' && canSee(target) ? 'find' : canName ? 'name' : 'find'
    return [{ kind: asked, target, choices: asked === 'name' ? choices : [] }]
  })
}

/** The result in whole percent, and the ids of what was missed. */
export function resultOf(questions, answers) {
  const right = answers.filter((answer) => answer.right).length
  return {
    right,
    total: questions.length,
    percent: questions.length ? Math.round((right / questions.length) * 100) : 0,
    missed: questions.filter((_, i) => !answers[i]?.right).map(({ target }) => target),
  }
}
