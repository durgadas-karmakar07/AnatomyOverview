// Which named region of the body every point of the skin belongs to, and cutting the skin
// along the borders between regions.

import { Triangle, Vector3 } from 'three'
import { surfaceTree } from '../fit/joints.js'
import { joinShapes, moveShape, smoothNormals } from '../mesh.js'

/** Surface of a shape in square metres. */
function areaOf({ positions, indices }) {
  let area = 0
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [indices[i] * 3, indices[i + 1] * 3, indices[i + 2] * 3]
    const u = [0, 1, 2].map((axis) => positions[b + axis] - positions[a + axis])
    const v = [0, 1, 2].map((axis) => positions[c + axis] - positions[a + axis])
    area +=
      Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) /
      2
  }
  return area
}

/**
 * Turns the triangles of a patch so that all of them face outwards. Some patches of the source
 * are inside out, and in some the triangles face both ways.
 * @param {{ positions: Float32Array, indices: Uint32Array }} patch
 * @param {(place: number[]) => number[]} outwards the way out at a place on the body
 */
function faceOutwards(patch, outwards) {
  const { positions } = patch
  const indices = patch.indices.slice()
  const faces = indices.length / 3
  const beside = new Map()
  for (let f = 0; f < faces; f += 1) {
    for (let c = 0; c < 3; c += 1) {
      const [a, b] = [indices[f * 3 + c], indices[f * 3 + ((c + 1) % 3)]]
      const key = a < b ? `${a} ${b}` : `${b} ${a}`
      if (!beside.has(key)) beside.set(key, [])
      beside.get(key).push({ face: f, forwards: a < b })
    }
  }
  const next = Array.from({ length: faces }, () => [])
  for (const [one, two, ...more] of beside.values()) {
    if (!two || more.length) continue
    const same = one.forwards !== two.forwards
    next[one.face].push([two.face, same])
    next[two.face].push([one.face, same])
  }
  const turned = new Int8Array(faces)
  for (let start = 0; start < faces; start += 1) {
    if (turned[start]) continue
    turned[start] = 1
    const piece = [start]
    for (const f of piece) {
      for (const [other, same] of next[f]) {
        if (turned[other]) continue
        turned[other] = same ? turned[f] : -turned[f]
        piece.push(other)
      }
    }
    let agree = 0
    for (const f of piece) {
      const [a, b, c] = [0, 1, 2].map((k) => {
        const at = indices[f * 3 + k] * 3
        return [positions[at], positions[at + 1], positions[at + 2]]
      })
      const u = b.map((value, k) => value - a[k])
      const v = c.map((value, k) => value - a[k])
      const normal = [
        u[1] * v[2] - u[2] * v[1],
        u[2] * v[0] - u[0] * v[2],
        u[0] * v[1] - u[1] * v[0],
      ]
      const way = outwards(a.map((value, k) => (value + b[k] + c[k]) / 3))
      agree += turned[f] * normal.reduce((sum, value, k) => sum + value * way[k], 0)
    }
    if (agree < 0) for (const f of piece) turned[f] = -turned[f]
  }
  for (let f = 0; f < faces; f += 1) {
    if (turned[f] > 0) continue
    const at = f * 3
    ;[indices[at + 1], indices[at + 2]] = [indices[at + 2], indices[at + 1]]
  }
  return { ...patch, indices, normals: smoothNormals(positions, indices) }
}

/**
 * Looks up the region at a place, from the patches of the original skin.
 * @param {{ name: string, shape: object, matrix: number[] }[]} parts one patch per region
 * @param {{ positions: Float32Array, normals: Float32Array, indices: Uint32Array }} skin the
 *   closed skin the patches lie on
 * @returns {(place: number[], normal: number[]) => number} index of the region
 */
export function regionFinder(parts, skin) {
  const body = surfaceTree(skin)
  const outwards = (place) => {
    const { faceIndex } = body.closestPointToPoint(new Vector3(...place))
    const corner = skin.indices[faceIndex * 3] * 3
    return [skin.normals[corner], skin.normals[corner + 1], skin.normals[corner + 2]]
  }
  const patches = parts.map(({ shape, matrix }) => faceOutwards(moveShape(shape, matrix), outwards))
  const joined = joinShapes(patches)
  const owner = new Uint16Array(joined.indices.length / 3)
  let at = 0
  patches.forEach((patch, i) => {
    owner.fill(i, at, at + patch.indices.length / 3)
    at += patch.indices.length / 3
  })
  // Small patches lie on top of larger ones (the navel on the region around it), so where both
  // are near the smaller one gives the name.
  const ahead = patches.map((patch) => {
    const size = Math.log(Math.max(1, areaOf(patch) * 1e4)) / Math.log(400)
    return 0.0025 * Math.max(0, 1 - size)
  })
  const tree = surfaceTree(joined)
  const { positions, indices } = joined
  const probe = new Vector3()
  const near = new Vector3()
  const facing = new Vector3()
  const hit = { point: new Vector3() }
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()]
  const triangle = new Triangle(a, b, c)
  // Two surfaces can lie close together (behind the ear, between fingers), so a patch that
  // faces another way counts as further off.
  const PENALTY = 0.004
  return (place, normal) => {
    probe.set(...place)
    tree.closestPointToPoint(probe, hit)
    const reach = hit.distance + PENALTY * 2
    let best = Infinity
    let found = owner[hit.faceIndex]
    tree.shapecast({
      intersectsBounds: (box) => box.distanceToPoint(probe) < Math.min(reach, best + 0.0025),
      intersectsTriangle: (_, face) => {
        const at3 = face * 3
        a.fromArray(positions, indices[at3] * 3)
        b.fromArray(positions, indices[at3 + 1] * 3)
        c.fromArray(positions, indices[at3 + 2] * 3)
        triangle.closestPointToPoint(probe, near)
        triangle.getNormal(facing)
        const agree = facing.x * normal[0] + facing.y * normal[1] + facing.z * normal[2]
        const score = near.distanceTo(probe) + PENALTY * (1 - agree) - ahead[owner[face]]
        if (score < best) {
          best = score
          found = owner[face]
        }
        return false
      },
    })
    return found
  }
}

/** Tells for each part whether it is narrower than about 8 mm, like the grooves of the arm. */
export function narrowParts(parts) {
  return parts.map(({ shape, matrix }) => {
    const patch = moveShape(shape, matrix)
    const { positions, indices } = patch
    const sides = new Map()
    for (let i = 0; i < indices.length; i += 3) {
      for (let c = 0; c < 3; c += 1) {
        const [a, b] = [indices[i + c], indices[i + ((c + 1) % 3)]]
        const key = a < b ? `${a} ${b}` : `${b} ${a}`
        const length = Math.hypot(
          ...[0, 1, 2].map((axis) => positions[a * 3 + axis] - positions[b * 3 + axis]),
        )
        sides.set(key, sides.has(key) ? 0 : length)
      }
    }
    const rim = [...sides.values()].reduce((sum, length) => sum + length, 0)
    return areaOf(patch) / rim < 0.004
  })
}

/**
 * Gives single stray points the name that most of their neighbours have.
 * @param {Uint16Array} names one per point
 * @param {Uint32Array} indices
 * @param {number} rounds
 * @param {boolean[]} narrow names that hold on to their points more firmly
 */
export function settleNames(names, indices, rounds, narrow = []) {
  let current = names
  for (let round = 0; round < rounds; round += 1) {
    const votes = Array.from(current, (name) => new Map([[name, narrow[name] ? 3.5 : 1.5]]))
    for (let i = 0; i < indices.length; i += 3) {
      for (let c = 0; c < 3; c += 1) {
        const a = indices[i + c]
        const b = indices[i + ((c + 1) % 3)]
        votes[a].set(current[b], (votes[a].get(current[b]) ?? 0) + 0.5)
        votes[b].set(current[a], (votes[b].get(current[a]) ?? 0) + 0.5)
      }
    }
    current = Uint16Array.from(votes, (counts, v) => {
      let best = current[v]
      let most = counts.get(best)
      for (const [name, count] of counts) if (count > most) [best, most] = [name, count]
      return best
    })
  }
  return current
}

/**
 * Cuts triangles along the borders between names, so that a border runs smoothly instead of
 * following the edges of the mesh.
 * @param {Uint32Array} indices
 * @param {Uint16Array} names one per point
 * @param {(a: number, b: number) => number} border where along the edge from a to b the name
 *   changes, 0 to 1
 * @returns {{ indices: Uint32Array, owner: Uint16Array,
 *   extra: { from: number, to: number, t: number }[] }} extra points come after the old ones
 */
export function cutBorders(indices, names, border) {
  const count = names.length
  const extra = []
  const known = new Map()
  const between = (a, b) => {
    const [low, high] = a < b ? [a, b] : [b, a]
    const key = low * count + high
    if (!known.has(key)) {
      const t = Math.min(0.88, Math.max(0.12, border(low, high)))
      known.set(key, count + extra.length)
      extra.push({ from: low, to: high, t })
    }
    return known.get(key)
  }
  const out = []
  const owner = []
  const add = (a, b, c, name) => {
    out.push(a, b, c)
    owner.push(name)
  }
  const centers = []
  for (let i = 0; i < indices.length; i += 3) {
    const corner = [indices[i], indices[i + 1], indices[i + 2]]
    const name = corner.map((v) => names[v])
    if (name[0] === name[1] && name[1] === name[2]) {
      add(...corner, name[0])
      continue
    }
    const alone = [0, 1, 2].find((c) => name[(c + 1) % 3] === name[(c + 2) % 3])
    if (alone !== undefined) {
      const [p, q, r] = [0, 1, 2].map((c) => corner[(alone + c) % 3])
      const [pq, pr] = [between(p, q), between(p, r)]
      add(p, pq, pr, name[alone])
      add(pq, q, r, names[q])
      add(pq, r, pr, names[q])
      continue
    }
    const [ab, bc, ca] = [0, 1, 2].map((c) => between(corner[c], corner[(c + 1) % 3]))
    // Three names meet: their borders join in the middle. The point is added at the very end.
    const center = -1 - centers.length
    centers.push([ab, bc, ca])
    add(corner[0], ab, center, name[0])
    add(corner[0], center, ca, name[0])
    add(corner[1], bc, center, name[1])
    add(corner[1], center, ab, name[1])
    add(corner[2], ca, center, name[2])
    add(corner[2], center, bc, name[2])
  }
  // A middle point is halfway between one cut point and the middle of the two others.
  const middles = count + extra.length
  centers.forEach(([, bc, ca]) => extra.push({ from: bc, to: ca, t: 0.5 }))
  const ends = middles + centers.length
  centers.forEach(([ab], i) => extra.push({ from: ab, to: middles + i, t: 2 / 3 }))
  return {
    indices: Uint32Array.from(out, (v) => (v < 0 ? ends + (-1 - v) : v)),
    owner: Uint16Array.from(owner),
    extra,
  }
}

/** Carries values to the points that cutting added. */
export function extend(values, width, extra) {
  const out = new values.constructor(values.length + extra.length * width)
  out.set(values)
  let at = values.length
  for (const { from, to, t } of extra) {
    for (let k = 0; k < width; k += 1) {
      out[at + k] = out[from * width + k] * (1 - t) + out[to * width + k] * t
    }
    at += width
  }
  return out
}
