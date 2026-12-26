// What a body part does in a sentence of a story: is it where something starts, where it goes
// to, or the way in between? Read from the last word of direction before the part.

/** The roles a part can have in a step; at a 'place' nothing happens, it only says where. */
export const ROLES = ['start', 'target', 'way', 'place']

// Words that point somewhere by themselves.
const DIRECTIONS = [
  [
    'start',
    /\b(?:(?<!apart )from|out of|leav(?:e|es|ing)|beyond|(?<!to )outside|exit(?:s|ing)?)\b/gi,
  ],
  ['way', /\b(?:through|via|along|by way of|across)\b/gi],
  [
    'target',
    /\b(?:to|into|towards?|onto|reach(?:es|ed|ing)?|invad\w+|invasion of|infect(?:s|ed|ing)?|affect\w*|enter(?:s|ed|ing)?|attach\w*|settl\w+|lodg\w+|block\w*|coloni[sz]\w+|penetrat\w+|cross(?:es|ed|ing)?|damag\w+|destroy\w*|inflam\w+|target\w*|throughout|grow\w*|multipl\w+|replicat\w+|occur\w*)\b/gi,
  ],
  // "Clots formed in the heart", "bacteria residing in the throat".
  [
    'start',
    /\b(?:(?:start|begin|originat|aris|resid|liv)(?:s|es|e|ing|ed)?|formed) (?=(?:\S+ ){0,6}(?:in|on|within|at|when|as)\b)/gi,
  ],
]
// "Elsewhere in the body (such as the lungs ...)": the direction was given before.
const NO_DIRECTION = /\b(?:elsewhere |anywhere |sites? )?(?:in|on|of) the body\b/gi

// Parts that lead into the body from outside.
const DOORS =
  /^(?:regions-of-human-body|nose|external-nose|mouth|pharynx|larynx|eye|respiratory-system|tracheobronchial-tree|digestive-canal|genital-systems|urinary-system|external-ear)/

// Vessels and nerves of the whole body. In a sentence on harm or treatment they usually are
// the few of one place ("fluid that leaks out of blood vessels"), unless it says that they
// are harmed themselves or that it happens everywhere.
const NETS = new Set(['arterial-system', 'venous-system', 'peripheral-nervous-system'])
const EVERYWHERE = /\b(?:throughout|all over|whole|entire|any) (?:the )?(?:body|arter\w+)\b/i
const HARMED =
  /\b(?:damag\w+|affect\w*|attack\w*|infect(?:s|ing)?|destroy\w*|harden\w*|narrow\w*|weaken\w*|inflam\w+|disease|build\w* up)(?: (?:to|of|in|inside|on))?(?: (?!and\b)[\w'-]+,?){0,6}(?: and| or)?(?: the)? $/i
const LOCAL = /\b(?:small|tiny|alveolar|under the skin|in the (?:brain|lungs?|legs?|skin|eyes?))\b/i

/** Whether a whole net of vessels or nerves is only the few near what the sentence is about. */
function onlyNearby(text, { at, words, ids }, isItsOwn) {
  if (!ids.every((id) => NETS.has(id)) || EVERYWHERE.test(text)) return false
  const clause = text
    .slice(0, at)
    .split(/[;:()]/)
    .pop()
  const around = clause.slice(-40) + text.slice(at, at + words.length + 24)
  return LOCAL.test(around) || (!isItsOwn && !HARMED.test(clause))
}

const OF_ELSEWHERE = /^\s*(?:cancers?|tumou?rs?|carcinomas?|melanomas?)\b/i
const SENDS_ON = /^[^.,;]{0,20}\b(?:which|that) spreads?\b/i

/** The last direction given before a place in the sentence: a role, or null. */
export function directionBefore(text, at) {
  const before = text.slice(0, at).replace(NO_DIRECTION, (match) => ' '.repeat(match.length))
  let role = null
  let last = -1
  for (const [key, pattern] of DIRECTIONS) {
    for (const { index } of before.matchAll(pattern)) {
      if (index > last) {
        last = index
        role = key
      }
    }
  }
  return role
}

/**
 * The role of one part of a sentence in a step; `part` has `at`, `words`, `ids` and `aside`.
 * `about` holds the parts the page is about.
 */
export function roleOf(step, text, part, about = new Set()) {
  const moves = step === 'spread' || step === 'travel'
  // "Spreads outside the lungs" tells where it comes from; elsewhere it denies the place.
  if (part.aside && !(moves && part.aside === 'outside')) return 'place'
  const isItsOwn = part.ids.some((id) => about.has(id))
  if (['harm', 'treatment'].includes(step) && onlyNearby(text, part, isItsOwn)) return 'place'
  if (['start', 'home'].includes(step)) return 'start'
  if (['harm', 'help', 'treatment'].includes(step)) return 'target'
  const direction = directionBefore(text, part.at)
  const isDoor = part.ids.some((id) => DOORS.test(id))
  if (step === 'entry') {
    if (direction === 'way' || direction === 'start') return 'start'
    return isDoor ? 'start' : 'target'
  }
  const after = text.slice(part.at + part.words.length)
  // "Half of the metastases come from lung cancer".
  if (OF_ELSEWHERE.test(after) || SENDS_ON.test(after)) return 'start'
  // "Enters the body through the mouth".
  if (direction === 'way' && isDoor) return 'start'
  return direction ?? 'target'
}
