// Chooses, for every disease page, the sentences of its article that tell the story shown in
// the 3D body: how it gets in or starts, how it spreads, what it does, how it is treated.
//
// Nothing is written here. A step holds one to three sentences exactly as they stand in the
// article, picked by the word rules in disease-rules.js: the heading they stand under, the
// words they use and the body parts they name. Sentences about history, statistics, studies,
// guidelines or other animals lose, and a sentence that leans on the one before it ("This is
// why ...") only comes together with that one. A step without a fitting sentence is left out.

import {
  ANIMALS,
  DIAGNOSIS_HEADINGS,
  INSTEAD,
  LEANS_ON,
  MINUS,
  NEGATED,
  OTHER_HEADINGS,
  PEOPLE,
  PREVENTED,
  ROUTES,
  RULES,
  SPECIAL,
  SPREADERS,
  SUPPOSED,
  STORIES,
  SYMBOLS,
  THERAPIES,
  TREATMENT_HEADINGS,
  WAYS,
  YEARS,
} from './disease-rules.js'

/** Every step id, for the checks of the published pages. */
export const STEP_IDS = Object.keys(RULES)

/** A story needs this many steps; a page with fewer gets none. */
export const LEAST_STEPS = 2

const CAUSES =
  /\b(infect\w*|diseases?|ulcers?|caus\w+|pathogen\w*|illness\w*|toxins?|abscess\w*)\b/i

const MOST_SENTENCES = 3
const MOST_LETTERS = 560

const plain = (text) => text.toLowerCase()
const withoutBrackets = (name) => plain(name).replace(/ \(.*\)$/, '')

const matchesIn = (table, text) =>
  Object.entries(table)
    .map(([kind, pattern]) => ({ kind, found: pattern.exec(text) }))
    .filter(({ found }) => found)
    .sort((a, b) => a.found.index - b.found.index)
    .map(({ kind, found }) => ({ kind, words: found[0] }))

/** The ways into the body a text names, in the order it names them. */
export const routesIn = (text) => matchesIn(ROUTES, text)

/** The ways through the body a text names. */
export const waysIn = (text) => matchesIn(WAYS, text)

/** The kinds of treatment a text names. */
export const therapiesIn = (text) => matchesIn(THERAPIES, text)

/** Whether a sentence can only be understood after the one before it. */
export const leansOnOther = (text) => LEANS_ON.test(text)

/** Whether a sentence is whole and clean enough to be shown at all. */
export function isWhole({ text, path, list }) {
  if (text.length < 32 || text.length > 360) return false
  if (!/^["“(]?\p{Lu}/u.test(text) || !/[.!?]["”)]?$/.test(text)) return false
  if (
    /\b(shown|listed|described|see) (below|above|here|also|table|figure)\b|\bas follows\b/i.test(
      text,
    )
  )
    return false
  if (path.some((heading) => OTHER_HEADINGS.test(heading))) return false
  if (list && (text.split(' ').length < 8 || /^[^,]+, which (is|are)\b/.test(text))) return false
  // A list of terms ("Hepatomegaly -enlarged liver", "Kaposi's sarcoma – a type of ...").
  if (/ -\w|^[^.,]{3,40} – (?:an?|the) /.test(text)) return false
  // Two sentences that the article runs together.
  if (/[a-z]{3,} ([A-Z][a-z]+ed|The|This|These|An?|In|It|However) [a-z]/.test(text)) return false
  // A bracket without its other half is a piece of a longer sentence.
  return (text.match(/\(/g) ?? []).length === (text.match(/\)/g) ?? []).length
}

/** The points for the headings a sentence stands under. */
function headingPoints(rule, { section, path }) {
  const points = (heading) =>
    Math.max(0, ...rule.where.filter(([pattern]) => pattern.test(heading)).map(([, n]) => n))
  const above = path.slice(0, -1).map((heading) => points(heading) * (rule.above ?? 0.6))
  return Math.max(points(section), ...above)
}

/** The points a sentence loses for what it talks about besides. */
function minusPoints(text, rule, name) {
  let points = 0
  for (const [cost, pattern] of [...MINUS, ...(rule.minus ?? [])]) {
    if (pattern.test(text)) points += cost
  }
  if (NEGATED.test(text)) points += rule.negated ?? -4
  if (PREVENTED.test(text)) points += rule.prevented ?? -4
  if (SPECIAL.test(text)) points += rule.special ?? -2
  if (ANIMALS.test(text) && !(rule.animals && PEOPLE.test(text))) points -= 8
  if (text.length > 260) points -= 2
  const symbols = (text.replace(/\([^)]*\)/g, '').match(SYMBOLS) ?? []).filter(
    (symbol) => !plain(name).includes(plain(symbol)),
  )
  return points - 1.5 * new Set(symbols).size
}

/** "Spreads from elsewhere to the liver" is another cancer, not one that leaves the liver. */
const comesHere = (text, parts, home) =>
  parts.some(
    ({ at, ids }) =>
      ids.some((id) => home.has(id)) &&
      /\b(to|into|in|reach\w*) (the |both )?$/i.test(text.slice(0, at)),
  )

/** "Heart failure is caused by heart attacks": the page itself is what is caused. */
function saysItsCause(text, short) {
  const at = plain(text).indexOf(short)
  // "A hemorrhagic stroke is caused by bleeding" tells of one kind, and what happens in it.
  if (at < 0 || !/^(?:.*,)? ?(?:the |an? )?$/i.test(text.slice(0, at))) return false
  return /^.{0,30}? (is|are|can be) (\S+ )?caused by\b/i.test(text.slice(at + short.length))
}

/**
 * How well a sentence fits a step: { score, parts, routes, ways }, or null when it does not.
 * `name` is the name of the page, `home` the parts a cancer starts in.
 */
export function judge(step, sentence, { places, name = '', home = new Set(), kind, simple }) {
  const rule = RULES[step]
  const { text } = sentence
  if (!isWhole(sentence) || YEARS.test(text) || rule.not.test(text)) return null
  // "Metastasis to the liver" is about cancers from elsewhere.
  if (step === 'spread' && sentence.path.some((heading) => /^metasta\w+ to\b/i.test(heading)))
    return null
  if (['spread', 'travel'].includes(step) && kind) {
    if (!(SPREADERS[kind] ?? SPREADERS.infection).test(text)) return null
  }
  // What an ordinary microbe does is told under "home" and "help".
  if (kind === 'microbe' && step === 'harm' && !CAUSES.test(text)) return null
  // A worm that may lead to a cancer is no effect of the cancer.
  if (kind === 'cancer' && step === 'harm' && /\b(\w*worms?|schistosom\w+)\b/i.test(text))
    return null

  // Simple English articles are short and often have no headings that tell.
  let score = Math.max(headingPoints(rule, sentence), simple ? 2 : 1)
  let must = false
  for (const [pattern, points, role] of rule.says) {
    if (!pattern.test(text)) continue
    score += points
    must ||= role === 'must'
  }
  if (!must) return null

  const parts = places.find(text)
  // Parts that only say where another one is count for nothing.
  const shown = parts.filter(({ aside }) => !aside || (aside === 'outside' && step === 'spread'))
  const routes = step === 'entry' ? routesIn(text) : []
  const ways = waysIn(text)
  if (step === 'entry' && !routes.length) return null
  if (rule.needs && !shown.length && !ways.length) return null
  if (!shown.length && rule.bare === false) return null
  if (step === 'spread' && comesHere(text, parts, home)) return null
  const short = withoutBrackets(name)
  // What causes the disease is not what the disease does.
  if (step === 'harm' && saysItsCause(text, short)) return null
  // A label at the front ("Brain stem: Tumours ...") has to name a part.
  const label = /^[^.,(]{3,40}: /.exec(text)
  if (label && !(parts[0]?.at < label[0].length)) return null

  score += shown.length ? rule.part * Math.min(4, shown.length) : rule.bare
  score += (rule.way ?? 0) * ways.length
  score += minusPoints(text, rule, name)
  if (step !== 'treatment' && sentence.path.some((heading) => TREATMENT_HEADINGS.test(heading)))
    score -= 4
  if (step !== 'spread' && sentence.path.some((heading) => DIAGNOSIS_HEADINGS.test(heading)))
    score -= 4
  if (sentence.list) score -= 1
  if (step === 'treatment' && plain(text).includes(short)) score += 1
  if (
    plain(text)
      .replace(/^(the|an?) /, '')
      .startsWith(short)
  ) {
    score += 1.5
    // The definition at the head of the article says best where it starts.
    if (step === 'start' && sentence.order < 3) score += 6
  }
  if (sentence.place === 0) score += 0.5
  return { score, parts, routes, ways }
}

/** What a sentence that only comes along names. */
const named = (step, text, { places }) => ({
  score: 0,
  parts: places.find(text),
  routes: step === 'entry' ? routesIn(text) : [],
  ways: waysIn(text),
})

/** Whether "It" at the start of a sentence can only be what the page is about. */
function isThePage(sentence, byOrder, name) {
  if (!/^it\b/i.test(sentence.text)) return false
  let before = sentence
  while (/^it\b/i.test(before.text)) {
    if (before.place === 0) return true
    before = byOrder.get(before.order - 1)
    if (!before || before.paragraph !== sentence.paragraph) return false
  }
  const short = withoutBrackets(name)
  return (
    plain(before.text)
      .slice(0, short.length + 5)
      .includes(short) || /^the (disease|infection|cancer|condition|illness)\b/i.test(before.text)
  )
}

/** A sentence with those before it that it cannot stand without, or null. */
function withContext(step, sentence, { byOrder, fitting, context }) {
  const rule = RULES[step]
  const list = [sentence]
  while (leansOnOther(list[0].text) && !isThePage(list[0], byOrder, context.name)) {
    const before = byOrder.get(list[0].order - 1)
    if (list.length >= MOST_SENTENCES) return null
    if (!before || before.paragraph !== list[0].paragraph) return null
    if (!isWhole(before) || context.used.has(before.text)) return null
    if (YEARS.test(before.text) || rule.not.test(before.text)) return null
    if (minusPoints(before.text, rule, context.name) < -4) return null
    list.unshift(fitting.get(before.order) ?? { ...before, ...named(step, before.text, context) })
  }
  return list
}

/**
 * The sentences of one step, in the order of the article, or an empty list. The best one
 * leads and brings the ones it leans on; others join when they add a body part or a way.
 */
function chooseSentences(step, byOrder, fitting, context) {
  const rule = RULES[step]
  // One that stands on its own goes before one that has to bring others along.
  const ranked = [...fitting.values()]
    .filter(({ score, text }) => score >= rule.least && !context.used.has(text))
    .map((sentence) => ({
      ...sentence,
      rank: sentence.score - (leansOnOther(sentence.text) ? 2 : 0),
    }))
    .sort((a, b) => b.rank - a.rank || a.order - b.order)
  const chosen = new Map()
  const known = new Set()
  const told = ({ text, parts, routes, ways }) => {
    const therapies = step === 'treatment' ? therapiesIn(text).map(({ kind }) => kind) : []
    // Another treatment is worth telling, the same one for another part is not.
    if (therapies.length) return therapies
    const shown = parts.filter(({ aside }) => !aside)
    return [...shown.flatMap(({ ids }) => ids), ...[...routes, ...ways].map(({ kind }) => kind)]
  }
  const lettersOf = (list) => list.reduce((sum, { text }) => sum + text.length, 0)
  let best = null
  for (const sentence of ranked) {
    if (chosen.size >= (rule.most ?? MOST_SENTENCES)) break
    if (best !== null && sentence.score < best - rule.near) break
    if (chosen.has(sentence.order)) continue
    if (chosen.size && !rule.repeats) {
      const all = told(sentence)
      const fresh = all.filter((what) => !known.has(what)).length
      // Of treatments, at least half have to be new.
      if (!fresh || (step === 'treatment' && fresh * 2 < all.length)) continue
    }
    const list = withContext(step, sentence, { byOrder, fitting, context })
    if (!list) continue
    const added = list.filter(({ order }) => !chosen.has(order))
    if (chosen.size + added.length > MOST_SENTENCES) continue
    if (lettersOf([...chosen.values(), ...added]) > MOST_LETTERS) continue
    best ??= sentence.score
    for (const each of added) {
      chosen.set(each.order, each)
      for (const what of told(each)) known.add(what)
    }
  }
  return [...chosen.values()].sort((a, b) => a.order - b.order)
}

/** Where a cancer starts: the part in its name, or the first one of its article. */
function homeOf(name, sentences, places) {
  const named = places.find(name)
  const [part] = named.length
    ? named
    : sentences
        .slice(0, 2)
        .flatMap(({ text }) => places.find(text))
        .filter(({ aside }) => !aside)
  return part?.ids ?? []
}

/**
 * The story of one article: [{ step, sentences: [{ text, section, parts, routes, ways }] }].
 * Every sentence goes to the step it fits best and is used once. `kind` is a key of STORIES,
 * `sentences` come from articleSentences, `simple` says that it is a Simple English article.
 */
export function chooseStory(kind, sentences, { places, name = '', simple = false }) {
  const steps = STORIES[kind]
  const instead = Object.entries(INSTEAD[kind] ?? {})
  const tried = [...instead.map(([, other]) => other), ...steps]
  const home = new Set(kind === 'cancer' ? homeOf(name, sentences, places) : [])
  const context = { places, name, simple, home, kind, used: new Set() }
  const byOrder = new Map(sentences.map((sentence) => [sentence.order, sentence]))
  // Where a paragraph tells of a hypothesis, every sentence of it does.
  const supposed = new Set(
    sentences.filter(({ text }) => SUPPOSED.test(text)).map(({ paragraph }) => paragraph),
  )
  const judged = new Map(tried.map((step) => [step, new Map()]))
  for (const sentence of sentences) {
    if (supposed.has(sentence.paragraph)) continue
    const verdicts = tried
      .map((step) => ({ step, verdict: judge(step, sentence, context) }))
      .filter(({ verdict }) => verdict)
      .map(({ step, verdict }) => ({ step, verdict, over: verdict.score - RULES[step].least }))
    const most = Math.max(...verdicts.filter(({ step }) => steps.includes(step)).map((v) => v.over))
    for (const { step, verdict, over } of verdicts) {
      judged.get(step).set(sentence.order, { ...sentence, ...verdict, fitsBest: over >= most })
    }
  }

  const story = new Map()
  const pick = (step, onlyBest) => {
    const fitting = [...judged.get(step)].filter(([, { fitsBest }]) => fitsBest || !onlyBest)
    const list = chooseSentences(step, byOrder, new Map(fitting), context)
    // Cells of a tumour that go nowhere in particular cannot be shown.
    const goes = ({ parts, ways }) =>
      ways.some((way) => way.kind === 'everywhere') ||
      parts.some(({ ids, aside }) => !aside && !ids.every((id) => home.has(id)))
    if (!list.length || (kind === 'cancer' && step === 'spread' && !list.some(goes))) return
    list.forEach(({ text }) => context.used.add(text))
    story.set(step, list)
  }
  for (const [step, other] of instead) {
    pick(step, false)
    if (!story.has(step)) pick(other, false)
  }
  for (const step of steps) if (!story.has(step)) pick(step, true)
  for (const step of steps) if (!story.has(step)) pick(step, false)
  return tried
    .filter((step) => story.has(step))
    .map((step) => ({ step, sentences: story.get(step) }))
}
