// The bowel of the man in its anatomical parts. His source model has the whole tube from the
// stomach to the anus, but names it in pieces that are too long: its "Jejunum" is jejunum and
// ileum, its "Ascending colon" holds the caecum, its "Descending colon" the sigmoid colon, and
// its "Sigmoid colon" lies in the hollow of the sacrum and is the rectum with the anal canal.
// The pieces are cut at the landmarks where anatomy divides the bowel. The rings that the model
// lacks come from scans of the Human Reference Atlas: the ileocaecal valve from its male large
// intestine (Stony Brook University), the sphincter of the ampulla from the Visible Human Male.

import { join } from 'node:path'
import { IDENTITY, joinShapes, moveShape, readModel } from './mesh.js'
import { carried, massOf, pushedOff, withValues } from './organs-fit.js'
import {
  cutAfter,
  cutInFurrow,
  cutWhereStraight,
  directionAt,
  lengthAt,
  radiusAt,
  stretch,
  tubeOf,
} from './organs-tube.js'
import { faceOutwards, joinCorners, roundOff } from './tissues.js'

const LARGE = 'hra-male/3d-sbu-m-large-intestine/3d-sbu-m-large-intestine.glb'
const SMALL = 'hra-male/3d-vh-m-small-intestine/3d-vh-m-small-intestine.glb'

/**
 * The long pieces of his bowel: where each begins (nearest to the stomach), how wide it is
 * there, and how often it is rounded off, so that its triangles get as fine as man.js wants.
 */
const PIECES = {
  Duodenum: { start: [-0.0207, 1.1315, 0.0503], reach: 0.012, rounds: 1 },
  Jejunum: { start: [0.0249, 1.0856, 0.04], reach: 0.009, rounds: 2 },
  'Ascending colon': { start: [-0.088, 0.925, 0.005], reach: 0.004, rounds: 0 },
  'Transverse colon': { start: [-0.087, 1.1, 0.03], reach: 0.004, rounds: 0 },
  'Descending colon': { start: [0.1, 1.134, 0.02], reach: 0.004, rounds: 0 },
  'Sigmoid colon': { start: [0, 0.92, -0.03], reach: 0.012, rounds: 1 },
}

/** Landmarks near which the pieces are cut, in the space of the body. */
const LANDMARKS = {
  /** The upper edge of the ileum where it enters the large bowel, at a furrow. */
  ileocaecalJunction: [-0.09, 0.971, 0.016],
  /** Where the middle of the bowel passes the plane from the promontory to the pubis. */
  pelvicInlet: [0.065, 0.934, 0.01],
  /** Where the bowel passes the sling of the levator ani and bends backwards. */
  anorectalJunction: [-0.001, 0.838, -0.049],
}

/**
 * The stretch of the bowel around a cut on which the flat cut counts, in metres (see behindCut):
 * wider than the bowel, but shorter than the way to the next loop.
 */
const AROUND = { small: 0.016, duodenum: 0.024, large: 0.034 }

/** The upper two fifths of the bowel after the duodenum are jejunum, the rest is ileum. */
const JEJUNUM = 2 / 5
/** Length of the last stretch of the ileum in metres. */
const TERMINAL_ILEUM = 0.1
/** How far each flexure of the colon reaches from its top, along both arms, in metres. */
const FLEXURE = { hepatic: 0.04, splenic: 0.06 }
/** Lengths of the duodenum up to its bends, in metres from the pylorus. */
const DUODENUM = { bulb: 0.025, superior: 0.042, descending: 0.112, horizontal: 0.148 }
/** Its opening for the bile duct and the pancreatic duct. */
const PAPILLA = [-0.0433, 1.0928, 0.0252]

/** Organs in front of his rectum that the source model lets it run into. */
const BEFORE_RECTUM = ['Seminal gland.l', 'Seminal gland.r', 'Urinary bladder']

/** Inner parts are sections of the same surface: this little more keeps them in front of it. */
const IN_FRONT = 0.00015

const lifted = (shape) => ({
  ...shape,
  positions: shape.positions.map((value, i) => value + shape.normals[i] * IN_FRONT),
})

/** The axis of a ring: the direction in which its body reaches the least. */
export function axisOf(ring) {
  const { spread } = massOf([ring])
  const values = []
  withValues(spread, (value) => values.push(value))
  const least = Math.min(...values)
  const along = withValues(spread, (value) => (value === least ? 1 : 0))
  const row = along[[0, 1, 2].reduce((a, b) => (along[b][b] > along[a][a] ? b : a))]
  const long = Math.hypot(...row)
  return row.map((value) => value / long)
}

/** The smallest turn that brings one direction onto the line of another. */
export function turnOnto(from, to) {
  const cosine = from.reduce((sum, value, k) => sum + value * to[k], 0)
  if (cosine < 0) {
    return turnOnto(
      from.map((value) => -value),
      to,
    )
  }
  const cross = (a, b) =>
    [0, 1, 2].map((k) => a[(k + 1) % 3] * b[(k + 2) % 3] - a[(k + 2) % 3] * b[(k + 1) % 3])
  const axis = cross(from, to)
  return (v) => {
    const [side, along] = [cross(axis, v), axis.reduce((sum, value, k) => sum + value * v[k], 0)]
    return v.map((value, k) => value * cosine + side[k] + (axis[k] * along) / (1 + cosine))
  }
}

/** A ring from the scan, moved to a place; turned and scaled when an axis and a size are given. */
function ringAt(ring, place, { axis = null, inner = 0 } = {}) {
  const { middle } = massOf([ring])
  const own = axisOf(ring)
  const turn = axis ? turnOnto(own, axis) : (v) => v
  const from = (x, y, z) => [x - middle[0], y - middle[1], z - middle[2]]
  let narrowest = Infinity
  for (let i = 0; i < ring.positions.length; i += 3) {
    const at = from(...ring.positions.subarray(i, i + 3))
    const along = at.reduce((sum, value, k) => sum + value * own[k], 0)
    narrowest = Math.min(narrowest, Math.hypot(...at.map((value, k) => value - along * own[k])))
  }
  const scale = inner ? inner / narrowest : 1
  return carried(ring, (...point) =>
    turn(from(...point)).map((value, k) => place[k] + value * scale),
  )
}

/** The parts of the bowel that are new or take the place of one of his long pieces. */
export async function buildBowel({ raw, log = () => {} }) {
  const exported = await readModel(join(raw, 'export/visceral.glb'))
  const scans = await Promise.all([LARGE, SMALL].map((file) => readModel(join(raw, file))))
  const find = (parts, name) => {
    const part = parts.find((each) => each.name === name)
    if (!part) throw new Error(`no mesh "${name}"`)
    return faceOutwards(joinCorners(moveShape(part.shape, part.matrix)))
  }
  const [duodenum, small, ascending, transverse, descending, last] = Object.entries(PIECES).map(
    ([name, { start, reach, rounds }]) => {
      let shape = find(exported.parts, name)
      for (let round = 0; round < rounds; round += 1) shape = roundOff(shape)
      if (name === 'Sigmoid colon') {
        const organs = BEFORE_RECTUM.map((organ) => find(exported.parts, organ))
        shape = pushedOff(shape, organs, [0, 0, -1])
      }
      const tube = tubeOf(shape, start, reach)
      log(`${name}: ${(tube.line.at(-1).length * 1000).toFixed(0)} mm long`)
      return tube
    },
  )
  const lengthOf = ({ line }) => line.at(-1).length

  const caecum = cutInFurrow(ascending, LANDMARKS.ileocaecalJunction)
  const inlet = cutInFurrow(descending, LANDMARKS.pelvicInlet)
  const canal = cutAfter(last, lengthAt(last, LANDMARKS.anorectalJunction))
  const near = (cut, reach) => ({ ...cut, reach })
  const middle = cutAfter(small, lengthOf(small) * JEJUNUM).place
  const ileum = near(cutWhereStraight(small, middle), AROUND.small)
  const lastStretch = cutAfter(small, lengthOf(small) - TERMINAL_ILEUM).place
  const terminal = near(cutWhereStraight(small, lastStretch, 0.03), AROUND.small)
  const bends = Object.fromEntries(
    Object.entries(DUODENUM).map(([name, length]) => [
      name,
      cutAfter(duodenum, length, AROUND.duodenum),
    ]),
  )

  const end = small.line.at(-1).place
  const mouth = directionAt(small.line, small.line.length - 1, 4)
  const valve = ringAt(
    find(scans[0].parts, 'VH_M_ileocecal_valve'),
    end.map((value, k) => value - mouth[k] * 0.004),
    { axis: mouth, inner: radiusAt(small, cutAfter(small, lengthOf(small) - 0.004)) },
  )
  const sphincter = ringAt(
    find(scans[1].parts, 'VH_M_sphincter_of_hepatopancreatic_ampulla'),
    PAPILLA,
  )

  const flexure = (before, after, reach) =>
    lifted({
      ...joinShapes([
        stretch(before, cutAfter(before, lengthOf(before) - reach, AROUND.large), null),
        stretch(after, null, cutAfter(after, reach, AROUND.large)),
      ]),
      triangleOwner: undefined,
    })
  const shapes = {
    'Jejunum.part': stretch(small, null, ileum),
    Ileum: stretch(small, ileum, null),
    'Terminal ileum': lifted(stretch(small, terminal, null)),
    Caecum: stretch(ascending, null, caecum),
    'Ascending colon.part': stretch(ascending, caecum, null),
    'Descending colon.part': stretch(descending, null, inlet),
    'Sigmoid colon.part': stretch(descending, inlet, null),
    Rectum: stretch(last, null, canal),
    'Anal canal': stretch(last, canal, null),
    'Ileocaecal valve': valve,
    'Hepatic flexure of colon': flexure(ascending, transverse, FLEXURE.hepatic),
    'Splenic flexure of colon': flexure(transverse, descending, FLEXURE.splenic),
    'Duodenal bulb': lifted(stretch(duodenum, null, bends.bulb)),
    'Superior part of duodenum': lifted(stretch(duodenum, null, bends.superior)),
    'Descending part of duodenum': lifted(stretch(duodenum, bends.superior, bends.descending)),
    'Horizontal part of duodenum': lifted(stretch(duodenum, bends.descending, bends.horizontal)),
    'Ascending part of duodenum': lifted(stretch(duodenum, bends.horizontal, null)),
    'Sphincter of hepatopancreatic ampulla': sphincter,
  }
  return Object.entries(shapes).map(([name, shape]) => ({ name, shape, matrix: IDENTITY }))
}
