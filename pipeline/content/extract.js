// Splits the text of a Wikipedia article, as given by the TextExtracts API (simple HTML
// without tables, images, infoboxes or references), into the sections of the detail panel.
// The words are kept as published: the only changes are spacing, HTML entities and the
// empty brackets left where a pronunciation or a template was removed ("femur (; pl.").
//
// A section is chosen by the heading it sits under. A heading that names no section (such
// as "Upper part" under "Structure") stays inside its parent's section as a subheading.
// Top-level sections that do not belong in the panel (history, other animals, references)
// are left out together with everything under them.

/** Sections in the order the panel shows them. */
export const SECTION_KEYS = [
  'overview',
  'structure',
  'bloodSupply',
  'nerveSupply',
  'lymphaticDrainage',
  'development',
  'variation',
  'function',
  'clinical',
]

// Tried in this order; the first pattern that fits the heading wins.
const HEADING_RULES = [
  ['overview', /^overview$/],
  [
    'bloodSupply',
    /^(blood|arterial|vascular|venous) (supply|drainage)|^vasculature$|^blood vessels$/,
  ],
  ['nerveSupply', /^(nerve supply|innervation|nerves?|nervous supply|neural supply)$/],
  ['lymphaticDrainage', /^lymph(atic)? (drainage|vessels)|^lymphatics?$/],
  ['development', /^development|^(embryology|embryological development|ossification)$/],
  ['variation', /^(anatomical )?variations?$|^variants?$/],
  [
    'clinical',
    /^clinical|^(diseases?|disorders?|conditions|infections|pathology|injur(y|ies)|diagnos(is|tics)|medical (significance|relevance|procedures))$/,
  ],
  ['function', /^functions?$|^(physiology|actions?|movements?|hormones)$|^function and/],
  [
    'structure',
    /^(structure|anatomy|gross anatomy|human anatomy|microanatomy|histology|description|morphology|location|relations?|borders|position|course|branches|parts|components|divisions|composition)$|^structure and|^(anatomy|location) and/,
  ],
]

/** The section a heading names, or null. */
export function sectionForHeading(heading) {
  const text = heading.toLowerCase().replace(/\s+/g, ' ').trim()
  for (const [key, pattern] of HEADING_RULES) if (pattern.test(text)) return key
  return null
}

const ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  minus: '−',
}

export function decodeEntities(text) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code) => {
    if (code[0] === '#') {
      const value =
        code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : Number(code.slice(1))
      return Number.isFinite(value) ? String.fromCodePoint(value) : whole
    }
    return ENTITIES[code.toLowerCase()] ?? whole
  })
}

/**
 * Spacing, the empty brackets left by removed pronunciations and the few reference marks
 * ("[40]") the API leaves in; the words stay as they are.
 */
export function tidy(text) {
  return text
    .replace(/\[(\d+|citation needed)\]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/\(\s*[;,]\s*/g, '(')
    .replace(/\s*[;,]\s*\)/g, ')')
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')')
    .replace(/\s*\(\)/g, '')
    .replace(/\s+([,;:.])/g, '$1')
    .trim()
}

const BLOCK_TAGS = new Set(['p', 'dd', 'dt', 'blockquote', 'pre', 'div'])
const LIST_TAGS = new Set(['ul', 'ol', 'dl'])
const SKIP_TAGS = new Set(['style', 'script', 'math', 'table', 'figure'])

/**
 * Reads the extract into a flat list of tokens:
 * { type: 'heading', level, text } | { type: 'p', text } | { type: 'list', items }.
 */
export function readExtract(html) {
  const tokens = []
  const tag = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b[^>]*?(\/?)>|<!--[\s\S]*?-->|([^<]+)/g
  let text = ''
  let heading = null
  let list = null
  let listDepth = 0
  let skip = 0

  const flushText = () => {
    const clean = tidy(decodeEntities(text))
    text = ''
    if (!clean) return
    if (heading) heading.text += clean
    else if (list) list.items.push(clean)
    else tokens.push({ type: 'p', text: clean })
  }

  for (const match of html.matchAll(tag)) {
    const [, closing, rawName, selfClosing, chunk] = match
    if (chunk !== undefined) {
      if (!skip) text += chunk
      continue
    }
    if (!rawName) continue // comment
    const name = rawName.toLowerCase()
    if (SKIP_TAGS.has(name)) {
      if (!selfClosing) skip += closing ? -1 : 1
      skip = Math.max(skip, 0)
      continue
    }
    if (skip) continue
    if (name === 'br') {
      text += ' '
      continue
    }
    const headingLevel = /^h([2-6])$/.exec(name)
    if (headingLevel) {
      if (!closing) {
        flushText()
        heading = { type: 'heading', level: Number(headingLevel[1]), text: '' }
      } else if (heading) {
        heading.text = tidy(decodeEntities(text))
        text = ''
        if (heading.text) tokens.push(heading)
        heading = null
      }
      continue
    }
    if (LIST_TAGS.has(name)) {
      if (!closing) {
        flushText()
        if (listDepth === 0) list = { type: 'list', items: [] }
        listDepth += 1
      } else {
        flushText()
        listDepth = Math.max(listDepth - 1, 0)
        if (listDepth === 0 && list) {
          if (list.items.length) tokens.push(list)
          list = null
        }
      }
      continue
    }
    if (name === 'li' || BLOCK_TAGS.has(name)) flushText()
  }
  flushText()
  if (list?.items.length) tokens.push(list)
  return tokens
}

/**
 * Groups the tokens into sections: { [key]: { heading, blocks } }. Blocks are
 * { type: 'p', text }, { type: 'list', items } and { type: 'h', text } (a subheading).
 * Also returns the top-level headings that were left out, for the review list. Other kinds
 * of page can pass their own section `keys` and heading rule `sectionOf`.
 */
export function toSections(tokens, { keys = SECTION_KEYS, sectionOf = sectionForHeading } = {}) {
  const sections = {}
  const skipped = []
  // stack[level] = { key } for a heading that starts a section, { inherit: true } for a
  // subheading that stays in its parent's section, or { skip: true } for one left out.
  const stack = []
  let current = 'overview'

  const add = (key, block, heading = null, level = 2) => {
    if (!sections[key]) sections[key] = { heading, blocks: [] }
    else if (heading) sections[key].blocks.push({ type: 'h', text: heading, level })
    if (block) sections[key].blocks.push(block)
  }

  for (const token of tokens) {
    if (token.type === 'heading') {
      stack.length = token.level
      const parentSkipped = stack.some((entry) => entry?.skip)
      const key = sectionOf(token.text)
      if (parentSkipped) {
        stack[token.level] = { skip: true }
      } else if (key) {
        stack[token.level] = { key }
        add(key, null, token.text, token.level)
      } else if (token.level === 2) {
        stack[token.level] = { skip: true }
        skipped.push(token.text)
      } else {
        stack[token.level] = { inherit: true }
      }
      const owner = [...stack].reverse().find((entry) => entry && (entry.key || entry.skip))
      current = owner?.skip ? null : (owner?.key ?? 'overview')
      if (current && stack[token.level]?.inherit) {
        add(current, { type: 'h', text: token.text, level: token.level })
      }
      continue
    }
    if (current) add(current, token)
  }

  // Drop subheadings with no text under them (before the next heading of the same or a
  // higher level) and sections left without text.
  for (const key of Object.keys(sections)) {
    const blocks = sections[key].blocks
    const kept = blocks
      .filter((block, i) => {
        if (block.type !== 'h') return true
        for (const next of blocks.slice(i + 1)) {
          if (next.type !== 'h') return true
          if (next.level <= block.level) return false
        }
        return false
      })
      .map((block) => (block.type === 'h' ? { type: 'h', text: block.text } : block))
    if (kept.some((block) => block.type !== 'h')) sections[key].blocks = kept
    else delete sections[key]
  }
  const ordered = {}
  for (const key of keys) if (sections[key]) ordered[key] = sections[key]
  return { sections: ordered, skipped }
}

/** Article HTML -> { sections, skipped }. */
export const extractSections = (html) => toSections(readExtract(html))
