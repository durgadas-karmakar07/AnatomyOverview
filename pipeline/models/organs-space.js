// Room for organs: a grid of small cells over a part of the body that says which cells are free
// (the inside of the skull, the inside of the belly) and how far every place is from the walls.
// Used to fit organs from other scans into the man without running through his own parts.

/** Marks a cell that belongs to no room. */
const FAR = 1e20

/**
 * An empty grid.
 * @param {{ min: number[], max: number[] }} box in metres
 * @param {number} cell size of a cell in metres
 */
export function gridOver({ min, max }, cell) {
  const size = [0, 1, 2].map((axis) => Math.ceil((max[axis] - min[axis]) / cell) + 1)
  return { min: [...min], cell, size, step: [1, size[0], size[0] * size[1]] }
}

const cellsOf = ({ size }) => size[0] * size[1] * size[2]

/** Number of the cell a place lies in, or -1 outside the grid. */
export function cellAt({ min, cell, size, step }, x, y, z) {
  const i = Math.round((x - min[0]) / cell)
  const j = Math.round((y - min[1]) / cell)
  const k = Math.round((z - min[2]) / cell)
  if (i < 0 || j < 0 || k < 0 || i >= size[0] || j >= size[1] || k >= size[2]) return -1
  return i + j * step[1] + k * step[2]
}

/** The middle of a cell. */
export function placeOf({ min, cell, size, step }, index) {
  const k = Math.floor(index / step[2])
  const j = Math.floor((index - k * step[2]) / step[1])
  const i = index % size[0]
  return [min[0] + i * cell, min[1] + j * cell, min[2] + k * cell]
}

/** Marks every cell that a surface runs through. */
export function markSurface(
  grid,
  { positions: p, indices },
  marks = new Uint8Array(cellsOf(grid)),
) {
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [indices[i] * 3, indices[i + 1] * 3, indices[i + 2] * 3]
    const u = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]]
    const v = [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]]
    const longest = Math.max(
      Math.hypot(...u),
      Math.hypot(...v),
      Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2]),
    )
    // Points closer together than half a cell leave no gap in the wall.
    const parts = Math.max(1, Math.ceil(longest / (grid.cell * 0.5)))
    for (let s = 0; s <= parts; s += 1) {
      for (let t = 0; t <= parts - s; t += 1) {
        const [f, g] = [s / parts, t / parts]
        const cell = cellAt(
          grid,
          p[a] + u[0] * f + v[0] * g,
          p[a + 1] + u[1] * f + v[1] * g,
          p[a + 2] + u[2] * f + v[2] * g,
        )
        if (cell >= 0) marks[cell] = 1
      }
    }
  }
  return marks
}

/** Squared distances along one line of cells to the nearest marked ones (lower envelope). */
function alongLine(values, count, out, places, borders) {
  let last = 0
  places[0] = 0
  borders[0] = -FAR
  borders[1] = FAR
  for (let q = 1; q < count; q += 1) {
    const crossing = () => {
      const at = places[last]
      return (values[q] + q * q - (values[at] + at * at)) / (2 * q - 2 * at)
    }
    while (last > 0 && crossing() <= borders[last]) last -= 1
    const cross = crossing()
    if (cross <= borders[last]) {
      places[last] = q
      borders[last + 1] = FAR
      continue
    }
    last += 1
    places[last] = q
    borders[last] = cross
    borders[last + 1] = FAR
  }
  last = 0
  for (let q = 0; q < count; q += 1) {
    while (borders[last + 1] < q) last += 1
    out[q] = (q - places[last]) ** 2 + values[places[last]]
  }
}

/** Distance in metres from the middle of every cell to that of the nearest marked cell. */
export function distances(grid, marks) {
  const { size, step, cell } = grid
  const field = Float32Array.from(marks, (mark) => (mark ? 0 : FAR))
  const longest = Math.max(...size)
  const [line, out] = [new Float64Array(longest), new Float64Array(longest)]
  const [places, borders] = [new Int32Array(longest + 1), new Float64Array(longest + 2)]
  for (let axis = 0; axis < 3; axis += 1) {
    const [one, other] = [0, 1, 2].filter((k) => k !== axis)
    for (let a = 0; a < size[one]; a += 1) {
      for (let b = 0; b < size[other]; b += 1) {
        const start = a * step[one] + b * step[other]
        for (let q = 0; q < size[axis]; q += 1) line[q] = field[start + q * step[axis]]
        alongLine(line, size[axis], out, places, borders)
        for (let q = 0; q < size[axis]; q += 1) field[start + q * step[axis]] = out[q]
      }
    }
  }
  return field.map((value) => Math.sqrt(Math.min(value, FAR)) * cell)
}

/** The cells that can be reached from a place without entering a cell for which `shut` is true. */
export function reachable(grid, start, shut) {
  const { size, step } = grid
  const seen = new Uint8Array(cellsOf(grid))
  const first = cellAt(grid, ...start)
  if (first < 0 || shut(first)) throw new Error('the room has no free place at its start')
  const queue = [first]
  seen[first] = 1
  while (queue.length) {
    const at = queue.pop()
    const k = Math.floor(at / step[2])
    const j = Math.floor((at - k * step[2]) / step[1])
    const i = at % size[0]
    const go = (next) => {
      if (seen[next] || shut(next)) return
      seen[next] = 1
      queue.push(next)
    }
    if (i > 0) go(at - 1)
    if (i < size[0] - 1) go(at + 1)
    if (j > 0) go(at - step[1])
    if (j < size[1] - 1) go(at + step[1])
    if (k > 0) go(at - step[2])
    if (k < size[2] - 1) go(at + step[2])
  }
  return seen
}

/**
 * The room around a place that lies behind walls.
 * @param {object} grid
 * @param {Uint8Array} walls marked cells
 * @param {number[]} start a place inside the room, further than `shut` from the walls
 * @param {number} shut openings narrower than twice this, in metres, count as closed
 * @returns {Float32Array} metres from the edge of the room: above 0 inside, below 0 outside
 */
export function roomInside(grid, walls, start, shut) {
  const toWall = distances(grid, walls)
  const core = reachable(grid, start, (cell) => toWall[cell] <= shut)
  const toCore = distances(grid, core)
  const inside = Uint8Array.from(walls, (wall, i) => (!wall && toCore[i] <= shut ? 1 : 0))
  const outside = inside.map((value) => 1 - value)
  const [within, beyond] = [distances(grid, outside), distances(grid, inside)]
  const half = grid.cell / 2
  return within.map((value, i) => (inside[i] ? value - half : half - beyond[i]))
}

/** The value of a field at a place, blended between the eight cells around it. */
export function valueAt(grid, field, x, y, z) {
  const { min, cell, size, step } = grid
  const place = [(x - min[0]) / cell, (y - min[1]) / cell, (z - min[2]) / cell]
  const base = place.map((value, axis) => Math.min(size[axis] - 2, Math.max(0, Math.floor(value))))
  const share = place.map((value, axis) => Math.min(1, Math.max(0, value - base[axis])))
  const first = base[0] + base[1] * step[1] + base[2] * step[2]
  let sum = 0
  for (let corner = 0; corner < 8; corner += 1) {
    const [a, b, c] = [corner & 1, (corner >> 1) & 1, corner >> 2]
    const weight =
      (a ? share[0] : 1 - share[0]) * (b ? share[1] : 1 - share[1]) * (c ? share[2] : 1 - share[2])
    sum += weight * field[first + a + b * step[1] + c * step[2]]
  }
  return sum
}

/** The direction in which a field grows, of length 1 (or 0 where it is flat). */
export function slopeAt(grid, field, x, y, z) {
  const h = grid.cell
  const slope = [
    valueAt(grid, field, x + h, y, z) - valueAt(grid, field, x - h, y, z),
    valueAt(grid, field, x, y + h, z) - valueAt(grid, field, x, y - h, z),
    valueAt(grid, field, x, y, z + h) - valueAt(grid, field, x, y, z - h),
  ]
  const length = Math.hypot(...slope) || 1
  return slope.map((value) => value / length)
}
