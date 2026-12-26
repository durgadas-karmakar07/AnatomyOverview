// The mapping table of the woman's scanned parts: which meshes of the Human Reference Atlas
// make up which of our structures. Written by hand, one line per structure.
//
// PARTS: { id, file, nodes, ... }
//   id: the man's id when he has the same structure; then name, group, Latin name and so on
//     are copied from his entry. Other ids are described here:
//       name, parent, kind, side, regions, and term: the name in Terminologia Anatomica (TA2)
//       when it differs from `name`; null when the atlas structure has no TA2 term.
//   file: key of FILES. nodes: mesh names in that file without their prefix.
//   How the geometry is made (see scan.js):
//     outer: true   several pieces become one body; surfaces hidden inside are dropped
//     cartilage     nodes whose surface is joint cartilage (painted, bones only)
//     split         one mesh that holds several structures (menisci, teeth)
//     fat: true     fat tissue, painted pale
//     inner: true   lies inside its parent: shaded among its siblings only
//     fine: true    small and full of detail: a quarter of the usual change of form
//     iris: true    gets the way around the pupil as its pattern
// GROUPS: groups the man does not have. LEFT_OUT: meshes that are not used, and why.
//
// Three things in the atlas files are not taken over as they are:
// - The brain (Allen Human Reference Atlas) names its right half "L" and its left half "R" in
//   the space all other organs share, so its sides are read from the place, not the name.
// - Eight names at the end of the brain's list sit one place off the shapes (the mesh called
//   "frontal pole" is the optic radiation). MOVED gives each shape the name of what it is.
// - The spine has 24 discs: the atlas names one under a sixth lumbar vertebra.

const HUBMAP = 'hubmap-female'
const HRA = 'hra-female'

/** Atlas files: key -> folder and file name under the raw folder. The newest of each organ. */
export const FILES = {
  brain: `${HRA}/3d-allen-f-brain`,
  discs: `${HRA}/3d-vh-f-intervertebral-disk`,
  eyeL: `${HRA}/3d-vh-f-eye-l`,
  eyeR: `${HRA}/3d-vh-f-eye-r`,
  larynx: `${HRA}/3d-vh-f-larynx`,
  mainBronchi: `${HRA}/3d-vh-f-main-bronchus`,
  manubrium: `${HRA}/3d-vh-f-manubrium`,
  mouth: `${HRA}/3d-vh-f-mouth`,
  omentum: `${HRA}/3d-vh-f-omentum`,
  tonsilL: `${HRA}/3d-vh-f-palatine-tonsil-l`,
  tonsilR: `${HRA}/3d-vh-f-palatine-tonsil-r`,
  pancreas: `${HRA}/3d-vh-f-pancreas`,
  pelvisL: `${HRA}/3d-vh-f-renal-pelvis-l`,
  pelvisR: `${HRA}/3d-vh-f-renal-pelvis-r`,
  sternum: `${HRA}/3d-vh-f-sternum`,
  trachea: `${HRA}/3d-vh-f-trachea`,
  uterus: `${HRA}/3d-vh-f-uterus`,
  breastL: `${HUBMAP}/3d-vh-f-mammary-gland-l`,
  breastR: `${HUBMAP}/3d-vh-f-mammary-gland-r`,
  colon: `${HUBMAP}/SBU_F_Intestine_Large`,
  vessels: `${HUBMAP}/VH_F_Blood_Vasculature`,
  tubeL: `${HUBMAP}/VH_F_Fallopian_Tube_L`,
  tubeR: `${HUBMAP}/VH_F_Fallopian_Tube_R`,
  heart: `${HUBMAP}/VH_F_Heart`,
  kidneyL: `${HUBMAP}/VH_F_Kidney_L`,
  kidneyR: `${HUBMAP}/VH_F_Kidney_R`,
  kneeL: `${HUBMAP}/VH_F_Knee_L`,
  kneeR: `${HUBMAP}/VH_F_Knee_R`,
  liver: `${HUBMAP}/VH_F_Liver`,
  lung: `${HUBMAP}/VH_F_Lung`,
  ovaryL: `${HUBMAP}/VH_F_Ovary_L`,
  ovaryR: `${HUBMAP}/VH_F_Ovary_R`,
  pelvis: `${HUBMAP}/VH_F_Pelvis`,
  smallIntestine: `${HUBMAP}/VH_F_Small_Intestine`,
  spinalCord: `${HUBMAP}/VH_F_Spinal_Cord`,
  spleen: `${HUBMAP}/VH_F_Spleen`,
  thymus: `${HUBMAP}/VH_F_Thymus`,
  ureterL: `${HUBMAP}/VH_F_Ureter_L`,
  ureterR: `${HUBMAP}/VH_F_Ureter_R`,
  bladder: `${HUBMAP}/VH_F_Urinary_Bladder`,
}

/** Atlas files that are not read at all. */
export const FILES_LEFT_OUT = {
  '3d-vh-f-skin': 'the skin is made by another script',
  VH_F_Skin: 'the skin is made by another script',
  Allen_F_Brain: 'older version of 3d-allen-f-brain, without an open licence',
  VH_F_Pancreas: 'older version of 3d-vh-f-pancreas',
  VH_F_Uterus: 'older version of 3d-vh-f-uterus',
}

/** Brain meshes named one place off: name in the file -> what the shape is. */
const MOVED = {
  optic_radiation: 'posteroventral_putamen',
  posteroventral_putamen: 'paracingulate_gyrus',
  atrium_of_lateral_ventricle: 'rostral_gyrus',
  paracingulate_gyrus: 'frontomarginal_gyrus',
  rostral_gyrus: 'frontal_pole',
  frontomarginal_gyrus: 'perirhinal_gyrus_rostral_part_of_FuGt',
  frontal_pole: 'optic_radiation',
  perirhinal_gyrus_rostral_part_of_FuGt: 'atrium_of_lateral_ventricle',
}

/** The mesh in the brain file that holds a shape. */
export const brainNode = (shape) =>
  Object.entries(MOVED).find(([, is]) => is === shape)?.[0] ?? shape

const SIDES = [
  ['L', 'left'],
  ['R', 'right'],
]
/** The side letter in the brain file is that of the other half. */
const BRAIN_LETTER = { left: 'R', right: 'L' }

/** The same structure on both sides. `make(letter, side)` gives everything but the side. */
const both = (id, make) =>
  SIDES.map(([letter, side]) => ({ id: `${id}-${side}`, side, ...make(letter, side) }))

const HEAD = ['head']
const TRUNK = ['trunk']

// --- Skeleton and joints -------------------------------------------------------------------

/** Patches that the atlas cut out of the femur; without them the bone has holes. */
const femurCartilage = (s, side) => [
  `articular_cartilage_of_knee_${s}`,
  `trochlear_groove_${s}`,
  `medial_condyle_of_${side}_femur_inf`,
  `medial_condyle_of_${side}_femur_sup`,
  `lateral_condyle_of_femur_inf_${s}`,
  `lateral_condyle_of_femur_sup_${s}`,
  `lateral_condyle_of_femur_frontal_${s}`,
  `distal_most_point_of_medial_condyle_${s}`,
]
const femurPatches = (s) => [
  `intercondylar_fossa_${s}`,
  `anterior_cruciate_enthesis_${s}`,
  `posterior_cruciate_enthesis_${s}`,
  `lateral_perichondular_surface_${s}`,
  `medial_perichondular_surface_${s}`,
  `lateral_epicondylar_enthesis_${s}`,
  `medial_epicondylar_enthesis_${s}`,
]

const BONES = [
  ...both('femur', (s, side) => ({
    file: `knee${s}`,
    nodes: [`femur_${s}`, ...femurPatches(s), ...femurCartilage(s, side)],
    cartilage: femurCartilage(s, side),
  })),
  ...both('patella', (s) => ({ file: `knee${s}`, nodes: [`patella_${s}`] })),
  ...both('tibia', (s) => ({ file: `knee${s}`, nodes: [`tibia_${s}`] })),
  ...both('fibula', (s) => ({ file: `knee${s}`, nodes: [`fibula_${s}`] })),
  ...both('hip-bone', (s) => ({
    file: 'pelvis',
    nodes: ['ilium', 'ischium', 'pubis'].map((bone) => `${bone}_compact_bone_${s}`),
    outer: true,
  })),
  { id: 'sacrum', file: 'pelvis', nodes: ['sacrum'] },
  { id: 'coccyx', file: 'pelvis', nodes: ['coccyx'] },
  { id: 'manubrium-of-sternum', file: 'manubrium', nodes: ['manubrium'] },
  { id: 'body-of-sternum', file: 'sternum', nodes: ['sternum'] },
  { id: 'cricoid-cartilage', file: 'larynx', nodes: ['cricoid_cartilage'] },
  { id: 'thyroid-cartilage', file: 'larynx', nodes: ['thyroid_cartilage'] },
  ...both('arytenoid-cartilage', (s) => ({
    file: 'larynx',
    nodes: [`arytenoid_cartilage_${s}`],
  })),
  ...both('corniculate-cartilage', (s) => ({
    file: 'larynx',
    nodes: [`corniculate_cartilage_${s}`],
  })),
]

/** Teeth from the middle to the back, as the man's ids name them. */
export const TOOTH_ORDER = [
  'medial-incisor',
  'lateral-incisor',
  'canine',
  'first-premolar',
  'second-premolar',
  'first-molar-tooth',
  'second-molar-tooth',
]
const TEETH = ['upper', 'lower'].flatMap((jaw) =>
  TOOTH_ORDER.flatMap((tooth, place) =>
    both(`${jaw}-${tooth}`, () => ({
      file: 'mouth',
      nodes: [`set_of_${jaw}_jaw_teeth`],
      split: { by: 'arch', place },
      gum: jaw === 'upper' ? 'ginviva_of_upper_jaw' : 'gingiva_of_lower_jaw',
    })),
  ),
)

const ORDINALS = [
  'first',
  'second',
  'third',
  'fourth',
  'fifth',
  'sixth',
  'seventh',
  'eighth',
  'ninth',
  'tenth',
  'eleventh',
  'twelfth',
]
/** The disc under each vertebra: [vertebra in the atlas, vertebrae above and below it]. */
const DISCS = [
  ['axis', 'C2-C3'],
  ...['third', 'fourth', 'fifth', 'sixth', 'seventh'].map((nth, i) => [
    `${nth}_cervical_vertebra`,
    `C${i + 3}-${i === 4 ? 'T1' : `C${i + 4}`}`,
  ]),
  ...ORDINALS.map((nth, i) => [
    `${nth}_thoracic_vertebra`,
    `T${i + 1}-${i === 11 ? 'L1' : `T${i + 2}`}`,
  ]),
  ...ORDINALS.slice(0, 6).map((nth, i) => [
    `${nth}_lumbar_vertebra`,
    `L${i + 1}-${i === 5 ? 'S1' : `L${i + 2}`}`,
  ]),
]
const NECK_AND_TRUNK = ['neck', 'trunk']
const discRegions = (level) => (level.startsWith('C') ? NECK_AND_TRUNK : TRUNK)

const JOINTS = [
  ...DISCS.map(([vertebra, level]) => ({
    id: `intervertebral-disc-${level.toLowerCase()}`,
    name: `Intervertebral disc ${level}`,
    parent: 'intervertebral-symphysis',
    kind: 'joint',
    regions: discRegions(level),
    file: 'discs',
    nodes: [`intervertebral_disk_of_${vertebra}`],
  })),
  ...DISCS.map(([vertebra, level]) => ({
    id: `nucleus-pulposus-${level.toLowerCase()}`,
    name: `Nucleus pulposus ${level}`,
    term: 'Nucleus pulposus',
    parent: `intervertebral-disc-${level.toLowerCase()}`,
    kind: 'part',
    regions: discRegions(level),
    file: 'discs',
    nodes: [`nucleus_pulposus_of_intervertebral_disk_of_${vertebra}`],
    inner: true,
  })),
  ...['medial', 'lateral'].flatMap((which) =>
    both(`${which}-meniscus`, (s) => ({
      file: `knee${s}`,
      nodes: [`meniscus_${s}`],
      split: { by: 'midline', keep: which },
    })),
  ),
]

// --- Vessels and heart ---------------------------------------------------------------------

const vessel = (id, nodes, extra = {}) => ({
  id,
  file: 'vessels',
  nodes: [nodes].flat(),
  ...extra,
})
const newVessel = (kind, name, nodes, parent, extra = {}) =>
  vessel(slug(name), nodes, { name, kind, parent, regions: TRUNK, ...extra })
const slug = (name) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
const newPair = (kind, name, node, parent, extra = {}) =>
  both(slug(name), (s, side) => ({
    ...vessel('', typeof node === 'function' ? node(s, side) : `${node}_${s}`),
    id: `${slug(name)}-${side}`,
    name,
    kind,
    parent: typeof parent === 'function' ? parent(side) : parent,
    regions: TRUNK,
    ...extra,
  }))

const ARTERIES = [
  vessel('ascending-aorta', 'ascending_aorta'),
  vessel('aortic-arch', 'aortic_arch'),
  vessel('thoracic-aorta', 'descending_aorta_a'),
  vessel('abdominal-aorta', 'descending_aorta_b'),
  vessel('brachiocephalic-trunk', ['brachiocephalic_artery_a', 'brachiocephalic_artery_b']),
  vessel('left-common-carotid-artery', [
    'left_common_carotid_artery_a',
    'left_common_carotid_artery_b',
  ]),
  vessel('left-subclavian-artery', ['left_subclavian_artery_a', 'left_subclavian_artery_b']),
  vessel('pulmonary-trunk', 'pulmonary_trunk'),
  vessel('left-pulmonary-artery', 'pulmonary_artery_L'),
  vessel('right-pulmonary-artery', 'pulmonary_artery_R'),
  vessel('left-coronary-artery', 'left_coronary_artery'),
  vessel('anterior-interventricular-artery', 'left_anterior_descending_artery'),
  vessel('circumflex-artery-of-heart', 'left_circumflex_artery'),
  vessel('right-coronary-artery', 'right_coronary_artery'),
  newVessel(
    'artery',
    'Diagonal branch of anterior interventricular artery',
    'diagonal_branch_of_left_anterior_descending_artery',
    'anterior-interventricular-artery',
  ),
  newVessel(
    'artery',
    'Left marginal branch of circumflex artery of heart',
    'left_marginal_branch',
    'circumflex-artery-of-heart',
  ),
  newVessel(
    'artery',
    'Left posterior descending branch of circumflex artery',
    'left_posterior_descending_branch_of_circumflex_branch_of_left_coronary_artery',
    'circumflex-artery-of-heart',
    { term: null },
  ),
  newVessel(
    'artery',
    'Posterior left ventricular branch',
    'posterior_left_ventricular_branch',
    'circumflex-artery-of-heart',
    { term: null },
  ),
  newVessel(
    'artery',
    'Right marginal branch of right coronary artery',
    'right_marginal_artery',
    'right-coronary-artery',
  ),
  vessel('coeliac-trunk', 'celiac_trunk'),
  vessel('splenic-artery', 'splenic_artery'),
  vessel('common-hepatic-artery', 'common_hepatic_artery'),
  vessel('proper-hepatic-artery', 'proper_hepatic_artery'),
  newVessel('artery', 'Right hepatic artery', 'right_hepatic_artery', 'proper-hepatic-artery'),
  newVessel('artery', 'Left hepatic artery', 'left_hepatic_artery', 'proper-hepatic-artery'),
  newVessel('artery', 'Cystic artery', 'cystic_artery', 'right-hepatic-artery'),
  newVessel(
    'artery',
    'Middle hepatic artery branch of left hepatic artery',
    'middle_hepatic_artery_branch_of_left_hepatic_artery',
    'left-hepatic-artery',
    { term: null },
  ),
  newVessel(
    'artery',
    'Anterior segmental right hepatic artery',
    'anterior_segmental_right_hepatic_artery',
    'right-hepatic-artery',
    { term: null },
  ),
  newVessel(
    'artery',
    'Posterior segmental right hepatic artery',
    'posterior_segmental_right_hepatic_artery',
    'right-hepatic-artery',
    { term: null },
  ),
  vessel('superior-mesenteric-artery', 'superior_mesenteric_artery'),
  vessel('ileocolic-artery', 'ileocolic_artery'),
  vessel('right-colic-artery', 'right_colic_artery'),
  vessel('middle-colic-artery', 'middle_colic_artery'),
  vessel('marginal-artery', 'marginal_artery_of_Drummond'),
  vessel('inferior-mesenteric-artery', 'inferior_mesenteric_artery'),
  vessel('left-colic-artery', 'left_colic_artery'),
  vessel('sigmoid-arteries', ['sigmoid_artery_a', 'sigmoid_artery_b', 'sigmoid_artery_c']),
  vessel('superior-anorectal-artery', 'superior_rectal_artery'),
  vessel('left-renal-artery', 'left_renal_artery'),
  vessel('right-renal-artery', 'right_renal_artery'),
  ...newPair(
    'artery',
    'Uterine artery',
    (_, side) => `${side}_uterine_artery`,
    (side) => `anterior-division-of-internal-iliac-artery-${side}`,
  ),
  ...both('ophthalmic-artery', (s) => vessel('', `opthalmic_artery_${s}`)).map(withSideId),
  ...both('central-retinal-artery', (s) => vessel('', `central_retinal_artery_${s}`)).map(
    withSideId,
  ),
]

/** Puts back the id that `vessel` left empty: both() names it, the vessel fills the rest. */
function withSideId(part, i, list) {
  const node = part.nodes[0].replace('opthalmic', 'ophthalmic')
  const base = node.replace(/_[LR]$/, '').replaceAll('_', '-')
  return { ...part, id: `${base}-${list[i].side}` }
}

const VEINS = [
  vessel('superior-vena-cava', 'superior_vena_cava'),
  vessel('inferior-vena-cava-thoracic-part', 'inferior_vena_cava_a'),
  vessel('inferior-vena-cava-abdominal-part', 'inferior_vena_cava_b'),
  vessel('left-superior-pulmonary-vein', 'pulmonary_vein_L_sup'),
  vessel('left-inferior-pulmonary-vein', 'pulmonary_vein_L_inf'),
  vessel('right-superior-pulmonary-vein', 'pulmonary_vein_R_sup'),
  vessel('right-inferior-pulmonary-vein', 'pulmonary_vein_R_inf'),
  vessel('coronary-sinus', 'coronary_sinus'),
  vessel('great-cardiac-vein', 'great_cardiac_vein'),
  vessel('middle-cardiac-vein', 'middle_cardiac_vein'),
  vessel('inferior-vein-of-left-ventricle', 'posterior_vein_of_left_ventricle'),
  newVessel('vein', 'Oblique vein of left atrium', 'oblique_vein_of_left_atrium', 'coronary-sinus'),
  newVessel('vein', 'Left marginal vein of heart', 'left_marginal_vein', 'great-cardiac-vein'),
  newVessel('vein', 'Small cardiac vein', 'small_cardiac_vein', 'coronary-sinus'),
  newVessel('vein', 'Anterior cardiac vein', 'anterior_cardiac_vein', 'cardiac-veins', {
    term: 'Anterior cardiac veins',
  }),
  vessel('hepatic-veins', ['right_hepatic_vein', 'middle_hepatic_vein', 'left_hepatic_vein']),
  vessel('hepatic-portal-vein', 'hepatic_portal_vein'),
  newVessel(
    'vein',
    'Right branch of hepatic portal vein',
    'right_branch_of_portal_vein',
    'hepatic-portal-vein',
  ),
  newVessel(
    'vein',
    'Left branch of hepatic portal vein',
    'left_branch_of_portal_vein',
    'hepatic-portal-vein',
  ),
  newVessel('vein', 'Cystic vein', 'cystic_vein', 'tributaries-of-hepatic-portal-vein', {
    term: 'Cystic veins',
  }),
  vessel('splenic-vein', 'splenic_vein'),
  vessel('superior-mesenteric-vein', 'superior_mesenteric_vein'),
  vessel('middle-colic-vein', 'middle_colic_vein'),
  vessel('right-colic-vein', 'right_colic_vein'),
  newVessel('vein', 'Ileocolic vein', 'ileocolic_vein', 'superior-mesenteric-vein', {
    // Spelt with a wrong first letter in the TA2 table.
    term: 'Lleocolic vein',
  }),
  newVessel(
    'vein',
    'Inferior pancreaticoduodenal vein',
    'inferior_pancreaticoduodenal_vein',
    'superior-mesenteric-vein',
    { term: null },
  ),
  vessel('inferior-mesenteric-vein', 'inferior_mesenteric_vein'),
  newVessel('vein', 'Left colic vein', 'left_colic_vein', 'inferior-mesenteric-vein'),
  vessel('sigmoid-veins', ['sigmoid_vein_a', 'sigmoid_vein_b', 'sigmoid_vein_c']),
  newVessel('vein', 'Superior rectal vein', 'superior_rectal_vein', 'inferior-mesenteric-vein', {
    term: 'Superior anorectal vein',
  }),
  vessel('left-renal-vein', 'left_renal_vein'),
  vessel('right-renal-vein', 'right_renal_vein'),
  vessel('common-iliac-vein-left', 'left_common_iliac_vein'),
  vessel('common-iliac-vein-right', 'right_common_iliac_vein'),
  vessel('internal-iliac-vein-left', 'internal_iliac_vein_L'),
  vessel('internal-iliac-vein-right', 'internal_iliac_vein_R'),
  vessel('internal-pudendal-vein-left', 'internal_pudendal_vein_L'),
  vessel('internal-pudendal-vein-right', 'internal_pudendal_vein_R'),
  newVessel('vein', 'Median sacral vein', 'median_sacral_vein', 'common-iliac-vein-left'),
  ...newPair(
    'vein',
    'Middle rectal vein',
    'middle_rectal_vein',
    (side) => `internal-iliac-vein-${side}`,
    { term: 'Middle anorectal veins' },
  ),
  ...newPair(
    'vein',
    'Inferior rectal vein',
    'inferior_rectal_vein',
    (side) => `internal-pudendal-vein-${side}`,
    { term: 'Inferior anorectal veins' },
  ),
  ...newPair(
    'vein',
    'Uterine vein',
    (_, side) => `${side}_uterine_vein`,
    (side) => `internal-iliac-vein-${side}`,
    { term: 'Uterine veins' },
  ),
  vessel('superior-ophthalmic-vein-left', 'superior_ophthalmic_vein_L'),
  vessel('superior-ophthalmic-vein-right', 'superior_ophthalmic_vein_R'),
  vessel('inferior-ophthalmic-vein-left', 'inferior_ophthalmic_vein_L'),
  vessel('inferior-ophthalmic-vein-right', 'inferior_ophthalmic_vein_R'),
  ...newPair('vein', 'Ophthalmic vein', 'ophthalmic_vein', 'orbital-veins', {
    regions: HEAD,
    term: null,
  }),
  ...newPair('vein', 'Central retinal vein', 'central_retinal_vein', 'orbital-veins', {
    regions: HEAD,
  }),
]

const heart = (id, node, extra = {}) => ({ id, file: 'heart', nodes: [node], ...extra })
const HEART = [
  heart('left-atrium', 'left_cardiac_atrium'),
  heart('right-atrium', 'right_cardiac_atrium'),
  heart('left-ventricle', 'left_ventricle'),
  heart('right-ventricle', 'right_ventricle'),
  heart('interventricular-septum', 'interventricular_septum', {
    name: 'Interventricular septum',
    parent: 'heart',
    kind: 'part',
    regions: TRUNK,
  }),
  heart('anterior-papillary-muscle-of-right-ventricle', 'papillary_muscle_of_heart_ant'),
  heart('inferior-papillary-muscle-of-right-ventricle', 'papillary_muscle_of_heart_pos'),
  heart('septal-papillary-muscle-of-right-ventricle', 'papillary_muscle_of_heart_med'),
  heart('inferior-papillary-muscle-of-left-ventricle', 'papillary_muscle_of_heart_posmed'),
  heart('superior-papillary-muscle-of-left-ventricle', 'papillary_muscle_of_heart_antlat', {
    name: 'Superior papillary muscle of left ventricle',
    parent: 'left-ventricle',
    kind: 'part',
    regions: TRUNK,
  }),
  // Groups of leaflets in the man's model, single parts here.
  heart('aortic-valve', 'aortic_valve', { kind: 'part', regions: TRUNK }),
  heart('pulmonary-valve', 'pulmonary_valve', { kind: 'part', regions: TRUNK }),
  heart('right-atrioventricular-valve', 'tricuspid_valve', { kind: 'part', regions: TRUNK }),
  heart('left-atrioventricular-valve', 'mitral_valve', {
    name: 'Left atrioventricular valve',
    parent: 'valvular-complex-of-heart',
    kind: 'part',
    regions: TRUNK,
  }),
]

// --- Lymphoid organs -----------------------------------------------------------------------

const LYMPHOID = [
  { id: 'left-lobe-of-thymus', file: 'thymus', nodes: ['thymus_lobe_L'] },
  { id: 'right-lobe-of-thymus', file: 'thymus', nodes: ['thymus_lobe_R'] },
  ...both('palatine-tonsil', (s) => ({ file: `tonsil${s}`, nodes: [`palatine_tonsil_${s}`] })),
  {
    id: 'spleen',
    file: 'spleen',
    nodes: [
      'gastric_surface',
      'diaphragmatic_surface',
      'colic_surface',
      'hilum',
      'renal_surface',
    ].map((name) => `${name}_of_spleen`),
  },
]

// --- Organs --------------------------------------------------------------------------------

/** A part inside a whole organ: drawn when the organ is selected or hidden. */
const inside = (parent, file, name, nodes, extra = {}) => ({
  id: slug(name),
  name,
  parent,
  kind: 'organ',
  regions: TRUNK,
  file,
  nodes: [nodes].flat(),
  inner: true,
  ...extra,
})

const LIVER = [
  { id: 'liver', file: 'liver', nodes: ['capsule_of_the_liver', 'bare_area_of_liver'] },
  ...[
    ['posterior-segment-of-liver-i', ['caudate_lobe']],
    ['left-posterior-lateral-segment-of-liver-ii', ['left_superomedial_segment']],
    ['left-anterior-lateral-segment-of-liver-iii', ['left_anterolateral_segment']],
    [
      'left-medial-segment-of-liver-iv',
      ['left_superomedial_segment1', 'left_inferomedial_segment', 'quadrate_lobe'],
    ],
    ['anterior-medial-segment-of-liver-v', ['right_anteroinferior_segment']],
    ['anterior-lateral-segment-of-liver-vi', ['right_posteroinferior_segment']],
    ['posterior-lateral-segment-of-liver-vii', ['right_posterosuperior_segment']],
    ['posterior-medial-segment-of-liver-viii', ['right_anterosuperior_segment']],
  ].map(([id, nodes]) => ({ id, file: 'liver', nodes, inner: true })),
  ...[
    ['Falciform ligament', 'falciform_ligament', 'peritoneal-structures'],
    ['Coronary ligament', 'coronary_ligament_of_liver', 'peritoneal-structures'],
    ['Left triangular ligament', 'triangular_ligament_of_liver', 'peritoneal-structures'],
    ['Hepatoduodenal ligament', 'hepataduodenal_ligament', 'peritoneal-structures'],
    ['Ligamentum venosum', 'ligamentum_venosum', 'digestive-system'],
    ['Round ligament of liver', 'round_ligament_of_liver', 'digestive-system'],
  ].map(([name, node, parent]) => ({
    id: slug(name),
    name,
    parent,
    kind: 'ligament',
    regions: TRUNK,
    file: 'liver',
    nodes: [node],
  })),
]

const DIGESTIVE = [
  ...LIVER,
  {
    id: 'pancreas',
    file: 'pancreas',
    nodes: [
      'head_of_pancreas',
      'neck_of_pancreas',
      'body_of_pancreas',
      'tail_of_pancreas',
      'ucinate_process1',
    ],
  },
  inside('pancreas', 'pancreas', 'Head of pancreas', 'head_of_pancreas'),
  inside('pancreas', 'pancreas', 'Neck of pancreas', 'neck_of_pancreas'),
  inside('pancreas', 'pancreas', 'Body of pancreas', 'body_of_pancreas'),
  inside('pancreas', 'pancreas', 'Tail of pancreas', 'tail_of_pancreas'),
  inside('pancreas', 'pancreas', 'Uncinate process of pancreas', 'ucinate_process1'),
  { id: 'greater-omentum', file: 'omentum', nodes: ['omentum'], sheet: true },
  {
    id: 'duodenum',
    file: 'smallIntestine',
    nodes: [
      'duodenal_ampulla',
      'duodenum_superior',
      'duodenum_descending',
      'duodenum_horizontal',
      'duodenum_ascending',
    ],
  },
  inside('duodenum', 'smallIntestine', 'Duodenal bulb', 'duodenal_ampulla'),
  inside('duodenum', 'smallIntestine', 'Superior part of duodenum', 'duodenum_superior'),
  inside('duodenum', 'smallIntestine', 'Descending part of duodenum', 'duodenum_descending'),
  inside('duodenum', 'smallIntestine', 'Horizontal part of duodenum', 'duodenum_horizontal'),
  inside('duodenum', 'smallIntestine', 'Ascending part of duodenum', 'duodenum_ascending'),
  inside(
    'duodenum',
    'smallIntestine',
    'Sphincter of hepatopancreatic ampulla',
    'sphincter_of_heptopancreatic_ampulla',
    { term: 'Sphincter of ampulla' },
  ),
  { id: 'jejunum', file: 'smallIntestine', nodes: ['jejenum'] },
  {
    id: 'ileum',
    name: 'Ileum',
    parent: 'small-intestine',
    kind: 'organ',
    regions: TRUNK,
    file: 'smallIntestine',
    nodes: ['ileum', 'ileum_terminal'],
  },
  inside('ileum', 'smallIntestine', 'Terminal ileum', 'ileum_terminal'),
  { id: 'vermiform-appendix', file: 'colon', nodes: ['vermiform_appendix'] },
  { id: 'ascending-colon', file: 'colon', nodes: ['ascending_colon'] },
  { id: 'transverse-colon', file: 'colon', nodes: ['transverse_colon'] },
  { id: 'descending-colon', file: 'colon', nodes: ['descending_colon'] },
  { id: 'sigmoid-colon', file: 'colon', nodes: ['sigmoid_colon'] },
  // The flexures cover the same stretch of bowel as the parts on both sides of them.
  ...[
    ['Hepatic flexure of colon', 'hepatic_flexure_of_colon', 'Right colic flexure'],
    ['Splenic flexure of colon', 'splenic_flexure_of_colon', 'Left colic flexure'],
  ].map(([name, node, term]) => inside('colon', 'colon', name, node, { term })),
  ...[
    ['Caecum', 'caecum', 'large-intestine', 'Caecum'],
    ['Rectum', 'rectum', 'large-intestine', 'Rectum'],
    ['Ileocaecal valve', 'ileocecal_valve', 'large-intestine', null],
  ].map(([name, node, parent, term]) => ({
    id: slug(name),
    name,
    term,
    parent,
    kind: 'organ',
    regions: TRUNK,
    file: 'colon',
    nodes: [node],
  })),
]

const mouth = (name, node, extra = {}) => ({
  id: slug(name),
  name,
  parent: 'mouth',
  kind: 'organ',
  regions: HEAD,
  file: 'mouth',
  nodes: [node],
  ...extra,
})
const MOUTH = [
  {
    id: 'tongue',
    file: 'mouth',
    nodes: ['dorsal_tongue', 'ventral_tongue', 'posterior_part_of_tongue'],
  },
  {
    id: 'gingiva',
    file: 'mouth',
    nodes: ['ginviva_of_upper_jaw', 'gingiva_of_lower_jaw'],
  },
  { id: 'soft-palate', file: 'mouth', nodes: ['mucosa_of_soft_palate'] },
  mouth('Hard palate', 'hard_palate'),
  mouth('Floor of mouth', 'mouth_floor', { term: null }),
  mouth('Fungiform papillae', 'fungiform_papillae', { parent: 'tongue' }),
  mouth('Vallate papillae', 'circumvallate_papillae', { parent: 'tongue' }),
  ...['parotid', 'submandibular', 'sublingual'].flatMap((gland) =>
    both(`${gland}-gland`, (s) => ({ file: 'mouth', nodes: [`${gland}_gland_${s}`] })),
  ),
]

const lung = (id, nodes, extra = {}) => ({ id, file: 'lung', nodes, ...extra })
/** Lobes with their segments: [segment name, mesh, TA2 name]. */
const LOBES = [
  {
    id: 'superior-lobe-of-left-lung',
    hilum: 'hilum_upper_L',
    segments: [
      ['Left apical', 'left_apical_bronchopulmonary_segment', null],
      ['Left posterior', 'left_posterior_bronchopulmonary_segment', null],
      [
        'Left anterior',
        'left_anterior_bronchopulmonary_segment',
        'Anterior segment of left lung (SIII)',
      ],
      [
        'Superior lingular',
        'lingula_superior_bronchopulmonary_segment',
        'Superior lingular segment of left lung (SIV)',
      ],
      [
        'Inferior lingular',
        'lingula_inferior_bronchopulmonary_segment',
        'Inferior lingular segment of left lung (SV)',
      ],
    ],
  },
  {
    id: 'inferior-lobe-of-left-lung',
    hilum: 'hilum_lower_L',
    segments: [
      [
        'Left superior',
        'left_superior_bronchopulmonary_segment',
        'Superior segment of left lung (SVI)',
      ],
      [
        'Left medial basal',
        'left_medial_basal_bronchopulmonary_segment',
        'Medial basal segment of left lung (SVII)',
      ],
      [
        'Left anterior basal',
        'left_anterior_basal_bronchopulmonary_segment',
        'Anterior basal segment of left lung (SVIII)',
      ],
      [
        'Left lateral basal',
        'left_lateral_basal_bronchopulmonary_segment',
        'Lateral basal segment of left lung (SIX)',
      ],
      [
        'Left posterior basal',
        'left_posterior_basal_bronchopulmonary_segment',
        'Posterior basal segment of left lung (SX)',
      ],
    ],
  },
  {
    id: 'superior-lobe-of-right-lung',
    hilum: 'hilum_upper_R',
    segments: [
      [
        'Right apical',
        'right_apical_bronchopulmonary_segment',
        'Apical segment of right lung (SI)',
      ],
      [
        'Right posterior',
        'right_posterior_bronchopulmonary_segment',
        'Posterior segment of right lung (SII)',
      ],
      [
        'Right anterior',
        'right_anterior_bronchopulmonary_segm',
        'Anterior segment of right lung (SIII)',
      ],
    ],
  },
  {
    id: 'middle-lobe-of-right-lung',
    hilum: 'hilum_middle_R',
    segments: [
      [
        'Right lateral',
        'right_lateral_bronchopulmonary_segmennt',
        'Lateral segment of right lung (SIV)',
      ],
      [
        'Right medial',
        'right_medial_bronchopulmonary_segment',
        'Medial segment of right lung (SV)',
      ],
    ],
  },
  {
    id: 'inferior-lobe-of-right-lung',
    hilum: 'hilum_lower_R',
    segments: [
      [
        'Right superior',
        'right_superior_bronchopulmonary_segment',
        'Superior segment of right lung (SVI)',
      ],
      [
        'Right medial basal',
        'right_medial_basal_bronchopulmonary_segment',
        'Medial basal segment of right lung (SVII)',
      ],
      [
        'Right anterior basal',
        'right_anterior_basal_bronchopulmonary_segment',
        'Anterior basal segment of right lung (SVIII)',
      ],
      [
        'Right lateral basal',
        'right_lateral_basal_bronchopulmonary_segment',
        'Lateral basal segment of right lung (SIX)',
      ],
      [
        'Right posterior basal',
        'right_posterior_basal_bronchopulmonary_segment',
        'Posterior basal segment of right lung (SX)',
      ],
    ],
  },
]

const RESPIRATORY = [
  { id: 'epiglottis', file: 'larynx', nodes: ['epiglotic_cartilage'] },
  { id: 'trachea', file: 'trachea', nodes: ['trachea'] },
  ...[
    ['Tracheal cartilages', 'trachea', 'tracheal_cartilage', 'Tracheal cartilages', 'trachea'],
    ['Carina of trachea', 'trachea', 'carina', 'Carina of trachea', 'trachea'],
    ['Bronchial cartilages', 'lung', 'bronchial_cartilage', null, 'bronchi'],
    [
      'Cartilages of left main bronchus',
      'mainBronchi',
      'cartilage_of_main_bronchus_L',
      null,
      'left-main-bronchus',
    ],
    [
      'Cartilages of right main bronchus',
      'mainBronchi',
      'cartilage_of_main_bronchus_R',
      null,
      'right-main-bronchus',
    ],
  ].map(([name, file, node, term, parent]) => ({
    id: slug(name),
    name,
    term,
    parent,
    kind: 'part',
    regions: TRUNK,
    file,
    nodes: [node],
  })),
  { id: 'left-main-bronchus', file: 'mainBronchi', nodes: ['left_main_bronchus'] },
  { id: 'right-main-bronchus', file: 'mainBronchi', nodes: ['right_main_bronchus'] },
  lung('left-superior-lobar-bronchus', ['left_superior_lobar_bronchus']),
  lung('left-inferior-lobar-bronchus', ['left_inferior_lobar_bronchus']),
  lung('right-superior-lobar-bronchus', ['right_superior_lobar_bronchus']),
  lung('middle-lobar-bronchus-right', ['right_middle_lobar_bronchus']),
  lung('right-inferior-lobar-bronchus', ['right_inferior_lobar_bronchus']),
  // The man has one bronchus for the two segments at the top of the left lung.
  lung('apicoposterior-segmental-bronchus-of-left-lung-bi-bii', [
    'left_apical_bronchus',
    'left_posterior_bronchus',
  ]),
  lung('anterior-segmental-bronchus-of-left-lung-biii', ['left_anterior_bronchus']),
  lung('superior-lingular-segmental-bronchus-of-left-lung-biv', ['left_lingula_superior_bronchus']),
  lung('inferior-lingular-segmental-bronchus-of-left-lung-bv', ['left_lingula_inferior_bronchi']),
  lung('superior-segmental-bronchus-of-left-lung-bvi', ['left_superior_bronchus']),
  lung('medial-basal-segmental-bronchus-of-left-lung-bvii', ['left_medial_basal_bronchus']),
  lung('anterior-basal-segmental-bronchus-of-left-lung-bviii', ['left_anterior_basal_bronchus']),
  lung('lateral-basal-segmental-bronchus-of-left-lung-bix', ['left_lateral_basal_bronchus']),
  lung('posterior-basal-segmental-bronchus-of-left-lung-bx', ['left_posterior_basal_bronchus']),
  lung('apical-segmental-bronchus-of-right-lung-bi', ['right_apical_bronchus']),
  lung('posterior-segmental-bronchus-of-right-lung-bii', ['right_posterior_bronchus']),
  lung('anterior-segmental-bronchus-of-right-lung-biii', ['right_anterior_bronchus']),
  lung('lateral-segmental-bronchus-of-right-lung-biv', ['right_lateral_bronchus']),
  lung('medial-segmental-bronchus-of-right-lung-bv', ['right_medial_bronchus']),
  lung('superior-segmental-bronchus-of-right-lung-bvi', ['right_superior_bronchus']),
  lung('medial-basal-segmental-bronchus-of-right-lung-bvii', ['right_medial_basal_bronchus']),
  lung('anterior-basal-segmental-bronchus-of-right-lung-bviii', ['right_anterior_basal_bronchus']),
  lung('lateral-basal-segmental-bronchus-of-right-lung-bix', ['right_lateral_basal_bronchus']),
  lung('posterior-basal-segmental-bronchus-of-right-lung-bx', ['right_posterior_basal_bronchus']),
  ...LOBES.flatMap(({ id, hilum, segments }) => [
    lung(id, [...segments.map(([, node]) => node), hilum], { outer: true }),
    ...segments.map(([name, node, term]) =>
      inside(id, 'lung', `${name} bronchopulmonary segment`, node, { term }),
    ),
  ]),
]

const letters = (list) => [...list]
const URINARY = [
  ...both('kidney', (s) => ({
    file: `kidney${s}`,
    nodes: [`kidney_capsule_${s}`],
    outer: true,
  })),
  ...both('renal-cortex', (s, side) => ({
    ...inside(`kidney-${side}`, `kidney${s}`, 'Renal cortex', `outer_cortex_of_kidney_${s}`),
    id: `renal-cortex-${side}`,
  })),
  ...both('renal-columns', (s, side) => ({
    ...inside(`kidney-${side}`, `kidney${s}`, 'Renal columns', `renal_column_${s}`),
    id: `renal-columns-${side}`,
  })),
  ...both('renal-pyramids', (s, side) => ({
    ...inside(
      `kidney-${side}`,
      `kidney${s}`,
      'Renal pyramids',
      letters(s === 'L' ? 'abcdefghijk' : 'abcdefghij').map((c) => `renal_pyramid_${s}_${c}`),
      { term: 'Renal pyramid' },
    ),
    id: `renal-pyramids-${side}`,
  })),
  ...both('renal-papillae', (s, side) => ({
    ...inside(
      `kidney-${side}`,
      `ureter${s}`,
      'Renal papillae',
      letters(s === 'L' ? 'abcdefghijk' : 'abcdefghij').map((c) => `renal_papilla_${s}_${c}`),
      { term: 'Renal papilla' },
    ),
    id: `renal-papillae-${side}`,
  })),
  ...both('minor-calices', (s, side) => ({
    ...inside(
      `kidney-${side}`,
      `ureter${s}`,
      'Minor calices',
      letters('abcdefghij').map((c) => `minor_calyx_${s}_${c}`),
    ),
    id: `minor-calices-${side}`,
  })),
  ...both('major-calices', (s, side) => ({
    ...inside(
      `kidney-${side}`,
      `ureter${s}`,
      'Major calices',
      letters(s === 'L' ? 'abcd' : 'abc').map((c) => `major_calyx_${s}_${c}`),
    ),
    id: `major-calices-${side}`,
  })),
  ...both('renal-pelvis', (s, side) => ({
    ...inside(`kidney-${side}`, `pelvis${s}`, 'Renal pelvis', `renal_pelvis_${s}`),
    id: `renal-pelvis-${side}`,
  })),
  ...both('ureter', (s, side) => ({ file: `ureter${s}`, nodes: [`${side}_ureter`] })),
  {
    id: 'urinary-bladder',
    file: 'bladder',
    nodes: [
      'fundus_of_urinary_bladder_dome',
      'fundus_of_urinary_bladder_base',
      'urinary_bladder_neck_smooth_muscle',
    ],
  },
  inside('urinary-bladder', 'bladder', 'Trigone of bladder', 'trigone_of_urinary_bladder'),
  ...both('ureteric-orifice', (s, side) => ({
    ...inside('urinary-bladder', 'bladder', 'Ureteric orifice', `ureteral_orifice_${s}`),
    id: `ureteric-orifice-${side}`,
  })),
]

const uterine = (name, node, extra) => inside('uterus', 'uterus', name, node, extra)
const TUBE = [
  ['Isthmus of uterine tube', 'isthmus_of_fallopian_tube'],
  ['Ampulla of uterine tube', 'ampulla_of_uterine_tube'],
  ['Infundibulum of uterine tube', 'uterine_tube_infundibulum'],
  ['Fimbriae of uterine tube', 'fibria_of_uterine_tube'],
]
const BREAST = [
  ['Lobes of mammary gland', 'mammary_lobes'],
  ['Lactiferous ducts', 'main_lactiferous_ducts'],
  ['Lactiferous sinuses', 'main_lactiferous_sinuses'],
  ['Suspensory ligaments of breast', 'suspensory_ligaments'],
]
const GENITAL = [
  {
    id: 'uterus',
    name: 'Uterus',
    parent: 'female-internal-genitalia',
    kind: 'organ',
    regions: TRUNK,
    file: 'uterus',
    nodes: [
      'fundus_of_uterus',
      'body_of_uterus',
      'cornua',
      'lower_uterine_segment',
      'cervix',
      'external_cervical_os',
    ],
  },
  uterine('Fundus of uterus', 'fundus_of_uterus'),
  uterine('Body of uterus', 'body_of_uterus'),
  uterine('Cornua of uterus', 'cornua', { term: null }),
  uterine('Lower uterine segment', 'lower_uterine_segment', { term: null }),
  uterine('Cervix of uterus', 'cervix'),
  uterine('Internal os of uterus', 'internal_cervical_os'),
  uterine('External os of uterus', 'external_cervical_os'),
  uterine('Anterior wall of uterus', 'anterior_wall_of_uterus', { term: null }),
  uterine('Posterior wall of uterus', 'posterior_wall_of_uterus', { term: null }),
  {
    ...uterine('Cervicovaginal junction', 'cervicovaginal_junction', { term: null }),
    parent: 'female-internal-genitalia',
    inner: false,
  },
  ...both('uterine-tube', (s) => ({
    name: 'Uterine tube',
    parent: 'female-internal-genitalia',
    kind: 'organ',
    regions: TRUNK,
    file: `tube${s}`,
    nodes: TUBE.map(([, node]) => `${node}_${s}`),
  })),
  ...TUBE.flatMap(([name, node]) =>
    both(slug(name), (s, side) => ({
      ...inside(`uterine-tube-${side}`, `tube${s}`, name, `${node}_${s}`),
      id: `${slug(name)}-${side}`,
    })),
  ),
  ...both('ovary', (s, side) => ({
    name: 'Ovary',
    parent: 'female-internal-genitalia',
    kind: 'organ',
    regions: TRUNK,
    file: `ovary${s}`,
    nodes: [`${side}_ovary`],
  })),
  ...[
    ['Fat of breast', 'fat', null],
    ['Nipple', 'nipple', 'Nipple'],
    ['Areola', 'areola', 'Areola'],
    ['Areolar tubercles', 'areolar_tubercles', 'Areolar tubercles'],
  ].flatMap(([name, node, term]) =>
    both(slug(name), (s, side) => ({
      name,
      term,
      parent: `breast-${side}`,
      kind: 'organ',
      regions: TRUNK,
      file: `breast${s}`,
      nodes: [`${node}_${s}`],
      fat: node === 'fat',
    })),
  ),
  ...BREAST.flatMap(([name, node]) =>
    both(slug(name), (s, side) => ({
      ...inside(`fat-of-breast-${side}`, `breast${s}`, name, `${node}_${s}`),
      id: `${slug(name)}-${side}`,
    })),
  ),
]

// --- Brain and spinal cord -----------------------------------------------------------------

/** Brain meshes of one half, by what they show. */
const half = (side, shapes) =>
  [shapes].flat().map((shape) => `${brainNode(shape)}_${BRAIN_LETTER[side]}`)
const halves = (shapes) => [...half('left', shapes), ...half('right', shapes)]

/** A structure of the man on both sides. */
const brainPair = (id, shapes, extra = {}) =>
  both(id, (_, side) => ({ file: 'brain', nodes: half(side, shapes), ...extra }))
/** A structure in the midline, joined from its two halves. */
const brainMid = (id, shapes, extra = {}) => ({
  id,
  file: 'brain',
  nodes: halves(shapes),
  ...extra,
})
/** A new structure on both sides; the parent may be one of the two sides. */
const brainNew = (name, shape, parent, extra = {}) =>
  both(slug(name), (_, side) => ({
    name,
    parent: parent.replace('*', side),
    kind: 'part',
    regions: HEAD,
    file: 'brain',
    nodes: half(side, shape),
    ...extra,
  }))
const INNER = { inner: true }
const NO_TERM = { term: null }

const GYRI = [
  ['Superior frontal gyrus', 'superior_frontal_gyrus', 'frontal-lobe'],
  ['Middle frontal gyrus', 'middle_frontal_gyrus', 'frontal-lobe'],
  [
    'Triangular part of inferior frontal gyrus',
    'inferior_frontal_gyrus_triangular_part',
    'frontal-lobe',
  ],
  [
    'Opercular part of inferior frontal gyrus',
    'inferior_frontal_gyrus_opercular_part',
    'frontal-lobe',
  ],
  ['Frontal operculum', 'frontal_operculum', 'frontal-lobe'],
  ['Precentral gyrus', 'primary_motor_cortex', 'frontal-lobe'],
  ['Straight gyrus', 'gyrus_rectus_straight_gyrus', 'frontal-lobe'],
  ['Medial orbital gyrus', 'medial_orbital_gyrus', 'frontal-lobe', null],
  [
    'Anterior intermediate orbital gyrus',
    'anterior_intermediate_orbital_gyrus',
    'frontal-lobe',
    null,
  ],
  [
    'Posterior intermediate orbital gyrus',
    'posterior_intermediate_orbital_gyrus',
    'frontal-lobe',
    null,
  ],
  ['Lateral orbital gyrus', 'lateral_orbital_gyrus', 'frontal-lobe', null],
  [
    'Rostral part of paracentral lobule',
    'paracentral_lobule_rostral_part',
    'frontal-lobe',
    'Anterior paracentral gyrus',
  ],
  ['Paracingulate gyrus', 'paracingulate_gyrus', 'frontal-lobe', null],
  ['Rostral gyrus', 'rostral_gyrus', 'frontal-lobe', null],
  ['Frontomarginal gyrus', 'frontomarginal_gyrus', 'frontal-lobe', null],
  ['Frontal pole', 'frontal_pole', 'frontal-lobe'],
  ['Postcentral gyrus', 'postcentral_gyrus', 'parietal-lobe'],
  ['Superior parietal lobule', 'supraparietal_lobule', 'parietal-lobe'],
  ['Supramarginal gyrus', 'supramarginal_gyrus', 'parietal-lobe'],
  ['Angular gyrus', 'angular_gyrus', 'parietal-lobe'],
  ['Precuneus', 'precuneus', 'parietal-lobe'],
  [
    'Caudal part of paracentral lobule',
    'paracentral_lobule_caudal_part',
    'parietal-lobe',
    'Posterior paracentral gyrus',
  ],
  ['Parietal operculum', 'parietal_operculum', 'parietal-lobe'],
  ['Superior temporal gyrus', 'superior_temporal_gyrus', 'temporal-lobe'],
  ['Middle temporal gyrus', 'middle_temporal_gyrus', 'temporal-lobe'],
  ['Inferior temporal gyrus', 'inferior_temporal_gyrus', 'temporal-lobe'],
  [
    'Temporal part of fusiform gyrus',
    'occipitotemporal_fusiform_gyrus_temporal_part',
    'temporal-lobe',
    null,
  ],
  [
    'Transverse temporal gyrus',
    'transverse_temporal_gyrus_Heschls_gyrus',
    'temporal-lobe',
    'Transverse temporal gyri',
  ],
  ['Planum temporale', 'planum_temporale', 'temporal-lobe', 'Temporal plane'],
  ['Planum polare', 'planum_polare', 'temporal-lobe', null],
  ['Temporal pole', 'temporal_pole', 'temporal-lobe'],
  ['Perirhinal gyrus', 'perirhinal_gyrus_rostral_part_of_FuGt', 'temporal-lobe', null],
  ['Occipital pole', 'occipital_pole', 'occipital-lobe'],
  ['Cuneus', 'cuneus', 'occipital-lobe'],
  ['Lingual gyrus', 'lingual_gyrus_medial_occipitotemporal_gyrus', 'occipital-lobe'],
  [
    'Occipital part of fusiform gyrus',
    'lateral_occipitotemporal_fusiform_gyrus_occipital_part',
    'occipital-lobe',
    null,
  ],
  ['Inferior occipital gyrus', 'inferior_occipital_gyrus', 'occipital-lobe', null],
  [
    'Superior occipital gyrus',
    'superior_occipital_gyrus',
    'occipital-lobe',
    'Superior occipital gyri',
  ],
  ['Long insular gyri', 'long_insular_gyri', 'insula', 'Long gyrus of insula'],
  ['Short insular gyri', 'short_insular_gyri', 'insula', 'Short gyri of insula'],
  ['Limen insulae', 'limen_insula', 'insula'],
  ['Frontal agranular insular cortex', 'frontal_agranular_insular_cortex_area_Fl', 'insula', null],
  [
    'Temporal agranular insular cortex',
    'temporal_agranular_insular_cortex_area_Tl',
    'insula',
    null,
  ],
  ['Rostral part of cingulate gyrus', 'cingulate_gyrus_rostral_anterior_part', 'limbic-lobe', null],
  ['Caudal part of cingulate gyrus', 'cingulate_gyrus_caudal_posterior_part', 'limbic-lobe', null],
  [
    'Isthmus of cingulate gyrus',
    'ingulo_parahippocampal_isthmus',
    'limbic-lobe',
    'Isthmus of cingulate gyrus',
  ],
  ['Subcallosal gyrus', 'subcallosal_gyrus_parolfactory_gyrus', 'limbic-lobe', null],
  ['Anterior parahippocampal gyrus', 'anterior_parahippocampal_gyrus', 'limbic-lobe', null],
  ['Posterior parahippocampal gyrus', 'posterior_parahippocampal_gyrus', 'limbic-lobe', null],
  ['Gyrus ambiens', 'gyrus_ambiens', 'limbic-lobe', null],
].flatMap(([name, shape, parent, term = name]) => brainNew(name, shape, parent, { term }))

const THALAMIC = [
  [
    'Anterior nuclear complex of thalamus',
    'anterior_nuclear_complex_of_thalamus',
    'Anterior nuclei of thalamus',
  ],
  ['Lateral dorsal nucleus of thalamus', 'lateral_dorsal_nucleus_of_thalamus', null],
  ['Lateral posterior nucleus of thalamus', 'lateral_posterior_nucleus_of_thalamus', null],
  ['Mediodorsal nucleus of thalamus', 'mediodorsal_nucleus_of_thalamus', 'Mediodorsal nucleus'],
  ['Reuniens nucleus of thalamus', 'reuniens_nucleus_medioventral_nucleus_of_thalamus', null],
  ['Pulvinar of thalamus', 'pulvinar_of_thalamus', 'Pulvinar'],
  ['Ventral anterior nucleus of thalamus', 'ventral_anterior_nucleus_of_thalamus', null],
  ['Ventral lateral nucleus of thalamus', 'ventral_lateral_nucleus_of_thalamus', null],
  ['Ventral posterior lateral nucleus', 'ventral_posterior_lateral_nucleus', null],
  ['Ventral posterior medial nucleus', 'ventral_posterior_medial_nucleus', null],
  ['Centromedian nucleus of thalamus', 'centromedian_nucleus_of_thalamus', null],
  ['Parafascicular nucleus of thalamus', 'parafascicular_nucleus_of_thalamus', null],
  ['Midline nuclear complex of thalamus', 'midline_nuclear_complex', null],
]
const AMYGDALOID = [
  ['Anterior amygdaloid area', 'anterior_amygdaloid_area'],
  ['Central nuclear group of amygdala', 'central_nuclear_group'],
  ['Lateral nucleus of amygdala', 'lateral_nucleus'],
  ['Basolateral nucleus of amygdala', 'basolateral_nucleus_basal_nucleus'],
  ['Basomedial nucleus of amygdala', 'basomedial_nucleus_accessory_basal_nucleus'],
  ['Anterior cortical nucleus of amygdala', 'anterior_cortical_nucleus'],
  ['Posterior cortical nucleus of amygdala', 'posterior_cortical_nucleus'],
  ['Medial nucleus of amygdala', 'medial_nucleus'],
  ['Amygdalohippocampal area', 'amygdalohippocampal_area'],
]
const HYPOTHALAMIC = ['supraoptic', 'preoptic', 'tuberal', 'mammillary']
const VENTRICLE = [
  ['Frontal horn of lateral ventricle', 'anterior_horn_of_lateral_ventricle', 'Frontal horn'],
  ['Body of lateral ventricle', 'body_of_lateral_ventricle'],
  ['Atrium of lateral ventricle', 'atrium_of_lateral_ventricle'],
  ['Occipital horn of lateral ventricle', 'posterior_horn_of_lateral_ventricle', 'Occipital horn'],
  ['Temporal horn of lateral ventricle', 'inferior_horn_of_lateral_ventricle', 'Temporal horn'],
]
/** The pieces of a whole that the man has in one, kept inside it: [name, mesh, TA2 name]. */
const pieces = (parent, list) =>
  list.flatMap(([name, shape, term = name]) => brainNew(name, shape, parent, { term, ...INNER }))

const BRAIN = [
  ...GYRI,
  ...brainPair('hippocampus', [
    'head_of_hippocampus',
    'body_of_hippocampus',
    'tail_of_hippocampus',
  ]),
  ...pieces('hippocampus-*', [
    ['Head of hippocampus', 'head_of_hippocampus', null],
    ['Body of hippocampus', 'body_of_hippocampus', null],
    ['Tail of hippocampus', 'tail_of_hippocampus', null],
  ]),
  ...brainNew('Olfactory bulb', 'olfactory_bulb', 'basal-forebrain'),
  ...brainNew('Olfactory tract', 'olfactory_tract', 'basal-forebrain'),
  ...brainNew('Anterior olfactory nucleus', 'anterior_olfactory_nucleus', 'basal-forebrain'),
  ...brainNew('Lateral olfactory gyrus', 'lateral_olfactory_gyrus', 'basal-forebrain', NO_TERM),
  ...brainNew('Piriform cortex', 'piriform_region', 'basal-forebrain', NO_TERM),
  ...brainNew('Claustrum', 'claustrum', 'telencephalon'),
  brainMid('basal-forebrain', 'basal_forebrain', { kind: 'part', regions: HEAD }),
  brainMid('septal-nuclei', 'septal_nuclei'),
  ...brainNew(
    'Bed nucleus of stria terminalis',
    'bed_nucleus_of_stria_terminalis',
    'basal-forebrain',
  ),
  ...brainPair('amygdaloid-body', ['amygdaloid_complex', ...AMYGDALOID.map(([, shape]) => shape)], {
    outer: true,
  }),
  ...pieces(
    'amygdaloid-body-*',
    AMYGDALOID.map(([name, shape]) => [name, shape, null]),
  ),
  ...brainPair('caudate-nucleus', ['head_of_caudate', 'body_of_caudate', 'tail_of_caudate']),
  ...pieces('caudate-nucleus-*', [
    ['Head of caudate nucleus', 'head_of_caudate'],
    ['Body of caudate nucleus', 'body_of_caudate'],
    ['Tail of caudate nucleus', 'tail_of_caudate'],
  ]),
  ...brainPair('putamen', ['putamen', 'posteroventral_putamen']),
  ...brainNew('Nucleus accumbens', 'nucleus_accumbens', 'corpus-striatum'),
  ...brainPair('globus-pallidus', [
    'external_segment_of_globus_pallidus',
    'internal_segment_of_globus_pallidus',
  ]),
  ...pieces('globus-pallidus-*', [
    ['Lateral segment of globus pallidus', 'external_segment_of_globus_pallidus'],
    ['Medial segment of globus pallidus', 'internal_segment_of_globus_pallidus'],
  ]),
  ...brainPair('thalamus', ['thalamus', ...THALAMIC.map(([, shape]) => shape)], { outer: true }),
  ...pieces('thalamus-*', THALAMIC),
  ...brainPair('lateral-geniculate-body', 'dorsal_lateral_geniculate_nucleus'),
  ...brainPair('medial-geniculate-body', 'medial_geniculate_nuclei'),
  brainMid('habenula', 'habenular_nuclei'),
  brainMid('pineal-gland', 'pineal_body'),
  ...brainNew('Zona incerta', 'zona_incerta', 'diencephalon'),
  ...brainNew('Subthalamic nucleus', 'subthalamic_nucleus', 'diencephalon'),
  brainMid('hypothalamus', ['hypothalamus', ...HYPOTHALAMIC.map((r) => `${r}_region_of_HTH`)], {
    outer: true,
  }),
  ...pieces('hypothalamus', [
    ['Supraoptic region of hypothalamus', 'supraoptic_region_of_HTH', null],
    ['Preoptic region of hypothalamus', 'preoptic_region_of_HTH', null],
    ['Tuberal region of hypothalamus', 'tuberal_region_of_HTH', null],
    ['Mammillary region of hypothalamus', 'mammillary_region_of_HTH', null],
  ]),
  ...brainPair('optic-tract', 'optic_tract'),
  {
    id: 'optic-chiasm',
    name: 'Optic chiasm',
    parent: 'diencephalon',
    kind: 'part',
    regions: HEAD,
    file: 'brain',
    nodes: ['optic_chiasm'],
  },
  ...[
    ['Corpus callosum', 'corpus_callosum'],
    ['Anterior commissure', 'anterior_commissure'],
    ['Fornix', 'fornix'],
  ].map(([name, shape]) =>
    brainMid(slug(name), shape, { name, parent: 'telencephalon', kind: 'part', regions: HEAD }),
  ),
  ...brainNew('Mammillothalamic tract', 'mammillothalamic_tract', 'diencephalon', {
    term: 'Mamillothalamic fasciculus',
  }),
  ...brainNew('Optic radiation', 'optic_radiation', 'telencephalon'),
  ...brainNew('White matter of forebrain', 'white_matter_of_forebrain', 'cerebrum', NO_TERM),
  ...brainPair(
    'lateral-ventricle',
    VENTRICLE.map(([, shape]) => shape),
  ),
  ...pieces('lateral-ventricle-*', VENTRICLE),
  brainMid('third-ventricle', 'third_ventricle'),
  brainMid('aqueduct-of-midbrain', 'cerebral_aqueduct'),
  brainMid('fourth-ventricle', 'fourth_ventricle'),
  brainMid('central-canal-of-medulla-oblongata', 'central_canal_of_medulla_oblongata', {
    name: 'Central canal of medulla oblongata',
    term: null,
    parent: 'brainstem',
    kind: 'part',
    regions: HEAD,
  }),
  ...brainNew('Tegmentum of midbrain', 'midbrain_tegmentum', 'tegmentum-of-midbrain'),
  ...brainPair('base-of-peduncle', 'cerebral_peduncle_crus_cerebri'),
  ...brainNew('Substantia nigra', 'substantia_nigra', 'cerebral-peduncle'),
  ...brainPair('red-nucleus', 'red_nucleus'),
  ...brainNew('Pretectal region', 'pretectal_region', 'midbrain', { term: 'Pretectum' }),
  ...brainPair('superior-colliculus', 'superior_colliculus'),
  ...brainPair('inferior-colliculus', 'inferior_colliculus'),
  ...brainPair('pons', ['basilar_part_of_pons', 'pontine_tegmentum']),
  ...pieces('pons-*', [
    ['Basilar part of pons', 'basilar_part_of_pons'],
    ['Pontine tegmentum', 'pontine_tegmentum', 'Tegmentum of pons'],
  ]),
  ...brainPair('medulla-oblongata', [
    'pyramidal_part_of_medulla_oblongata',
    'tegmentum_of_medulla_oblongata',
  ]),
  ...brainPair('olive', 'inferior_olive'),
  ...brainPair(
    'superior-cerebellar-peduncle',
    'superior_cerebellar_peduncle_brachium_conjunctivum',
  ),
  ...brainNew('Middle cerebellar peduncle', 'middle_cerebellar_peduncle', 'cerebellum'),
  ...brainNew('Inferior cerebellar peduncle', 'inferior_cerebellar_peduncle', 'cerebellum'),
  brainMid('vermis-of-cerebellum', 'cerebellar_vermis', {
    name: 'Vermis of cerebellum',
    parent: 'cerebellum',
    kind: 'part',
    regions: HEAD,
  }),
  ...brainNew('Paravermis of cerebellum', 'paravermis_of_cerebellum', 'cerebellum', NO_TERM),
  ...brainNew(
    'Lateral hemisphere of cerebellum',
    'lateral_hemisphere_of_cerebellum',
    'cerebellum',
    NO_TERM,
  ),
  ...brainNew('Deep cerebellar nuclei', 'cerebellar_deep_nuclei', 'cerebellum', {
    term: 'Cerebellar nuclei',
  }),
  ...brainNew('White matter of hindbrain', 'white_matter_of_hindbrain', 'cerebellum', NO_TERM),
]

const cordPart = (part, count, node) =>
  ORDINALS.slice(0, count).map((nth) => ({
    id: `${nth}-${part}-segment-of-spinal-cord`,
    name: `${nth[0].toUpperCase()}${nth.slice(1)} ${part} segment of spinal cord`,
    term: null,
    parent: `${part}-part-of-spinal-cord`,
    kind: 'part',
    regions: part === 'cervical' ? ['neck'] : TRUNK,
    file: 'spinalCord',
    nodes: [node(nth)],
  }))
const SPINAL_CORD = [
  ...cordPart(
    'cervical',
    8,
    (nth) => `C${ORDINALS.indexOf(nth) + 1}_segment_of_cervical_spinal_cord`,
  ),
  ...cordPart(
    'thoracic',
    12,
    (nth) => `${nth === 'eighth' ? 'eigth' : nth}_thoracic_spinal_cord_segment`,
  ),
  ...cordPart('lumbar', 5, (nth) => `${nth}_lumbar_spinal_cord_segment`),
  ...cordPart('sacral', 4, (nth) => `${nth}_sacral_spinal_cord_segment`),
]

// --- Eyes ----------------------------------------------------------------------------------

const eye = (id, nodes, more = {}) =>
  both(id, (s, side) => ({
    file: `eye${s}`,
    nodes: (typeof nodes === 'function' ? nodes(side) : nodes).map((node) =>
      /eyelid$/.test(node) ? node : `${node}_${s}`,
    ),
    fine: true,
    ...(typeof more === 'function' ? more(side) : more),
  }))

/** A part of the eye that the man's model does not have. */
const newEye = (id, name, nodes, more = {}) =>
  eye(id, nodes, (side) => ({
    name,
    kind: 'part',
    regions: HEAD,
    ...more,
    parent: more.within ? `${more.within}-${side}` : (more.parent ?? 'eyeball'),
  }))

const EYES = [
  ...eye('sclera', ['sclera']),
  ...eye('cornea', ['cornea']),
  ...eye('iris', ['iris'], { iris: true }),
  ...eye('lens', ['lens']),
  ...eye('vitreous-body', ['vitreous_humor']),
  ...eye('retina', ['retina']),
  ...eye('zonular-fibres', ['suspensory_ligament_of_lens']),
  ...newEye('choroid', 'Choroid', ['optic_choroid']),
  ...newEye('ciliary-body', 'Ciliary body', ['ciliary_body']),
  ...newEye('ciliary-muscle', 'Ciliary muscle', ['ciliary_muscle'], {
    within: 'ciliary-body',
    inner: true,
  }),
  ...newEye('ciliary-processes', 'Ciliary processes', ['ciliary_processes'], {
    within: 'ciliary-body',
  }),
  ...newEye('aqueous-humor', 'Aqueous humor', ['aqueous_humor']),
  ...newEye('corneoscleral-junction', 'Corneoscleral junction', ['corneo_scleral_junction']),
  ...newEye('trabecular-meshwork', 'Trabecular meshwork', ['trabecular_meshwork'], {
    term: null,
    inner: true,
  }),
  ...newEye('schlemms-canal', "Schlemm's canal", ['schlemms_canal'], { term: null, inner: true }),
  ...newEye('ora-serrata', 'Ora serrata', ['ora_serrata_of_retina'], {
    within: 'retina',
    inner: true,
  }),
  ...newEye('macula', 'Macula', ['macula_lutea'], { within: 'retina', inner: true }),
  ...newEye('fovea-centralis', 'Fovea centralis', ['fovea'], { within: 'retina', inner: true }),
  ...newEye('optic-disc', 'Optic disc', ['optic_disc'], { within: 'retina', inner: true }),
  ...newEye('bulbar-conjunctiva', 'Bulbar conjunctiva', ['bulbar_conjunctiva'], {
    parent: 'accessory-visual-structures',
  }),
  ...newEye(
    'palpebral-conjunctiva',
    'Palpebral conjunctiva',
    (side) => [
      `palpebral_conjunctiva_of_${side}_upper_eyelid`,
      `palpebral_conjunctiva_of_${side}_lower_eyelid`,
    ],
    { parent: 'accessory-visual-structures', inner: true },
  ),
]

export const PARTS = [
  ...BONES,
  ...TEETH,
  ...JOINTS,
  ...ARTERIES,
  ...VEINS,
  ...HEART,
  ...LYMPHOID,
  ...DIGESTIVE,
  ...MOUTH,
  ...RESPIRATORY,
  ...URINARY,
  ...GENITAL,
  ...BRAIN,
  ...SPINAL_CORD,
  ...EYES,
]

/** Groups the man does not have. Names are TA2 names. */
export const GROUPS = [
  { id: 'female-genital-system', name: 'Female genital system', parent: 'genital-systems' },
  {
    id: 'female-internal-genitalia',
    name: 'Female internal genitalia',
    parent: 'female-genital-system',
  },
  { id: 'breast-left', name: 'Breast', side: 'left', parent: 'female-genital-system' },
  { id: 'breast-right', name: 'Breast', side: 'right', parent: 'female-genital-system' },
  { id: 'frontal-lobe', name: 'Frontal lobe', parent: 'telencephalon' },
  { id: 'parietal-lobe', name: 'Parietal lobe', parent: 'telencephalon' },
  { id: 'temporal-lobe', name: 'Temporal lobe', parent: 'telencephalon' },
  { id: 'occipital-lobe', name: 'Occipital lobe', parent: 'telencephalon' },
  { id: 'insula', name: 'Insula', parent: 'telencephalon' },
  ...['Cervical', 'Thoracic', 'Lumbar', 'Sacral'].map((part) => ({
    id: `${part.toLowerCase()}-part-of-spinal-cord`,
    name: `${part} part of spinal cord`,
    parent: 'spinal-cord',
  })),
]

const spongy = 'spongy bone inside the compact bone; never visible'
const surface = 'patch of the surface of an organ that is complete without it'
const twice = 'also in a newer file of its own'

/** Meshes that are not used: file -> mesh -> reason. */
export const LEFT_OUT = {
  pelvis: Object.fromEntries(
    ['ilium', 'ischium', 'pubis'].flatMap((bone) =>
      ['L', 'R'].map((s) => [`${bone}_spongy_bone_${s}`, spongy]),
    ),
  ),
  liver: Object.fromEntries(
    [
      'gastric_impression_of_liver',
      'suprarenal_impression_of_liver',
      'renal_impression_of_liver',
      'duodenal_impression_of_liver',
      'esophageal_impression_of_liver',
      'colic_impression_of_liver',
      'porta_hepatis',
      'diaphragmatic_surface_of_liver',
    ].map((node) => [node, surface]),
  ),
  lung: {
    hilum_L: 'the same surface as the hilum patches of the two lobes',
    hilum_R: 'the same surface as the hilum patches of the three lobes',
    ...Object.fromEntries(
      [
        'corniculate_cartilage_L',
        'corniculate_cartilage_R',
        'arytenoid_cartilage_L',
        'arytenoid_cartilage_R',
        'thyroid_cartilage',
        'cricoid_cartilage',
        'epiglotic_cartilage',
        'trachea',
        'tracheal_cartilage',
        'carina',
        'lungs_left_main_bronchus',
        'right_main_lobar_bronchus',
      ].map((node) => [node, twice]),
    ),
  },
  ureterL: { renal_pelvis_L: twice },
  ureterR: { renal_pelvis_R: twice },
  kidneyL: { hilum_of_kidney_L: surface },
  kidneyR: { hilum_of_kidney_R: surface },
  mouth: {
    buccal_mucosa: 'closed shell around the mouth that hides the teeth',
    frenulum_of_upper_lip: 'a loose oval in front of the lower teeth, far from the upper lip',
    frenulum_of_lower_lip: 'a loose oval on the chin side of the gum, far from the lip',
  },
  eyeL: { pupil_L: 'an opening, not a body' },
  eyeR: { pupil_R: 'an opening, not a body' },
  uterus: {
    abdominal_ostium_of_uterine_tube:
      'lies at the uterine end of the tube, which does not agree with its name',
  },
}

/**
 * Fitted parts that neither the man nor her scan has as a part of its own. They are described
 * like the new ones in PARTS.
 */
export const FITTED_PARTS = [
  // Her 24 discs leave six gaps between the ribs and the sacrum, an uncommon normal variant. The
  // lowest vertebra has the form of the man's fifth (see fit/spine.js).
  {
    id: 'vertebra-l6',
    name: 'Vertebra L6',
    parent: 'lumbar-vertebrae',
    kind: 'bone',
    regions: ['trunk'],
    side: null,
    term: null,
  },
]

/**
 * Fitted parts (the man's, shaped to her body) that her own scanned parts replace: every part
 * of these groups of the man, and single parts by id. See fitted() in build.js.
 */
export const REPLACED_GROUPS = [
  'teeth',
  'intervertebral-symphysis',
  'heart',
  'arteries-of-heart',
  'cardiac-veins',
  'liver',
  'small-intestine',
  'large-intestine',
  'lungs',
  'tracheobronchial-tree',
  'brain',
  'spinal-cord',
]
export const REPLACED_PARTS = [
  'accessory-parotid-gland-left',
  'accessory-parotid-gland-right',
  // Her eyes show the chambers as the fluid that fills them.
  'anterior-segment-of-eyeball-left',
  'anterior-segment-of-eyeball-right',
  'posterior-segment-of-eyeball-left',
  'posterior-segment-of-eyeball-right',
  'anterior-chamber-of-eyeball-left',
  'anterior-chamber-of-eyeball-right',
  'uvula-of-palate',
  // His runs through the prostate and the penis.
  'urethra',
]
/** Parts that a woman does not have. */
export const MALE_ONLY =
  /(^|-)(penis|testis|testicular|scrotum|scrotal|prostate|prostatic|epididymis|deferens|ejaculatory|seminal)(-|$)/
