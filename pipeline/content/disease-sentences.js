// Cuts an article into its sentences and remembers the headings each one stands under, so
// that the steps of a disease story can be chosen from the right sections. The words are
// never changed: a sentence is a piece of the text exactly as it was published.

// A full stop after one of these does not end a sentence.
const ABBREVIATIONS = new Set([
  'approx',
  'ca',
  'cf',
  'co',
  'dr',
  'e.g',
  'eg',
  'esp',
  'etc',
  'fig',
  'i.e',
  'ie',
  'jr',
  'mr',
  'mrs',
  'ms',
  'no',
  'prof',
  'sp',
  'spp',
  'sr',
  'st',
  'subsp',
  'var',
  'viz',
  'vs',
])

// "Hepatitis B. The virus": here a single capital letter does end the sentence.
const LETTERED = /\b(hepatitis|vitamins?|types?|groups?|influenza|stages?|grades?|class|factor)$/i

// Words that open a new sentence even after a single capital letter.
const OPENERS =
  /^(the|this|these|those|it|they|in|a|an|as|if|when|while|although|however|other|some|most|many|there|for|from|with|on|at|by|to|and|but|people|such)$/i

// What is left of a pronunciation once its sound signs are taken out: "(US:, UK:)", or a
// spelling by sound such as "(- or; ee-BOH-lə-)".
const SOUND_LABELS = /^(?:US|UK|RP|GA|IPA|or|and|also|[-–:;,.\s])*$/
const SOUND_SPELLING = /^pronounced |ə|\p{Ll}+-\p{Lu}{2,}-\p{Ll}+/u
const isSound = (piece) => SOUND_LABELS.test(piece) || SOUND_SPELLING.test(piece)

function cleanBracket(all, inside) {
  const pieces = inside.split(/;\s*/)
  const kept = pieces.filter((piece) => !isSound(piece))
  if (kept.length === pieces.length) return all
  return kept.length ? ` (${kept.join('; ')})` : ''
}

/** The tokens of an article without the left-overs of pronunciations; no other word changes. */
export function withoutSounds(tokens) {
  const clean = (text) => text.replace(/\s*\(([^()]*)\)/g, cleanBracket)
  return tokens.map((token) => ({
    ...token,
    ...(token.text && { text: clean(token.text) }),
    ...(token.items && { items: token.items.map(clean) }),
  }))
}

/** Whether the full stop at the end of `before` ends a sentence when `after` follows it. */
function endsSentence(before, after) {
  const word = /([\p{L}\p{N}.]+)\.$/u.exec(before)?.[1] ?? ''
  if (!word) return true
  const next = /^["'“‘([]*([\p{L}\p{N}]+)/u.exec(after)?.[1] ?? ''
  if (ABBREVIATIONS.has(word.toLowerCase())) {
    // "etc." and "spp." may stand at the end; "e.g." and "vs." never do.
    return /^(etc|spp?|co|no)$/i.test(word) && OPENERS.test(next)
  }
  if (/^\p{Lu}$/u.test(word)) {
    const head = before.slice(0, before.length - word.length - 1).trimEnd()
    return LETTERED.test(head) || OPENERS.test(next)
  }
  // "U.S. soldiers", "U.S. Army": an abbreviation with full stops inside.
  if (/^(\p{Lu}\.)+\p{Lu}$/u.test(word)) return OPENERS.test(next)
  return true
}

/** The sentences of a paragraph, in order and unchanged. */
export function splitSentences(text) {
  const out = []
  let start = 0
  // A full stop, question or exclamation mark, closing quotes or brackets, then a space and
  // the start of a sentence; or no space at all, where a reference mark was taken out.
  const stop = /[.!?]["'”’)\]]*(?=\s+["'“‘([]*[\p{Lu}\p{N}])|(?<=[\p{Ll})])[.](?=\p{Lu}\p{Ll})/gu
  for (const match of text.matchAll(stop)) {
    const end = match.index + match[0].length
    const before = text.slice(start, match.index + 1)
    if (match[0][0] === '.' && !endsSentence(before, text.slice(end).trimStart())) continue
    out.push(text.slice(start, end).trim())
    start = end
  }
  const rest = text.slice(start).trim()
  if (rest) out.push(rest)
  return out
}

/**
 * The sentences of an article, from the tokens of `readExtract`:
 * { text, section, path, order, paragraph, place, list }. `section` is the nearest heading
 * ("Introduction" before the first one), `path` all headings above it from the outside in,
 * `paragraph` and `place` count the paragraph and the sentence in it, `order` all of them.
 */
export function articleSentences(tokens) {
  const out = []
  let path = []
  let paragraph = 0
  for (const token of tokens) {
    if (token.type === 'heading') {
      path = [...path.slice(0, token.level - 2), token.text]
      continue
    }
    const list = token.type === 'list'
    for (const text of list ? token.items : [token.text]) {
      paragraph += 1
      splitSentences(text).forEach((sentence, place) => {
        out.push({
          text: sentence,
          section: path.at(-1) ?? 'Introduction',
          path,
          order: out.length,
          paragraph,
          place,
          list,
        })
      })
    }
  }
  return out
}
