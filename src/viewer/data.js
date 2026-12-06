// Structure index and 3D models, served by the data repository on GitHub Pages.
import { colourKeyFor } from './colours.js'
import { layerFor } from './layers.js'

export const DATA_URL = 'https://durgadas-karmakar07.github.io/AnatomyOverview-data/'

const nodeKey = (system, node) => `${system}\n${node}`

// Parts that lie inside a whole organ that is also in the model: the liver segments inside
// the liver and the lining inside the stomach. Drawn together they hide or flicker through
// each other, so these are only drawn when they are selected.
const INNER_DETAIL_OF = new Set(['liver', 'stomach'])

/**
 * Lookups over structures.json: entries by id, systems by id (with their part count),
 * parts by system and original model node name, and for every part its colour key, its
 * layer and whether it is an inner detail. Layers get their part counts.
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
    if (INNER_DETAIL_OF.has(structure.parent) && byId.get(structure.parent)?.mesh) {
      innerDetails.add(structure.id)
    }
    const system = systems.get(structure.system)
    if (system) system.parts += 1
  }

  return {
    byId,
    systems,
    colours,
    layers,
    layerParts,
    innerDetails,
    partByNode: (system, node) => byNode.get(nodeKey(system, node)) ?? null,
  }
}

export async function fetchIndex(signal) {
  const response = await fetch(new URL('structures.json', DATA_URL), { signal })
  if (!response.ok) throw new Error(`structures.json returned HTTP ${response.status}`)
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
