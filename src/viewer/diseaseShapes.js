// Light shapes for what moves in a disease page: germs in the form their article gives, cells
// of a tumour, clots. They are symbols and far larger than life. All are about one unit long
// and lie along +Z, the direction they move in.
import {
  CapsuleGeometry,
  CatmullRomCurve3,
  IcosahedronGeometry,
  SphereGeometry,
  TubeGeometry,
  Vector3,
} from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

const rod = (radius, length) => new CapsuleGeometry(radius, length, 3, 8).rotateX(Math.PI / 2)

function bent(places, radius, steps = 14) {
  const curve = new CatmullRomCurve3(places.map((place) => new Vector3(...place)))
  // Tubes are open at both ends; a ball closes each.
  return mergeGeometries([
    new TubeGeometry(curve, steps, radius, 7),
    ...[places[0], places.at(-1)].map((place) =>
      new SphereGeometry(radius, 7, 5).translate(...place),
    ),
  ])
}

function spiral() {
  const places = Array.from({ length: 25 }, (_, i) => {
    const share = i / 24
    const angle = share * Math.PI * 2 * 2.5
    return [Math.cos(angle) * 0.14, Math.sin(angle) * 0.14, share - 0.5]
  })
  return bent(places, 0.06, 40)
}

/** A ball with short knobs all over, the usual symbol for a virus. */
function knobbed(radius = 0.3) {
  const knobs = []
  const count = 18
  for (let i = 0; i < count; i += 1) {
    // Places spread evenly over a ball (golden angle).
    const y = 1 - (2 * (i + 0.5)) / count
    const ring = Math.sqrt(1 - y * y)
    const angle = i * Math.PI * (3 - Math.sqrt(5))
    knobs.push(
      new IcosahedronGeometry(radius * 0.2, 0).translate(
        Math.cos(angle) * ring * radius * 1.22,
        y * radius * 1.22,
        Math.sin(angle) * ring * radius * 1.22,
      ),
    )
  }
  return mergeGeometries([new IcosahedronGeometry(radius, 2), ...knobs])
}

/** An uneven lump: a ball with soft hills. `rough` is the height of the hills. */
export function lumpShape(rough = 0.2, detail = 2, seed = 1) {
  const ball = new IcosahedronGeometry(1, detail)
  ball.deleteAttribute('uv')
  ball.deleteAttribute('normal')
  const shape = mergeVertices(ball)
  const { position } = shape.attributes
  const place = new Vector3()
  for (let i = 0; i < position.count; i += 1) {
    place.fromBufferAttribute(position, i)
    const { x, y, z } = place
    const hills =
      Math.sin(x * 3.1 + seed) * Math.cos(y * 2.7 + seed * 2) * 0.6 +
      Math.sin(z * 4.3 + y * 2.9 + seed * 3) * 0.5 +
      Math.sin(x * 7.1 - z * 5.3 + seed) * Math.sin(y * 6.7 + seed) * 0.35
    position.setXYZ(i, ...place.multiplyScalar(1 + hills * rough).toArray())
  }
  shape.computeVertexNormals()
  return shape
}

const SHAPES = {
  rod: () => rod(0.17, 0.62),
  ball: () => new IcosahedronGeometry(0.3, 2),
  comma: () =>
    bent(
      [
        [0.16, 0, -0.42],
        [0.0, 0, -0.2],
        [-0.05, 0, 0.05],
        [0.02, 0, 0.28],
        [0.18, 0, 0.44],
      ],
      0.13,
    ),
  spiral,
  branched: () =>
    mergeGeometries([
      rod(0.13, 0.5).translate(0, 0, -0.18),
      rod(0.12, 0.34).rotateY(0.6).translate(0.13, 0, 0.26),
      rod(0.12, 0.34).rotateY(-0.6).translate(-0.13, 0, 0.26),
    ]),
  cylinder: () => rod(0.2, 0.55),
  bullet: () => rod(0.2, 0.5),
  thread: () =>
    bent(
      [
        [0.05, 0, -0.75],
        [-0.1, 0.03, -0.4],
        [0.1, 0, -0.05],
        [-0.06, -0.04, 0.3],
        [0.12, 0, 0.6],
        [0.0, 0.08, 0.75],
      ],
      0.065,
      26,
    ),
  brick: () => new RoundedBoxGeometry(0.5, 0.36, 0.72, 2, 0.1),
  virus: () => knobbed(),
  // Drawn for germs whose article gives no form: a plain grain.
  bacterium: () => new IcosahedronGeometry(0.3, 2),
  parasite: () => new IcosahedronGeometry(0.3, 2).scale(0.75, 0.75, 1.35),
  fungus: () => new IcosahedronGeometry(0.3, 2),
  cell: () => lumpShape(0.13, 2, 4).scale(0.36, 0.36, 0.36),
  grain: () => lumpShape(0.18, 1, 2).scale(0.3, 0.26, 0.38),
}

const made = new Map()

/** The shape of something that moves: by its form, or a plain symbol of its kind. */
export function shapeOf({ kind, form }) {
  const key = SHAPES[form] ? form : SHAPES[kind] ? kind : 'bacterium'
  if (!made.has(key)) {
    const shape = SHAPES[key]()
    shape.deleteAttribute('uv')
    made.set(key, shape)
  }
  return made.get(key)
}
