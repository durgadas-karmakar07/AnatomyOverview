// Wraps the clean skin mesh around a scanned or older skin. Every point is pulled to the
// nearest place on the target while its neighbourhood tries to keep its own form (it may turn
// and grow, but not tear or crumple), so the result has the target's body and the clean mesh's
// fingers, eyelids and ears.

import { Vector3 } from 'three'
import { surfaceTree } from '../fit/joints.js'

/** Neighbour lists of a quad mesh: edges and the diagonals of every quad. */
function network(quads, count) {
  const links = new Map()
  const link = (a, b, weight) => {
    if (a === b) return
    const key = a < b ? a * count + b : b * count + a
    links.set(key, Math.max(links.get(key) ?? 0, weight))
  }
  for (let q = 0; q < quads.length; q += 4) {
    const [a, b, c, d] = [quads[q], quads[q + 1], quads[q + 2], quads[q + 3]]
    link(a, b, 1)
    link(b, c, 1)
    link(c, d, 1)
    link(d, a, 1)
    link(a, c, 0.5)
    link(b, d, 0.5)
  }
  const degree = new Uint32Array(count + 1)
  for (const key of links.keys()) {
    degree[Math.floor(key / count) + 1] += 1
    degree[(key % count) + 1] += 1
  }
  for (let i = 0; i < count; i += 1) degree[i + 1] += degree[i]
  const next = Uint32Array.from(degree)
  const other = new Uint32Array(links.size * 2)
  const weight = new Float64Array(links.size * 2)
  for (const [key, w] of links) {
    const a = Math.floor(key / count)
    const b = key % count
    other[next[a]] = b
    weight[next[a]] = w
    next[a] += 1
    other[next[b]] = a
    weight[next[b]] = w
    next[b] += 1
  }
  return { start: degree, other, weight }
}

function quadNormals(points, quads, count) {
  const normals = new Float64Array(count * 3)
  for (let q = 0; q < quads.length; q += 4) {
    const [a, b, c, d] = [quads[q] * 3, quads[q + 1] * 3, quads[q + 2] * 3, quads[q + 3] * 3]
    const u = [0, 1, 2].map((axis) => points[c + axis] - points[a + axis])
    const v = [0, 1, 2].map((axis) => points[d + axis] - points[b + axis])
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    for (const corner of new Set([a, b, c, d])) {
      for (let axis = 0; axis < 3; axis += 1) normals[corner + axis] += n[axis]
    }
  }
  for (let i = 0; i < normals.length; i += 3) {
    const length = Math.hypot(normals[i], normals[i + 1], normals[i + 2]) || 1
    for (let axis = 0; axis < 3; axis += 1) normals[i + axis] /= length
  }
  return normals
}

/** The turn closest to a 3 x 3 matrix (polar decomposition); `before` when it has none. */
function nearestTurn(m, before) {
  let r = m
  for (let round = 0; round < 12; round += 1) {
    const c = [
      r[4] * r[8] - r[5] * r[7],
      r[5] * r[6] - r[3] * r[8],
      r[3] * r[7] - r[4] * r[6],
      r[2] * r[7] - r[1] * r[8],
      r[0] * r[8] - r[2] * r[6],
      r[1] * r[6] - r[0] * r[7],
      r[1] * r[5] - r[2] * r[4],
      r[2] * r[3] - r[0] * r[5],
      r[0] * r[4] - r[1] * r[3],
    ]
    const det = r[0] * c[0] + r[1] * c[1] + r[2] * c[2]
    if (!(det > 1e-24)) return before
    // Scaling first makes this settle in a few rounds whatever the size of the matrix.
    const g = Math.cbrt(1 / det)
    const next = r.map((value, i) => 0.5 * (g * value + c[i] / (g * det)))
    const change = next.reduce((sum, value, i) => sum + Math.abs(value - r[i]), 0)
    r = next
    if (change < 1e-7) break
  }
  return r
}

/**
 * @param {object} options
 * @param {Float64Array} options.points the posed clean mesh (only its skin points)
 * @param {Uint32Array} options.quads
 * @param {object} options.target the shape to wrap around (welded, with smooth normals)
 * @param {Float64Array} options.confidence how far each point trusts the target, 0 to 1
 * @param {{ point: number, to: number[], weight: number }[]} [options.pins] places that
 *   single points must reach
 * @param {{ stiffness: number, reach: number, rounds: number, renew?: boolean,
 *   confidence?: Float64Array }[]} options.stages from stiff to soft; `reach` is how far
 *   (metres) a point looks for the target; `renew` takes the form reached so far as the one to
 *   keep from then on
 * @param {Float64Array} [options.firmness] how many times stiffer the mesh is at each point
 * @returns {{ points: Float64Array, gap: Float64Array }} new places, and what was left to go
 */
export function wrapSkin(options) {
  const { points, quads, target, firmness, pins = [], stages, log } = options
  let { confidence } = options
  const count = points.length / 3
  const { start, other, weight } = network(quads, count)
  if (firmness) {
    for (let i = 0; i < count; i += 1) {
      for (let e = start[i]; e < start[i + 1]; e += 1) {
        weight[e] *= (firmness[i] + firmness[other[e]]) / 2
      }
    }
  }
  const tree = surfaceTree(target)
  const x = Float64Array.from(points)
  let rest = Float64Array.from(points)
  let turns = Array.from({ length: count }, () => [1, 0, 0, 0, 1, 0, 0, 0, 1])
  const sizes = new Float64Array(count).fill(1)
  const place = new Float64Array(count * 3)
  const facing = new Float64Array(count * 3)
  const pull = new Float64Array(count)
  const gap = new Float64Array(count)
  const probe = new Vector3()
  const hit = { point: new Vector3() }
  const { normals, indices } = target

  /** Along the target's normal a point is pulled fully; sideways it may nearly slide. */
  const SLIDE = 0.12

  const aim = (reach) => {
    const own = quadNormals(x, quads, count)
    for (let i = 0; i < count; i += 1) {
      pull[i] = 0
      gap[i] = 0
      if (!confidence[i]) continue
      probe.set(x[i * 3], x[i * 3 + 1], x[i * 3 + 2])
      if (!tree.closestPointToPoint(probe, hit, 0, reach)) continue
      const t = hit.faceIndex * 3
      const n = [0, 0, 0]
      for (let c = 0; c < 3; c += 1) {
        for (let axis = 0; axis < 3; axis += 1) n[axis] += normals[indices[t + c] * 3 + axis]
      }
      const length = Math.hypot(...n) || 1
      const agree = (n[0] * own[i * 3] + n[1] * own[i * 3 + 1] + n[2] * own[i * 3 + 2]) / length
      if (agree < 0.35) continue
      const near = 1 - (hit.distance / reach) ** 2
      pull[i] = confidence[i] * Math.min(1, (agree - 0.35) / 0.4) * (0.25 + 0.75 * near)
      gap[i] = hit.distance
      place[i * 3] = hit.point.x
      place[i * 3 + 1] = hit.point.y
      place[i * 3 + 2] = hit.point.z
      for (let axis = 0; axis < 3; axis += 1) facing[i * 3 + axis] = n[axis] / length
    }
  }

  const turnParts = () => {
    turns = turns.map((before, i) => {
      const m = [0, 0, 0, 0, 0, 0, 0, 0, 0]
      let size = 0
      for (let e = start[i]; e < start[i + 1]; e += 1) {
        const j = other[e]
        const w = weight[e]
        const p = [0, 1, 2].map((axis) => rest[i * 3 + axis] - rest[j * 3 + axis])
        const q = [0, 1, 2].map((axis) => x[i * 3 + axis] - x[j * 3 + axis])
        for (let r = 0; r < 3; r += 1) {
          for (let c = 0; c < 3; c += 1) m[r * 3 + c] += w * q[r] * p[c]
        }
        size += w * (p[0] * p[0] + p[1] * p[1] + p[2] * p[2])
      }
      // A flat neighbourhood says nothing about turning over, so the last turn helps out.
      for (let k = 0; k < 9; k += 1) m[k] += before[k] * size * 0.02
      const turned = nearestTurn(m, before)
      let along = 0
      for (let k = 0; k < 9; k += 1) along += turned[k] * m[k]
      sizes[i] = Math.min(1.6, Math.max(0.6, along / (size * 1.06 || 1)))
      return turned
    })
    for (let round = 0; round < 2; round += 1) {
      const before = Float64Array.from(sizes)
      for (let i = 0; i < count; i += 1) {
        let sum = before[i]
        for (let e = start[i]; e < start[i + 1]; e += 1) sum += before[other[e]]
        sizes[i] = sum / (1 + start[i + 1] - start[i])
      }
    }
  }

  const pinned = new Map(pins.map((pin) => [pin.point, pin]))

  /** The left side of the linear system applied to a set of places. */
  const apply = (v, stiffness, out) => {
    for (let i = 0; i < count; i += 1) {
      const at = i * 3
      let sx = 0
      let sy = 0
      let sz = 0
      for (let e = start[i]; e < start[i + 1]; e += 1) {
        const j = other[e] * 3
        const w = weight[e]
        sx += w * (v[at] - v[j])
        sy += w * (v[at + 1] - v[j + 1])
        sz += w * (v[at + 2] - v[j + 2])
      }
      out[at] = stiffness * sx
      out[at + 1] = stiffness * sy
      out[at + 2] = stiffness * sz
      if (pull[i]) {
        const along =
          (1 - SLIDE) *
          pull[i] *
          (facing[at] * v[at] + facing[at + 1] * v[at + 1] + facing[at + 2] * v[at + 2])
        for (let axis = 0; axis < 3; axis += 1) {
          out[at + axis] += along * facing[at + axis] + SLIDE * pull[i] * v[at + axis]
        }
      }
      const pin = pinned.get(i)
      if (pin) for (let axis = 0; axis < 3; axis += 1) out[at + axis] += pin.weight * v[at + axis]
      // A trace of weight everywhere keeps loose pieces from floating away.
      for (let axis = 0; axis < 3; axis += 1) out[at + axis] += 1e-6 * v[at + axis]
    }
  }

  const solve = (stiffness) => {
    const size = count * 3
    const b = new Float64Array(size)
    const diagonal = new Float64Array(size)
    for (let i = 0; i < count; i += 1) {
      const at = i * 3
      const own = turns[i]
      let total = 0
      for (let e = start[i]; e < start[i + 1]; e += 1) {
        const j = other[e]
        const w = weight[e]
        total += w
        const p = [0, 1, 2].map((axis) => rest[at + axis] - rest[j * 3 + axis])
        for (let r = 0; r < 3; r += 1) {
          let sum = 0
          for (let c = 0; c < 3; c += 1) {
            sum += (sizes[i] * own[r * 3 + c] + sizes[j] * turns[j][r * 3 + c]) * p[c]
          }
          b[at + r] += (stiffness * w * sum) / 2
        }
      }
      const pin = pinned.get(i)
      const along = pull[i]
        ? facing[at] * place[at] + facing[at + 1] * place[at + 1] + facing[at + 2] * place[at + 2]
        : 0
      for (let axis = 0; axis < 3; axis += 1) {
        diagonal[at + axis] = stiffness * total + 1e-6
        b[at + axis] += 1e-6 * x[at + axis]
        if (pull[i]) {
          const n = facing[at + axis]
          diagonal[at + axis] += pull[i] * ((1 - SLIDE) * n * n + SLIDE)
          b[at + axis] += pull[i] * ((1 - SLIDE) * along * n + SLIDE * place[at + axis])
        }
        if (pin) {
          diagonal[at + axis] += pin.weight
          b[at + axis] += pin.weight * pin.to[axis]
        }
      }
    }
    // Conjugate gradients from where the points are now.
    const r = new Float64Array(size)
    const image = new Float64Array(size)
    apply(x, stiffness, image)
    for (let i = 0; i < size; i += 1) r[i] = b[i] - image[i]
    const z = r.map((value, i) => value / diagonal[i])
    const p = Float64Array.from(z)
    let rz = r.reduce((sum, value, i) => sum + value * z[i], 0)
    const first = rz
    for (let step = 0; step < 120 && rz > first * 1e-8; step += 1) {
      apply(p, stiffness, image)
      let curve = 0
      for (let i = 0; i < size; i += 1) curve += p[i] * image[i]
      const go = rz / curve
      let fresh = 0
      for (let i = 0; i < size; i += 1) {
        x[i] += go * p[i]
        r[i] -= go * image[i]
        z[i] = r[i] / diagonal[i]
        fresh += r[i] * z[i]
      }
      const keep = fresh / rz
      rz = fresh
      for (let i = 0; i < size; i += 1) p[i] = z[i] + keep * p[i]
    }
  }

  for (const { stiffness, reach, rounds, renew, ...stage } of stages) {
    if (stage.confidence) confidence = stage.confidence
    for (let round = 0; round < rounds; round += 1) {
      aim(reach)
      turnParts()
      solve(stiffness)
    }
    // From here on the form reached so far is the one to keep.
    if (renew) rest = Float64Array.from(x)
    if (log) {
      const left = [...gap].filter((value, i) => pull[i] > 0).sort((a, b) => a - b)
      log(
        `stiffness ${stiffness}: ${left.length} points aim at the target, half within ` +
          `${(left[left.length >> 1] * 1000).toFixed(2)} mm, 95% within ` +
          `${(left[Math.floor(left.length * 0.95)] * 1000).toFixed(1)} mm`,
      )
    }
  }
  return { points: x, gap }
}
