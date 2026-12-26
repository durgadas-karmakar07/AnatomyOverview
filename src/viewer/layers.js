// Layers of the 3D view, following the body systems of the plan. Several layers can come
// from one model file (the visceral file holds five organ systems), so each layer names the
// system file it is drawn from. Listed from the outside of the body to the inside: this is
// the order the peel slider removes them in.

export const LAYER_GROUPS = [
  { id: 'outside', label: 'Outside in' },
  { id: 'vessels', label: 'Vessels and nerves' },
  { id: 'organs', label: 'Organs' },
]

export const LAYERS = [
  { id: 'skin', label: 'Skin', system: 'regions', group: 'outside', colour: 'skin' },
  { id: 'fasciae', label: 'Fasciae', system: 'muscular', group: 'outside', colour: 'tendon' },
  { id: 'muscles', label: 'Muscles', system: 'muscular', group: 'outside', colour: 'muscle' },
  {
    id: 'attachments',
    label: 'Muscle attachments',
    system: 'insertions',
    group: 'outside',
    colour: 'muscle',
  },
  {
    id: 'tendons',
    label: 'Tendons and ligaments',
    system: 'joints',
    group: 'outside',
    colour: 'tendon',
  },
  {
    id: 'joints',
    label: 'Joints and cartilage',
    system: 'joints',
    group: 'outside',
    colour: 'cartilage',
  },
  { id: 'skeleton', label: 'Skeleton', system: 'skeletal', group: 'outside', colour: 'bone' },
  {
    id: 'arteries',
    label: 'Arteries',
    system: 'cardiovascular',
    group: 'vessels',
    colour: 'artery',
  },
  { id: 'veins', label: 'Veins', system: 'cardiovascular', group: 'vessels', colour: 'vein' },
  {
    id: 'lymphatic',
    label: 'Lymphatic system',
    system: 'lymphoid',
    group: 'vessels',
    colour: 'lymphatic',
  },
  { id: 'nerves', label: 'Nerves', system: 'nervous', group: 'vessels', colour: 'nerve' },
  {
    id: 'brain',
    label: 'Brain and spinal cord',
    system: 'nervous',
    group: 'organs',
    colour: 'brain',
  },
  { id: 'sense', label: 'Sense organs', system: 'nervous', group: 'organs', colour: 'sense' },
  {
    id: 'respiratory',
    label: 'Respiratory',
    system: 'visceral',
    group: 'organs',
    colour: 'respiratory',
  },
  { id: 'heart', label: 'Heart', system: 'cardiovascular', group: 'organs', colour: 'heart' },
  {
    id: 'digestive',
    label: 'Digestive',
    system: 'visceral',
    group: 'organs',
    colour: 'digestive',
  },
  { id: 'urinary', label: 'Urinary', system: 'visceral', group: 'organs', colour: 'urinary' },
  {
    id: 'reproductive',
    label: 'Reproductive',
    system: 'visceral',
    group: 'organs',
    colour: 'reproductive',
  },
  {
    id: 'endocrine',
    label: 'Endocrine',
    system: 'visceral',
    group: 'organs',
    colour: 'endocrine',
  },
]

export const LAYER_BY_ID = new Map(LAYERS.map((layer) => [layer.id, layer]))

/** The layer shown when the app opens. Other layers load when they are switched on. */
export const FIRST_LAYER = 'skeleton'

// The eyeballs belong to the sense organs, but skin or muscles without them leave empty eye
// sockets: switching one of these layers on brings the sense organs along.
const FACE_LAYERS = new Set(['skin', 'muscles'])

/** The layers to show when these are asked for: the face layers bring the eyes. */
export function withEyes(layerIds) {
  return layerIds.some((id) => FACE_LAYERS.has(id))
    ? [...new Set([...layerIds, 'sense'])]
    : layerIds
}

/** Highest peel value: every layer but the innermost is removed. */
export const PEEL_MAX = LAYERS.length - 1

// Groups in structures.json that make up a layer of their own; the nearest one wins, so
// the heart is not taken for an artery. The coronary vessels are shown with the heart they feed.
const GROUP_LAYERS = {
  fasciae: 'fasciae',
  heart: 'heart',
  'arteries-of-heart': 'heart',
  'cardiac-veins': 'heart',
  'arterial-system': 'arteries',
  'venous-system': 'veins',
  'sense-organs': 'sense',
  'central-nervous-system': 'brain',
  'respiratory-system': 'respiratory',
  'thoracic-cavity': 'respiratory',
  'digestive-system': 'digestive',
  'abdominopelvic-cavity': 'digestive',
  'urinary-system': 'urinary',
  'genital-systems': 'reproductive',
  'endocrine-glands': 'endocrine',
}

const SYSTEM_LAYERS = {
  regions: 'skin',
  muscular: 'muscles',
  insertions: 'attachments',
  joints: 'joints',
  skeletal: 'skeleton',
  cardiovascular: 'arteries',
  lymphoid: 'lymphatic',
  nervous: 'nerves',
  visceral: 'digestive',
}

/** The layer a structure is drawn in: its nearest layer group, then its kind and system. */
export function layerFor(structure, byId) {
  const seen = new Set()
  for (let id = structure.parent; id && !seen.has(id); id = byId.get(id)?.parent) {
    seen.add(id)
    if (GROUP_LAYERS[id]) return GROUP_LAYERS[id]
  }
  if (structure.system === 'joints' && structure.kind === 'ligament') return 'tendons'
  return SYSTEM_LAYERS[structure.system] ?? 'skeleton'
}

/**
 * How much of a layer the peel slider leaves, from 1 (untouched) to 0 (removed).
 * At peel 1.5 the outermost layer is gone and the second one is half faded.
 */
export function peelFactor(layerId, peel) {
  const index = LAYERS.findIndex((layer) => layer.id === layerId)
  if (index < 0) return 1
  return Math.min(1, Math.max(0, 1 - (peel - index)))
}

/** The outermost layer the peel slider still leaves at least partly visible. */
export function peelStop(peel) {
  return LAYERS[Math.min(PEEL_MAX, Math.max(0, Math.floor(peel)))]
}

/**
 * What the peel slider does with the layers it passes: 'whole' takes them off the body, 'half'
 * takes them off the body's left half only, and 'xray' leaves their glowing edges.
 */
export const PEEL_STYLES = ['whole', 'half', 'xray']

/** Final opacity of a layer: its own opacity times what the peel slider leaves. */
export function layerOpacity(layer, peel, style = 'whole') {
  if (!layer?.visible) return 0
  return style === 'whole' ? layer.opacity * peelFactor(layer.id, peel) : layer.opacity
}

/** Whether the left half of a layer is cut away. */
export function isCut(layerId, { peel, peelStyle }) {
  return peelStyle === 'half' && peelFactor(layerId, peel) < 0.5
}

const PLACES = new Map(LAYERS.map((layer, place) => [layer.id, place]))

/**
 * X-ray: whether a layer is drawn as glowing edges. Those are the layers over the selected
 * parts; without a selection the ones the peel slider has passed; and with the slider at the
 * top all but the innermost layer that is on.
 */
export function isEdges(layerId, { layers, peel, peelStyle, selectedIds, index, broughtEyes }) {
  if (peelStyle !== 'xray') return false
  const place = PLACES.get(layerId)
  const chosen = selectedIds
    .map((id) => PLACES.get(index?.layers.get(id)))
    .filter((each) => each !== undefined)
  if (chosen.length) return place < Math.min(...chosen)
  if (peel >= 0.5) return peelFactor(layerId, peel) < 0.5
  // Eyes that only came with the skin do not count as the innermost layer.
  const shown = LAYERS.filter(({ id }) => layers[id]?.visible && !(id === 'sense' && broughtEyes))
  return place < PLACES.get(shown.at(-1)?.id)
}

/** Whether the body side setting lets a part show: midline parts always do. */
export function sideAllows(partSide, side) {
  return side === 'both' || !partSide || partSide === side
}
