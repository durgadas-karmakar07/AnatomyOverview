// Finds the landmarks of a body from its skin alone: fingertips, the line through the middle
// of each finger, wrist, elbow and shoulder. Everything is read from distances measured along
// the surface, so it works for any body in the anatomical position.

/** Neighbours of every point, with the length of the edge to each. */
export function surfaceGraph(positions, indices) {
  const count = positions.length / 3
  const neighbours = Array.from({ length: count }, () => [])
  const seen = new Set()
  const link = (a, b) => {
    const key = a < b ? a * count + b : b * count + a
    if (seen.has(key)) return
    seen.add(key)
    const length = Math.hypot(
      positions[a * 3] - positions[b * 3],
      positions[a * 3 + 1] - positions[b * 3 + 1],
      positions[a * 3 + 2] - positions[b * 3 + 2],
    )
    neighbours[a].push([b, length])
    neighbours[b].push([a, length])
  }
  for (let i = 0; i < indices.length; i += 3) {
    link(indices[i], indices[i + 1])
    link(indices[i + 1], indices[i + 2])
    link(indices[i + 2], indices[i])
  }
  return neighbours
}

/** Distance along the edges from the nearest of the start points, up to a limit. */
export function surfaceDistance(graph, starts, limit = Infinity) {
  const distance = new Float64Array(graph.length).fill(Infinity)
  const heap = []
  const push = (point, value) => {
    let at = heap.length
    heap.push([value, point])
    while (at) {
      const up = (at - 1) >> 1
      if (heap[up][0] <= heap[at][0]) break
      ;[heap[up], heap[at]] = [heap[at], heap[up]]
      at = up
    }
  }
  const pop = () => {
    const top = heap[0]
    const last = heap.pop()
    if (heap.length) {
      heap[0] = last
      for (let at = 0; ;) {
        let low = at
        for (const child of [2 * at + 1, 2 * at + 2]) {
          if (child < heap.length && heap[child][0] < heap[low][0]) low = child
        }
        if (low === at) break
        ;[heap[low], heap[at]] = [heap[at], heap[low]]
        at = low
      }
    }
    return top
  }
  for (const start of starts) {
    distance[start] = 0
    push(start, 0)
  }
  while (heap.length) {
    const [value, point] = pop()
    if (value > distance[point]) continue
    for (const [next, length] of graph[point]) {
      const there = value + length
      if (there < distance[next] && there <= limit) {
        distance[next] = there
        push(next, there)
      }
    }
  }
  return distance
}

/**
 * Ends of the body: points farther from the start than everything around them, where going
 * anywhere farther means coming back by at least `persistence` metres first.
 */
export function surfaceEnds(graph, distance, persistence) {
  const order = [...distance.keys()]
    .filter((point) => distance[point] < Infinity)
    .sort((a, b) => distance[b] - distance[a])
  const root = new Int32Array(graph.length).fill(-1)
  const find = (point) => {
    let at = point
    while (root[at] !== at) {
      root[at] = root[root[at]]
      at = root[at]
    }
    return at
  }
  const ends = []
  for (const point of order) {
    const tops = new Set()
    for (const [next] of graph[point]) if (root[next] >= 0) tops.add(find(next))
    if (!tops.size) {
      root[point] = point
      continue
    }
    // Two peaks meet here: the lower one is an end only if it rose high enough.
    const [highest, ...lower] = [...tops].sort((a, b) => distance[b] - distance[a])
    root[point] = highest
    for (const top of lower) {
      if (distance[top] - distance[point] >= persistence) {
        ends.push({ point: top, meets: point, height: distance[top] - distance[point] })
      }
      root[top] = highest
    }
  }
  const last = find(order[0])
  ends.push({ point: last, meets: null, height: Infinity })
  return ends
}

/**
 * The line through the middle of a limb, from its end inwards: the centre of the ring of
 * points at each distance from the end.
 */
export function middleLine(positions, distance, step, from, to) {
  const rings = []
  for (let at = from; at <= to; at += step) {
    const sum = [0, 0, 0]
    let count = 0
    const members = []
    for (let point = 0; point < distance.length; point += 1) {
      if (Math.abs(distance[point] - at) > step / 2) continue
      members.push(point)
      count += 1
      for (let axis = 0; axis < 3; axis += 1) sum[axis] += positions[point * 3 + axis]
    }
    if (!count) continue
    const center = sum.map((value) => value / count)
    const radius =
      members.reduce(
        (total, point) =>
          total + Math.hypot(...center.map((value, axis) => value - positions[point * 3 + axis])),
        0,
      ) / count
    rings.push({ at, center, radius, count })
  }
  return rings
}

/**
 * The five fingers of one hand, thumb first: the tip and the line through the middle of each,
 * from the tip to where it joins its neighbours.
 * @param {1 | -1} side 1 for the left hand (x > 0)
 */
export function findFingers(shape, graph, fromChest, ends, side) {
  const { positions } = shape
  const x = (point) => positions[point * 3] * side
  const tips = ends
    .filter(({ point, height }) => x(point) > 0.2 && height > 0.018)
    .sort((a, b) => fromChest[b.point] - fromChest[a.point])
    .slice(0, 5)
    .map(({ point }) => point)
  if (tips.length !== 5) throw new Error(`found ${tips.length} fingertips`)
  // The thumb is nearest to the chest; the others follow from the outside to the body.
  tips.sort((a, b) => fromChest[a] - fromChest[b])
  const [thumb, ...rest] = tips
  rest.sort((a, b) => x(b) - x(a))
  return [thumb, ...rest].map((tip) => {
    const fromTip = surfaceDistance(graph, [tip], 0.13)
    const rings = middleLine(positions, fromTip, 0.004, 0.006, 0.11)
    // A finger ends where the ring suddenly grows, because it runs into the hand.
    const width = rings.slice(3, 7).reduce((sum, ring) => sum + ring.radius, 0) / 4
    const web = rings.findIndex((ring, i) => i > 6 && ring.radius > width * 1.45)
    const line = rings.slice(0, web)
    return {
      tip: [0, 1, 2].map((axis) => positions[tip * 3 + axis]),
      line: line.map((ring) => ring.center),
      length: line.at(-1).at,
      width,
    }
  })
}

/** The place a given way back from the tip along a finger, going on straight past its base. */
export function alongFinger({ tip, line }, way) {
  const path = [tip, ...line]
  let left = way
  for (let i = 1; i < path.length; i += 1) {
    const step = Math.hypot(...path[i].map((value, axis) => value - path[i - 1][axis]))
    if (step >= left) {
      return path[i].map(
        (value, axis) => path[i - 1][axis] + ((value - path[i - 1][axis]) * left) / step,
      )
    }
    left -= step
  }
  const [from, to] = [path.at(-7), path.at(-2)]
  const span = Math.hypot(...to.map((value, axis) => value - from[axis]))
  return path.at(-1).map((value, axis) => value + ((to[axis] - from[axis]) / span) * left)
}
