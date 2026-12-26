// The structures that the man gets from real scans because his source model does not have them.
// Ids, names, groups and TA2 terms are those of the woman's mapping table (woman/parts.js), so
// that both bodies share names and texts. extras.js writes the entries, organs-*.js the shapes.

import { GROUPS, PARTS } from './woman/parts.js'

const LETTER = { left: 'l', right: 'r' }

/** The node of a part in his model files, named like all others there: "Precentral gyrus.l". */
export const nodeName = ({ name, side }) => (side ? `${name}.${LETTER[side]}` : name)

/**
 * Structures of the atlas brain that he shows himself: some in another, mostly finer, division,
 * and the olfactory bulb and tract as one piece with his olfactory nerve.
 */
const HIS_OWN =
  /^(optic-chiasm|(vermis|paravermis|lateral-hemisphere)-of-cerebellum|central-canal-of-medulla-oblongata|olfactory-(bulb|tract))(-|$)/

/** What differs from the table of the woman's parts, by id without the side. */
const FOR_HIM = {
  // Groups of his that get a shape of their own.
  'basal-forebrain': { name: 'Basal forebrain', parent: 'telencephalon' },
  // His midbrain is one block around it.
  'tegmentum-of-midbrain': { inner: true, within: 'midbrain' },
}

/**
 * Gyri, white matter, commissures, small nuclei and the inner parts of his deep nuclei. An entry
 * of the table without a name stands for a structure that he has himself. `within` is the organ
 * of his that a part is fitted into when that is not its parent.
 */
export const BRAIN = PARTS.filter(({ file }) => file === 'brain')
  .map((entry) => {
    const { side } = entry
    const more = FOR_HIM[side ? entry.id.slice(0, -side.length - 1) : entry.id]
    const within = more?.within && side ? `${more.within}-${side}` : more?.within
    return { ...entry, ...more, ...(within && { within }) }
  })
  .filter(({ id, name }) => name && !HIS_OWN.test(id))

/** The inside of his kidneys. The scan of the male kidneys has no calices. */
export const KIDNEY = PARTS.filter(({ id }) =>
  /^renal-(cortex|columns|pyramids|papillae|pelvis)-/.test(id),
)

const HERS = new Map(PARTS.map((entry) => [entry.id, entry]))

/** The rings of his bowel that come from a scan. */
export const BOWEL_RINGS = ['ileocaecal-valve', 'sphincter-of-hepatopancreatic-ampulla'].map((id) =>
  HERS.get(id),
)

/** Parts of the bowel that his source model draws but does not divide: cut out of its pieces. */
export const BOWEL_CUTS = [
  ...[
    'ileum',
    'terminal-ileum',
    'caecum',
    'rectum',
    'hepatic-flexure-of-colon',
    'splenic-flexure-of-colon',
    'duodenal-bulb',
    'superior-part-of-duodenum',
    'descending-part-of-duodenum',
    'horizontal-part-of-duodenum',
    'ascending-part-of-duodenum',
  ].map((id) => HERS.get(id)),
  {
    id: 'anal-canal',
    name: 'Anal canal',
    parent: 'large-intestine',
    kind: 'organ',
    regions: ['trunk'],
  },
]

/**
 * Parts of his that lost a piece to those above: the node of the shorter shape takes the place
 * of the node of the source model.
 */
export const SHORTENED = [
  ['jejunum', 'Jejunum'],
  ['ascending-colon', 'Ascending colon'],
  ['descending-colon', 'Descending colon'],
  ['sigmoid-colon', 'Sigmoid colon'],
].map(([id, before]) => ({ id, before, node: `${before}.part` }))

const LOBES = GROUPS.filter(({ parent }) => parent === 'telencephalon')

/** The entry of a part or group for extras.js. */
const extra = (
  system,
  { id, name, side, parent, kind, regions, inner, term, origin = 'scan' },
  isGroup,
) => ({
  id,
  name,
  system,
  parent,
  ...(term !== undefined && { term }),
  ...(!isGroup && {
    side: side ?? null,
    node: nodeName({ name, side }),
    kind: kind ?? 'part',
    regions,
    ...(origin && { origin }),
    ...(inner && { inner }),
  }),
})

export const ORGAN_EXTRAS = [
  ...LOBES.map((group) => extra('nervous', group, true)),
  ...BRAIN.map((entry) => extra('nervous', entry)),
  ...BOWEL_RINGS.map((entry) => extra('visceral', entry)),
  // Sections of his own bowel and ureters are no scans: like all his parts they have no origin.
  ...BOWEL_CUTS.map((entry) => extra('visceral', { ...entry, origin: null })),
  ...KIDNEY.map((entry) => {
    const own = entry.id.startsWith('renal-pelvis')
    return extra('visceral', { ...entry, origin: own ? null : 'scan' })
  }),
]

/**
 * Where the scanned parts come from, for the list of sources in his structures.json. The detail
 * panel reads the scan of a part from the brackets: the usual one, then the exceptions.
 */
export const SCAN_SOURCE = {
  name: 'Human Reference Atlas, 3D reference objects of the male body (Visible Human Male; brain: Allen reference brain; ileocaecal valve: large intestine of Stony Brook University), HuBMAP Consortium',
  url: 'https://humanatlas.io/3d-reference-library',
  licence: 'CC BY 4.0',
  licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
}
