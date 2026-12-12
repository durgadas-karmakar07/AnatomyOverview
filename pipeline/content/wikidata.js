// Maps the structures in structures.json to Wikidata items and adds to each matched
// structure the item id (`wikidata`), its Foundational Model of Anatomy id (`fma`, when the
// item has exactly one) and its English synonyms (`synonyms`: the item's English label and
// aliases). Wikidata is CC0.
//
// A structure is matched by its TA2 number (Wikidata property P7173). One without a TA2
// number, or whose number no item carries, is matched by its English name against the
// labels, then the aliases, of anatomy items (items with a TA2, TA98, FMA or UBERON id).
// Only a single match counts; anything else goes to the review list. Muscle attachment
// areas ("(origin)", "(insertion)") are not matched: they are areas, not structures.
//
// Usage: node pipeline/content/wikidata.js --data <AnatomyOverview-data> --cache <folder>
//          [--review <file>] [--refresh] [--contact <address>]
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { cleanName } from '../models/latin.js'
import { formatIndex } from '../models/structures.js'
import { chunks, createClient, flag, option, qid } from './wikimedia.js'

export const WIKIDATA_SOURCE = {
  name: 'Wikidata',
  url: 'https://www.wikidata.org/',
  licence: 'CC0 1.0',
  licenceUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
  fields: ['wikidata', 'fma', 'synonyms'],
}

export const normalise = (text) =>
  text.toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ').trim()

/** Spellings that differ only in spaces, hyphens or case count as one ("knee cap", "kneecap"). */
const spelling = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')

/** Muscle attachment areas are areas on a bone, named after their muscle. */
export const isAttachmentArea = (structure) =>
  structure.system === 'insertions' || /\((origin|insertion)s?\)\s*$/i.test(structure.name)

/** Spellings to look up on Wikidata, whose labels are mostly lower case ("left ventricle"). */
export function nameVariants(name) {
  const out = new Set()
  for (const base of [name, cleanName(name)]) {
    if (!base) continue
    out.add(base)
    out.add(base.toLowerCase())
    out.add(base.charAt(0).toLowerCase() + base.slice(1))
  }
  return [...out]
}

const ANATOMY_ITEM = `{ ?item wdt:P7173 [] } UNION { ?item wdt:P1323 [] } UNION { ?item wdt:P1402 [] } UNION { ?item wdt:P1554 [] }`

export const TA2_QUERY = 'SELECT ?item ?ta2 WHERE { ?item wdt:P7173 ?ta2 }'

export function nameQuery(variants) {
  const values = variants.map((v) => `${JSON.stringify(v)}@en`).join(' ')
  return `SELECT ?name ?item ?how WHERE {
  VALUES ?name { ${values} }
  { ?item rdfs:label ?name. BIND("label" AS ?how) } UNION { ?item skos:altLabel ?name. BIND("alias" AS ?how) }
  FILTER EXISTS { ${ANATOMY_ITEM} }
}`
}

const items = (qids) => qids.map((id) => `wd:${id}`).join(' ')

export function detailsQuery(qids) {
  return `SELECT ?item ?label ?fma ?en ?simple ?links ?rev WHERE {
  VALUES ?item { ${items(qids)} }
  ?item wikibase:sitelinks ?links; schema:version ?rev.
  OPTIONAL { ?item rdfs:label ?label FILTER(LANG(?label) = "en") }
  OPTIONAL { ?item wdt:P1402 ?fma }
  OPTIONAL { ?en schema:about ?item; schema:isPartOf <https://en.wikipedia.org/> }
  OPTIONAL { ?simple schema:about ?item; schema:isPartOf <https://simple.wikipedia.org/> }
}`
}

export const aliasQuery = (qids) =>
  `SELECT ?item ?alias WHERE { VALUES ?item { ${items(qids)} } ?item skos:altLabel ?alias FILTER(LANG(?alias) = "en") }`

export const classQuery = (qids) =>
  `SELECT ?item ?class WHERE { VALUES ?item { ${items(qids)} } ?item wdt:P31|wdt:P279 ?c. ?c rdfs:label ?class FILTER(LANG(?class) = "en") }`

/**
 * Details of Wikidata items: English label, FMA ids, English and Simple English Wikipedia
 * article URLs, number of Wikipedia sitelinks and the item's revision.
 * @returns {Promise<Map<string, {label, fma: string[], en, simple, links: number, revision: number}>>}
 */
export async function fetchItemDetails(client, qids) {
  const details = new Map()
  for (const batch of chunks(qids, 250)) {
    for (const row of await client.sparql(detailsQuery(batch))) {
      const id = qid(row.item)
      if (!details.has(id)) {
        details.set(id, {
          label: row.label ?? null,
          fma: [],
          en: row.en ?? null,
          simple: row.simple ?? null,
          links: Number(row.links),
          revision: Number(row.rev),
        })
      }
      const entry = details.get(id)
      if (row.fma && !entry.fma.includes(row.fma)) entry.fma.push(row.fma)
    }
  }
  return details
}

async function fetchMultiMap(client, qids, query, field) {
  const out = new Map()
  for (const batch of chunks(qids, 250)) {
    for (const row of await client.sparql(query(batch))) {
      const id = qid(row.item)
      if (!out.has(id)) out.set(id, [])
      if (!out.get(id).includes(row[field])) out.get(id).push(row[field])
    }
  }
  return out
}

/**
 * Chooses between several items for one name: the human item ("human eye" for Eye) when
 * exactly one candidate is named so, else the one item named exactly like the structure
 * (singular or plural). Returns null when that does not give a single item.
 */
export function pickItem(name, candidates, labels) {
  const base = normalise(cleanName(name))
  const keys = new Set([base, base.replace(/s$/, '')])
  const labelOf = (id) => normalise(labels.get(id) ?? '')
  for (const wanted of [(key) => `human ${key}`, (key) => key]) {
    const found = candidates.filter((id) => [...keys].some((key) => labelOf(id) === wanted(key)))
    if (found.length === 1) return found[0]
  }
  return null
}

/**
 * Matches structures to items. `ta2Items`: TA2 number -> item ids; `nameItems`: normalised
 * name -> { label: Set, alias: Set } of item ids; `labels`: item id -> English label, used
 * to choose between several items.
 */
export function matchStructures(structures, ta2Items, nameItems, labels = new Map()) {
  const matches = new Map()
  const review = { ambiguousTa2: new Map(), ambiguousName: new Map(), unmatched: new Set() }
  let attachmentAreas = 0
  for (const structure of structures) {
    if (isAttachmentArea(structure)) {
      attachmentAreas += 1
      continue
    }
    const byTa2 = structure.ta2 ? [...(ta2Items.get(structure.ta2) ?? [])] : []
    if (byTa2.length === 1) {
      matches.set(structure.id, { qid: byTa2[0], via: 'ta2' })
      continue
    }
    if (byTa2.length > 1) {
      const picked = pickItem(structure.name, byTa2, labels)
      if (picked) matches.set(structure.id, { qid: picked, via: 'ta2-label', candidates: byTa2 })
      else review.ambiguousTa2.set(structure.name, { ta2: structure.ta2, items: byTa2.sort() })
      continue
    }
    let found = null
    for (const key of new Set([normalise(structure.name), normalise(cleanName(structure.name))])) {
      const entry = nameItems.get(key)
      if (!entry) continue
      const label = [...entry.label]
      const alias = [...entry.alias].filter((id) => !entry.label.has(id))
      const picked = label.length > 1 ? pickItem(structure.name, label, labels) : null
      if (label.length === 1) found = { qid: label[0], via: 'label' }
      else if (picked) found = { qid: picked, via: 'label', candidates: label }
      else if (label.length === 0 && alias.length === 1) found = { qid: alias[0], via: 'alias' }
      else review.ambiguousName.set(structure.name, [...label, ...alias].sort())
      if (found) break
    }
    if (found) {
      matches.set(structure.id, found)
      review.ambiguousName.delete(structure.name)
    } else if (!review.ambiguousName.has(structure.name)) {
      review.unmatched.add(structure.name)
    }
  }
  return { matches, review, attachmentAreas }
}

/**
 * English synonyms for a structure: the item's label and aliases, without the structure's
 * own name or Latin name, without the name of a structure matched to another item, and
 * without repeats. `otherNames`: normalised name -> set of item ids (null when unmatched).
 */
export function synonymsFor(structure, itemId, terms, otherNames) {
  const own = new Set(
    [structure.name, cleanName(structure.name), structure.latin].filter(Boolean).map(spelling),
  )
  const seen = new Set()
  const out = []
  for (const term of terms) {
    if (!term || !/\p{L}/u.test(term)) continue
    const key = spelling(term)
    if (own.has(key) || seen.has(key)) continue
    const users = otherNames.get(normalise(term))
    if (users && [...users].some((id) => id !== itemId)) continue
    seen.add(key)
    out.push(term.trim())
  }
  return out
}

// Class names are read by their last word: "long bone" is a bone, "synovial bursa" and
// "cranial nerve nucleus" are not.
const KIND_PATTERNS = [
  ['ligament', /\bligaments?$/],
  ['joint', /\b(joints?|articulations?|sutures?|symphys[ie]s)$/],
  ['artery', /\barter(y|ies)$/],
  ['vein', /\bveins?$/],
  ['nerve', /\bnerves?$/],
  ['lymph', /\blymph nodes?$/],
  ['muscle', /\bmuscles?$/],
  ['bone', /\bbones?$/],
]

/** A kind suggested by the names of an item's classes, or null. */
export function kindFromClasses(classes) {
  // "ligament of ankle joint" is a ligament: read the words before " of ".
  const heads = classes.map((name) => name.toLowerCase().split(' of ')[0].trim())
  for (const [kind, pattern] of KIND_PATTERNS) {
    if (heads.some((head) => pattern.test(head))) return kind
  }
  return null
}

/** Writes `wikidata`, `fma` and `synonyms` into every structure (replacing old values). */
export function applyWikidata(index, matches, details, aliases, source) {
  const otherNames = new Map()
  for (const structure of index.structures) {
    const key = normalise(structure.name)
    if (!otherNames.has(key)) otherNames.set(key, new Set())
    otherNames.get(key).add(matches.get(structure.id)?.qid ?? null)
  }
  const structures = index.structures.map((structure) => {
    const { wikidata: _w, fma: _f, synonyms: _s, ...rest } = structure
    const match = matches.get(structure.id)
    if (!match) return rest
    const item = details.get(match.qid)
    const out = { ...rest, wikidata: match.qid }
    if (item?.fma.length === 1) out.fma = item.fma[0]
    const terms = [item?.label, ...(aliases.get(match.qid) ?? [])]
    const synonyms = synonymsFor(structure, match.qid, terms, otherNames)
    if (synonyms.length) out.synonyms = synonyms
    return out
  })
  return { ...index, sources: { ...index.sources, wikidata: source }, structures }
}

async function main() {
  const data = option('data')
  const cache = option('cache')
  if (!data || !cache) {
    console.error(
      'Usage: node pipeline/content/wikidata.js --data <folder> --cache <folder> [--review <file>] [--refresh] [--contact <address>]',
    )
    process.exit(2)
  }
  const client = createClient({ cache, contact: option('contact'), refresh: flag('refresh') })
  const indexPath = join(data, 'structures.json')
  const index = JSON.parse(readFileSync(indexPath, 'utf8'))
  const structures = index.structures

  const ta2Items = new Map()
  for (const row of await client.sparql(TA2_QUERY)) {
    if (!ta2Items.has(row.ta2)) ta2Items.set(row.ta2, new Set())
    ta2Items.get(row.ta2).add(qid(row.item))
  }
  console.log(`Wikidata: ${ta2Items.size} TA2 numbers on items`)

  // Names to look up: structures whose TA2 number matched no item, or that have none.
  const variantOf = new Map()
  for (const structure of structures) {
    if (isAttachmentArea(structure)) continue
    if (structure.ta2 && ta2Items.has(structure.ta2)) continue
    for (const base of new Set([structure.name, cleanName(structure.name)])) {
      for (const variant of nameVariants(base)) variantOf.set(variant, normalise(base))
    }
  }
  const nameItems = new Map()
  for (const batch of chunks([...variantOf.keys()], 300)) {
    for (const row of await client.sparql(nameQuery(batch))) {
      const key = variantOf.get(row.name) ?? normalise(row.name)
      if (!nameItems.has(key)) nameItems.set(key, { label: new Set(), alias: new Set() })
      nameItems.get(key)[row.how].add(qid(row.item))
    }
  }

  // Labels of the candidates where a TA2 number or a name fits several items.
  const first = matchStructures(structures, ta2Items, nameItems)
  const candidates = new Set()
  for (const { items } of first.review.ambiguousTa2.values())
    items.forEach((id) => candidates.add(id))
  for (const items of first.review.ambiguousName.values()) items.forEach((id) => candidates.add(id))
  const labels = new Map()
  for (const [id, item] of await fetchItemDetails(client, [...candidates].sort())) {
    labels.set(id, item.label)
  }
  const { matches, review, attachmentAreas } = matchStructures(
    structures,
    ta2Items,
    nameItems,
    labels,
  )
  const qids = [...new Set([...matches.values()].map((m) => m.qid))].sort()
  const details = await fetchItemDetails(client, qids)
  const aliases = await fetchMultiMap(client, qids, aliasQuery, 'alias')
  const classes = await fetchMultiMap(client, qids, classQuery, 'class')

  const source = { ...WIKIDATA_SOURCE, importedAt: new Date().toISOString().slice(0, 10) }
  const updated = applyWikidata(index, matches, details, aliases, source)
  writeFileSync(indexPath, formatIndex(updated))

  const named = (list) => [...list].sort()
  const viaAlias = new Map()
  const chosen = new Map()
  const noArticle = new Map()
  const severalFma = new Map()
  const kindMismatches = []
  for (const structure of structures) {
    const match = matches.get(structure.id)
    if (!match) continue
    const item = details.get(match.qid)
    if (match.via === 'alias')
      viaAlias.set(structure.name, { wikidata: match.qid, label: item?.label })
    if (match.candidates) {
      chosen.set(structure.name, {
        wikidata: match.qid,
        label: item?.label,
        from: match.candidates.map((id) => `${id} ${labels.get(id) ?? ''}`.trim()),
      })
    }
    if (!item?.en) noArticle.set(structure.name, { wikidata: match.qid, label: item?.label })
    if (item?.fma.length > 1) severalFma.set(structure.name, { wikidata: match.qid, fma: item.fma })
    const suggested = kindFromClasses(classes.get(match.qid) ?? [])
    if (structure.kind && suggested && suggested !== structure.kind) {
      kindMismatches.push({
        id: structure.id,
        name: structure.name,
        kind: structure.kind,
        suggested,
        wikidata: match.qid,
        classes: classes.get(match.qid),
      })
    }
  }
  const withSynonyms = updated.structures.filter((s) => s.synonyms).length
  const summary = {
    structures: structures.length,
    attachmentAreas,
    matched: matches.size,
    byTa2: [...matches.values()].filter((m) => m.via.startsWith('ta2')).length,
    byLabel: [...matches.values()].filter((m) => m.via === 'label').length,
    byAlias: [...matches.values()].filter((m) => m.via === 'alias').length,
    chosenFromSeveral: chosen.size,
    items: qids.length,
    itemsWithEnglishArticle: [...details.values()].filter((d) => d.en).length,
    itemsWithSimpleArticle: [...details.values()].filter((d) => d.simple).length,
    withFma: updated.structures.filter((s) => s.fma).length,
    withSynonyms,
    unmatchedNames: review.unmatched.size,
    ambiguousNames: review.ambiguousName.size + review.ambiguousTa2.size,
    kindMismatches: kindMismatches.length,
  }
  console.log(JSON.stringify(summary, null, 2))
  console.log(`Requests sent: ${client.requests}`)

  const reviewPath = option('review')
  if (reviewPath) {
    const report = {
      summary,
      ambiguousTa2: Object.fromEntries([...review.ambiguousTa2].sort()),
      ambiguousName: Object.fromEntries([...review.ambiguousName].sort()),
      matchedByAlias: Object.fromEntries([...viaAlias].sort()),
      chosenFromSeveral: Object.fromEntries([...chosen].sort()),
      noEnglishArticle: Object.fromEntries([...noArticle].sort()),
      severalFma: Object.fromEntries([...severalFma].sort()),
      kindMismatches,
      unmatched: named(review.unmatched),
    }
    writeFileSync(reviewPath, `${JSON.stringify(report, null, 2)}\n`)
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((error) => {
    console.error(error)
    process.exit(1)
  })
}
