// Adds Latin names from Terminologia Anatomica (TA2) to structures.json.
// The terms come from the TA2.csv file of the Z-Anatomy repository, matched on the English
// name. Names are only cleaned in ways that keep their meaning (outer brackets, "*", a
// trailing quote or full stop, slips of the pen); a name with a qualifier such as "(origin)" gets no Latin
// name, because the Latin term of the muscle is not the name of its attachment area.
//
// Usage: node pipeline/models/latin.js --ta2 <TA2.csv> --data <AnatomyOverview-data>
//          --revision <git commit of TA2.csv> [--review <file>]
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { formatIndex, shownName } from './structures.js'

export const TA2_SOURCE = {
  name: 'Terminologia Anatomica, 2nd edition (TA2), FIPAT; compiled in TA2.csv by Z-Anatomy',
  url: 'https://github.com/Z-Anatomy/Models-of-human-anatomy/blob/{revision}/TA2.csv',
  licence: 'CC BY-SA 4.0 (Z-Anatomy)',
}

const normalise = (text) => text.toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ').trim()

/** Cleans a name without changing what it names. */
export function cleanName(name) {
  return name
    .replace(/^\((.*)\)$/, '$1')
    .replace(/\*+/g, '')
    .replace(/['.]+$/, '')
    .trim()
}

/** Slips of the pen in TA2.csv, put right after its other entries. */
const MISSPELT = [
  [/\bmetarcapi\b/, 'metacarpi'],
  [/^Articultiones\b/, 'Articulationes'],
  [/\biymphoidei visc.rales\b/, 'lymphoidei viscerales'],
  [/^Muculi\b/, 'Musculi'],
  [/\bpecoralis\b/, 'pectoralis'],
  [/\bquatum\b/, 'quartum'],
  [/\bscundum\b/, 'secundum'],
  [/\bsuperfciales\b/, 'superficiales'],
  [/\bsuprioris\b/, 'superioris'],
  [/^Trucus\b/, 'Truncus'],
  [/\bRamus superficial\b/, 'Ramus superficialis'],
  [/^Compartimentum mediale muscle$/, 'Compartimentum mediale femoris'],
  [/^Arteria thyreoidea inferior arteria\b/, 'Arteria'],
  [/\(part thoracica\)/, '(pars thoracica)'],
  [/\(pedites\)/, '(pedis)'],
  [/\(bvi\)$/, ' (BVI)'],
  [/^(Ligamentum meniscotibiale (?:anteri|posteri))or\b/, '$1us'],
  [/\(Meniscus (later|medi)al\)/, '(Meniscus $1alis)'],
]

/** A Latin term without slips, and without the brackets around what not every body has. */
export const spelt = (latin) =>
  MISSPELT.reduce((text, [wrong, right]) => text.replace(wrong, right), latin).replace(
    /^\(([^()]+)\)$/,
    '$1',
  )

/** Reads TA2.csv (one quoted line per term, fields split by ";") into English -> terms. */
export function parseTa2(text) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/)
  const terms = new Map()
  let header = null
  for (const raw of lines) {
    const line = raw.trim().replace(/^"|"$/g, '')
    if (!line) continue
    const fields = line.split(';')
    if (!header) {
      header = fields
      continue
    }
    const [id, english, latin] = fields
    if (!english?.trim() || !latin?.trim()) continue
    // A name is also found the way it is shown: without brackets, and spelt out.
    const names = [english, cleanName(english.trim()), shownName(english.trim())]
    for (const key of new Set(names.map(normalise))) {
      if (!terms.has(key)) terms.set(key, [])
      terms.get(key).push({ id: id.trim(), latin: spelt(latin.trim()) })
    }
  }
  if (header?.[1] !== 'English' || header?.[2] !== 'Latin') {
    throw new Error(`TA2.csv: unexpected columns ${header?.join(', ')}`)
  }
  return terms
}

/** The TA2 term of a name, or null when there is none or the name is ambiguous. */
export function findTerm(name, terms) {
  for (const candidate of [name, cleanName(name)]) {
    const found = terms.get(normalise(candidate))
    if (!found) continue
    const latins = new Set(found.map((term) => term.latin))
    return latins.size === 1 ? found[0] : null
  }
  return null
}

/** Adds `latin` and `ta2` to every structure with a term. Returns the names left without. */
export function addLatin(index, terms, source) {
  const missing = new Set()
  const structures = index.structures.map((structure) => {
    const { latin: _latin, ta2: _ta2, ...others } = structure
    const rest = { ...others, name: shownName(structure.name) }
    const term = findTerm(rest.name, terms)
    if (!term) {
      missing.add(rest.name)
      return rest
    }
    return { ...rest, latin: term.latin, ta2: term.id }
  })
  return {
    index: { ...index, sources: { ...index.sources, latin: source }, structures },
    missing: [...missing].sort(),
  }
}

function option(name) {
  const i = process.argv.indexOf(`--${name}`)
  return i === -1 ? undefined : process.argv[i + 1]
}

function main() {
  const ta2Path = option('ta2')
  const data = option('data')
  const revision = option('revision')
  if (!ta2Path || !data || !revision) {
    console.error(
      'Usage: node pipeline/models/latin.js --ta2 <TA2.csv> --data <folder> --revision <commit> [--review <file>]',
    )
    process.exit(2)
  }
  const terms = parseTa2(readFileSync(ta2Path, 'utf8'))
  const indexPath = join(data, 'structures.json')
  const source = {
    ...TA2_SOURCE,
    url: TA2_SOURCE.url.replace('{revision}', revision),
    revision,
    importedAt: new Date().toISOString().slice(0, 10),
  }
  const { index, missing } = addLatin(JSON.parse(readFileSync(indexPath, 'utf8')), terms, source)
  writeFileSync(indexPath, formatIndex(index))
  const named = index.structures.filter((s) => s.latin).length
  console.log(
    `Latin names: ${named} of ${index.structures.length} structures; ${missing.length} names without a TA2 term`,
  )
  const reviewPath = option('review')
  if (reviewPath) writeFileSync(reviewPath, `${JSON.stringify({ missing }, null, 2)}\n`)
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main()
