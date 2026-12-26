// Where every point of the fingers, palms, toes and soles lies on its pad, so that the viewer
// can draw the fine ridges of the skin there. The lines are drawn after the known pattern
// types (whorl, loop, arch); they are an illustration, not the print of a person.
//
// pattern: x way across the pad, y strength of the ridges, z way along it, w kind of pad.
// Ways are stored so that 0 to 65535 means -REACH to REACH metres.

export const REACH = 0.16
const KINDS = { arch: 0, loop: 1, whorl: 2, plain: 3 }

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
const unit = (a) => {
  const length = Math.hypot(...a) || 1
  return a.map((value) => value / length)
}
const pack = (way) => Math.round(Math.min(1, Math.max(0, (way + REACH) / (2 * REACH))) * 65535)

/**
 * The kind of a pad as one number: bits 0-1 the pattern, bit 2 the side to which loops open,
 * bits 3-4 variation, bits 5-10 way from the last to the middle crease in half millimetres,
 * bits 11-15 way from the middle crease to the first in two millimetres.
 */
function kindOf(pattern, opens, variation, middle = 0, first = 0) {
  const steps = (way, size, most) => Math.min(most, Math.round(way / size))
  return (
    KINDS[pattern] |
    ((opens ? 1 : 0) << 2) |
    (variation << 3) |
    (steps(middle, 0.0005, 63) << 5) |
    (steps(first, 0.002, 31) << 11)
  )
}

/** Way along a chain of joints, and the nearest place on it. */
function along(chain, place) {
  let best = { gap: Infinity }
  let before = 0
  for (let i = 0; i + 1 < chain.length; i += 1) {
    const axis = sub(chain[i + 1], chain[i])
    const length = Math.hypot(...axis)
    const raw = dot(sub(place, chain[i]), axis) / (length * length)
    // The chain goes on straight past both of its ends.
    const t = Math.min(i + 2 === chain.length ? 9 : 1, Math.max(i === 0 ? -9 : 0, raw))
    const on = chain[i].map((value, axisIndex) => value + axis[axisIndex] * t)
    const gap = Math.hypot(...sub(place, on))
    if (gap < best.gap)
      best = { gap, way: before + t * length, on, axis: axis.map((v) => v / length) }
    before += length
  }
  return best
}

/** The bend at a joint is spread over this way to both sides, in metres. */
const BEND = 0.007

/**
 * A chain of joints whose bends are rounded, and the way along it to every joint between its
 * ends. On the inner side of a sharp bend the way would jump, and the ridges would be torn.
 */
function rounded(joints) {
  const points = [joints[0]]
  const middles = []
  for (let i = 1; i + 1 < joints.length; i += 1) {
    const joint = joints[i]
    const [from, to] = [joints[i - 1], joints[i + 1]].map((other) => {
      const way = sub(other, joint)
      const length = Math.hypot(...way)
      return joint.map((value, k) => value + (way[k] / length) * Math.min(BEND, length * 0.42))
    })
    for (let t = 0; t <= 1; t += 0.125) {
      if (t === 0.5) middles.push(points.length)
      points.push(
        joint.map((value, k) => (1 - t) ** 2 * from[k] + 2 * t * (1 - t) * value + t * t * to[k]),
      )
    }
  }
  points.push(joints.at(-1))
  const ways = [0]
  for (let i = 1; i < points.length; i += 1) {
    ways.push(ways[i - 1] + Math.hypot(...sub(points[i], points[i - 1])))
  }
  return { points, joints: middles.map((i) => ways[i]) }
}

const DIGIT_SKIN = /^(Palmar|Plantar) surfaces of digits/

/**
 * Marks the skin with ridges before it is cut into regions: the finger or toe a point belongs to
 * (0 for none, otherwise its number in `digits` plus one) and how strong the ridges are there.
 * @param {object} options
 * @param {string[]} options.regionOf region name of every point
 * @param {(values: Float32Array) => Float32Array} options.soften evens out values over the skin
 * @param {{ weight: Float32Array }[]} options.digits every finger and toe
 * @param {{ region: RegExp }[]} options.fields palms and soles
 * @returns {Uint16Array} four numbers per point: finger, strength, and two that are free
 */
export function padMarks({ regionOf, soften, digits, fields }) {
  const count = regionOf.length
  const isPad = (name) => DIGIT_SKIN.test(name) || fields.some(({ region }) => region.test(name))
  const known = new Map()
  const strength = soften(
    Float32Array.from(regionOf, (name) => {
      if (!known.has(name)) known.set(name, isPad(name) ? 1 : 0)
      return known.get(name)
    }),
  )
  const marks = new Uint16Array(count * 4)
  for (let v = 0; v < count; v += 1) {
    let most = 0.02
    digits.forEach(({ weight }, i) => {
      if (weight[v] <= most) return
      most = weight[v]
      marks[v * 4] = i + 1
    })
    marks[v * 4 + 1] = Math.round(Math.min(1, Math.max(0, (strength[v] - 0.35) / 0.4)) * 65535)
  }
  return marks
}

/**
 * The place on its pad of every point of one region.
 * @param {string} name of the region
 * @param {{ positions: Float32Array, pattern: Uint16Array }} shape its pattern holds the marks
 * @param {{ digits: { joints: number[][], pattern: string, opens: boolean, palmar: number[],
 *   side: 'l' | 'r', toe: boolean }[], fields: { side: 'l' | 'r', origin: number[],
 *   ahead: number[], palmar: number[], region: RegExp, sole: boolean, mirrored: boolean }[] }} pads
 * @returns {Uint16Array | null} four numbers per point, or null for skin without ridges
 */
export function padPattern(name, { positions, pattern: marks }, { digits, fields }) {
  const side = name.at(-1)
  const count = positions.length / 3
  const at = (v) => [positions[v * 3], positions[v * 3 + 1], positions[v * 3 + 2]]
  const pattern = new Uint16Array(count * 4)

  if (DIGIT_SKIN.test(name)) {
    const toe = name.startsWith('Plantar')
    const own = digits.map((digit, i) => ({
      ...digit,
      number: i + 1,
      chain: rounded(digit.joints),
    }))
    const pads = own.filter((digit) => digit.side === side && digit.toe === toe)
    for (let v = 0; v < count; v += 1) {
      const place = at(v)
      let pad = pads.find(({ number }) => number === marks[v * 4])
      let found = pad && along(pad.chain.points, place)
      if (!pad) {
        for (const other of pads) {
          const near = along(other.chain.points, place)
          if (!found || near.gap < found.gap) [pad, found] = [other, near]
        }
      }
      // Ways are measured from the last crease: towards the tip they grow.
      const [last = 0, middle = 0, first = 0] = pad.chain.joints.toReversed()
      const across = unit(cross(found.axis, pad.palmar))
      const below = cross(across, found.axis)
      const out = sub(place, found.on)
      const angle = Math.atan2(dot(out, across), dot(out, below))
      pattern.set(
        [
          pack(angle * Math.min(found.gap, 0.012)),
          marks[v * 4 + 1],
          pack(found.way - last),
          kindOf(pad.pattern, pad.opens, pad.number % 4, last - middle, middle - first),
        ],
        v * 4,
      )
    }
    return pattern
  }

  const field = fields.find((each) => each.side === side && each.region.test(name))
  if (!field) return null
  const forward = unit(field.ahead)
  const across = unit(cross(forward, field.palmar)).map((x) => (field.mirrored ? -x : x))
  const kind = kindOf('plain', field.sole, 0)
  for (let v = 0; v < count; v += 1) {
    const from = sub(at(v), field.origin)
    pattern.set([pack(dot(from, across)), marks[v * 4 + 1], pack(dot(from, forward)), kind], v * 4)
  }
  return pattern
}
