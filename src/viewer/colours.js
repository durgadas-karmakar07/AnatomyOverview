// Colours of the 3D parts, from the anatomy colour table and the organ shades in the design
// system. The models carry no materials, so each part is coloured by its group, kind and
// system. A colour key may end in "~sheet": a covering sheet drawn see-through.

export const MATERIAL_COLOURS = {
  skin: '#e3b394',
  muscle: '#b8423e',
  insertion: '#de5f5c',
  tendon: '#d9cba3',
  bone: '#eee4cf',
  cartilage: '#a9c7d6',
  nerve: '#f2c94c',
  artery: '#e5484d',
  vein: '#4f7fe8',
  lymphatic: '#7cc66a',
  heart: '#d63f52',
  respiratory: '#f09db3',
  digestive: '#e8a06b',
  urinary: '#e2c35e',
  reproductive: '#c99be0',
  endocrine: '#5ec8e6',
  brain: '#f1b7c4',
  sense: '#c8d3e0',
  // Organ shades: organs of one system get their own shade so they can be told apart.
  liver: '#a85c47',
  gallbladder: '#7fb069',
  'small-intestine': '#f2b994',
  'large-intestine': '#d9895a',
  pancreas: '#e8c48e',
  mouth: '#e59a8f',
  airway: '#e9cbd4',
  kidney: '#bf6f5c',
  cerebellum: '#e4a0b2',
  'deep-brain': '#d99aae',
  ventricle: '#b5e0ec',
}

const SHEET = '~sheet'

// Thin sheets that wrap organs (fasciae around muscles, pleura around the lungs, the
// peritoneal folds in front of the intestines, the meninges around the brain). Drawn solid
// they hide what they wrap, so they are drawn see-through and let clicks pass.
const SHEET_GROUPS = new Set(['fasciae', 'peritoneal-structures', 'thoracic-cavity', 'meninges'])
const SHEET_ALPHA = 0.3

/** Opacity of a part before any layer fading: low for covering sheets, 1 for the rest. */
export function partAlpha(colourKey) {
  return colourKey?.endsWith(SHEET) ? SHEET_ALPHA : 1
}

/** The colour of a colour key, without its sheet marker. */
export function baseColour(colourKey) {
  return MATERIAL_COLOURS[colourKey.replace(SHEET, '')] ?? MATERIAL_COLOURS.bone
}

// Groups (or parts) in structures.json whose parts take a colour other than their
// system's. The nearest listed one wins, so the heart is not coloured as an artery.
const GROUP_COLOURS = {
  liver: 'liver',
  gallbladder: 'gallbladder',
  'extrahepatic-bile-ducts': 'gallbladder',
  'small-intestine': 'small-intestine',
  'large-intestine': 'large-intestine',
  pancreas: 'pancreas',
  mouth: 'mouth',
  'tracheobronchial-tree': 'airway',
  larynx: 'airway',
  nose: 'airway',
  'kidney-left': 'kidney',
  'kidney-right': 'kidney',
  cerebellum: 'cerebellum',
  cerebrum: 'deep-brain',
  'laryngeal-cartilages': 'cartilage',
  'nasal-cartilages': 'cartilage',
  fasciae: 'tendon',
  heart: 'heart',
  'arterial-system': 'artery',
  'venous-system': 'vein',
  'central-nervous-system': 'brain',
  'sense-organs': 'sense',
  'peripheral-nervous-system': 'nerve',
  'digestive-system': 'digestive',
  'abdominopelvic-cavity': 'digestive',
  'endocrine-glands': 'endocrine',
  'genital-systems': 'reproductive',
  'respiratory-system': 'respiratory',
  'thoracic-cavity': 'respiratory',
  'urinary-system': 'urinary',
}

// The fluid spaces of the brain and spinal cord (ventricles, aqueduct, central canal).
const FLUID_SPACE = /(^|-)ventricle(-|$)|aqueduct-of-midbrain|central-canal/

const KIND_COLOURS = {
  ligament: 'tendon',
  joint: 'cartilage',
}

const SYSTEM_COLOURS = {
  skeletal: 'bone',
  insertions: 'insertion',
  joints: 'cartilage',
  muscular: 'muscle',
  cardiovascular: 'artery',
  lymphoid: 'lymphatic',
  nervous: 'nerve',
  visceral: 'digestive',
  regions: 'skin',
}

/** Colour key of one structure: the nearest coloured group, then its kind, then its system. */
export function colourKeyFor(structure, byId) {
  const ancestors = []
  const seen = new Set([structure.id])
  for (let id = structure.parent; id && !seen.has(id); id = byId.get(id)?.parent) {
    seen.add(id)
    ancestors.push(id)
  }
  const chain = structure.id ? [structure.id, ...ancestors] : ancestors
  const sheet = chain.some((id) => SHEET_GROUPS.has(id)) ? SHEET : ''

  let colour = null
  if (ancestors.includes('central-nervous-system') && FLUID_SPACE.test(structure.id ?? '')) {
    colour = 'ventricle'
  }
  colour ??= chain.map((id) => GROUP_COLOURS[id]).find(Boolean)
  colour ??= KIND_COLOURS[structure.kind] ?? SYSTEM_COLOURS[structure.system] ?? 'bone'
  return colour + sheet
}
