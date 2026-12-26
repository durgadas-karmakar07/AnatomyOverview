import { SphereGeometry } from 'three'
import { describe, expect, it } from 'vitest'
import { irisPattern, pressRim, widenIris } from '../pipeline/models/eyes.js'
import { IDENTITY, smoothNormals } from '../pipeline/models/mesh.js'
import { finerQuads } from '../pipeline/models/skin/finer.js'
import { growHair, lidRims, randomNumbers } from '../pipeline/models/skin/hair.js'
import {
  alongFinger,
  middleLine,
  surfaceDistance,
  surfaceEnds,
  surfaceGraph,
} from '../pipeline/models/skin/landmarks.js'
import { closeLids } from '../pipeline/models/skin/lids.js'
import { cutBorders, extend, settleNames } from '../pipeline/models/skin/names.js'
import { diffuse, paintSkin } from '../pipeline/models/skin/paint.js'
import { relaxSqueezed, squeezedPoints } from '../pipeline/models/skin/relax.js'
import { REACH, padPattern } from '../pipeline/models/skin/ridges.js'

/** A ball made of the six sides of a cube, each cut into squares. */
function quadBall({ radius = 1, center = [0, 0, 0], steps = 8 } = {}) {
  const points = []
  const known = new Map()
  const at = (place) => {
    const key = place.map((value) => Math.round(value * 1000)).join()
    if (!known.has(key)) {
      known.set(key, points.length / 3)
      const length = Math.hypot(...place)
      points.push(...place.map((value, k) => center[k] + (value / length) * radius))
    }
    return known.get(key)
  }
  const quads = []
  for (let axis = 0; axis < 3; axis += 1) {
    for (const side of [-1, 1]) {
      const place = (i, j) => {
        const out = [0, 0, 0]
        out[axis] = side
        out[(axis + 1) % 3] = (2 * i) / steps - 1
        out[(axis + 2) % 3] = (2 * j) / steps - 1
        return at(out)
      }
      for (let i = 0; i < steps; i += 1) {
        for (let j = 0; j < steps; j += 1) {
          const quad = [place(i, j), place(i + 1, j), place(i + 1, j + 1), place(i, j + 1)]
          quads.push(...(side > 0 ? quad : quad.reverse()))
        }
      }
    }
  }
  return { points: Float64Array.from(points), quads: Uint32Array.from(quads) }
}

const trianglesOf = (quads) => {
  const out = []
  for (let q = 0; q < quads.length; q += 4) {
    const [a, b, c, d] = quads.subarray(q, q + 4)
    out.push(a, b, c, a, c, d)
  }
  return Uint32Array.from(out)
}

const place = (points, v) => [points[v * 3], points[v * 3 + 1], points[v * 3 + 2]]
const far = (points, v, center = [0, 0, 0]) =>
  Math.hypot(...place(points, v).map((value, k) => value - center[k]))

/** A flat sheet of w by h squares with sides of `size`, facing +Z. `keep` cuts holes. */
function sheet(w, h, size, keep = () => true) {
  const positions = []
  for (let j = 0; j <= h; j += 1) {
    for (let i = 0; i <= w; i += 1) positions.push((i - w / 2) * size, (j - h / 2) * size, 0)
  }
  const indices = []
  for (let j = 0; j < h; j += 1) {
    for (let i = 0; i < w; i += 1) {
      if (!keep((i + 0.5 - w / 2) * size, (j + 0.5 - h / 2) * size)) continue
      const a = j * (w + 1) + i
      indices.push(a, a + 1, a + w + 2, a, a + w + 2, a + w + 1)
    }
  }
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) }
}

describe('finer skin', () => {
  const ball = quadBall()

  it('cuts every square in four at each step', () => {
    const finer = finerQuads(ball.quads, ball.points, 2)
    expect(finer.quads.length).toBe(ball.quads.length * 16)
    expect(finer.places.length).toBe(finer.count * 3)
    expect(Math.max(...finer.quads)).toBe(finer.count - 1)
  })

  it('stays close to the round form the points were taken from', () => {
    const finer = finerQuads(ball.quads, ball.points, 2)
    for (let v = 0; v < finer.count; v += 1) expect(far(finer.places, v)).toBeCloseTo(1, 1)
    // The first points keep their number and nearly their place.
    for (let v = 0; v < ball.points.length / 3; v += 1) {
      const moved = place(finer.places, v).map((value, k) => value - ball.points[v * 3 + k])
      expect(Math.hypot(...moved)).toBeLessThan(0.02)
    }
  })

  it('carries plain numbers to the new points', () => {
    const finer = finerQuads(ball.quads, ball.points, 1)
    const height = Float32Array.from({ length: ball.points.length / 3 }, (_, v) =>
      ball.points[v * 3 + 1] > 0 ? 1 : 0,
    )
    const spread = finer.spread(height)
    expect(spread.length).toBe(finer.count)
    expect(spread.slice(0, height.length)).toEqual(height)
    expect(Math.min(...spread)).toBe(0)
    expect(Math.max(...spread)).toBe(1)
  })
})

describe('landmarks along the skin', () => {
  const strip = sheet(20, 2, 0.01)
  const graph = surfaceGraph(strip.positions, strip.indices)

  it('measures the way along the edges, up to a limit', () => {
    const distance = surfaceDistance(graph, [21])
    expect(distance[21]).toBe(0)
    expect(distance[41]).toBeCloseTo(0.2, 5)
    const near = surfaceDistance(graph, [21], 0.0501)
    expect(near[26]).toBeCloseTo(0.05, 5)
    expect(near[27]).toBe(Infinity)
  })

  it('finds the ends of a body', () => {
    // From the middle of the strip both short ends are ends of their own.
    const distance = surfaceDistance(graph, [31])
    const ends = surfaceEnds(graph, distance, 0.05)
    expect(ends).toHaveLength(2)
    const xs = ends.map(({ point }) => strip.positions[point * 3]).sort((a, b) => a - b)
    expect(xs[0]).toBeCloseTo(-0.1, 5)
    expect(xs[1]).toBeCloseTo(0.1, 5)
  })

  it('follows the middle of a limb and goes on straight past its base', () => {
    const distance = surfaceDistance(graph, [21])
    const rings = middleLine(strip.positions, distance, 0.01, 0.02, 0.15)
    for (const { center } of rings) expect(Math.abs(center[1])).toBeLessThan(0.006)
    const finger = {
      tip: [0, 0, 0],
      line: Array.from({ length: 8 }, (_, i) => [0, -0.01 * (i + 1), 0]),
    }
    expect(alongFinger(finger, 0.025)[1]).toBeCloseTo(-0.025, 6)
    expect(alongFinger(finger, 0.1)[1]).toBeCloseTo(-0.1, 6)
  })
})

describe('region borders', () => {
  const skin = sheet(6, 6, 0.01)
  const count = skin.positions.length / 3

  it('gives a stray point the name of its neighbours', () => {
    const names = new Uint16Array(count).fill(2)
    names[24] = 5
    expect([...settleNames(names, skin.indices, 1)]).toEqual(Array(count).fill(2))
  })

  it('cuts triangles where two names meet and keeps the whole area', () => {
    const names = Uint16Array.from({ length: count }, (_, v) =>
      skin.positions[v * 3] < 0.0025 ? 0 : 1,
    )
    const cut = cutBorders(skin.indices, names, () => 0.5)
    const positions = extend(skin.positions, 3, cut.extra)
    const area = (indices) => {
      let sum = 0
      for (let i = 0; i < indices.length; i += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => place(positions, indices[i + k]))
        sum += ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2
      }
      return sum
    }
    expect(cut.owner.length).toBe(cut.indices.length / 3)
    expect(area(cut.indices)).toBeCloseTo(0.06 * 0.06, 8)
    // The border runs halfway between the last points of both sides: a straight line.
    cut.extra.forEach((_, i) => expect(positions[(count + i) * 3]).toBeCloseTo(0.005, 5))
  })

  it('joins three names in one point', () => {
    const cut = cutBorders(Uint32Array.of(0, 1, 2), Uint16Array.of(0, 1, 2), () => 0.5)
    expect(cut.extra).toHaveLength(5)
    expect(cut.indices.length / 3).toBe(6)
    const middle = extend(Float32Array.of(0, 0, 0, 3, 0, 0, 0, 3, 0), 3, cut.extra).slice(-3)
    expect(middle[0]).toBeCloseTo(1, 5)
    expect(middle[1]).toBeCloseTo(1, 5)
  })
})

describe('skin colour', () => {
  const skin = sheet(12, 12, 0.01)
  const count = skin.positions.length / 3

  it('softens values without losing them', () => {
    const one = new Float32Array(count)
    one[84] = 1
    const soft = diffuse(one, skin.indices, 3)
    expect(soft[84]).toBeLessThan(1)
    expect(soft[85]).toBeGreaterThan(0)
    expect(diffuse(new Float32Array(count).fill(0.4), skin.indices, 5)[0]).toBeCloseTo(0.4, 5)
  })

  it('paints lips red and spots only where they are', () => {
    const none = new Float32Array(count)
    const lips = Float32Array.from({ length: count }, (_, v) => (v === 0 ? 1 : 0))
    const { blood, pigment } = paintSkin({
      places: Float64Array.from(skin.positions),
      indices: skin.indices,
      regionOf: Array(count).fill('Somewhere'),
      zones: { lips, aureolae: none, eyelids: none },
      spots: [{ place: [0.05, 0.05, 0], size: 0.01, pigment: 0.5 }],
    })
    expect(blood[0]).toBeGreaterThan(0.8)
    expect(blood[count - 1]).toBeLessThan(0.05)
    expect(pigment[0]).toBeLessThan(0.15)
    expect(Math.max(...pigment)).toBeGreaterThan(0.4)
  })
})

describe('squeezed skin', () => {
  it('finds points that crowd together and spreads them out again', () => {
    const ball = quadBall({ steps: 10 })
    const points = Float64Array.from(ball.points)
    // Pull everything near one place together.
    const middle = place(ball.points, 40)
    for (let v = 0; v < points.length / 3; v += 1) {
      const way = place(ball.points, v).map((value, k) => value - middle[k])
      if (Math.hypot(...way) > 0.45) continue
      way.forEach((value, k) => {
        points[v * 3 + k] = middle[k] + value * 0.3
      })
    }
    const before = squeezedPoints(points, ball.points, ball.quads, 0.4).size
    expect(before).toBeGreaterThan(4)
    const target = {
      positions: Float32Array.from(ball.points),
      indices: trianglesOf(ball.quads),
    }
    const moved = relaxSqueezed({
      points,
      rest: ball.points,
      quads: ball.quads,
      target,
      free: () => true,
    })
    expect(moved).toBeGreaterThan(0)
    expect(squeezedPoints(points, ball.points, ball.quads, 0.4).size).toBeLessThan(before)
  })
})

describe('iris', () => {
  /** A flat ring that looks to the front. */
  const ring = (inner, outer) => {
    const positions = []
    for (const radius of [inner, (inner + outer) / 2, outer]) {
      for (let i = 0; i < 24; i += 1) {
        const angle = (i / 24) * Math.PI * 2
        positions.push(Math.cos(angle) * radius, Math.sin(angle) * radius, 0)
      }
    }
    return { positions: Float32Array.from(positions), indices: Uint32Array.of(0, 24, 25) }
  }

  it('knows the way around the pupil and out to the edge', () => {
    const { pattern } = irisPattern(ring(0.002, 0.006))
    expect([...pattern.slice(0, 3)]).toEqual([65535, 32768, 0])
    expect(pattern[48 * 4 + 2]).toBe(65535)
    expect(pattern[24 * 4 + 2]).toBeGreaterThan(30000)
  })

  it('is widened at its outer edge only', () => {
    const matrix = [...IDENTITY]
    matrix[12] = 0.03
    const { positions } = widenIris(ring(0.002, 0.006), matrix, 0.001)
    expect(far(positions, 0)).toBeCloseTo(0.002, 6)
    expect(far(positions, 48)).toBeCloseTo(0.007, 6)
  })

  it('has a border whose rim ends inside the eyeball', () => {
    const globe = new SphereGeometry(0.012, 48, 32)
    const ball = {
      positions: globe.attributes.position.array,
      indices: Uint32Array.from(globe.index.array),
    }
    const border = ring(0.0045, 0.0064)
    // It lies 0.1 mm above the ball.
    for (let i = 0; i < border.positions.length; i += 3) {
      const [x, y] = border.positions.subarray(i, i + 2)
      border.positions[i + 2] = Math.sqrt(0.0121 ** 2 - x * x - y * y)
    }
    const { positions } = pressRim(border, ball)
    const deep = (v) => Math.hypot(...positions.subarray(v * 3, v * 3 + 3))
    expect(deep(0)).toBeCloseTo(0.0121, 6)
    expect(deep(48)).toBeLessThan(0.01196)
    expect(deep(48)).toBeGreaterThan(0.0119)
  })
})

describe('hair', () => {
  it('draws the same random numbers on every run', () => {
    const [a, b] = [randomNumbers(7), randomNumbers(7)]
    const first = Array.from({ length: 50 }, a)
    expect(first).toEqual(Array.from({ length: 50 }, b))
    expect(Math.min(...first)).toBeGreaterThanOrEqual(0)
    expect(Math.max(...first)).toBeLessThan(1)
    expect(randomNumbers(8)()).not.toBe(first[0])
  })

  it('finds the rims of the lids from the inner corner outwards', () => {
    // A sheet of skin in front of the eye, open in the form of an almond.
    const hole = (x, y) => Math.abs(x) < 0.013 && Math.abs(y) < 0.005 * (1 - (x / 0.013) ** 2)
    const skin = sheet(120, 80, 0.0005, (x, y) => !hole(x, y))
    for (const side of [1, -1]) {
      const eye = { center: [side * 0.03, 1.6, 0.05], radius: 0.012 }
      const placed = {
        ...skin,
        positions: skin.positions.map(
          (value, i) => value + eye.center[i % 3] + (i % 3 === 2) * 0.012,
        ),
      }
      const { upper, lower } = lidRims(placed, eye)
      expect(upper.length).toBeGreaterThan(40)
      const middle = (line) => line[Math.floor(line.length / 2)]
      expect(middle(upper)[1] - eye.center[1]).toBeCloseTo(0.005, 3)
      expect(middle(lower)[1] - eye.center[1]).toBeCloseTo(-0.005, 3)
      for (const line of [upper, lower]) {
        expect(Math.abs(line[0][0])).toBeLessThan(Math.abs(line.at(-1)[0]))
      }
    }
  })

  /** A round head with ears at its sides and hair on its upper half. */
  function head() {
    const center = [0, 1.6, 0]
    const ball = quadBall({ radius: 0.09, center, steps: 28 })
    const positions = Float32Array.from(ball.points)
    const indices = trianglesOf(ball.quads)
    const count = positions.length / 3
    const regionOf = Array.from({ length: count }, (_, v) => {
      const [x, y] = place(positions, v)
      const isEar = Math.abs(x) > 0.08 && y < 1.61
      return isEar ? `Helix.${x > 0 ? 'l' : 'r'}` : 'Head'
    })
    const zone = Float32Array.from({ length: count }, (_, v) => {
      const [, y, z] = place(positions, v)
      return y > 1.61 || (z < 0 && y > 1.57) ? 1 : 0
    })
    return {
      center,
      body: {
        skin: { positions, indices, normals: smoothNormals(positions, indices) },
        regionOf,
        open: new Uint8Array(count).fill(255),
        zones: { head: zone, pubic: new Float32Array(count) },
        eyes: {
          l: { center: [0.03, 1.6, 0.06], radius: 0.012 },
          r: { center: [-0.03, 1.6, 0.06], radius: 0.012 },
        },
        shoulders: { l: [0.17, 1.38, 0], r: [-0.17, 1.38, 0] },
      },
    }
  }

  it.each(['man', 'woman'])('grows out of the skin and lies on it (%s)', (name) => {
    const { center, body } = head()
    const parts = growHair(name, body, { many: 0.4 })
    const hairs = parts.find((part) => part.name === 'Hairs of head').shape
    const count = hairs.positions.length / 3
    expect(count).toBeGreaterThan(500)
    expect(hairs.pattern.length).toBe(count * 4)
    expect(hairs.detail.length).toBe(count * 4)
    expect(Math.max(...hairs.indices)).toBeLessThan(count)
    let roots = 0
    for (let v = 0; v < count; v += 1) {
      const height = far(hairs.positions, v, center) - 0.09
      // Half the width of a ribbon may dip into the round head.
      expect(height).toBeGreaterThan(-0.002)
      expect(height).toBeLessThan(0.05)
      // Every ribbon has a number of its own, which is never 0.
      expect(hairs.pattern[v * 4 + 1]).toBeGreaterThan(0)
      if (hairs.pattern[v * 4] === 0 && height < 0.001) roots += 1
    }
    expect(roots).toBeGreaterThan(80)
  })

  it('leaves out hairs without skin to grow on', () => {
    const { body } = head()
    const names = growHair('woman', body, { many: 0.2 }).map((part) => part.name)
    expect(names).toContain('Hairs of head')
    expect(names).not.toContain('Pubic hairs')
    expect(names).not.toContain('Hairs of eyebrow.l')
  })
})

describe('corners of the eyes', () => {
  // A flat face with a square opening of 12 mm in front of an eyeball of 12 mm radius.
  const face = sheet(60, 60, 0.001, (x, y) => Math.abs(x) > 0.006 || Math.abs(y) > 0.006)
  const count = face.positions.length / 3
  const eyes = { l: { center: [0, 0, -0.013], radius: 0.012 } }
  const skin = {
    ...face,
    normals: smoothNormals(face.positions, face.indices),
    detail: new Uint8Array(count * 4).fill(255),
    pattern: new Uint16Array(count * 4),
    triangleOwner: Uint16Array.from({ length: face.indices.length / 3 }, (_, t) => t % 3),
  }
  const closed = closeLids(skin, eyes)
  const added = Array.from({ length: closed.positions.length / 3 - count }, (_, i) => count + i)

  it('lead a strip from the rim of the lids straight back into the eyeball', () => {
    expect(added.length).toBe(4 * 12)
    for (const v of added) {
      expect(far(closed.positions, v, eyes.l.center)).toBeLessThan(0.0115)
      // Seen from the front it hides behind the lids: it never reaches into the opening.
      const [x, y, z] = place(closed.positions, v)
      expect(Math.max(Math.abs(x), Math.abs(y))).toBeGreaterThan(0.006)
      expect(z).toBeLessThan(-0.0007)
      expect(Math.hypot(...place(closed.normals, v))).toBeCloseTo(1, 5)
    }
    // Two triangles for every edge of the opening, in the region of the lid they start from.
    expect(closed.indices.length - face.indices.length).toBe(4 * 12 * 2 * 3)
    expect(closed.triangleOwner.length).toBe(closed.indices.length / 3)
    expect(face.positions.length).toBe(count * 3)
  })

  it('leave a skin without a gap as it is', () => {
    expect(closeLids(skin, { l: { center: [0, 0, -0.5], radius: 0.012 } })).toBe(skin)
  })
})

describe('ridges of a bent finger', () => {
  it('go on without a gap on the inner side of the joints', () => {
    const joints = [
      [0, 0, 0],
      [0, -0.04, 0.004],
      [0, -0.064, 0.014],
      [0, -0.08, 0.026],
    ]
    const digit = { joints, pattern: 'whorl', opens: false, palmar: [0, 0, 1], side: 'l' }
    // A line along the inner side of the finger, 8 mm from its axis at the joints.
    const inside = [joints[0], ...joints.slice(1).map(([x, y, z]) => [x, y + 0.003, z + 0.0075])]
    inside[0] = [0, 0, 0.008]
    const places = []
    for (let i = 0; i + 1 < inside.length; i += 1) {
      for (let t = 0; t < 1; t += 0.02) {
        places.push(inside[i].map((value, k) => value + (inside[i + 1][k] - value) * t))
      }
    }
    const pattern = padPattern(
      'Palmar surfaces of digits of hand.l',
      {
        positions: Float32Array.from(places.flat()),
        pattern: Uint16Array.from(places.flatMap(() => [1, 65535, 0, 0])),
      },
      { digits: [{ ...digit, toe: false }], fields: [] },
    )
    const way = (v) => ((pattern[v * 4 + 2] / 65535) * 2 - 1) * REACH
    for (let v = 1; v < places.length; v += 1) {
      const step = Math.hypot(...places[v].map((value, k) => value - places[v - 1][k]))
      expect((way(v) - way(v - 1)) / step).toBeGreaterThan(0.3)
      expect((way(v) - way(v - 1)) / step).toBeLessThan(2.6)
    }
    // The last crease is where the way changes its sign.
    expect(way(0)).toBeLessThan(-0.05)
    expect(way(places.length - 1)).toBeGreaterThan(0.01)
  })
})
