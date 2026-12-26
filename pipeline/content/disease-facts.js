// Facts for the disease pages: short lists from Wikidata, the germ behind an infection with
// its kind and form, and whether a microbe helps or harms. Every fact keeps where it comes
// from: the Wikidata property, or the sentence that says it.

import { isWhole } from './disease-story.js'

/** The Wikidata properties that are shown, in this order. */
export const FACT_PROPERTIES = {
  cause: 'P828',
  way: 'P1060',
  symptoms: 'P780',
  drugs: 'P2176',
  treatments: 'P924',
  specialty: 'P1995',
}

// Lists that anybody can add to; only what the article names as well is shown.
const CHECKED = new Set(['cause', 'symptoms', 'drugs', 'treatments'])
const MOST_ITEMS = 10
const NOT_FACTS = /^(?:unknown|causes? of|infection$)/i

// The property for the way of transmission has fixed labels; their first word has to be in
// the article, or the plain word for it.
const PLAIN_WAY = { haemocontact: 'blood', placental: 'placenta', fomite: 'surfaces' }
function saysWay(article, label) {
  const [first] = label.toLowerCase().split(/[^\p{L}]/u)
  return article.includes(` ${PLAIN_WAY[first] ?? first}`)
}

export const factsQuery = (ids) => `SELECT ?disease ?property ?item ?itemLabel WHERE {
  VALUES ?disease { ${ids.map((id) => `wd:${id}`).join(' ')} }
  VALUES ?property { ${Object.values(FACT_PROPERTIES)
    .map((property) => `wdt:${property}`)
    .join(' ')} }
  ?disease ?property ?item .
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en" . }
}`

const lastPart = (uri) => uri.split('/').pop()
const words = (text) =>
  ` ${text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()} `

/** The facts of one disease; `text` is the whole article as plain text. */
export function factsOf(rows, id, text) {
  const article = words(text)
  const facts = []
  for (const [key, property] of Object.entries(FACT_PROPERTIES)) {
    const items = new Map()
    for (const row of rows) {
      if (lastPart(row.disease) !== id || lastPart(row.property) !== property) continue
      const label = row.itemLabel
      const item = lastPart(row.item)
      if (!label || label === item || label.length < 5 || NOT_FACTS.test(label)) continue
      if (CHECKED.has(key) && !article.includes(words(label))) continue
      if (key === 'way' && !saysWay(article, label)) continue
      if (facts.some((fact) => fact.items.some((other) => other.id === item))) continue
      items.set(item, { id: item, label })
    }
    if (!items.size) continue
    const list = [...items.values()].sort((a, b) => a.label.localeCompare(b.label, 'en'))
    facts.push({ key, property, items: list.slice(0, MOST_ITEMS) })
  }
  return facts
}

/** The English articles of the causes, to read what kind of germ they are. */
export const articlesQuery = (ids) => `SELECT ?item ?itemLabel ?title WHERE {
  VALUES ?item { ${ids.map((id) => `wd:${id}`).join(' ')} }
  ?article schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> ; schema:name ?title .
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en" . }
}`

/** The ids of everything Wikidata gives as a cause of these diseases. */
export const causesOf = (rows, ids) => [
  ...new Set(
    rows
      .filter((row) => ids.has(lastPart(row.disease)))
      .filter((row) => lastPart(row.property) === FACT_PROPERTIES.cause)
      .map((row) => lastPart(row.item)),
  ),
]

const KINDS = [
  ['bacterium', /\bbacteri(?:um|a|al)\b|\bbacill(?:us|i)\b|\bspirochaete\b/i],
  ['parasite', /\bparasit\w+|\bprotozoa\w*|\bparasite\b/i],
  ['fungus', /\bfung(?:us|i|al)\b|\byeasts?\b/i],
  ['virus', /\b(?:retro|lenti|corona)?virus(?:es)?\b/i],
]
const ORGANISM =
  /\b(?:is|are) (?:an? |the |one of |two )?[^.]*\b(?:species|genus|family|bacteri(?:um|a)|bacillus|virus(?:es)?|\w+virus|parasit\w*|protozoa\w*|fungus|coccobacillus)\b/i

/** Forms by the words that state them; the first that fits wins. */
export const FORMS = {
  comma: /\bcomma[- ]shaped\b/i,
  spiral: /\bspiral(?:[- ]shaped)?\b|\bspiroch\w+|\bhelical(?:ly coiled|[- ]shaped)\b/i,
  bullet: /\bbullet[- ]shaped\b/i,
  brick: /\bbrick[- ]shaped\b/i,
  thread: /\b(?:filament|thread)[- ](?:shaped|like)\b|\bfilamentous (?:virus|virion|particle)\w*/i,
  cylinder: /\bcylindrical\b/i,
  branched: /\boften branched\b|\bbranched rods?\b/i,
  rod: /\brod[- ]shaped\b|\brods\b|\b(?:cocco)?bacill(?:us|i|ary|iform)\b/i,
  ball: /\bspherical(?:ly shaped)?\b|\b(?:diplo)?cocc(?:us|i)\b/i,
}
const formIn = (text) => Object.entries(FORMS).find(([, pattern]) => pattern.test(text))?.[0]

const ITSELF =
  /^(?:It is|Members of the genus|(?:The|This) (?:bacterium|virus|parasite|organism)|The cells)\b/

const isPlain = (text) => text.length < 330 && /[.!?]$/.test(text)

/**
 * A germ: { id, name, kind, form, evidence }, or null when its article does not say that it
 * is one. `sentences` are those of its own article. `evidence` holds the sentences that say
 * kind and form.
 */
export function germOf({ id, name, sentences }) {
  if (/toxin/i.test(name)) return null
  const last = name.toLowerCase().split(' ').pop()
  const opening = sentences.slice(0, 5)
  const says = (test) => opening.find(({ text }) => isPlain(text) && test(text))
  const isOne = opening.some(({ text }) => ORGANISM.test(text))
  let kind = /virus|viridae|\bHIV\b/i.test(name) ? 'virus' : null
  let saying = null
  if (!kind) {
    if (!isOne) return null
    for (const [key, pattern] of KINDS) {
      saying = says((text) => pattern.test(text))
      if (saying) {
        kind = key
        break
      }
    }
  }
  if (!kind) return null
  const germ = { id, name, kind }
  const evidence = saying ? [saying.text] : []
  const shaped = sentences.find(
    ({ text }) =>
      isPlain(text) && formIn(text) && (text.toLowerCase().includes(last) || ITSELF.test(text)),
  )
  if (shaped) {
    germ.form = formIn(shaped.text)
    if (!evidence.includes(shaped.text)) evidence.push(shaped.text)
  }
  if (evidence.length) germ.evidence = evidence
  return germ
}

// "Caused by ... viruses", and "Causes of encephalitis include viruses ... as well as bacteria".
const SAYS_CAUSE = [
  /\bcauses? (?:of \S+ )?(?:include|are|is)\b(.*)$/i,
  /\b(?:caused by|infection (?:with|by))\b(.*)$/i,
]

/**
 * The kinds of germ an article names when Wikidata has none, all those of one sentence. A list
 * of causes in the introduction says most, then the first sentence that says "caused by".
 */
export function kindInArticle(sentences) {
  const lists = sentences.filter(
    ({ text, section }) => section === 'Introduction' && SAYS_CAUSE[0].test(text),
  )
  for (const sentence of [...lists, ...sentences]) {
    const { text } = sentence
    const caused = SAYS_CAUSE.map((pattern) => pattern.exec(text)?.[1]).find(Boolean)
    if (!caused || !isWhole(sentence)) continue
    const kinds = KINDS.map(([kind, pattern]) => [kind, caused.search(pattern)])
      .filter(([, at]) => at >= 0)
      .sort((a, b) => a[1] - b[1])
      .map(([kind]) => kind)
    if (kinds.length) return { kinds, text }
  }
  return null
}

/** What a sentence says when it tells that a microbe helps, lives with us, or harms. */
export const STANDINGS = {
  helpful:
    /\bmutualistic\b|\bmutually beneficial\b|\bbeneficial (?:to humans|to human health|for the human body|effects)|\bbenefit(?:s|ting)? (?:their|its|the) hosts?\b/i,
  companion:
    /\bcommensals?\b(?! bacteria can harm)|\bharmless\b|\bpart of the normal\b|\bresides asymptomatically\b/i,
  sometimes:
    /\bcan (?:also )?become an opportunistic pathogen\b|\bcan harm the host\b|\bcan (?:sometimes )?cause (?:disease|gastroenteritis|serious)|\bat risk of developing infection\b/i,
  harmful:
    /\bpathogenic bacteri(?:a|um)\b|\bcausative agent\b|\brole in infecting\b|\b(?:is|as) (?:an? |the )?(?:\w+ )*pathogen\b|\bbacteri(?:um|a) that causes?\b|\bparasit\w+ (?:\w+ )?(?:that|which) causes?\b|\bvirus that causes\b|\bcauses (?:smallpox|the disease)\b/i,
}
const OF_OTHERS =
  /\b(?:stud(?:y|ies) have|mice|termites|research suggests|theory|potential(?:ly)? (?:path|benef)\w+|preventing the colonization|another pathogen|colonized by|getting rid of|reduces the density|allowing pathogenic)\b/i
const OPENS =
  /^(?:It|These bacteria|Some (?:\w+ ){0,2}microorganisms|Normally-commensal bacteria)\b/

/**
 * Whether a microbe helps or harms, only by what its article says of it: a list of
 * { key, words, text, section }. One sentence may say two things.
 */
export function standingOf(sentences, name) {
  const last = name.toLowerCase().split(' ').pop()
  const about = sentences.filter((sentence) => isWhole(sentence) && isPlain(sentence.text))
  const standings = []
  for (const [key, pattern] of Object.entries(STANDINGS)) {
    const fits = about.filter(({ text }) => {
      const said = pattern.exec(text)
      if (!said || OF_OTHERS.test(text)) return false
      const near = text.toLowerCase().slice(0, said.index + said[0].length + 30)
      return near.includes(last) || (key !== 'harmful' && OPENS.test(text))
    })
    // A sentence that is there already comes first, so that few sentences say it all.
    const best = fits.find(({ text }) => standings.some((other) => other.text === text)) ?? fits[0]
    if (!best) continue
    const { text, section } = best
    standings.push({ key, words: pattern.exec(text)[0], text, section })
  }
  return standings
}
