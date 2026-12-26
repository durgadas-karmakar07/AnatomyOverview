// Colours of the 3D parts, from the anatomy colour table and the organ shades in the design
// system. The models carry no materials, so each part is coloured by its group, kind and
// system. A colour key may end in "~sheet": a covering sheet drawn see-through.

export const MATERIAL_COLOURS = {
  skin: '#c99272',
  muscle: '#9c3b33',
  insertion: '#b95a50',
  tendon: '#e0d3bb',
  bone: '#e6d9bd',
  tooth: '#f1ead9',
  cartilage: '#c9d6d8',
  nerve: '#e6c678',
  artery: '#b5261f',
  vein: '#3f5fa6',
  lymphatic: '#86a86a',
  heart: '#9d2f2b',
  respiratory: '#d98d8f',
  digestive: '#cf8c7c',
  urinary: '#d6a18f',
  reproductive: '#c98f86',
  endocrine: '#a8483a',
  brain: '#dfa794',
  sense: '#d9d2c6',
  // Organ shades: every organ gets the colour it has in the body.
  liver: '#74301f',
  gallbladder: '#5f7a35',
  stomach: '#b4625b',
  'small-intestine': '#d28474',
  'large-intestine': '#ad5d50',
  pancreas: '#dfb586',
  mouth: '#c9736c',
  airway: '#dcc8c2',
  kidney: '#823426',
  spleen: '#6f2c38',
  thymus: '#d6a797',
  cerebellum: '#cf9080',
  'deep-brain': '#c98f82',
  ventricle: '#a9c9d6',
  // Parts of the eye, hair, nails and fat.
  sclera: '#f1ebe1',
  iris: '#5b3b22',
  retina: '#160605',
  cornea: '#eaf4fa',
  choroid: '#4f2519',
  macula: '#b98a3c',
  'eye-clear': '#dcecf5',
  hair: '#1d1512',
  nail: '#dba896',
  fat: '#d8c096',
}

/** Skin tones from light to dark. Both bodies start with the one at FIRST_TONE. */
export const SKIN_TONES = [
  '#efcbb5',
  '#e4b79b',
  '#d8a484',
  '#c99272',
  '#b67d5b',
  '#9f6846',
  '#855337',
  '#6b4029',
  '#53301f',
  '#3f2418',
]
export const FIRST_TONE = 3

const channels = (hex) => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16))
const mixHex = (from, to, share) => {
  const [a, b] = [channels(from), channels(to)]
  const mixed = a.map((value, i) => Math.round(value + (b[i] - value) * share))
  return `#${mixed.map((value) => value.toString(16).padStart(2, '0')).join('')}`
}

/** The colour a skin tone gives a colour key, or null when it has nothing to do with it. */
export function toneColour(colourKey, tone) {
  if (colourKey === 'skin') return SKIN_TONES[tone]
  if (colourKey !== 'nail' || tone === FIRST_TONE) return null
  return mixHex(MATERIAL_COLOURS.nail, SKIN_TONES[tone], 0.45)
}

const SHEET = '~sheet'

// Thin sheets that wrap organs (fasciae around muscles, pleura around the lungs, the
// peritoneal folds in front of the intestines, the meninges around the brain). Drawn solid
// they hide what they wrap, so they are drawn see-through and let clicks pass.
const SHEET_GROUPS = new Set(['fasciae', 'peritoneal-structures', 'thoracic-cavity', 'meninges'])
const SHEET_ALPHA = 0.3

// The clear parts of the eye let the iris and the dark pupil show through.
const CLEAR_ALPHA = { cornea: 0.07, 'eye-clear': 0.012 }

/** Opacity of a part before any layer fading: low for sheets and clear parts, 1 for the rest. */
export function partAlpha(colourKey) {
  if (colourKey?.endsWith(SHEET)) return SHEET_ALPHA
  return CLEAR_ALPHA[colourKey] ?? 1
}

/** Whether a colour key belongs to a thin covering sheet. */
export const isSheet = (colourKey) => colourKey.endsWith(SHEET)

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
  stomach: 'stomach',
  'small-intestine': 'small-intestine',
  'large-intestine': 'large-intestine',
  pancreas: 'pancreas',
  mouth: 'mouth',
  'tracheobronchial-tree': 'airway',
  larynx: 'airway',
  nose: 'airway',
  'kidney-left': 'kidney',
  'kidney-right': 'kidney',
  spleen: 'spleen',
  thymus: 'thymus',
  cerebellum: 'cerebellum',
  cerebrum: 'deep-brain',
  'frontal-lobe': 'brain',
  'parietal-lobe': 'brain',
  'temporal-lobe': 'brain',
  'occipital-lobe': 'brain',
  'limbic-lobe': 'brain',
  insula: 'brain',
  'hippocampus-left': 'deep-brain',
  'hippocampus-right': 'deep-brain',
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

// Parts of the eye, tonsils, hair, nails and fat by id. The segments and chambers of the eyeball are spaces
// filled with clear fluid, so they are drawn clear like the lens and the vitreous body.
const PART_COLOURS = [
  [/^(sclera|corneoscleral-junction)-/, 'sclera'],
  [/^(choroid|ciliary-(body|muscle|processes))-(left|right)$/, 'choroid'],
  [/^(macula|fovea-centralis)-/, 'macula'],
  [/^optic-disc-/, 'nerve'],
  [/^(palpebral-conjunctiva|palatine-tonsil)-/, 'mouth'],
  [/^iris-/, 'iris'],
  [/^retina-/, 'retina'],
  [/^cornea-/, 'cornea'],
  [
    /^(lens|vitreous-body|aqueous-humor|bulbar-conjunctiva|zonular-fibres|anterior-chamber-of-eyeball|(anterior|posterior)-segment-of-eyeball)-/,
    'eye-clear',
  ],
  [/^(hairs-of-|eyelashes-|pubic-hairs|axillary-hairs)/, 'hair'],
  [/^nail-plate-/, 'nail'],
  [/^fat-of-/, 'fat'],
  [/(^|-)(incisor|canine|premolar|molar)(-|$)/, 'tooth'],
]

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

  let colour = PART_COLOURS.find(([pattern]) => pattern.test(structure.id ?? ''))?.[1] ?? null
  if (ancestors.includes('central-nervous-system') && FLUID_SPACE.test(structure.id ?? '')) {
    colour = 'ventricle'
  }
  colour ??= chain.map((id) => GROUP_COLOURS[id]).find(Boolean)
  colour ??= KIND_COLOURS[structure.kind] ?? SYSTEM_COLOURS[structure.system] ?? 'bone'
  return colour + sheet
}
