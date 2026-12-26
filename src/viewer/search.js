// Search over every part, group and layer: English names, Latin names (TA2), common
// synonyms from Wikidata ("collarbone" finds Clavicle) and layer names, tolerant of typos
// ("femer" finds Femur). The index is built the first time the
// search is used, so it costs nothing on the first visit.
import { LAYERS } from './layers.js'

const MAX_RESULTS = 40

/** The layer a structure belongs to: its own for a part, its first part's for a group. */
export function layerOfStructure(index, id) {
  const first = index.ownParts(id)[0]
  return first ? index.layers.get(first) : null
}

export function searchDocuments(index) {
  const documents = []
  for (const structure of index.byId.values()) {
    const parts = index.ownParts(structure.id).length
    if (!parts) continue
    documents.push({
      id: structure.id,
      name: structure.name,
      latin: structure.latin ?? '',
      alias: '',
      synonyms: (structure.synonyms ?? []).join(', '),
      type: structure.mesh ? 'part' : 'group',
      layer: layerOfStructure(index, structure.id),
      side: structure.side ?? null,
      parts,
    })
  }
  for (const layer of LAYERS) {
    const parts = index.layerParts.get(layer.id)
    if (!parts) continue
    documents.push({
      id: `layer:${layer.id}`,
      name: layer.label,
      latin: '',
      alias: `${layer.label} system`,
      synonyms: '',
      type: 'layer',
      layer: layer.id,
      side: null,
      parts,
    })
  }
  return documents
}

export async function createSearch(index) {
  const { default: MiniSearch } = await import('minisearch')
  const search = new MiniSearch({
    fields: ['name', 'latin', 'alias', 'synonyms'],
    storeFields: ['name', 'latin', 'type', 'layer', 'side', 'parts'],
    searchOptions: {
      prefix: true,
      fuzzy: 0.2,
      combineWith: 'AND',
      boost: { name: 2, alias: 2 },
      // Layers and whole organs rank above the many small parts that share a word.
      boostDocument: (id, term, stored) => (stored?.type === 'layer' ? 1.6 : 1),
    },
  })
  search.addAll(searchDocuments(index))
  return search
}

/**
 * Runs a query and groups the results by layer, best group first. With `layer` set, only
 * that layer's results are kept. `other` is the other body: { body, search, isHere },
 * where `isHere(id)` tells whether the shown body has a part. What only the other body has is
 * offered too, marked with `body`. Returns { groups: [{ layer, results }], layers } where `layers` lists every layer
 * that had results, for the filter chips.
 */
export function runSearch(search, query, layer = null, other = null) {
  const text = query.trim()
  let found = text ? search.search(text) : []
  if (text && other) {
    const only = other.search
      .search(text)
      .filter((result) => result.type !== 'layer' && !other.isHere(result.id))
      .map((result) => ({ ...result, body: other.body }))
    if (only.length) found = [...found, ...only].sort((a, b) => b.score - a.score)
  }
  const layers = [...new Set(found.map((result) => result.layer).filter(Boolean))]
  const kept = (layer ? found.filter((result) => result.layer === layer) : found).slice(
    0,
    MAX_RESULTS,
  )
  const groups = new Map()
  for (const result of kept) {
    const key = result.layer ?? 'other'
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(result)
  }
  return { groups: [...groups].map(([key, results]) => ({ layer: key, results })), layers }
}
