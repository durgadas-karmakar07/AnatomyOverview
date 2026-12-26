// Ways through the body for the moving picture of a disease page. Vessels, nerves, airways and
// the gut are tubes: the points of their surfaces are gathered into a net of places, and the
// shortest way along that net is where germs, cells and clots travel. No three.js in here, so
// everything can be tested with plain numbers. Places are [x, y, z] in metres.

/** Edge of the boxes that surface points are gathered in. */
const CELL = 0.008
/** Tubes that do not touch are still joined over a gap of this size, at a high price. */
const REACH = 0.045
const GAP_PRICE = 4
/** Changing from one tube to another that touches it: a branch, or a vessel beside it. */
const CHANGE_PRICE = 1.7
/** Large vessels are preferred, as roads are over footpaths. */
const MAIN_PRICE = 0.45

const cellKey = (ix, iy, iz) => ((ix + 512) * 1024 + (iy + 512)) * 1024 + (iz + 512)
const cellOf = (value, size) => Math.floor(value / size)

export const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
export const between = (a, b, share) => a.map((value, i) => value + (b[i] - value) * share)

/**
 * Makes a net from tubes.
 * @param {{ id: string, points: ArrayLike<number>, main?: boolean }[]} tubes the surface points
 *   of each part, three numbers per point; `main` marks the large trunks, which are cheaper to
 *   travel and are joined to each other over small gaps first
 * @param {{ cell?: number, reach?: number }} options
 * @returns {{ places: number[][], tubes: number[], ids: string[], links: Map<number, number>[] }}
 *   places with the tube each lies on, and for every place its neighbours and what the way
 *   there costs
 */
export function makeNet(tubes, { cell = CELL, reach = REACH } = {}) {
  const places = []
  const owners = []
  const boxes = new Map()
  tubes.forEach(({ points }, tube) => {
    const own = new Map()
    for (let i = 0; i + 2 < points.length; i += 3) {
      const x = points[i]
      const y = points[i + 1]
      const z = points[i + 2]
      const key = cellKey(cellOf(x, cell), cellOf(y, cell), cellOf(z, cell))
      let sum = own.get(key)
      if (!sum) own.set(key, (sum = [0, 0, 0, 0]))
      sum[0] += x
      sum[1] += y
      sum[2] += z
      sum[3] += 1
    }
    for (const [key, [x, y, z, count]] of own) {
      if (!boxes.has(key)) boxes.set(key, [])
      boxes.get(key).push(places.length)
      places.push([x / count, y / count, z / count])
      owners.push(tube)
    }
  })

  const isMain = owners.map((tube) => Boolean(tubes[tube].main))
  const links = places.map(() => new Map())
  const link = (a, b, cost) => {
    if (cost >= (links[a].get(b) ?? Infinity)) return
    links[a].set(b, cost)
    links[b].set(a, cost)
  }
  places.forEach((place, a) => {
    eachNear(boxes, place, cell, (b) => {
      if (b <= a) return
      const far = distance(place, places[b])
      const price = isMain[a] && isMain[b] ? MAIN_PRICE : 1
      if (owners[a] === owners[b]) link(a, b, far * price)
      else if (far < cell * 1.5) link(a, b, far * CHANGE_PRICE * price)
    })
  })
  if (tubes.some(({ main }) => main)) bridge(places, links, reach, link, isMain)
  bridge(places, links, reach, link)
  return { places, tubes: owners, ids: tubes.map(({ id }) => id), links }
}

/** Calls `then` for everything in the box of a place and the 26 around it. */
function eachNear(boxes, [x, y, z], size, then) {
  const [ix, iy, iz] = [cellOf(x, size), cellOf(y, size), cellOf(z, size)]
  for (let dx = -1; dx <= 1; dx += 1) {
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dz = -1; dz <= 1; dz += 1) {
        for (const item of boxes.get(cellKey(ix + dx, iy + dy, iz + dz)) ?? []) then(item)
      }
    }
  }
}

/**
 * The pieces of a net that hang together: for every place the number of its piece. With `only`,
 * the net of just those places; the others get -1.
 */
function piecesOf(links, only) {
  const piece = new Int32Array(links.length).fill(-1)
  const counts = (i) => !only || only[i]
  let count = 0
  for (let start = 0; start < links.length; start += 1) {
    if (piece[start] >= 0 || !counts(start)) continue
    const open = [start]
    piece[start] = count
    while (open.length) {
      for (const next of links[open.pop()].keys()) {
        if (piece[next] >= 0 || !counts(next)) continue
        piece[next] = count
        open.push(next)
      }
    }
    count += 1
  }
  return { piece, count }
}

/** Joins pieces of the net where they come closest to each other, if that is near enough. */
function bridge(places, links, reach, link, only) {
  const { piece, count } = piecesOf(links, only)
  if (count < 2) return
  const boxes = new Map()
  places.forEach((place, i) => {
    if (piece[i] < 0) return
    const key = cellKey(...place.map((value) => cellOf(value, reach)))
    if (!boxes.has(key)) boxes.set(key, [])
    boxes.get(key).push(i)
  })
  const closest = new Map()
  places.forEach((place, a) => {
    if (piece[a] < 0) return
    eachNear(boxes, place, reach, (b) => {
      if (piece[b] <= piece[a]) return
      const far = distance(place, places[b])
      if (far > reach) return
      const key = piece[a] * count + piece[b]
      if (far < (closest.get(key)?.far ?? Infinity)) closest.set(key, { a, b, far })
    })
  })
  const price = only ? 1 : GAP_PRICE
  for (const { a, b, far } of closest.values()) link(a, b, far * price)
}

/** The place of a net closest to a point: { node, far }, or null for an empty net. */
export function nearestNode(net, point) {
  let best = null
  net.places.forEach((place, node) => {
    const far = distance(place, point)
    if (!best || far < best.far) best = { node, far }
  })
  return best
}

/** A queue that always gives back the cheapest entry first. */
class CheapestFirst {
  heap = []

  push(cost, node) {
    const { heap } = this
    heap.push([cost, node])
    let i = heap.length - 1
    while (i > 0) {
      const up = (i - 1) >> 1
      if (heap[up][0] <= heap[i][0]) break
      ;[heap[up], heap[i]] = [heap[i], heap[up]]
      i = up
    }
  }

  pop() {
    const { heap } = this
    const first = heap[0]
    const last = heap.pop()
    if (heap.length) {
      heap[0] = last
      let i = 0
      for (;;) {
        const left = 2 * i + 1
        const right = left + 1
        let least = i
        if (left < heap.length && heap[left][0] < heap[least][0]) least = left
        if (right < heap.length && heap[right][0] < heap[least][0]) least = right
        if (least === i) break
        ;[heap[least], heap[i]] = [heap[i], heap[least]]
        i = least
      }
    }
    return first
  }

  get size() {
    return this.heap.length
  }
}

/** Everything that can be reached from a place: what it costs, and the place before each. */
function reachFrom(net, from, to = -1) {
  const cost = new Map([[from, 0]])
  const before = new Map()
  const done = new Set()
  const queue = new CheapestFirst()
  queue.push(0, from)
  while (queue.size) {
    const [, node] = queue.pop()
    if (done.has(node)) continue
    done.add(node)
    if (node === to) break
    for (const [next, price] of net.links[node]) {
      const total = cost.get(node) + price
      if (total >= (cost.get(next) ?? Infinity)) continue
      cost.set(next, total)
      before.set(next, node)
      queue.push(total, next)
    }
  }
  return { before, done }
}

function trace(before, from, to) {
  const way = [to]
  while (way[0] !== from) way.unshift(before.get(way[0]))
  return way
}

/** The cheapest way between two places of a net, as their numbers, or null without one. */
export function shortestWay(net, from, to) {
  const { before, done } = reachFrom(net, from, to)
  return done.has(to) ? trace(before, from, to) : null
}

/** How far around a place the wall of a wide tube is looked for, to find its middle. */
const WALL = 0.02
const SLICE = 0.006

/** Moves the places of a way from the wall of each tube to its middle. */
function middleOf(net, way) {
  return way.map((node, i) => {
    const place = net.places[node]
    const ahead = net.places[way[Math.min(way.length - 1, i + 2)]]
    const behind = net.places[way[Math.max(0, i - 2)]]
    const length = distance(ahead, behind) || 1
    const along = ahead.map((value, axis) => (value - behind[axis]) / length)
    const sum = [0, 0, 0]
    let count = 0
    net.places.forEach((other, j) => {
      if (net.tubes[j] !== net.tubes[node]) return
      const dx = other[0] - place[0]
      const dy = other[1] - place[1]
      const dz = other[2] - place[2]
      if (Math.abs(dx) > WALL || Math.abs(dy) > WALL || Math.abs(dz) > WALL) return
      if (Math.abs(dx * along[0] + dy * along[1] + dz * along[2]) > SLICE) return
      sum[0] += other[0]
      sum[1] += other[1]
      sum[2] += other[2]
      count += 1
    })
    return count ? sum.map((value) => value / count) : place
  })
}

/**
 * The ways through a net from the place nearest to a point: a function that takes a goal and
 * gives { way, off }, the way to the closest place that can be reached and how far that is from
 * the goal. Null for an empty net.
 */
export function waysFrom(net, from) {
  const start = nearestNode(net, from)
  if (!start) return null
  const { before, done } = reachFrom(net, start.node)
  return (goal) => {
    let best = null
    for (const node of done) {
      const off = distance(net.places[node], goal)
      if (!best || off < best.off) best = { node, off }
    }
    return { way: middleOf(net, trace(before, start.node, best.node)), off: best.off }
  }
}

/** The length of a way in metres. */
export function lengthOf(way) {
  let length = 0
  for (let i = 1; i < way.length; i += 1) length += distance(way[i - 1], way[i])
  return length
}

/** The same way with places at equal steps, so that things move along it at an even pace. */
export function evenly(way, step) {
  const length = lengthOf(way)
  if (way.length < 2 || !length) return way.slice(0, 1)
  const count = Math.max(2, Math.round(length / step) + 1)
  const out = []
  let part = 1
  let passed = 0
  for (let i = 0; i < count; i += 1) {
    const wanted = (length * i) / (count - 1)
    while (part < way.length - 1 && passed + distance(way[part - 1], way[part]) < wanted) {
      passed += distance(way[part - 1], way[part])
      part += 1
    }
    const piece = distance(way[part - 1], way[part]) || 1
    out.push(between(way[part - 1], way[part], Math.min(1, (wanted - passed) / piece)))
  }
  return out
}

/** Rounds the corners of a way; its two ends stay where they are. */
export function smoothWay(way, { step = 0.008, rounds = 6 } = {}) {
  let out = evenly(way, step)
  for (let round = 0; round < rounds; round += 1) {
    const last = out
    out = last.map((place, i) =>
      i === 0 || i === last.length - 1
        ? place
        : place.map((value, axis) => (last[i - 1][axis] + 2 * value + last[i + 1][axis]) / 4),
    )
  }
  return evenly(out, step)
}

/** Joins ways into one, without the places where they meet twice. */
export function joinWays(ways) {
  const out = []
  for (const way of ways) {
    for (const place of way ?? []) {
      if (!out.length || distance(out.at(-1), place) > 1e-6) out.push(place)
    }
  }
  return out
}

/** A soft arc through the open, for a way that no tube of the model leads along. */
export function softArc(from, to, { lift = 0.25, step = 0.01 } = {}) {
  const length = distance(from, to)
  if (length < 1e-6) return [from]
  const count = Math.max(3, Math.round(length / step))
  const middle = between(from, to, 0.5)
  // The arc leans to the front of the body, where it can be seen.
  const top = [middle[0], middle[1] + length * lift * 0.35, middle[2] + length * lift]
  return Array.from({ length: count + 1 }, (_, i) => {
    const share = i / count
    return between(between(from, top, share), between(top, to, share), share)
  })
}

/** The place at a share (0 to 1) of an evenly spaced way. */
export function placeAt(way, share) {
  if (way.length === 1) return way[0]
  const at = Math.min(1, Math.max(0, share)) * (way.length - 1)
  const part = Math.min(way.length - 2, Math.floor(at))
  return between(way[part], way[part + 1], at - part)
}
