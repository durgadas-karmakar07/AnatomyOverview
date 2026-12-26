// The animations of the atlas: what each one shows, the names of its phases, its parts in the
// body on screen, and how far everything has moved at one moment.
import { breathAt } from './chest.js'
import { HEART_WALLS, beatAt } from './heart.js'
import { JOINTS, blendOf, jointParts } from './joints.js'
import { soft } from './space.js'

/** Beats of the heart during one round of the blood in the picture. */
const BEATS = 29
/** The knee hangs bent this far before the reflex, as a share of its movement. */
const HANGING = 0.44

const VESSELS =
  /^(?!.*(?:coronary|perforating|anastomosis|testicular|ovarian|nutrient)).*(?:aort|carotid|jugular|subclavian|brachiocephalic|axillary|brachial-|radial-(?:artery|vein)|ulnar-(?:artery|vein)|iliac|femoral|popliteal|tibial|vena-cava|pulmonary|renal|mesenteric|portal-vein|basilar|cerebral)/

const joint = (id, title, about, phases, view) => ({
  id,
  title,
  about,
  rate: 'Joint movement',
  seconds: 5,
  joint: id,
  phases: [
    { at: 0, name: phases[0], work: 'work0' },
    { at: 0.52, name: phases[1], work: 'work1' },
  ],
  ...view,
})

/** `still` is the moment that the picture of the study card shows. */
export const MOTIONS = [
  {
    id: 'heart',
    title: 'Heartbeat',
    about: 'heart',
    still: 0.34,
    rate: '72 beats a minute',
    seconds: 60 / 72,
    slow: true,
    flows: 'heart',
    canOpen: true,
    turn: 12,
    margin: 1.12,
    phases: [
      { at: 0, name: 'Atria contract', ids: ['left-atrium', 'right-atrium'] },
      { at: 0.13, name: 'Ventricles contract', ids: ['left-ventricle', 'right-ventricle'] },
      { at: 0.5, name: 'Heart fills again' },
    ],
  },
  {
    id: 'breathing',
    title: 'Breathing',
    about: 'lungs',
    still: 0.4,
    rate: '14 breaths a minute',
    seconds: 60 / 14,
    flows: 'breath',
    turn: 24,
    margin: 1.22,
    phases: [
      { at: 0, name: 'Breathing in', ids: ['diaphragm', 'external-intercostal-muscles-left'] },
      { at: 0.45, name: 'Breathing out' },
    ],
  },
  {
    id: 'blood',
    title: 'Blood flow',
    about: 'aorta',
    still: 0.3,
    rate: 'Red: rich in oxygen, blue: poor in oxygen',
    seconds: (BEATS * 60) / 72,
    flows: 'blood',
    turn: 0,
    margin: 1.02,
    phases: [{ at: 0, name: 'Once round the body' }],
  },
  joint('elbow', 'Elbow', 'biceps-brachii-muscle', ['Elbow bends', 'Elbow straightens'], {
    turn: 58,
    margin: 1.12,
    still: 0.26,
  }),
  joint('shoulder', 'Shoulder', 'glenohumeral-joint', ['Raising the arm', 'Lowering the arm'], {
    turn: 14,
    margin: 1.75,
    // Room for the arm: to the side, and all around it on a narrow screen.
    aside: 0.24,
    narrow: 1.35,
    still: 0.3,
  }),
  joint('hip', 'Hip', 'iliopsoas-muscle', ['Lifting the thigh', 'Lowering the thigh'], {
    turn: 62,
    margin: 1.12,
    still: 0.5,
  }),
  joint('knee', 'Knee', 'patella-left', ['Knee bends', 'Knee straightens'], {
    turn: 66,
    margin: 1.12,
    still: 0.27,
  }),
  {
    id: 'reflex',
    title: 'Knee-jerk reflex',
    about: 'femoral-nerve-left',
    still: 0.3,
    rate: 'Slowed down',
    seconds: 7,
    joint: 'knee',
    flows: 'reflex',
    turn: 48,
    margin: 1.12,
    near: ['hip-bone-left', 'femur-left', 'femoral-nerve-left', 'tibia-left'],
    phases: [
      { at: 0, name: 'Tap on the tendon', ids: ['patella-left'] },
      { at: 0.12, name: 'Signal to the spine', ids: ['femoral-nerve-left'] },
      { at: 0.38, name: 'Spinal cord answers', ids: ['spinal-cord'] },
      { at: 0.46, name: 'Signal to the muscle', ids: ['femoral-nerve-left'] },
      { at: 0.7, name: 'The leg kicks', work: 'work1' },
    ],
  },
]

const byId = new Map(MOTIONS.map((motion) => [motion.id, motion]))

/** The animation of a link; an unknown name opens the first one. */
export const motionFor = (at) => byId.get(at) ?? MOTIONS[0]

export function phaseAt({ phases }, share) {
  return Math.max(
    0,
    phases.findLastIndex(({ at }) => share >= at),
  )
}

const drawn = (index, id) =>
  index.partsUnder(id).filter((part) => !index.innerDetails.has(part) && index.layers.has(part))
const inLayer = (index, ids, ...layers) => ids.filter((id) => layers.includes(index.layers.get(id)))

function heartParts(index) {
  const vessels = ['ascending-aorta', 'aortic-arch', 'pulmonary-trunk', 'superior-vena-cava']
  return [
    ...drawn(index, 'heart'),
    ...drawn(index, 'arteries-of-heart'),
    ...drawn(index, 'cardiac-veins'),
    ...vessels.filter((id) => index.layers.has(id)),
  ]
}

/**
 * The parts of an animation in this body: { lit, moving, looks, ribs, lungs }. `looks` gives
 * some of them a look of their own: muscles that glow while they work, walls like glass.
 */
export function motionParts(motion, index, inside = false) {
  const glass = Object.fromEntries(HEART_WALLS.map((id) => [id, 'glass']))
  if (motion.id === 'heart') {
    const lit = [...new Set(heartParts(index))]
    return { lit, moving: lit, looks: inside ? glass : {} }
  }
  if (motion.id === 'blood') {
    const heart = drawn(index, 'heart')
    const vessels = [...index.layers.keys()].filter(
      (id) => ['arteries', 'veins'].includes(index.layers.get(id)) && VESSELS.test(id),
    )
    const lit = [...new Set([...heart, ...vessels])].filter((id) => !index.innerDetails.has(id))
    return { lit, moving: heart, looks: glass }
  }
  if (motion.id === 'breathing') {
    const cage = ['ribs', 'costal-cartilages', 'sternum'].flatMap((id) => drawn(index, id))
    const ribs = [...new Set(inLayer(index, cage, 'skeleton', 'joints'))]
    const lungs = drawn(index, 'lungs')
    const airway = drawn(index, 'tracheobronchial-tree')
    const moving = [...new Set([...ribs, ...lungs, ...airway, 'diaphragm'])]
    const spine = inLayer(index, drawn(index, 'thoracic-vertebrae'), 'skeleton')
    return { lit: [...moving, ...spine], moving, looks: { diaphragm: 'work0' }, ribs, lungs }
  }
  const { bones, muscles } = jointParts(motion.joint, index)
  const kept = motion.id === 'reflex' ? { work0: [], work1: muscles.work1 } : muscles
  const looks = Object.fromEntries(
    Object.entries(kept).flatMap(([look, ids]) => ids.map((id) => [id, look])),
  )
  const moving = [...Object.values(bones).flat(), ...Object.keys(looks)]
  if (motion.id !== 'reflex') return { lit: moving, moving, looks }
  const nerves = ['femoral-nerve-left', 'lumbar-nerves', 'lumbar-plexus', 'spinal-cord']
    .flatMap((id) => drawn(index, id))
    .filter((id) => !id.endsWith('-right'))
  return { lit: [...new Set([...moving, ...nerves])], moving, looks }
}

/** The parts named for a phase, as shown under its name. */
export function phaseParts(motion, phase, index) {
  const ids =
    phase.ids ?? (phase.work && motion.joint ? JOINTS[motion.joint].muscles[phase.work] : [])
  return (ids ?? []).map((id) => index.byId.get(id)).filter(Boolean)
}

const during = (from, to, share) =>
  soft(from, from + 0.08, share) * (1 - soft(to - 0.06, to + 0.03, share))

/**
 * How far everything has moved: { keys, glow }. `keys` says how much each key of the rig
 * counts, `glow` how much the two groups of muscles work.
 */
export function poseAt(motion, { share, turns }, count) {
  if (motion.id === 'heart') return { keys: beatAt(share), glow: [0, 0] }
  if (motion.id === 'blood') return { keys: beatAt((turns * BEATS) % 1), glow: [0, 0] }
  if (motion.id === 'breathing') {
    return { keys: [breathAt(share)], glow: [during(0, 0.42, share), 0] }
  }
  if (motion.id === 'reflex') {
    const kick = soft(0.71, 0.79, share) * (1 - soft(0.83, 0.99, share))
    return {
      keys: blendOf(HANGING * (1 - 0.82 * kick), count),
      glow: [0, during(0.68, 0.84, share)],
    }
  }
  const bent = soft(0.05, 0.45, share) * (1 - soft(0.55, 0.95, share))
  return {
    keys: blendOf(bent, count),
    glow: [during(0.01, 0.5, share), during(0.52, 0.94, share)],
  }
}
