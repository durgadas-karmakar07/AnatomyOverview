// Finer quads after Catmull and Clark: every quad becomes four, and the surface rounds off
// smoothly. The control points are first moved so that the smooth surface still runs through
// the places the points had, otherwise fingers and lids would come out too thin.

/** Who touches whom in a closed quad mesh. */
function relations(quads, count) {
  const faces = quads.length / 4
  const edgeOf = new Map()
  const ends = []
  const sides = []
  const faceEdges = new Uint32Array(quads.length)
  for (let c = 0; c < quads.length; c += 1) {
    const a = quads[c]
    const b = quads[c % 4 === 3 ? c - 3 : c + 1]
    const key = a < b ? a * count + b : b * count + a
    let edge = edgeOf.get(key)
    if (edge === undefined) {
      edge = ends.length / 2
      edgeOf.set(key, edge)
      ends.push(a, b)
      sides.push(-1, -1)
    }
    faceEdges[c] = edge
    const face = c >> 2
    if (sides[edge * 2] < 0) sides[edge * 2] = face
    else if (sides[edge * 2 + 1] < 0) sides[edge * 2 + 1] = face
    else throw new Error('three faces meet in one edge')
  }
  const valence = new Uint32Array(count)
  const open = new Uint8Array(count)
  for (let e = 0; e < ends.length; e += 2) {
    valence[ends[e]] += 1
    valence[ends[e + 1]] += 1
    if (sides[e + 1] < 0) {
      open[ends[e]] = 1
      open[ends[e + 1]] = 1
    }
  }
  return { faces, count, quads, faceEdges, ends, sides, valence, open }
}

/** One step finer: points of the old mesh first, then one per edge, then one per face. */
function step(relation) {
  const { faces, count, quads, faceEdges, ends } = relation
  const edges = ends.length / 2
  const next = new Uint32Array(faces * 16)
  for (let f = 0; f < faces; f += 1) {
    for (let c = 0; c < 4; c += 1) {
      const before = faceEdges[f * 4 + ((c + 3) % 4)]
      next.set(
        [quads[f * 4 + c], count + faceEdges[f * 4 + c], count + edges + f, count + before],
        f * 16 + c * 4,
      )
    }
  }
  return { quads: next, count: count + edges + faces }
}

/** Values at the finer points, halfway and in the middle: for zones and other plain numbers. */
export function spread(relation, values, width = 1) {
  const { faces, count, quads, ends } = relation
  const edges = ends.length / 2
  const out = new Float32Array((count + edges + faces) * width)
  out.set(values.subarray(0, count * width))
  for (let e = 0; e < edges; e += 1) {
    for (let k = 0; k < width; k += 1) {
      out[(count + e) * width + k] =
        (values[ends[e * 2] * width + k] + values[ends[e * 2 + 1] * width + k]) / 2
    }
  }
  for (let f = 0; f < faces; f += 1) {
    for (let k = 0; k < width; k += 1) {
      let sum = 0
      for (let c = 0; c < 4; c += 1) sum += values[quads[f * 4 + c] * width + k]
      out[(count + edges + f) * width + k] = sum / 4
    }
  }
  return out
}

/** Places of the finer points on the rounded surface. */
function round(relation, places) {
  const { faces, count, quads, ends, sides, valence, open } = relation
  const edges = ends.length / 2
  const out = new Float64Array((count + edges + faces) * 3)
  const faceAt = (count + edges) * 3
  for (let f = 0; f < faces; f += 1) {
    for (let k = 0; k < 3; k += 1) {
      let sum = 0
      for (let c = 0; c < 4; c += 1) sum += places[quads[f * 4 + c] * 3 + k]
      out[faceAt + f * 3 + k] = sum / 4
    }
  }
  const around = new Float64Array(count * 3)
  const across = new Float64Array(count * 3)
  const border = new Float64Array(count * 3)
  for (let e = 0; e < edges; e += 1) {
    const [a, b] = [ends[e * 2], ends[e * 2 + 1]]
    const [f, g] = [sides[e * 2], sides[e * 2 + 1]]
    for (let k = 0; k < 3; k += 1) {
      const middle = (places[a * 3 + k] + places[b * 3 + k]) / 2
      const between = g < 0 ? middle : (out[faceAt + f * 3 + k] + out[faceAt + g * 3 + k]) / 2
      out[(count + e) * 3 + k] = (middle + between) / 2
      around[a * 3 + k] += middle
      around[b * 3 + k] += middle
      if (g < 0) {
        border[a * 3 + k] += middle
        border[b * 3 + k] += middle
      }
    }
  }
  for (let f = 0; f < faces; f += 1) {
    for (let c = 0; c < 4; c += 1) {
      for (let k = 0; k < 3; k += 1) across[quads[f * 4 + c] * 3 + k] += out[faceAt + f * 3 + k]
    }
  }
  for (let v = 0; v < count; v += 1) {
    const n = valence[v]
    for (let k = 0; k < 3; k += 1) {
      const at = v * 3 + k
      if (open[v]) out[at] = (places[at] + border[at] / 2) / 2
      else out[at] = (across[at] / n + (2 * around[at]) / n + (n - 3) * places[at]) / n
    }
  }
  return out
}

/** Where the points of a mesh end up when it is made finer without end. */
function limit(relation, places) {
  const { faces, count, quads, ends, valence, open } = relation
  const near = new Float64Array(count * 3)
  const far = new Float64Array(count * 3)
  for (let e = 0; e < ends.length; e += 2) {
    const [a, b] = [ends[e] * 3, ends[e + 1] * 3]
    for (let k = 0; k < 3; k += 1) {
      near[a + k] += places[b + k]
      near[b + k] += places[a + k]
    }
  }
  for (let f = 0; f < faces; f += 1) {
    for (let c = 0; c < 4; c += 1) {
      const across = quads[f * 4 + ((c + 2) % 4)] * 3
      for (let k = 0; k < 3; k += 1) far[quads[f * 4 + c] * 3 + k] += places[across + k]
    }
  }
  const out = new Float64Array(count * 3)
  for (let v = 0; v < count; v += 1) {
    const n = valence[v]
    for (let k = 0; k < 3; k += 1) {
      const at = v * 3 + k
      out[at] = open[v] ? places[at] : (n * n * places[at] + 4 * near[at] + far[at]) / (n * (n + 5))
    }
  }
  return out
}

/** The way out of the body at every point. */
function outwards(quads, places) {
  const normals = new Float64Array(places.length)
  for (let q = 0; q < quads.length; q += 4) {
    const [a, b, c, d] = [quads[q] * 3, quads[q + 1] * 3, quads[q + 2] * 3, quads[q + 3] * 3]
    const u = [0, 1, 2].map((k) => places[c + k] - places[a + k])
    const v = [0, 1, 2].map((k) => places[d + k] - places[b + k])
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    for (const corner of [a, b, c, d]) for (let k = 0; k < 3; k += 1) normals[corner + k] += n[k]
  }
  for (let i = 0; i < normals.length; i += 3) {
    const length = Math.hypot(normals[i], normals[i + 1], normals[i + 2]) || 1
    for (let k = 0; k < 3; k += 1) normals[i + k] /= length
  }
  return normals
}

/**
 * @param {Uint32Array} quads
 * @param {Float64Array} places three numbers per point
 * @param {number} levels how many times every quad is cut in four
 * @param {number} rounds how closely the smooth surface runs through the given places
 * @returns {{ quads: Uint32Array, places: Float64Array, count: number,
 *   spread: (values: Float32Array, width?: number) => Float32Array,
 *   corners: (uvs: Float32Array, quadUvs: Uint32Array) => Float32Array }}
 *   spread carries numbers of the first points to all the finer ones; corners does the same
 *   for a texture map and returns two numbers for every corner of every finer quad
 */
export function finerQuads(quads, places, levels, rounds = 3) {
  const chain = [relations(quads, places.length / 3)]
  // Points move out or in only. Sideways they would crowd together and fold the surface where
  // two lines of the mesh run close to each other, as at the creases of the fingers.
  const normals = outwards(quads, places)
  const control = Float64Array.from(places)
  for (let round = 0; round < rounds; round += 1) {
    const reached = limit(chain[0], control)
    for (let i = 0; i < control.length; i += 3) {
      let short = 0
      for (let k = 0; k < 3; k += 1) short += (places[i + k] - reached[i + k]) * normals[i + k]
      for (let k = 0; k < 3; k += 1) control[i + k] += short * normals[i + k]
    }
  }
  let mesh = { quads, count: places.length / 3 }
  let now = control
  for (let level = 0; level < levels; level += 1) {
    if (level > 0) chain.push(relations(mesh.quads, mesh.count))
    now = round(chain[level], now)
    mesh = step(chain[level])
  }
  // The last points are put where they would come to lie after endless steps.
  now = limit(relations(mesh.quads, mesh.count), now)
  return {
    ...mesh,
    places: now,
    spread: (values, width = 1) =>
      chain.reduce((carried, relation) => spread(relation, carried, width), values),
    corners: (uvs, quadUvs) => {
      let corners = new Float32Array(quadUvs.length * 2)
      quadUvs.forEach((uv, c) => {
        corners[c * 2] = uvs[uv * 2]
        corners[c * 2 + 1] = uvs[uv * 2 + 1]
      })
      for (let level = 0; level < levels; level += 1) {
        const next = new Float32Array(corners.length * 4)
        for (let f = 0; f < corners.length / 8; f += 1) {
          const at = (c, k) => corners[f * 8 + (c % 4) * 2 + k]
          for (let c = 0; c < 4; c += 1) {
            for (let k = 0; k < 2; k += 1) {
              const to = f * 32 + c * 8 + k
              next[to] = at(c, k)
              next[to + 2] = (at(c, k) + at(c + 1, k)) / 2
              next[to + 4] = (at(0, k) + at(1, k) + at(2, k) + at(3, k)) / 4
              next[to + 6] = (at(c, k) + at(c + 3, k)) / 2
            }
          }
        }
        corners = next
      }
      return corners
    },
  }
}
