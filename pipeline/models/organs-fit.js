// Fits pieces of a scanned organ into the same organ of the man: moved, turned a little and
// scaled so that both bodies have the same middle and the same spread in every direction, then
// bent until the outlines meet.

import { DoubleSide, Ray, Vector3 } from 'three'
import { signedDistance } from './fit/check.js'
import { pointOf, surfaceTree } from './fit/joints.js'
import { smoothWarp } from './fit/warp.js'
import { joinShapes, simplifyShape, smoothNormals, weldShape } from './mesh.js'
import { faceOutwards, joinCorners } from './tissues.js'
import { dropCrumbs, smoothOut } from './woman/scan.js'

const AXES = [0, 1, 2]

/**
 * Volume, middle and spread of closed shapes. The spread is the matrix of the mean products of
 * the distances from the middle.
 */
export function massOf(shapes) {
  let volume = 0
  const first = [0, 0, 0]
  const second = AXES.map(() => [0, 0, 0])
  // Counted from a place on the body, a small hole in its surface hardly matters.
  const start = pointOf(shapes[0].positions, 0)
  for (const { positions: p, indices } of shapes) {
    for (let i = 0; i < indices.length; i += 3) {
      const [a, b, c] = AXES.map((k) => pointOf(p, indices[i + k]).map((v, r) => v - start[r]))
      // The body as a sum of tetrahedra that all meet at the start.
      const part =
        (a[0] * (b[1] * c[2] - b[2] * c[1]) +
          a[1] * (b[2] * c[0] - b[0] * c[2]) +
          a[2] * (b[0] * c[1] - b[1] * c[0])) /
        6
      volume += part
      const all = AXES.map((k) => a[k] + b[k] + c[k])
      for (const r of AXES) {
        first[r] += (part / 4) * all[r]
        for (const k of AXES) {
          second[r][k] += (part / 20) * (a[r] * a[k] + b[r] * b[k] + c[r] * c[k] + all[r] * all[k])
        }
      }
    }
  }
  const middle = first.map((value) => value / volume)
  const spread = second.map((row, r) =>
    row.map((value, k) => value / volume - middle[r] * middle[k]),
  )
  return { volume, middle: middle.map((value, k) => value + start[k]), spread }
}

const product = (a, b) =>
  AXES.map((r) => AXES.map((c) => AXES.reduce((sum, k) => sum + a[r][k] * b[k][c], 0)))

/** A symmetric matrix with a function applied to its main values (rotations after Jacobi). */
export function withValues(matrix, change) {
  const m = matrix.map((row) => [...row])
  const turn = AXES.map((r) => AXES.map((c) => (r === c ? 1 : 0)))
  for (let round = 0; round < 24; round += 1) {
    for (const [p, q] of [
      [0, 1],
      [0, 2],
      [1, 2],
    ]) {
      if (Math.abs(m[p][q]) < 1e-30) continue
      const angle = 0.5 * Math.atan2(2 * m[p][q], m[q][q] - m[p][p])
      const [c, s] = [Math.cos(angle), Math.sin(angle)]
      for (const k of AXES) {
        const [a, b] = [m[k][p], m[k][q]]
        m[k][p] = c * a - s * b
        m[k][q] = s * a + c * b
      }
      for (const k of AXES) {
        const [a, b] = [m[p][k], m[q][k]]
        m[p][k] = c * a - s * b
        m[q][k] = s * a + c * b
      }
      for (const k of AXES) {
        const [a, b] = [turn[k][p], turn[k][q]]
        turn[k][p] = c * a - s * b
        turn[k][q] = s * a + c * b
      }
    }
  }
  const values = AXES.map((k) => change(Math.max(m[k][k], 0)))
  return AXES.map((r) =>
    AXES.map((c) => AXES.reduce((sum, k) => sum + turn[r][k] * values[k] * turn[c][k], 0)),
  )
}

/**
 * The move that gives one body the middle and the spread of another. Of all moves that do so it
 * is the one that turns nothing over and shifts the body least.
 * @returns {(x: number, y: number, z: number) => number[]}
 */
export function spreadMove(from, to) {
  const root = withValues(from.spread, Math.sqrt)
  const back = withValues(from.spread, (value) => 1 / Math.sqrt(value))
  const between = withValues(product(product(root, to.spread), root), Math.sqrt)
  const m = product(product(back, between), back)
  return (x, y, z) => {
    const d = [x - from.middle[0], y - from.middle[1], z - from.middle[2]]
    return AXES.map((r) => to.middle[r] + m[r][0] * d[0] + m[r][1] * d[1] + m[r][2] * d[2])
  }
}

/** Vertices of shapes with their normals. */
export function pointsOf(shapes) {
  return shapes.flatMap(({ positions, normals }) =>
    Array.from({ length: positions.length / 3 }, (_, v) => ({
      place: pointOf(positions, v),
      normal: pointOf(normals, v),
    })),
  )
}

/** Some of the points, no two closer than `apart` metres. */
export function spaced(points, apart) {
  const kept = []
  const cells = new Map()
  for (const point of points) {
    const { place } = point
    const [i, j, k] = place.map((value) => Math.floor(value / apart))
    let free = true
    for (let n = 0; n < 27 && free; n += 1) {
      const key = `${i + (n % 3) - 1},${j + (Math.floor(n / 3) % 3) - 1},${k + Math.floor(n / 9) - 1}`
      free = !(cells.get(key) ?? []).some(
        (other) =>
          Math.hypot(place[0] - other[0], place[1] - other[1], place[2] - other[2]) < apart,
      )
    }
    if (!free) continue
    const key = `${i},${j},${k}`
    if (!cells.has(key)) cells.set(key, [])
    cells.get(key).push(place)
    kept.push(point)
  }
  return kept
}

/** A shape with its vertices in new places. */
export function carried(shape, move) {
  const { positions } = shape
  const moved = new Float32Array(positions.length)
  for (let i = 0; i < moved.length; i += 3) {
    moved.set(move(positions[i], positions[i + 1], positions[i + 2]), i)
  }
  return { ...shape, positions: moved, normals: smoothNormals(moved, shape.indices) }
}

/** Shares of the two steps of a round: the second one gives back what the first one shrinks. */
const EVEN = { inwards: 0.5, outwards: -0.53 }

/**
 * A surface without the small steps and pits that the slices of a scan leave in it: every vertex
 * moves towards the middle of its neighbours and, in a second step, a little back (after Taubin),
 * so that the body keeps its size. Open edges stay where they are.
 * @param {object} shape one vertex per point
 * @param {number} rounds
 */
export function evened(shape, rounds) {
  const { positions, indices } = shape
  const { edges, number, border } = edgesOf(shape)
  const moved = Float64Array.from(positions)
  for (let step = 0; step < rounds * 2; step += 1) {
    const share = step % 2 ? EVEN.outwards : EVEN.inwards
    const sums = neighbourSums(moved, edges)
    for (let i = 0; i < moved.length; i += 1) {
      const v = Math.floor(i / 3)
      if (!border[v] && number[v]) moved[i] += share * (sums[i] / number[v] - moved[i])
    }
  }
  const places = Float32Array.from(moved)
  return { ...shape, positions: places, normals: smoothNormals(places, indices) }
}

/**
 * The edges of a surface: pairs of vertices in one flat list, how many edges each vertex has,
 * and which vertices lie on an open border.
 */
function edgesOf({ positions, indices }) {
  const count = positions.length / 3
  const uses = new Map()
  for (let i = 0; i < indices.length; i += 1) {
    const [a, b] = [indices[i], indices[i % 3 === 2 ? i - 2 : i + 1]]
    const key = a < b ? a * count + b : b * count + a
    uses.set(key, (uses.get(key) ?? 0) + 1)
  }
  const [border, number] = [new Uint8Array(count), new Uint32Array(count)]
  const edges = []
  for (const [key, used] of uses) {
    for (const vertex of [Math.floor(key / count), key % count]) {
      if (used === 1) border[vertex] = 1
      number[vertex] += 1
      edges.push(vertex)
    }
  }
  return { edges, number, border }
}

/** For every vertex the sum of the values (three each) of the vertices next to it. */
function neighbourSums(values, edges) {
  const sums = new Float64Array(values.length)
  for (let e = 0; e < edges.length; e += 2) {
    const [a, b] = [edges[e] * 3, edges[e + 1] * 3]
    for (let k = 0; k < 3; k += 1) {
      sums[a + k] += values[b + k]
      sums[b + k] += values[a + k]
    }
  }
  return sums
}

/** How far a push spreads over the surface, in steps from vertex to vertex, and its limit. */
const PUSH = { steps: 60, most: 0.009 }

/**
 * A surface that no longer runs into the organs on one side of it: where it does, it is pushed
 * out of them in one direction, and the push fades out evenly around the place.
 * @param {object} shape one vertex per point
 * @param {object[]} organs closed surfaces
 * @param {number[]} direction away from the organs, of length 1
 * @param {number} [gap] metres left between them
 */
export function pushedOff(shape, organs, direction, gap = 0.0003) {
  const { positions } = shape
  const push = new Float64Array(positions.length)
  const ray = new Ray(new Vector3(), new Vector3(...direction))
  for (const organ of organs) {
    const [depth, tree] = [signedDistance(organ), surfaceTree(organ)]
    for (let v = 0; v < push.length / 3; v += 1) {
      const at = pointOf(positions, v)
      if (depth(at, PUSH.most) >= 0) continue
      ray.origin.set(...at)
      const way = (tree.raycastFirst(ray, DoubleSide)?.distance ?? 0) + gap
      push[v * 3] = Math.max(push[v * 3], Math.min(way, PUSH.most))
    }
  }
  const { edges, number } = edgesOf(shape)
  let field = push
  for (let step = 0; step < PUSH.steps; step += 1) {
    field = neighbourSums(field, edges).map((sum, i) =>
      Math.max(push[i], sum / (number[Math.floor(i / 3)] || 1)),
    )
  }
  const moved = positions.map((value, i) => value + field[Math.floor(i / 3) * 3] * direction[i % 3])
  return { ...shape, positions: moved, normals: smoothNormals(moved, shape.indices) }
}

/** How often the steps between the slices of the scan are evened out. */
const EVEN_ROUNDS = 12
/** What a surface may lose when it is made lighter, in metres. */
const ERROR = 0.00005

/** Scanned shapes of one structure as one clean surface, round where the scan is coarse. */
export function cleaned(shapes) {
  const whole = weldShape({ ...joinShapes(shapes), triangleOwner: undefined })
  const smooth = smoothOut(faceOutwards(dropCrumbs(joinCorners(whole))))
  return simplifyShape(evened(smooth, EVEN_ROUNDS), { ratio: 0, error: ERROR, metres: true })
}

/** The nearest place on a surface, with the direction the surface faces there. */
export function nearestOn(shape) {
  const tree = surfaceTree(shape)
  const { positions: p, indices } = shape
  const probe = new Vector3()
  const hit = { point: new Vector3() }
  return (place) => {
    tree.closestPointToPoint(probe.set(...place), hit)
    const [a, b, c] = AXES.map((k) => pointOf(p, indices[hit.faceIndex * 3 + k]))
    const [u, v] = [b, c].map((corner) => AXES.map((k) => corner[k] - a[k]))
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    const length = Math.hypot(...n) || 1
    return {
      place: [hit.point.x, hit.point.y, hit.point.z],
      normal: n.map((value) => value / length),
      distance: hit.distance,
    }
  }
}

/** The pieces stay this far inside the organ, in metres. */
const SKIN = 0.0002

/**
 * The way that takes the pieces of a scanned organ into the man's organ.
 * @param {object[]} pieces shapes that make up the outline of the scanned organ
 * @param {object} organ his organ, a closed surface
 * @param {object} [options]
 * @param {object[]} [options.body] the whole scanned organ when the pieces are only its outside
 * @param {number} [options.apart] metres between the places that guide the bend
 * @param {number} [options.rounds] how often the outlines are compared
 * @param {number} [options.slack] see smoothWarp
 * @returns {(x: number, y: number, z: number) => number[]}
 */
export function intoOrgan(
  pieces,
  organ,
  { body = pieces, apart = 0.004, rounds = 3, slack = 0.002 } = {},
) {
  const even = spreadMove(massOf(body), massOf([organ]))
  let bend = (x, y, z) => [x, y, z]
  const start = pieces.map((piece) => carried(piece, even))
  const outside = nearestOn(organ)
  const guides = spaced(outermost(start), apart).map(({ place }) => place)
  const marks = spaced(pointsOf([organ]), apart)
  for (let round = 0; round < rounds; round += 1) {
    const now = joinShapes(start.map((piece) => bare(carried(piece, bend))))
    const inwards = nearestOn(now)
    const pairs = guides.map((from) => {
      const { place, normal } = outside(bend(...from))
      return { from, to: place.map((value, k) => value - normal[k] * SKIN) }
    })
    // The other way round as well, or the pieces would not reach into the corners of the organ.
    const before = joinShapes(start.map(bare))
    for (const { place, normal } of marks) {
      const { from, facing } = sameSpot(inwards(place), now, before)
      const agree = facing[0] * normal[0] + facing[1] * normal[1] + facing[2] * normal[2]
      if (agree > 0.3) pairs.push({ from, to: place.map((v, k) => v - normal[k] * SKIN) })
    }
    bend = smoothWarp(apartFrom(pairs), slack)
  }
  return (x, y, z) => bend(...even(x, y, z))
}

const bare = (shape) => ({ ...shape, detail: null, pattern: null })

/** Where the vertex nearest to a spot on a bent surface was before the bend. */
function sameSpot({ place, normal }, now, before) {
  // The search gives a place on a triangle; its nearest vertex is close enough for a guide.
  const { positions: p } = now
  let best = Infinity
  let vertex = 0
  for (let v = 0; v < p.length / 3; v += 1) {
    const d =
      (p[v * 3] - place[0]) ** 2 + (p[v * 3 + 1] - place[1]) ** 2 + (p[v * 3 + 2] - place[2]) ** 2
    if (d < best) {
      best = d
      vertex = v
    }
  }
  return { from: pointOf(before.positions, vertex), facing: normal }
}

/** Pairs whose start is not (nearly) that of an earlier one: a warp needs places that differ. */
const apartFrom = (pairs) =>
  spaced(
    pairs.map((pair) => ({ place: pair.from, pair })),
    0.0008,
  ).map(({ pair }) => pair)

/** The points of touching pieces that no other piece covers. */
function outermost(pieces) {
  const trees = pieces.map((piece) => nearestOn(piece))
  return pieces.flatMap((piece, own) =>
    pointsOf([piece]).filter(({ place }) =>
      trees.every((nearest, other) => other === own || nearest(place).distance > 0.0006),
    ),
  )
}
