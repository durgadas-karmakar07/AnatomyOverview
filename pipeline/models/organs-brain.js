// The cerebral hemispheres of the man. His source model has none, only the deep nuclei, the
// ventricles, the brainstem and the cerebellum. They come from the male brain of the Allen Human
// Reference Atlas, a real brain divided by hand into gyri and nuclei, and are fitted into his
// skull: first turned and scaled as a whole, then bent gently until the gyri lie under his
// skull, above his tentorium and beside his falx, and until what both brains have (thalamus,
// ventricles, hippocampus...) lies in the same place. His own parts stay as they are.
//
// The two halves of the atlas brain are exact mirror images, and so are those of his head: one
// half is fitted, and both sides share its shapes.
//
// Usage: node pipeline/models/organs-brain.js --raw <raw folder> --data <data repository>
// Writes <raw>/build/extras/nervous.glb; man.js adds it to his nervous system.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { smoothWarp } from './fit/warp.js'
import { IDENTITY, bounds, joinShapes, moveShape, readModel, writeModel } from './mesh.js'
import { carried, cleaned, intoOrgan, massOf, pointsOf, spaced, spreadMove } from './organs-fit.js'
import { BRAIN, nodeName } from './organs-parts.js'
import {
  cellAt,
  distances,
  gridOver,
  markSurface,
  placeOf,
  reachable,
  roomInside,
  slopeAt,
  valueAt,
} from './organs-space.js'
import { joinCorners } from './tissues.js'
import { PARTS } from './woman/parts.js'

const SCAN = 'hra-male/3d-allen-m-brain/3d-allen-m-brain.glb'
const PREFIX = /^(VH_M|Allen)_/

/** The atlas names the half on the body's left "R", see woman/parts.js. */
const LEFT = '_R'

/** Size of the cells in which his head is measured, in metres. */
const CELL = 0.001
/** Openings of the skull narrower than twice this count as closed. */
const SHUT = 0.005
/** Below the foramen magnum the spinal canal begins. */
const FORAMEN_MAGNUM = 1.553

const SKULL = /^(Frontal|Parietal|Occipital|Temporal|Sphenoid|Ethmoid) bone/
const SINUSES = /^(Superior sagittal sinus|Transverse sinus|Sigmoid sinus)/

/** What both brains have above the tentorium: it ties the inside of the brain to his. */
const DEEP = [
  'thalamus-left',
  'caudate-nucleus-left',
  'putamen-left',
  'globus-pallidus-left',
  'hippocampus-left',
  'amygdaloid-body-left',
  'lateral-ventricle-left',
  'superior-colliculus-left',
  'inferior-colliculus-left',
  'base-of-peduncle-left',
  'pons-left',
]

/** The groups whose parts are the surface of the hemisphere. */
const CORTEX = new Set([
  'frontal-lobe',
  'parietal-lobe',
  'temporal-lobe',
  'occipital-lobe',
  'insula',
  'limbic-lobe',
])

/** Meshes below the tentorium, and hollows: they do not close the outline of the hemisphere. */
const BELOW =
  /cerebell|pons$|pontine|medulla|hindbrain|olive|ventricle|aqueduct|colliculus|midbrain|peduncle/

const mm = (value) => (value * 1000).toFixed(2)
const sum = (list, value) => list.reduce((total, each) => total + value(each), 0)
const mirrorPlace = ([x, y, z]) => [-x, y, z]
const MIRRORED = [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
const mirrorShape = (shape) => moveShape(shape, MIRRORED)

/** The middle of a surface, weighted by its area: the same however it is cut into triangles. */
function surfaceMiddle({ positions: p, indices }) {
  let area = 0
  const middle = [0, 0, 0]
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [indices[i] * 3, indices[i + 1] * 3, indices[i + 2] * 3]
    const u = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]]
    const v = [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]]
    const size = Math.hypot(
      u[1] * v[2] - u[2] * v[1],
      u[2] * v[0] - u[0] * v[2],
      u[0] * v[1] - u[1] * v[0],
    )
    area += size
    for (let k = 0; k < 3; k += 1) middle[k] += (size * (p[a + k] + p[b + k] + p[c + k])) / 3
  }
  return middle.map((value) => value / area)
}

/** The plane between two halves that mirror each other, from the middles of pairs of parts. */
export function mirrorPlane(pairs) {
  const total = [0, 1, 2].map((k) => sum(pairs, ([a, b]) => b[k] - a[k]))
  const length = Math.hypot(...total)
  const normal = total.map((value) => value / length)
  const between = ([a, b]) => sum([0, 1, 2], (k) => (normal[k] * (a[k] + b[k])) / 2)
  return { normal, offset: sum(pairs, between) / pairs.length }
}

/** The matrix of the smallest turn that makes a plane the plane x = 0. */
export function uprightMove({ normal: [a, b, c], offset }) {
  const k = 1 / (1 + a)
  return [
    ...[a, -b, -c, 0],
    ...[b, 1 - b * b * k, -b * c * k, 0],
    ...[c, -b * c * k, 1 - c * c * k, 0],
    ...[-offset, 0, 0, 1],
  ]
}

/** The half of the atlas brain on the body's left, upright beside the plane x = 0. */
export async function readHalf(raw) {
  const { parts } = await readModel(join(raw, SCAN))
  const shapes = new Map(
    parts.map(({ name, shape, matrix }) => [name.replace(PREFIX, ''), moveShape(shape, matrix)]),
  )
  const middles = []
  for (const [name, shape] of shapes) {
    if (!name.endsWith(LEFT)) continue
    const other = shapes.get(`${name.slice(0, -LEFT.length)}_L`)
    if (other) middles.push([surfaceMiddle(other), surfaceMiddle(shape)])
  }
  const move = uprightMove(mirrorPlane(middles))
  const half = new Map()
  for (const [name, shape] of shapes) {
    if (name.endsWith(LEFT)) {
      half.set(name.slice(0, -LEFT.length), joinCorners(moveShape(shape, move)))
    }
  }
  return half
}

/** The one mesh that goes by another name in the file of the male brain. */
const RENAMED = { precentral_gyrus: 'primary_motor_cortex' }

/** The shapes of the left half that make up a structure of the mapping table. */
function shapesOf(half, { id, nodes }) {
  return nodes
    .filter((node) => node.endsWith(LEFT))
    .map((node) => {
      const name = node.slice(0, -LEFT.length)
      const shape = half.get(RENAMED[name] ?? name)
      if (!shape) throw new Error(`${id}: no mesh "${name}" in the atlas brain`)
      return shape
    })
}

/** Parts of an exported system whose name matches, in the space of the body. */
export async function readHis(raw, system, wanted) {
  const { parts } = await readModel(join(raw, 'export', `${system}.glb`))
  return new Map(
    parts
      .filter(({ name }) => wanted.test(name))
      .map(({ name, shape, matrix }) => [name, moveShape(shape, matrix)]),
  )
}

/**
 * The scale from left to right, and the turn, scale and shift in the plane between the halves,
 * that bring pairs of places closest to each other.
 */
export function evenMove(pairs) {
  const mean = (side, axis) => sum(pairs, (pair) => pair[side][axis]) / pairs.length
  const [fy, fz, ty, tz] = [mean('from', 1), mean('from', 2), mean('to', 1), mean('to', 2)]
  let [along, across, spread, sideways, width] = [0, 0, 0, 0, 0]
  for (const { from, to } of pairs) {
    const [y, z, v, w] = [from[1] - fy, from[2] - fz, to[1] - ty, to[2] - tz]
    along += y * v + z * w
    across += y * w - z * v
    spread += y * y + z * z
    sideways += from[0] * to[0]
    width += from[0] ** 2
  }
  const [c, s] = [along / spread, across / spread]
  const x = sideways / width
  const move = ([px, py, pz]) => [
    px * x,
    ty + c * (py - fy) - s * (pz - fz),
    tz + s * (py - fy) + c * (pz - fz),
  ]
  return { move, scales: [x, Math.hypot(c, s)], degrees: (Math.atan2(s, c) * 180) / Math.PI }
}

/**
 * The room for his cerebral hemispheres: inside the bones of the skull, above the tentorium and
 * below the great veins.
 */
export async function cerebralRoom(raw) {
  const bones = await readHis(raw, 'skeletal', SKULL)
  const sinuses = await readHis(raw, 'cardiovascular', SINUSES)
  const tentorium = await readHis(raw, 'nervous', /^Tentorium/)
  const box = bounds(joinShapes([...bones.values()]).positions)
  const grid = gridOver(
    { min: box.min.map((v) => v - 0.006), max: box.max.map((v) => v + 0.006) },
    CELL,
  )
  let walls
  for (const shape of [...bones.values(), ...sinuses.values(), ...tentorium.values()]) {
    walls = markSurface(grid, shape, walls)
  }
  closeNotch(grid, walls, tentorium.get('Tentorium cerebelli.l').positions)
  for (let cell = 0; cell < walls.length; cell += 1) {
    if (placeOf(grid, cell)[1] < FORAMEN_MAGNUM) walls[cell] = 1
  }
  return { grid, room: roomInside(grid, walls, [0.03, 1.66, 0], SHUT) }
}

/** A lid over the opening of the tentorium, from its free edge on one side to the other. */
function closeNotch(grid, walls, tentorium) {
  const edge = new Map()
  for (let i = 0; i < tentorium.length; i += 3) {
    const slice = Math.round((tentorium[i + 2] - grid.min[2]) / grid.cell)
    const known = edge.get(slice)
    if (!known || tentorium[i] < known[0]) edge.set(slice, [tentorium[i], tentorium[i + 1]])
  }
  for (const [slice, [x, y]] of edge) {
    const z = grid.min[2] + slice * grid.cell
    for (let at = -Math.abs(x); at <= Math.abs(x); at += grid.cell / 2) {
      const cell = cellAt(grid, at, y, z)
      if (cell >= 0) walls[cell] = 1
    }
  }
}

/** How wide a furrow of the brain may be before the outline follows it, in metres. */
const FURROW = 0.009
/** Points this close to the outline count as the crown of a fold. */
const ON_TOP = 0.0008

/**
 * The points of a folded surface that lie on its outline, drawn tight over the furrows.
 * @param {object[]} shapes the surface of the half beside the plane x = 0
 * @param {object[]} filling what lies behind it, or the outline would run in through its gaps
 * @returns {{ place: number[], normal: number[] }[]} the crowns of the folds
 */
export function crowns(shapes, filling = []) {
  const all = [...shapes, ...filling].flatMap((shape) => [shape, mirrorShape(shape)])
  const box = bounds(joinShapes(all).positions)
  const room = FURROW + 4 * CELL
  const grid = gridOver(
    { min: box.min.map((v) => v - room), max: box.max.map((v) => v + room) },
    CELL,
  )
  let marks
  for (const shape of all) marks = markSurface(grid, shape, marks)
  const near = distances(grid, marks)
  const around = reachable(grid, grid.min, (cell) => near[cell] <= FURROW)
  const beyond = distances(grid, around)
  return pointsOf(shapes).filter(({ place }) => valueAt(grid, beyond, ...place) - FURROW < ON_TOP)
}

/** Crown to the edge of the room: the dura and the fluid around the brain, in metres. */
const GAP = 0.0012
/** Crowns this close to the middle face the falx, not the skull. */
const MEDIAL = 0.004
/** Distance between the crowns, and between the points of an organ, that guide the bend. */
const APART = { crowns: 0.0085, organs: 0.009 }
/** How much the middles of the organs count next to the crowns when the whole brain is moved. */
const WEIGHT = 3
const ROUNDS = { even: 40, bend: 6 }
/** See smoothWarp: how far the bend may miss its guides to stay gentle. */
const SLACK = 0.004

/** Pairs on both sides of the middle, so that the bend is the same left and right. */
const onBothSides = (pairs) =>
  pairs.flatMap(({ from, to }) => [
    { from, to },
    { from: mirrorPlace(from), to: mirrorPlace(to) },
  ])

/** Places on a scanned organ and where they belong on his: same middle, same spread. */
export function organPairs(pieces, organ, apart) {
  const way = spreadMove(massOf(pieces), massOf([organ]))
  return spaced(pointsOf(pieces), apart).map(({ place }) => ({ from: place, to: way(...place) }))
}

/**
 * The way from the atlas brain into his skull: one move for the whole brain, then a gentle bend
 * that brings the crowns of the gyri under the skull and the deep parts to his.
 * @param {{ place: number[] }[]} surface the crowns of the folds
 * @param {{ pieces: object[], organ: object }[]} deep the organs both brains have
 * @param {{ grid: object, room: Float32Array }} head
 */
export function intoSkull(surface, deep, { grid, room }, log = () => {}) {
  const guides = spaced(
    surface.filter(({ place }) => place[0] > MEDIAL),
    APART.crowns,
  ).map(({ place }) => place)
  const offOf = (at) => valueAt(grid, room, ...at) - GAP
  const settled = (at) => {
    const slope = slopeAt(grid, room, ...at)
    const off = offOf(at)
    return at.map((value, k) => value - slope[k] * off)
  }
  const report = (name, way) => {
    const off = guides.map((from) => Math.abs(offOf(way(from)))).sort((a, b) => a - b)
    const [half, most] = [off[off.length >> 1], off.at(-1)]
    log(`${name}: ${off.length} crowns off by ${mm(half)} mm, ${mm(most)} at most`)
  }

  const middles = deep.map(({ pieces, organ }) => ({
    from: massOf(pieces).middle,
    to: massOf([organ]).middle,
  }))
  const weighted = Array.from({ length: WEIGHT }, () => middles).flat()
  let even = evenMove(middles)
  for (let round = 0; round < ROUNDS.even; round += 1) {
    const crownPairs = guides.map((from) => ({ from, to: settled(even.move(from)) }))
    even = evenMove([...crownPairs, ...weighted])
  }
  const [across, along] = even.scales
  log(`scale ${across.toFixed(3)} across, ${along.toFixed(3)}; turn ${even.degrees.toFixed(1)}`)
  report('moved', even.move)

  const starts = guides.map(even.move)
  const fixed = deep.flatMap(({ pieces, organ }) =>
    organPairs(pieces, organ, APART.organs).map(({ from, to }) => ({ from: even.move(from), to })),
  )
  let bend = (x, y, z) => [x, y, z]
  for (let round = 0; round < ROUNDS.bend; round += 1) {
    const pairs = starts.map((from) => ({ from, to: settled(bend(...from)) }))
    bend = smoothWarp(onBothSides([...pairs, ...fixed]), SLACK)
  }
  const way = (place) => bend(...even.move(place))
  report('bent', way)
  return (x, y, z) => way([x, y, z])
}

/** Half the thickness of the falx and the fluid beside it, and how soon the push fades. */
const FALX = { half: 0.0007, fade: 0.002 }
/** No part of the brain comes closer to the edge of the room than this. */
const CLEAR = 0.0002

/** Moves a place off the falx and, if it sticks out of the room, back into it. */
export function clearOf({ grid, room }) {
  return (x, y, z) => {
    const side = Math.max(0, x)
    const at = [side + FALX.half * Math.exp(-side / FALX.fade), y, z]
    const depth = valueAt(grid, room, ...at)
    if (depth >= CLEAR) return at
    const slope = slopeAt(grid, room, ...at)
    return at.map((value, k) => value + slope[k] * (CLEAR - depth))
  }
}

/** Points this close to the plane between the halves belong to both of them. */
const SEAM = 0.0007

/** One body from the half of a structure that crosses the middle, without a wall inside. */
export function wholeOf(shape) {
  const positions = shape.positions.map((value, i) => (i % 3 === 0 && value < SEAM ? 0 : value))
  const indices = []
  for (let i = 0; i < shape.indices.length; i += 3) {
    const corners = shape.indices.subarray(i, i + 3)
    if (corners.some((v) => positions[v * 3] > 0)) indices.push(...corners)
  }
  const half = { ...shape, positions, indices: Uint32Array.from(indices) }
  return joinCorners({ ...joinShapes([half, mirrorShape(half)]), triangleOwner: undefined })
}

/** Everything new for his nervous system, as parts for a model file. */
export async function buildBrain({ raw, data, log = () => {} }) {
  const half = await readHalf(raw)
  const { structures } = JSON.parse(readFileSync(join(data, 'structures.json'), 'utf8'))
  const nodeOf = new Map(structures.map(({ id, mesh }) => [id, mesh?.node]))
  const exported = await readHis(raw, 'nervous', /./)
  const entries = new Map(PARTS.filter(({ file }) => file === 'brain').map((e) => [e.id, e]))
  /** His own part and the scanned pieces of the same structure. */
  const sameOf = (id) => ({
    pieces: shapesOf(half, entries.get(id)),
    organ: exported.get(nodeOf.get(id)),
  })

  const left = BRAIN.filter(({ side }) => side !== 'right')
  const surface = left
    .filter(({ parent }) => CORTEX.has(parent))
    .flatMap((entry) => shapesOf(half, entry))
  const cortex = new Set(surface)
  const filling = [...half]
    .filter(([name, shape]) => !BELOW.test(name) && !cortex.has(shape))
    .map(([, shape]) => shape)
  const top = crowns(surface, filling)
  log(`${surface.length} pieces of cortex, ${top.length} points on their crowns`)
  const head = await cerebralRoom(raw)
  const way = intoSkull(top, DEEP.map(sameOf), head, log)
  const clear = clearOf(head)

  /** Ways into the organs of his that get inner parts, worked out once for each. */
  const ways = new Map()
  const inside = (entry) => {
    const id = entry.within ?? entry.parent
    if (!ways.has(id)) {
      // An organ that the atlas has no mesh for takes the part itself as its form.
      const same = entries.get(id) ?? entry
      const pieces = shapesOf(half, same)
      const all = same.side ? pieces : [...pieces, ...pieces.map(mirrorShape)]
      const last = intoOrgan(
        all.map((piece) => carried(piece, way)),
        exported.get(nodeOf.get(id)),
      )
      ways.set(id, (...place) => {
        const [x, y, z] = last(...way(...place))
        return [Math.max(0, x), y, z]
      })
    }
    return ways.get(id)
  }

  return left.flatMap((entry) => {
    const { side, parent, inner } = entry
    const move = inner ? inside(entry) : way
    let shapes = shapesOf(half, entry).map((shape) => carried(shape, move))
    if (CORTEX.has(parent) || parent === 'cerebrum') shapes = shapes.map((s) => carried(s, clear))
    const shape = cleaned(shapes)
    const node = nodeName(entry)
    if (!side) return [{ name: node, shape: wholeOf(shape), matrix: IDENTITY }]
    return [
      { name: node, shape, matrix: IDENTITY },
      { name: nodeName({ ...entry, side: 'right' }), shape, matrix: MIRRORED },
    ]
  })
}

function option(name) {
  const at = process.argv.indexOf(`--${name}`)
  return at < 0 ? null : process.argv[at + 1]
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [raw, data] = ['raw', 'data'].map(option)
  if (!raw || !data) {
    console.error('Usage: node pipeline/models/organs-brain.js --raw <folder> --data <folder>')
    process.exit(2)
  }
  const parts = await buildBrain({ raw, data, log: console.log })
  const file = join(raw, 'build/extras/nervous.glb')
  const { bytes, triangles } = await writeModel(file, parts, { positionBits: 16, normalBits: 12 })
  console.log(
    `${file}: ${parts.length} parts, ${(bytes / 1e6).toFixed(2)} MB, ${triangles} triangles`,
  )
}
