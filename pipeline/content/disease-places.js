// Finds the body parts a sentence names: the names and synonyms of both indexes, the man's
// (structures.json) and the woman's (woman/structures.json). The longest name wins ("small
// intestine", not "intestine"), and a word that usually means something else is left out.

/** Lower case words with single spaces; everything else is a gap. */
const words = (text) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

const CAROTIDS = [
  'left-common-carotid-artery',
  'right-common-carotid-artery',
  'internal-carotid-artery-left',
  'internal-carotid-artery-right',
]

/**
 * Everyday words of the articles for structures that the indexes list under another name.
 * They only say which structure is meant; what a disease does there comes from the articles.
 */
const PLAIN_WORDS = {
  skin: ['regions-of-human-body'],
  bone: ['skeletal-system'],
  bones: ['skeletal-system'],
  skeleton: ['skeletal-system'],
  'bone marrow': ['skeletal-system'],
  'nervous system': ['central-nervous-system', 'peripheral-nervous-system'],
  nerves: ['peripheral-nervous-system'],
  'peripheral nerves': ['peripheral-nervous-system'],
  throat: ['pharynx'],
  windpipe: ['trachea'],
  airway: ['tracheobronchial-tree'],
  airways: ['tracheobronchial-tree'],
  'respiratory tract': ['respiratory-system'],
  alveoli: ['lungs'],
  'air sacs': ['lungs'],
  intestine: ['small-intestine', 'large-intestine'],
  intestines: ['small-intestine', 'large-intestine'],
  bowel: ['small-intestine', 'large-intestine'],
  bowels: ['small-intestine', 'large-intestine'],
  gut: ['small-intestine', 'large-intestine'],
  'intestinal tract': ['small-intestine', 'large-intestine'],
  'large bowel': ['large-intestine'],
  'gastrointestinal tract': ['digestive-canal'],
  'digestive tract': ['digestive-canal'],
  'gi tract': ['digestive-canal'],
  'urinary tract': ['urinary-system'],
  genitals: ['genital-systems'],
  genitalia: ['genital-systems'],
  'genital area': ['genital-systems'],
  'genital tract': ['genital-systems'],
  muscle: ['muscular-system'],
  muscles: ['muscular-system'],
  'skeletal muscle': ['muscular-system'],
  'skeletal muscles': ['muscular-system'],
  'voluntary muscles': ['muscular-system'],
  'heart muscle': ['heart'],
  'heart muscles': ['heart'],
  'cardiac muscle': ['heart'],
  'heart wall': ['heart'],
  'heart valves': ['heart'],
  arteries: ['arterial-system'],
  veins: ['venous-system'],
  'blood vessels': ['arterial-system', 'venous-system'],
  'coronary artery': ['left-coronary-artery', 'right-coronary-artery'],
  'coronary arteries': ['left-coronary-artery', 'right-coronary-artery'],
  'carotid artery': CAROTIDS,
  'carotid arteries': CAROTIDS,
  myocardium: ['heart'],
  'adrenal glands': ['suprarenal-gland-left', 'suprarenal-gland-right'],
  'rib cage': ['ribs'],
  palate: ['hard-palate', 'soft-palate'],
  'fallopian tube': ['uterine-tube-left', 'uterine-tube-right'],
  'fallopian tubes': ['uterine-tube-left', 'uterine-tube-right'],
  palms: ['palm-left', 'palm-right'],
  'palms of the hands': ['palm-left', 'palm-right'],
}

// Names and synonyms that usually mean something else in an article about a disease:
// "on the other hand", "the sole cause", "abdominal pain", "olive oil", "chewing gum".
const NOT_PLACES = new Set(
  `ab abdominal an ans anterior|horn atlas axis back ball balls balloon balloons base body bulb
  bulbs central|part cock dick egg eggs esteem female|breast flank hair hairs hand hands head helix
  hip hips ica iliac internal iris iv ivs lam lca lumbar medial neck olive palm pca pecs plantar
  posterior|horn radius rca shin sn sns sole stem svc tail tri triceps willy`
    .split(/\s+/)
    .map((name) => name.replace('|', ' ')),
)

// The words around a name that take its meaning as a place away.
const NOT_AFTER = /(?:^| )(?:by|word of|from) mouth$|(?:^| )mouth to mouth$|(?:^| )chewing gum$/
const NOT_BEFORE =
  /^(?:breast|breasts) (?:milk|feeding|fed|feed)(?: |$)|^(?:heart|lung|liver|kidney|skin|brain) (?:rate|sounds?|beat|scans?|transplants?|transplantation|tests?|color|colour|biops\p{L}+)(?: |$)|^brain nerve tissue/u

// Words for a whole system. With a word before them that says which ones ("pelvic veins",
// "smooth muscle") they only count when the indexes know that name; words of state or
// number ("swollen", "several") change nothing.
const WHOLE =
  /^(?:muscles?|arter(?:y|ies)|veins?|blood vessels|nerves?|bones?|joints?|lymph nodes?|nervous system)$/
const WHICH_ARE_ALL = new Set(
  `the a an and or of in on to into from with within through via by along between among both all
  any some many most more other their its his her your our these those this that as for at near
  under over around against without affect affects affecting infect infects infecting damage
  damages damaging block blocks blocking narrow narrows weaken weakens weakening reach reaches
  reaching invade invades invading enter enters cause causes causing include includes including
  involve involves involving supply supplies supplying swollen enlarged tender large larger small
  smaller smallest medium affected infected weak weakened stiff painful surrounding involved
  nearby nearest closest distant regional local adjacent neighboring neighbouring multiple
  several various narrowed clogged blocked hardened dilated damaged diseased inflamed leaky major
  main vital peripheral one two three new if when where which while than but nor be is are may can
  spread spreads outside inside beyond like human back joint muscle bone body`.split(/\s+/),
)
// What hurts or fails, so that the word before belongs to it: "severe muscle weakness".
const TROUBLE =
  /^(?:pains?|weakness|spasms?|cramps?|cramping|aches?|stiffness|wasting|atrophy|tone|fractures?|metastas\p{L}+|cancers?|tumou?rs?|sarcomas?|damage|loss|resorption|disease|destruction|deformit\p{L}+|inflammation)$/u
const OTHER_MUSCLE = /^(?:smooth|eye|papillary|intercostal)$/
// "Arteries of the brain", "muscles supplied by the facial nerve", "nerves in the chest":
// what follows says which ones, and that is found as a part of its own.
const SAID_AFTER =
  /^(?:(?:of|in|to|at|around|along) (?:the |a |each )?(?!body\b)\p{L}|supply|suppl|going|leading|controlling)/u

// Words that only tell where something else lies or runs, or that deny a place. Such a part
// is still found, with `aside`, but nothing happens there: "a gland behind the stomach",
// "in the chest first, rather than the lungs themselves".
const FEW_WORDS = String.raw`(?:(?!(?:and|or|the|to|into|in|of)\b)\p{L}+ ){0,2}`
const ARTICLE = String.raw`(?:(?:the|a|an|your|their|its|both|either) )?`
const PLACED = [
  [
    'where',
    String.raw`\b(?:below|beneath|underneath|behind|near|over|above|between(?: (?:the |a )?\S+ and)?|against|beside|next to|close to|adjacent to|in front of|(?:at |near )?the base of|glands? (?:in|of)|organs? (?:in|of)|tubes? (?:in|of|from))`,
  ],
  ['where', String.raw`\b(?:just |right )?under`, /^skin$/i],
  // What flows past or out of a place: "carries blood from the right side of the heart".
  [
    'where',
    String.raw`\b(?:blood|urine|bile|food|waste)(?: away)? (?:back )?(?:from|out of)(?: the (?:right|left) side of)?`,
  ],
  ['where', String.raw`\b(?:groups?|types?|kinds?|branch(?:es)?) of`],
  [
    'not',
    String.raw`\b(?:rather than|instead of|except(?: for| in)?|asymptomatic (?:with)?in|not (?=in |on |the |affect|involv|reach)(?:affect\w*|involv\w*|reach\w*)?|without (?:affecting|involving|reaching))(?: in| on| within)?`,
  ],
  ['outside', String.raw`\b(?:outside(?: of)?|beyond)`],
].map(([kind, words, never]) => ({
  kind,
  never,
  pattern: new RegExp(`${words} ${ARTICLE}${FEW_WORDS}$`, 'iu'),
}))
// The second of two places after such a word: "between the throat and the stomach".
const PAIRED = /^,? ?(?:and|or),? (?:the |a |an )?$/i
// "Stomach flu" is not in the stomach, and its contents are not the stomach.
// "Oral (mouth) or gastric (stomach) contents".
const ONLY_A_NAME = /^\)? (?:or \S+ \(?\S+\)? )?(?:flu|bugs?|contents|acid|juices?)\b/i
// "The cervix, the lower narrow part of the uterus" is about the cervix.
const EXPLAINS = /^,? \(?(?:(?:the|a|an) )?(?:\S+ ){0,3}parts? of (?:the |a |an |your )?$/i
// "People feel like their bones are breaking."
const ONLY_FEELS = /\bfeel(?:s|ing)? (?:like|as if)\b/i
// "Twitches of muscles that can be seen under the skin", "clots of the blood vessels under the
// skin": the skin only covers them. "Bumps under the skin" are in it.
const COVERED =
  /\b(?:muscles?|vessels?|veins?|arteries|nerves?)\b[^,;:()]*\bunder (?:the |your |their )?$/i
// "Pressure inside the skull", "the brain may herniate through the skull base".
const IN_THE_SKULL = /\b(?:inside|within|through|in) (?:the |your |their )?$/i
// "Nerves which control eye movement" move the eye and do not harm it.
const MOVES_IT = /^ movements?\b/i
// Nerve cells end at the spinal cord; "spine" beside them does not mean the bones.
const OF_NERVE_CELLS = /\b(?:neurons?|axons?|dendrit\w+|synap\w+)\b/i
const SPINE = /^spine$/i

/** Why a part of a sentence is no place where something happens, or null. */
function asideOf(sentence, { at, words, ids }, before) {
  // "The uterus (womb)" is one part with two names.
  if (
    before?.aside &&
    /^ ?\($/.test(sentence.slice(before.at + before.words.length, at)) &&
    ids.every((id) => before.ids.includes(id))
  ) {
    return before.aside
  }
  if (ONLY_A_NAME.test(sentence.slice(at + words.length))) return 'where'
  if (SPINE.test(words) && OF_NERVE_CELLS.test(sentence)) return 'where'
  if (before && EXPLAINS.test(sentence.slice(before.at + before.words.length, at))) return 'where'
  if (
    before &&
    !SPINE.test(before.words) &&
    PAIRED.test(sentence.slice(before.at + before.words.length, at))
  ) {
    return before.aside ?? null
  }
  // Only the clause the part stands in.
  const clause = sentence
    .slice(0, at)
    .split(/[,;:()]/)
    .pop()
  if (ONLY_FEELS.test(clause)) return 'where'
  if (/^skin$/i.test(words) && COVERED.test(clause)) return 'where'
  if (/^skull$/i.test(words) && IN_THE_SKULL.test(clause)) return 'where'
  if (/^eyes?$/i.test(words) && MOVES_IT.test(sentence.slice(at + words.length))) return 'where'
  const found = PLACED.find(({ pattern, never }) => pattern.test(clause) && !never?.test(words))
  return found?.kind ?? null
}

// Lymph nodes have groups by region in both indexes.
const NODE_REGIONS = [
  ['lymph-nodes-of-neck', /neck|throat/],
  ['axillary-nodes', /armpits?|axilla|underarms?/],
  ['inguinal-nodes', /groin/],
  ['thoracic-lymph-nodes', /chest|thorax|mediastinum/],
  ['abdominal-lymph-nodes', /abdomen|stomach|intestines?|bowel/],
  ['pelvic-lymph-nodes', /pelvis/],
]
const NODES_IN =
  /^ (?:in|of|at|along|near|around|under)\b[^.,;]{0,60}?\b(neck|throat|armpits?|axilla|underarms?|groin|chest|thorax|mediastinum|abdomen|stomach|intestines?|bowel|pelvis)\b/i
// "Nearby lymph nodes" are those close to where the sentence starts.
const NEAR = /^(?:nearby|nearest|closest|regional|local|adjacent|surrounding|neighbou?ring)$/

/** The other number of a name: "lungs" for "lung", "artery" for "arteries". */
function otherNumbers(name) {
  if (name.length < 4) return []
  if (name.endsWith('ies')) return [`${name.slice(0, -3)}y`]
  if (name.endsWith('s')) return [name.slice(0, -1)]
  return name.endsWith('y') ? [`${name.slice(0, -1)}ies`, `${name}s`] : [`${name}s`]
}

/**
 * A finder over both indexes. `find(sentence)` gives the parts it names, in order:
 * { at, words, ids }, where `at` is the place of the words in the sentence, with `near` when
 * the sentence says "nearby", and `aside` ('where', 'not' or 'outside') when the words before it
 * say that it is not where things happen. Left and right parts come together. `bodies(id)` tells
 * which body has a structure.
 */
export function createPlaces(man, woman = []) {
  const bodies = new Map()
  const names = new Map()
  const add = (name, id, strong) => {
    const key = words(name).replace(/^the /, '')
    if (key.length < 3 || NOT_PLACES.has(key)) return
    if (!names.has(key)) names.set(key, new Map())
    names.get(key).set(id, names.get(key).get(id) || strong)
  }
  for (const [body, structures] of [
    ['man', man],
    ['woman', woman],
  ]) {
    for (const structure of structures) {
      if (structure.system === 'insertions') continue
      bodies.set(structure.id, [...(bodies.get(structure.id) ?? []), body])
      add(structure.name, structure.id, true)
      for (const synonym of structure.synonyms ?? []) add(synonym, structure.id, false)
      // "Renal arteries" are the left and the right one.
      const sided = /^(?:left|right) (.+ (?:artery|vein))$/i.exec(structure.name)
      if (sided) add(sided[1], structure.id, false)
    }
  }

  /** The structures of a name: those called so before those with it as a synonym. */
  const lookUp = (said) => {
    const plain = PLAIN_WORDS[said]?.filter((id) => bodies.has(id))
    if (plain?.length) return plain
    if (NOT_PLACES.has(said)) return []
    // "Arteries of the heart" are listed as "Arteries of heart".
    const short = said.replace(/ the /g, ' ')
    for (const key of [said, short, ...otherNumbers(short)]) {
      const found = names.get(key)
      if (!found) continue
      const own = [...found].filter(([, strong]) => strong).map(([id]) => id)
      const ids = own.length ? own : [...found.keys()]
      // Two different structures with one name (not left and right) do not tell which.
      const kinds = new Set(ids.map((id) => id.replace(/^(left|right)-|-(left|right|2)$/g, '')))
      if (kinds.size !== 1) continue
      return ids.filter((id) => !id.endsWith('-2') || !ids.includes(id.slice(0, -2)))
    }
    return []
  }

  const longest = 6
  const find = (sentence) => {
    const tokens = [...sentence.matchAll(/[\p{L}\p{N}]+/gu)].map((match) => ({
      at: match.index,
      end: match.index + match[0].length,
      text: match[0].toLowerCase(),
    }))
    const text = (from, count) =>
      tokens
        .slice(from, from + count)
        .map((token) => token.text)
        .join(' ')
    /** Whether "arteries" in "pelvic arteries" stands for more than the sentence says. */
    const saysWhich = (i, count) => {
      const said = text(i, count)
      if (!WHOLE.test(said)) return false
      if (!/^(?:lymph|nervous)/.test(said) && SAID_AFTER.test(text(i + count, 3))) return true
      if (i === 0) return false
      const before = tokens[i - 1]
      if (!/^[ -]$/.test(sentence.slice(before.end, tokens[i].at))) return false
      if (WHICH_ARE_ALL.has(before.text) || /^\d+$/.test(before.text)) return false
      const last = tokens[i + count - 1]
      const following = tokens[i + count]
      // "Spasms in the bronchial muscles, inflammation ...": the comma ends it.
      const joined = following && /^[ -]$/.test(sentence.slice(last.end, following.at))
      const next = joined ? following.text : ''
      return !TROUBLE.test(next) || OTHER_MUSCLE.test(before.text)
    }
    const out = []
    for (let i = 0; i < tokens.length; i += 1) {
      for (let count = Math.min(longest, tokens.length - i); count > 0; count -= 1) {
        const ids = lookUp(text(i, count))
        if (!ids.length) continue
        const start = Math.max(0, i - 3)
        const before = text(start, i - start + count)
        const after = text(i, count + 2)
        if (!NOT_AFTER.test(before) && !NOT_BEFORE.test(after) && !saysWhich(i, count)) {
          const at = tokens[i].at
          const { end } = tokens[i + count - 1]
          const part = { at, words: sentence.slice(at, end), ids }
          if (ids[0] === 'lymph-nodes') {
            const region = NODES_IN.exec(sentence.slice(end))?.[1].toLowerCase()
            const group = region && NODE_REGIONS.find(([, words]) => words.test(region))[0]
            if (group && bodies.has(group)) part.ids = [group]
          }
          if (NEAR.test(tokens[i - 1]?.text ?? '')) part.near = true
          const aside = asideOf(sentence, part, out.at(-1))
          if (aside) part.aside = aside
          out.push(part)
        }
        i += count - 1
        break
      }
    }
    return out
  }

  return { find, bodies: (id) => bodies.get(id) ?? [] }
}
