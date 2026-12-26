// Adds structures to structures.json that the man's source model does not have: hairs grown on
// his skin (skin/hair.js) and organs from real scans (organs-parts.js, organs-*.js). Entries
// that are there already are written again from this list; what later scripts added to them
// (names, texts) is kept. Structures that the woman has too take these from her.
//
// The shapes come first (man.js), because an entry needs its node in the model file.
//
// Usage: node pipeline/models/extras.js --data <AnatomyOverview-data> --ta2 <TA2.csv>

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { meshNodeNames, readGlbJson } from './compress.js'
import { findTerm, parseTa2 } from './latin.js'
import { ORGAN_EXTRAS, SCAN_SOURCE, SHORTENED } from './organs-parts.js'
import { formatIndex, slugify } from './structures.js'
import { modelPath } from './systems.js'

const SIDES = [
  ['left', 'l'],
  ['right', 'r'],
]

/** One entry per side of a structure that comes in pairs. */
const pair = (name, more) =>
  SIDES.map(([side, end]) => ({
    id: slugify(`${name} ${side}`),
    name,
    side,
    node: `${name}.${end}`,
    ...more,
  }))

/**
 * What is added: `node` is the name in the model file (a group has none), `term` the English
 * TA2 term when it differs from the name (null when there is none), `origin` where the form
 * comes from ('scan': a real body, 'drawn': made for this atlas), `inner` that a part lies
 * inside its parent. An id he has as a group gives that group a shape of its own. A group can
 * name `parts` of his that belong to it and hang in a wrong place in the source model.
 */
export const EXTRAS = [
  ...['Hairs of vestibule of nose', 'Hairs of tragus'].flatMap((name) =>
    pair(name, { parent: 'hairs', system: 'regions', regions: ['head'], origin: 'drawn' }),
  ),
  ...pair('Axillary hairs', {
    parent: 'hairs',
    system: 'regions',
    regions: ['upper-limb'],
    origin: 'drawn',
  }),
  ...ORGAN_EXTRAS,
  {
    id: 'left-atrioventricular-valve',
    name: 'Left atrioventricular valve',
    system: 'cardiovascular',
    parent: 'valvular-complex-of-heart',
    parts: ['posterior-leaflet-of-left-atrioventricular-valve'],
  },
]

/** What other scripts add to an entry. */
const KEPT = ['wikidata', 'fma', 'synonyms', 'about']

/** The parts that are in a model file, and the groups that hold at least one part. */
function present(extras, nodesOf, his) {
  const kept = new Set(
    extras.filter(({ node, parts, system }) =>
      node ? nodesOf(system).has(node) : parts?.every((id) => his.has(id)),
    ),
  )
  let before = -1
  while (kept.size > before) {
    before = kept.size
    const parents = new Set([...kept].map(({ parent }) => parent))
    for (const extra of extras) if (!extra.node && parents.has(extra.id)) kept.add(extra)
  }
  return extras.filter((extra) => kept.has(extra))
}

/** A group without the shape that an earlier run gave it. */
function plainGroup({ id, name, system, parent, children, hasContent, ...rest }) {
  const { latin, ta2, wikidata, fma, synonyms } = rest
  const names = { ...(latin && { latin, ta2 }), ...(wikidata && { wikidata }) }
  const more = { ...(fma && { fma }), ...(synonyms && { synonyms }) }
  return { id, name, system, parent, children, hasContent, ...names, ...more }
}

/** Points parts of his that were cut shorter to their new shape, when the model file has it. */
function shorten(structures, nodesOf) {
  for (const { id, before, node } of SHORTENED) {
    const entry = structures.find((s) => s.id === id)
    if (!entry?.mesh) continue
    const now = nodesOf(entry.system).has(node) ? node : before
    entry.mesh = { ...entry.mesh, node: now }
  }
}

/**
 * @param {{ structures: object[] }} index
 * @param {object[]} extras
 * @param {Map<string, object[]>} terms TA2 terms by English name
 * @param {(system: string) => Set<string>} nodesOf the node names in a system's model file
 * @param {Map<string, object>} [hers] the woman's structures by id
 */
export function addExtras(index, extras, terms, nodesOf, hers = new Map()) {
  const ours = new Set(extras.map(({ id }) => id))
  const before = new Map(index.structures.map((s) => [s.id, s]))
  const added = present(extras, nodesOf, before)
  const byId = new Map()
  for (const old of index.structures) {
    const children = old.children.filter((id) => !ours.has(id))
    if (!ours.has(old.id)) byId.set(old.id, { ...old, children })
    // A group of his that is on the list for its shape stays, with or without it.
    else if (children.length) byId.set(old.id, plainGroup({ ...old, children }))
  }
  for (const extra of added) {
    const { id, name, system, parent, node = null, kind = 'part', parts = [] } = extra
    const children = (byId.get(id)?.children ?? []).filter((child) => !parts.includes(child))
    for (const part of parts) {
      const moved = byId.get(part)
      const wrong = byId.get(moved.parent)
      wrong.children = wrong.children.filter((child) => child !== part)
      moved.parent = id
    }
    const term = extra.term === null ? null : findTerm(extra.term ?? name, terms)
    const [earlier, same] = [before.get(id), hers.get(id)]
    const entry = {
      id,
      name,
      ...(node && { kind }),
      system,
      ...(node && { regions: extra.regions ?? [], side: extra.side ?? null }),
      parent,
      children: [...children, ...parts],
      ...(node && { mesh: { file: modelPath(system, 'desktop'), node } }),
      ...(extra.origin && { origin: extra.origin }),
      ...(extra.inner && { inner: true }),
      hasContent: earlier?.hasContent || same?.hasContent || false,
      ...(term && { latin: term.latin, ta2: term.id }),
    }
    for (const field of KEPT) {
      const value = earlier?.[field] ?? same?.[field]
      if (value !== undefined) entry[field] = value
    }
    byId.set(id, entry)
  }
  const structures = [...byId.values()]
  for (const { id, parent } of structures) {
    if (!ours.has(id)) continue
    if (!byId.has(parent)) throw new Error(`"${id}": no parent "${parent}"`)
    byId.get(parent).children.push(id)
  }
  shorten(structures, nodesOf)
  for (const { children } of structures) children.sort()
  const { scan: _scan, ...sources } = index.sources ?? {}
  if (added.some(({ origin }) => origin === 'scan')) {
    return { ...index, sources: { scan: SCAN_SOURCE, ...sources }, structures }
  }
  return { ...index, ...(index.sources && { sources }), structures }
}

function option(name) {
  const at = process.argv.indexOf(`--${name}`)
  return at < 0 ? null : process.argv[at + 1]
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [data, ta2] = ['data', 'ta2'].map(option)
  if (!data || !ta2) {
    console.error('Usage: node pipeline/models/extras.js --data <folder> --ta2 <TA2.csv>')
    process.exit(2)
  }
  const nodes = new Map()
  const nodesOf = (system) => {
    if (!nodes.has(system)) {
      const file = join(data, modelPath(system, 'desktop'))
      const names = existsSync(file) ? meshNodeNames(readGlbJson(readFileSync(file))) : []
      nodes.set(system, new Set(names))
    }
    return nodes.get(system)
  }
  const file = join(data, 'structures.json')
  const index = JSON.parse(readFileSync(file, 'utf8'))
  const woman = join(data, 'woman/structures.json')
  const hers = existsSync(woman) ? JSON.parse(readFileSync(woman, 'utf8')).structures : []
  const next = addExtras(
    index,
    EXTRAS,
    parseTa2(readFileSync(ta2, 'utf8')),
    nodesOf,
    new Map(hers.map((s) => [s.id, s])),
  )
  writeFileSync(file, formatIndex(next))
  const added = next.structures.filter(({ id }) => EXTRAS.some((extra) => extra.id === id))
  console.log(`structures.json: ${next.structures.length} entries, ${added.length} from this list`)
}
