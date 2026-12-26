// Structure index and 3D models, served by the data repository on GitHub Pages.
import { colourKeyFor } from './colours.js'
import { layerFor } from './layers.js'

// While developing, VITE_DATA_URL (set in the shell before `npm run dev`) points the app at
// a local copy of the data repository, to check new data before it is published.
export const DATA_URL =
  import.meta.env?.VITE_DATA_URL || 'https://durgadas-karmakar07.github.io/AnatomyOverview-data/'

/** The two bodies and the index file of each. The first one is shown when the app opens. */
const INDEX_FILES = { man: 'structures.json', woman: 'woman/structures.json' }
export const BODIES = Object.keys(INDEX_FILES)
export const otherBody = (body) => (body === 'man' ? 'woman' : 'man')

const nodeKey = (system, node) => `${system}\n${node}`

// Parts that lie inside a whole organ that is also in the model: the liver segments inside
// the liver, the lining inside the stomach. Drawn together they hide or flicker through each
// other, so these are only drawn when they are selected. The data marks them with `inner`;
// for these organs everything below them is inside, marked or not.
const INNER_DETAIL_OF = new Set(['liver', 'stomach', 'kidney-left', 'kidney-right', 'uterus'])

function isInnerDetail(structure, byId) {
  if (structure.inner) return true
  const seen = new Set()
  for (let id = structure.parent; id && !seen.has(id); id = byId.get(id)?.parent) {
    seen.add(id)
    if (INNER_DETAIL_OF.has(id) && byId.get(id)?.mesh) return true
  }
  return false
}

/**
 * Lookups over structures.json: entries by id, systems by id (with their part count),
 * parts by system and original model node name, and for every part its colour key, its
 * layer and whether it is an inner detail. Layers get their part counts. `partsUnder(id)`
 * lists the parts in a branch of the tree (a part counts itself), `ownParts(id)` only those
 * of the branch's own system, and `roots` are the top groups in file order.
 */
export function buildIndex(json) {
  const byId = new Map(json.structures.map((structure) => [structure.id, structure]))
  const systems = new Map(json.systems.map((system) => [system.id, { ...system, parts: 0 }]))
  const byNode = new Map()
  const colours = new Map()
  const layers = new Map()
  const layerParts = new Map()
  const innerDetails = new Set()

  for (const structure of json.structures) {
    if (!structure.mesh) continue
    byNode.set(nodeKey(structure.system, structure.mesh.node), structure)
    colours.set(structure.id, colourKeyFor(structure, byId))
    const layer = layerFor(structure, byId)
    layers.set(structure.id, layer)
    layerParts.set(layer, (layerParts.get(layer) ?? 0) + 1)
    if (isInnerDetail(structure, byId)) innerDetails.add(structure.id)
    const system = systems.get(structure.system)
    if (system) system.parts += 1
  }

  const under = new Map()
  const partsUnder = (id) => {
    if (under.has(id)) return under.get(id)
    under.set(id, []) // guards against a cycle in the data
    const structure = byId.get(id)
    const list = structure?.mesh ? [id] : []
    for (const child of structure?.children ?? []) list.push(...partsUnder(child))
    under.set(id, list)
    return list
  }

  // The parts of a branch that belong to its own system: the muscle attachment areas filed
  // under each bone belong to another system, so "Bones of upper limb" means the bones.
  const own = new Map()
  const ownParts = (id) => {
    if (!own.has(id)) {
      const system = byId.get(id)?.system
      const all = partsUnder(id)
      const same = all.filter((part) => byId.get(part)?.system === system)
      own.set(id, same.length ? same : all)
    }
    return own.get(id)
  }

  return {
    byId,
    systems,
    colours,
    layers,
    layerParts,
    innerDetails,
    sources: json.sources ?? {},
    roots: json.structures.filter((structure) => !structure.parent).map((s) => s.id),
    partsUnder,
    ownParts,
    partByNode: (system, node) => byNode.get(nodeKey(system, node)) ?? null,
  }
}

/** Reads the index of one body. */
export async function fetchIndex(body = 'man', signal) {
  const file = INDEX_FILES[body]
  const response = await fetch(new URL(file, DATA_URL), { signal })
  if (!response.ok) throw new Error(`${file} returned HTTP ${response.status}`)
  return buildIndex(await response.json())
}

/** Downloads a file and reports progress from 0 to 1 while it arrives. */
export async function fetchWithProgress(url, onProgress, signal) {
  const response = await fetch(url, { signal })
  if (!response.ok) throw new Error(`${url} returned HTTP ${response.status}`)
  const total = Number(response.headers.get('content-length')) || 0
  if (!response.body || !total) return response.arrayBuffer()

  const reader = response.body.getReader()
  const chunks = []
  let received = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
    received += value.length
    onProgress?.(Math.min(1, received / total))
  }
  const buffer = new Uint8Array(received)
  let offset = 0
  for (const chunk of chunks) {
    buffer.set(chunk, offset)
    offset += chunk.length
  }
  return buffer.buffer
}

export function modelUrl(index, systemId, variant) {
  const system = index.systems.get(systemId)
  return new URL(system.models[variant], DATA_URL).href
}

/**
 * Writes a list of parts as briefly as possible for a link: a group whose parts are all in
 * the list stands for them. Parts keep their own id, since a part's children are separate.
 */
export function compressIds(index, ids) {
  const wanted = new Set(ids)
  const out = []
  const seen = new Set()
  const visit = (id) => {
    if (seen.has(id)) return
    seen.add(id)
    const structure = index.byId.get(id)
    const parts = index.partsUnder(id)
    if (!structure || !parts.some((part) => wanted.has(part))) return
    if (!structure.mesh && parts.every((part) => wanted.has(part))) {
      out.push(id)
      return
    }
    if (structure.mesh && wanted.has(id)) out.push(id)
    for (const child of structure.children ?? []) visit(child)
  }
  for (const root of index.roots) visit(root)
  const covered = new Set(expandIds(index, out))
  return [...out, ...ids.filter((id) => !covered.has(id))]
}

/** The parts a list from a link stands for: group ids become their parts. */
export function expandIds(index, ids) {
  const parts = ids.flatMap((id) => {
    const structure = index.byId.get(id)
    if (!structure) return []
    return structure.mesh ? [id] : index.partsUnder(id)
  })
  return [...new Set(parts)]
}
