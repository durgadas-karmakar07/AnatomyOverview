// The clean mesh of human skin that both bodies are built on: the MakeHuman base mesh (CC0
// 1.0). Every point keeps its number whatever the body looks like, so a zone marked once
// (lips, nails, palms) is marked on both bodies, and a point on the man's hand has a known
// partner on the woman's.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'

/** The first points are skin; the rest are eyes, teeth, joint markers and helpers. */
export const SKIN_POINTS = 13380

const DECIMETRE = 0.1

/**
 * Reads the base mesh.
 * @param {string} folder the "data" folder of the MPFB repository
 */
export function readTemplate(folder) {
  const rest = []
  const uvs = []
  const quads = []
  const quadUvs = []
  for (const line of readFileSync(join(folder, '3dobjs/base.obj'), 'latin1').split('\n')) {
    const [type, ...values] = line.trim().split(/\s+/)
    if (type === 'v') rest.push(...values.map((value) => Number(value) * DECIMETRE))
    else if (type === 'vt') uvs.push(...values.map(Number))
    else if (type === 'f') {
      const corners = values.map((corner) => corner.split('/').map((number) => Number(number) - 1))
      if (corners.some(([point]) => point >= SKIN_POINTS)) continue
      // A triangle is stored as a quad whose last corner repeats, so all faces look alike.
      if (corners.length === 3) corners.push(corners[2])
      quads.push(...corners.map(([point]) => point))
      quadUvs.push(...corners.map(([, uv]) => uv))
    }
  }
  const metadata = (name) => readFileSync(join(folder, 'mesh_metadata', name), 'utf8')
  const mirror = new Uint32Array(rest.length / 3)
  for (const line of metadata('hm08.mirror').split('\n')) {
    const [left, right] = line.trim().split(/\s+/)
    if (right !== undefined) {
      mirror[Number(left)] = Number(right)
      mirror[Number(right)] = Number(left)
    }
  }
  return {
    folder,
    rest: Float64Array.from(rest),
    uvs: Float32Array.from(uvs),
    quads: Uint32Array.from(quads),
    quadUvs: Uint32Array.from(quadUvs),
    /** Ranges of points by name: "joint-l-elbow", "helper-l-eye", "Left"... */
    groups: JSON.parse(metadata('basemesh_vertex_groups.json')),
    mirror,
  }
}

const shapes = new Map()

function readTarget(folder, name) {
  const file = join(folder, 'targets/macrodetails', `${name}.target.gz`)
  if (!shapes.has(file)) {
    const rows = gunzipSync(readFileSync(file)).toString('latin1').split('\n')
    shapes.set(
      file,
      rows
        .filter((row) => row && !row.startsWith('#'))
        .map((row) => row.trim().split(/\s+/).map(Number)),
    )
  }
  return shapes.get(file)
}

/**
 * The points of a body: the base mesh plus a mix of its stored shapes.
 * @param {object} template from readTemplate
 * @param {{ sex: 'female' | 'male', old?: number, weight?: number, muscle?: number }} body
 *   `old` 0 is 25 years and 1 is 90; `weight` and `muscle` run from -1 (little) to 1 (much)
 */
export function bodyPoints(template, { sex, old = 0, weight = 0, muscle = 0 }) {
  const points = Float64Array.from(template.rest)
  const add = (name, share) => {
    if (!share) return
    for (const [point, x, y, z] of readTarget(template.folder, name)) {
      points[point * 3] += x * DECIMETRE * share
      points[point * 3 + 1] += y * DECIMETRE * share
      points[point * 3 + 2] += z * DECIMETRE * share
    }
  }
  const ages = { young: 1 - old, old }
  const sides = (value, word) => ({
    [`min${word}`]: Math.max(0, -value),
    [`average${word}`]: 1 - Math.abs(value),
    [`max${word}`]: Math.max(0, value),
  })
  for (const [age, ageShare] of Object.entries(ages)) {
    for (const origin of ['african', 'asian', 'caucasian']) {
      add(`${origin}-${sex}-${age}`, ageShare / 3)
    }
    for (const [muscles, muscleShare] of Object.entries(sides(muscle, 'muscle'))) {
      for (const [weights, weightShare] of Object.entries(sides(weight, 'weight'))) {
        add(`universal-${sex}-${age}-${muscles}-${weights}`, ageShare * muscleShare * weightShare)
      }
    }
  }
  return points
}

/** The middle of a group of points, such as a joint marker. */
export function groupCenter(template, points, name) {
  const sum = [0, 0, 0]
  let count = 0
  for (const [from, to] of template.groups[name]) {
    for (let point = from; point <= to; point += 1) {
      for (let axis = 0; axis < 3; axis += 1) sum[axis] += points[point * 3 + axis]
      count += 1
    }
  }
  return sum.map((value) => value / count)
}
