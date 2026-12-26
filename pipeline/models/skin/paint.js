// Colour zones of the skin: where blood shows through and where the skin is darker. Values
// come from the named regions, from the zones drawn on the clean mesh and from the joints.

import { brightness } from './masks.js'

/** How strongly blood shows in each region (0 to 1); regions left out have none to speak of. */
const BLOOD = [
  [/^Palmar surfaces of digits of hand/, 0.46],
  [/^Palm\b/, 0.42],
  [/^Plantar surfaces of digits of foot/, 0.5],
  [/^(Sole|Hallucial eminence|.* arch of foot)/, 0.4],
  [/^Heel region/, 0.42],
  [/^Dorsal surfaces of digits/, 0.16],
  [/^Perionyx/, 0.34],
  [/(auric|helix|concha|tragus|tragic|scapha|fossa triangularis|Triangular fossa|fossae)/i, 0.36],
  [/^Nasal region/, 0.2],
  [/^(Zygomatic|Infra-orbital) region/, 0.2],
  [/^Buccal region/, 0.15],
  [/^(Oral|Mental) region/, 0.08],
  [/^Posterior region of elbow/, 0.14],
  [/^Anterior region of knee/, 0.12],
  [/^Urogenital region/, 0.2],
]

/** How much darker each region is than the skin around it. */
const PIGMENT = [
  [/^Umbilicus/, 0.22],
  [/^Urogenital region/, 0.3],
  [/^Anal region/, 0.45],
  [/^Posterior region of elbow/, 0.12],
  [/^Orbital region/, 0.08],
  [/^Posterior region of neck/, 0.05],
]

const valueOf = (table, name) => table.find(([pattern]) => pattern.test(name))?.[1] ?? 0

/** Averages values with their neighbours along the edges, `rounds` times. */
export function diffuse(values, indices, rounds) {
  const count = values.length
  const degree = new Float32Array(count)
  for (const v of indices) degree[v] += 1
  let current = Float32Array.from(values)
  for (let round = 0; round < rounds; round += 1) {
    const sum = new Float32Array(count)
    for (let i = 0; i < indices.length; i += 3) {
      const [a, b, c] = [indices[i], indices[i + 1], indices[i + 2]]
      const all = current[a] + current[b] + current[c]
      sum[a] += all
      sum[b] += all
      sum[c] += all
    }
    current = sum.map((value, v) => (degree[v] ? value / (3 * degree[v]) : current[v]))
  }
  return current
}

/** The value of a zone picture at every finer point, read where the point lies on the map. */
export function zoneAt(picture, fine, corners) {
  const sum = new Float32Array(fine.count)
  const count = new Float32Array(fine.count)
  fine.quads.forEach((point, c) => {
    sum[point] += brightness(picture, corners[c * 2], corners[c * 2 + 1])
    count[point] += 1
  })
  return sum.map((value, v) => (count[v] ? value / count[v] : 0))
}

/**
 * @param {object} options
 * @param {Float64Array} options.places of the finer points
 * @param {Uint32Array} options.indices
 * @param {string[]} options.regionOf name of the region of every point
 * @param {Record<string, Float32Array>} options.zones lips, aureolae, eyelids at every point
 * @param {{ place: number[], size: number, blood?: number, pigment?: number }[]} options.spots
 *   soft round spots, `size` in metres
 * @returns {{ blood: Float32Array, pigment: Float32Array }} 0 to 1
 */
export function paintSkin({ places, indices, regionOf, zones, spots }) {
  const known = new Map()
  const lookUp = (name) => {
    if (!known.has(name)) known.set(name, [valueOf(BLOOD, name), valueOf(PIGMENT, name)])
    return known.get(name)
  }
  let blood = diffuse(
    Float32Array.from(regionOf, (name) => lookUp(name)[0]),
    indices,
    26,
  )
  let pigment = diffuse(
    Float32Array.from(regionOf, (name) => lookUp(name)[1]),
    indices,
    20,
  )
  for (const { place, size, blood: red = 0, pigment: dark = 0 } of spots) {
    for (let v = 0; v < blood.length; v += 1) {
      const [x, y, z] = [0, 1, 2].map((axis) => (places[v * 3 + axis] - place[axis]) / size)
      const far = x * x + y * y + z * z
      if (far > 9) continue
      const share = Math.exp(-far)
      blood[v] += red * share
      pigment[v] += dark * share
    }
  }
  const { lips, aureolae, eyelids } = zones
  blood = blood.map((value, v) => {
    const lid = value + 0.24 * eyelids[v]
    return Math.min(1, lid * (1 - lips[v]) + 0.82 * lips[v] + 0.12 * aureolae[v])
  })
  pigment = pigment.map((value, v) =>
    Math.min(1, value + 0.7 * aureolae[v] + 0.1 * lips[v] + 0.06 * eyelids[v]),
  )
  return { blood, pigment }
}
