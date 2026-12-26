// What the moving picture of a disease page shows at each step. Everything comes from the page:
// the body parts its sentences name, the role these have there (start, target, way), the routes
// in and the ways through the body the sentences speak of, and the form of the germs. What a
// sentence does not say is not shown. No three.js in here, so it can be tested as plain data.

export const STEP_LABELS = {
  home: 'Where it lives',
  help: 'How it helps',
  entry: 'How it gets in',
  start: 'Where it starts',
  spread: 'How it spreads',
  travel: 'How it travels',
  harm: 'What it does',
  treatment: 'How it is treated',
}

/** Shorter names for the row of steps. */
export const STEP_NAMES = {
  home: 'Home',
  help: 'Help',
  entry: 'Entry',
  start: 'Start',
  spread: 'Spread',
  travel: 'Travel',
  harm: 'Effect',
  treatment: 'Treatment',
}

/**
 * One calm colour per kind of page. They differ from the tissues in lightness as well as in
 * hue, so they can be told apart without seeing red and green.
 */
export const STORY_COLOURS = {
  infections: '#b7cc48',
  cancers: '#8246cf',
  heart: '#2f86e0',
  other: '#f2b23e',
  'cancer-basics': '#8246cf',
  microbes: '#5ce0c8',
}

/** The skin is one group in the data; an article just calls it skin. */
export const SKIN = 'regions-of-human-body'

/** Groups that cover others, from the outside in: they turn to glass over what lies below. */
const DEPTH = { skin: 3, fasciae: 3, muscles: 2, skeleton: 1 }

/** The layers that show the way, as faint glass. */
const WAY_LAYERS = {
  blood: ['arteries', 'veins', 'heart'],
  nerves: ['nerves', 'brain'],
  lymph: ['lymphatic'],
  air: ['respiratory'],
  food: ['digestive'],
}

/** Layers that reach through the whole body; many parts of one are a system, not an organ. */
const WIDE = new Set([...Object.keys(DEPTH), 'arteries', 'veins', 'nerves', 'lymphatic'])
const SYSTEM_PARTS = 30

/** The layers whose systems are themselves the road of a way. */
const ROADS = { blood: ['arteries', 'veins'], nerves: ['nerves'], lymph: ['lymphatic'] }

/** Steps in which something moves from one place to another. */
const MOVING = new Set(['entry', 'spread', 'travel'])

// Only a sentence that speaks of a cure: "effectively treated" does not promise that nothing stays.
const CURED = /\b(?:cured?|curable|clears?)\b/i
// "None of the medications can clear it", "can only be cured with a transplant".
const CURE_DENIED = /\b(?:none|no|not|never|cannot|can't|nor|neither|only|without)\b/i
// "If treated early, it can be cured": some are, some are not.
const CURE_DEPENDS = /\b(?:if|when|unless|provided|sometimes|may|might|some)\b/i
const NOT_CURED =
  /\b(?:no (?:\w+ )?(?:cure|treatment)|not curative|hope of a cure|prevent\w*|slow|palliative|supportive|symptom\w*|rehabilitation|management)\b/i
const LUMPS = /\b(?:tumou?rs?|metasta\w+|secondary)\b/i

/** What a step tells in a study mode; a step without Simple English shows the full text. */
export function toldOf(step, mode) {
  if (!step) return null
  const shown = step[mode] ? mode : 'mbbs'
  return step[shown] ? { ...step[shown], mode: shown } : null
}

/**
 * Where the data files more under a name than an article means by it: things live in the
 * digestive tract, not in the liver, and the breasts are listed with the genital organs.
 */
const NARROWER = {
  'digestive-system': 'digestive-canal',
  'female-genital-system': 'female-internal-genitalia',
  'male-genital-system': 'male-internal-genitalia',
}

/** The parts of the model a structure of a sentence stands for. */
function partsOf(index, wanted) {
  const id = index.byId.has(NARROWER[wanted]) ? NARROWER[wanted] : wanted
  if (index.byId.get(id)?.mesh) return [id]
  return index.byId.has(id) ? index.ownParts(id) : []
}

/** The body parts a step names, each once: [{ key, ids, role, near, parts, system, depth }]. */
function namedIn(told, index) {
  const groups = new Map()
  for (const sentence of told?.sentences ?? []) {
    for (const { ids, role, near } of sentence.parts ?? []) {
      // Named only to say where something else is.
      if (role === 'place') continue
      const key = ids.join('+')
      const known = groups.get(key)
      if (known) {
        // Named as the start and again later: it is where things start.
        if (role === 'start') known.role = 'start'
        known.near &&= Boolean(near)
        continue
      }
      const parts = [...new Set(ids.flatMap((id) => partsOf(index, id)))]
      if (!parts.length) continue
      const depths = parts.map((id) => DEPTH[index.layers.get(id)] ?? 0)
      const system = parts.length > SYSTEM_PARTS && WIDE.has(index.layers.get(parts[0]))
      groups.set(key, { key, ids, role, near: Boolean(near), parts, system, depth: 0 })
      groups.get(key).depth = Math.min(...depths)
    }
  }
  // A part that several names cover goes to the narrowest one ("liver" before "organs").
  const taken = new Set()
  return [...groups.values()]
    .sort((a, b) => a.parts.length - b.parts.length)
    .map((group) => {
      const parts = group.parts.filter((id) => !taken.has(id))
      parts.forEach((id) => taken.add(id))
      return { ...group, parts }
    })
    .filter(({ parts }) => parts.length)
}

const unique = (list) => [...new Set(list)]
const kindsOf = (list) => unique((list ?? []).map(({ kind }) => kind))

/** How far treatment lets the picture fade: 0 is gone, 1 is unchanged. By its sentences only. */
export function reliefOf(told) {
  const each = (told?.sentences ?? []).map(({ text }) => {
    const denied = CURED.test(text) && CURE_DENIED.test(text)
    if (NOT_CURED.test(text) || denied) return 0.6
    return CURED.test(text) && !CURE_DEPENDS.test(text) ? 0 : 0.3
  })
  if (each.includes(0.6)) return 0.6
  return each.includes(0) ? 0 : 0.3
}

/** The parts of the body on screen that the page itself is about. */
const homeOf = (page, index) => unique((page.structures ?? []).flatMap((id) => partsOf(index, id)))

/** A group that is not named by the step on screen: { key, ids, parts, ... } as in namedIn. */
function groupOf(ids, parts, index) {
  const layers = parts.map((id) => index.layers.get(id))
  return {
    key: ids.join('+'),
    ids,
    parts,
    near: false,
    system: parts.length > SYSTEM_PARTS && WIDE.has(layers[0]),
    depth: Math.min(...layers.map((layer) => DEPTH[layer] ?? 0)),
  }
}

/**
 * "The rectum of the gastrointestinal tract", "bowel cancer": of a wide name that holds the
 * organ of a cancer page, only that organ counts.
 */
function narrowed(groups, home, index) {
  const own = new Set(home)
  if (!own.size) return groups
  return groups
    .map((group) => {
      const all = new Set(group.ids.flatMap((id) => partsOf(index, id)))
      const isWider = all.size > own.size && home.every((id) => all.has(id))
      if (!isWider) return group
      return { ...group, parts: group.parts.filter((id) => own.has(id)), system: false }
    })
    .filter(({ parts }) => parts.length)
}

/** Whether a group is stained in its step: not a way, a name only, or where germs came in. */
const isStained =
  (step) =>
  ({ role }) =>
    role === 'target' || (role === 'start' && step !== 'entry')

// Places on the outside that contact can bring germs to.
const OPENINGS = /^(?:eye|nose|external-nose|mouth)$/
const OF_ANOTHER = /\b(?:from|of) (?:the |an? |their )?$/i
const ON_SKIN = /\b(?:skin|wounds?|sores?|lesions?|cuts?|bites?|scratch\w*)\b/i
const BY_MOUTH = /\boral[–-]oral\b/i

/**
 * Where each route enters: { key, tube } for nose and mouth, { key, mark } for a place of
 * LANDMARKS. Contact enters where its sentence says, at the eyes, say; the arm is only an
 * example for skin, and for a page that names nothing else.
 */
function doorsOf(told, routes) {
  const doors = new Map()
  const add = (key, door = {}) => doors.set(key, { key, ...door })
  for (const kind of routes) {
    if (kind === 'air' || kind === 'food') add(kind, { tube: kind })
    else if (kind === 'sex') add(kind, { mark: 'pelvis' })
    else if (kind !== 'contact') add('arm', { mark: 'arm' })
  }
  if (!routes.includes('contact')) return [...doors.values()]
  const said = (told.routes ?? []).find(({ kind }) => kind === 'contact').words
  const sentences = told.sentences.filter(({ text }) => text.includes(said))
  for (const { text, parts = [] } of sentences) {
    for (const { at, ids } of parts) {
      if (!OPENINGS.test(ids[0]) || OF_ANOTHER.test(text.slice(0, at))) continue
      add(ids[0], { mark: ids[0].replace('external-', '') })
    }
    if (BY_MOUTH.test(text)) add('mouth', { mark: 'mouth' })
    if (ON_SKIN.test(text)) add('arm', { mark: 'arm' })
  }
  if (!doors.size) add('arm', { mark: 'arm' })
  return [...doors.values()]
}

// "The virus is subsequently absorbed into the blood": not yet the way of what was told before.
const AFTERWARDS = /\b(?:subsequently|then|later|afterwards?|finally|eventually)\b/i

/** The ways that lead to each group: Map(key -> kinds), by the sentences that name both. */
function waysTo(told) {
  const found = new Map()
  const known = new Set()
  for (const { text, parts = [] } of told.sentences) {
    const here = kindsOf((told.ways ?? []).filter(({ words }) => text.includes(words)))
    here.forEach((kind) => known.add(kind))
    if (!AFTERWARDS.test(text)) {
      for (const kinds of found.values()) here.forEach((kind) => kinds.add(kind))
    }
    for (const { ids } of parts) {
      const key = ids.join('+')
      if (!found.has(key)) found.set(key, new Set(known))
    }
  }
  return found
}

/** The forms of the germs, at most four, each as { kind, form }. */
function formsOf(page) {
  const forms = new Map()
  for (const { kind, form } of page.germs ?? []) forms.set(`${kind}:${form}`, { kind, form })
  return [...forms.values()].slice(0, 4)
}

/** What moves in a page: germs, cells of a tumour, or grains (a clot, a protein). */
function moversOf(page) {
  if (page.group === 'cancers' || page.group === 'cancer-basics') return [{ kind: 'cell' }]
  const germs = formsOf(page)
  if (germs.length) return germs
  // Microbes that the article does not tell apart are plain dots.
  return page.group === 'infections' ? [] : [{ kind: 'grain' }]
}

/**
 * The plan of one step.
 * @param {object} page a file of diseases/
 * @param {number} at the number of the step, from 0
 * @param {'basic' | 'mbbs'} mode the depth of the text on screen
 * @param {object} index the index of the body on screen
 * @returns {object | null}
 *   step, colour, groups (named parts with role, and whether they are glass), marked, layers,
 *   routes in, ways, doors, movers with where they come from, lumps (tumours grow in `first`),
 *   stain (what of the picture lasts), relief (treatment)
 */
export function planOf(page, at, mode, index) {
  const step = page.story?.[at]
  const told = toldOf(step, mode)
  if (!told) return null
  const cancer = page.group === 'cancers' || page.group === 'cancer-basics'
  const home = homeOf(page, index)
  let groups = namedIn(told, index)
  if (cancer) {
    // What a cancer spreads to is as wide as its sentence says.
    const isGoal = ({ role }) => step.id === 'spread' && role !== 'start'
    groups = [
      ...groups.filter(isGoal),
      ...narrowed(
        groups.filter((group) => !isGoal(group)),
        home,
        index,
      ),
    ]
  }
  if (MOVING.has(step.id)) {
    const waysBy = waysTo(told)
    groups = groups.map((group) => ({ ...group, ways: [...(waysBy.get(group.key) ?? [])] }))
  }

  const first = cancer ? planStart(page, mode, index, home) : []
  // The organ that the cells leave is shown, even when only its name stands in another step.
  if (step.id === 'spread' && !groups.some(({ role }) => role === 'start')) {
    const known = new Set(groups.flatMap(({ parts }) => parts))
    groups.push(...first.filter(({ parts }) => !parts.some((id) => known.has(id))))
  }

  // Treatment lets the picture of the step before fade; what it names itself only shows solid.
  const before = at > 0 ? planOf(page, at - 1, mode, index) : null
  if (step.id === 'treatment') {
    const own = groups.map((group) => ({ ...group, role: 'named' }))
    const earlier = before?.stain?.groups ?? []
    const known = new Set(earlier.flatMap(({ parts }) => parts))
    groups = [
      ...earlier.map((group) => ({ ...group, role: 'healing', was: before.stain.step })),
      ...own
        .map((group) => ({ ...group, parts: group.parts.filter((id) => !known.has(id)) }))
        .filter(({ parts }) => parts.length),
    ]
  }

  // Help that names no place happens where the microbes live.
  if (step.id === 'help' && !groups.length) groups = homesIn(page, at, mode, index, groups)

  const routes = step.id === 'entry' ? kindsOf(told.routes) : []
  const ways = MOVING.has(step.id) ? kindsOf(told.ways) : []
  const lasting = groups.filter(isStained(step.id))

  // A step that names no part shows where the story stands, or what the page is about.
  if (!groups.length && !routes.length && (cancer || !ways.length)) {
    const stays = step.id === 'harm' ? (before?.stain?.groups ?? []) : []
    groups = stays.length
      ? stays.map((group) => ({ ...group, role: 'start' }))
      : home.length
        ? [{ ...groupOf(page.structures, home, index), role: 'named' }]
        : []
  }

  const least = Math.min(...groups.map(({ depth }) => depth))
  groups = groups.map((group) => ({ ...group, glass: group.depth > least || group.depth === 3 }))

  // Nerves that things travel along are the road, not the place they go to.
  const road = ways.flatMap((way) => ROADS[way] ?? [])
  groups = groups.map((group) => ({
    ...group,
    road: group.system && road.includes(index.layers.get(group.parts[0])),
  }))
  const starts = groups.filter(({ role }) => role === 'start')
  const reached = groups.filter(({ role, road: isRoad }) => role === 'target' && !isRoad)
  // A step that does not say where things come from goes on from the steps before, unless
  // those have already told of the same goal: then it tells the whole way from the door.
  const goals = new Set(reached.map(({ key }) => key))
  const origin = starts.length
    ? starts
    : (before?.reached ?? []).filter(({ key }) => !goals.has(key))
  const settled =
    step.id === 'harm' || step.id === 'treatment'
      ? settledIn(page, at, mode, index, groups)
      : step.id === 'help'
        ? homesIn(page, at, mode, index, groups)
        : []
  const text = told.sentences.map((sentence) => sentence.text).join(' ')
  const doors = step.id === 'entry' ? doorsOf(told, routes) : (before?.doors ?? [])
  const solid = first.length ? first.some(({ system, ids }) => !system || ids.includes(SKIN)) : null

  const shownWays = [
    ...ways,
    ...(routes.includes('air') ? ['air'] : []),
    ...(routes.includes('food') ? ['food'] : []),
    ...(ways.includes('everywhere') && !ways.some((way) => way in WAY_LAYERS) && !cancer
      ? ['blood']
      : []),
  ]
  const layers = unique([
    'skin',
    ...groups.flatMap(({ parts }) => parts.map((id) => index.layers.get(id))),
    ...shownWays.flatMap((way) => WAY_LAYERS[way] ?? []),
  ])

  return {
    id: page.id,
    at,
    step: step.id,
    told,
    colour: colourOf(page, step.id),
    groups,
    marked: groups.flatMap(({ parts }) => parts),
    layers,
    routes,
    ways,
    origin: MOVING.has(step.id) ? origin : [],
    // Where the routes enter, also for a spread that names no place it starts from.
    doors,
    // What the step leaves behind, for the steps that go on from it.
    stain: lasting.length ? { step: step.id, groups: lasting } : (before?.stain ?? null),
    // Both ends in the gut, or both in the airways: the way stays inside.
    tube: tubeOf(index, origin, reached),
    first,
    // Where the story has got to, for a next step that does not say where it comes from.
    reached: reached.length ? reached : starts.length ? starts : (before?.reached ?? []),
    settled,
    movers:
      MOVING.has(step.id) || step.id === 'home' || step.id === 'help' || settled.length
        ? moversOf(page)
        : [],
    calm: page.group === 'microbes' && (step.id === 'home' || step.id === 'help'),
    // Lumps grow only where a solid tumour is told of: not in leukaemia, which starts in marrow.
    lumps: cancer && (solid ?? LUMPS.test(text)) && step.id !== 'harm',
    relief: step.id === 'treatment' ? reliefOf(told) : null,
    // The article says "a bite" or "a wound", not where: the picture shows one example.
    example:
      (step.id === 'entry' && doors.some(({ mark }) => mark === 'arm')) ||
      (cancer && step.id !== 'harm' && first.some(({ ids }) => ids.includes(SKIN))),
  }
}

/**
 * Where microbes are while they help: in what the step names of their home, or in the whole home.
 * Another organ it names ("influence brain function") is not where they live.
 */
function homesIn(page, at, mode, index, groups) {
  const homes = page.story
    .slice(0, at)
    .filter(({ id }) => id === 'home')
    .flatMap((step) => namedIn(toldOf(step, mode), index))
  if (!homes.length) return groups
  const lived = new Set(homes.flatMap(({ parts }) => parts))
  const own = groups.filter(({ parts }) => parts.some((id) => lived.has(id)))
  return own.length ? own : homes
}

/** The groups on screen that an earlier step says the germs of the page have reached. */
function settledIn(page, at, mode, index, groups) {
  if (!page.germs?.length) return []
  const earlier = page.story
    .slice(0, at)
    .filter(({ id }) => MOVING.has(id))
    .flatMap((step) => namedIn(toldOf(step, mode), index))
    .filter(({ role, system }) => role === 'target' && !system)
  const reached = new Set(earlier.map(({ key }) => key))
  return groups.filter(({ key, role }) => reached.has(key) && role !== 'named')
}

/** A microbe that lives in peace has its own colour; once it does harm it is an infection. */
function colourOf({ group }, step) {
  const harms = group === 'microbes' && step !== 'home' && step !== 'help'
  return STORY_COLOURS[harms ? 'infections' : group] ?? STORY_COLOURS.other
}

/** 'gut' or 'air' when everything a step moves between lies in that one tube. */
function tubeOf(index, from, to) {
  if (!from.length || !to.length) return null
  const layers = unique([...from, ...to].map(({ parts }) => index.layers.get(parts[0])))
  if (layers.length !== 1) return null
  return { digestive: 'gut', respiratory: 'air' }[layers[0]] ?? null
}

/** Where the tumour of a cancer page is: in the organ of the page, as far as the start names it. */
function planStart(page, mode, index, home) {
  const step = page.story?.find(({ id }) => id === 'start')
  const starts = namedIn(toldOf(step, mode), index).filter(({ role }) => role === 'start')
  if (!home.length) return starts
  // "Cancer" or "Metastasis" have no organ of their own, only examples.
  if (!starts.length && page.group === 'cancer-basics') return []
  const own = new Set(home)
  const inside = narrowed(starts, home, index)
    .map((group) => ({ ...group, parts: group.parts.filter((id) => own.has(id)) }))
    .filter(({ parts }) => parts.length)
  return inside.length ? inside : [{ ...groupOf(page.structures, home, index), role: 'start' }]
}

/** Cuts a sentence at the body parts it names: [{ text, ids? }]. */
export function piecesOf({ text, parts = [] }) {
  const out = []
  let last = 0
  for (const { at, words, ids } of [...parts].sort((a, b) => a.at - b.at)) {
    if (at < last) continue
    if (at > last) out.push({ text: text.slice(last, at) })
    out.push({ text: text.slice(at, at + words.length), ids })
    last = at + words.length
  }
  if (last < text.length) out.push({ text: text.slice(last) })
  return out
}

/** How long a step stays on screen, in milliseconds: long enough to read it calmly. */
export function readingTime(told) {
  const words = (told?.sentences ?? []).reduce((sum, { text }) => sum + text.split(/\s+/).length, 0)
  return Math.max(3000, words * 290)
}

/** The step a link names, inside the story: "Q12204.2" is its second step. */
export function parseStoryLink(text) {
  const match = /^(Q\d+)(?:\.(\d{1,2}))?$/.exec(text ?? '')
  return match && { id: match[1], step: Math.max(0, Number(match[2] ?? 1) - 1) }
}
