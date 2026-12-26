// Chooses which parts of a picture get a label, and where each label points. Plain data.

/** The place well inside what is seen of a part: with most of its own places around it. */
export function placeInside(cells) {
  const known = new Set(cells.map(([x, y]) => `${x},${y}`))
  const middle = [0, 1].map((i) => cells.reduce((sum, cell) => sum + cell[i], 0) / cells.length)
  let best = cells[0]
  let most = -Infinity
  for (const [x, y] of cells) {
    let around = 0
    for (let dx = -2; dx <= 2; dx += 1) {
      for (let dy = -2; dy <= 2; dy += 1) if (known.has(`${x + dx},${y + dy}`)) around += 1
    }
    const score = around - 0.35 * Math.hypot(x - middle[0], y - middle[1])
    if (score > most) {
      most = score
      best = [x, y]
    }
  }
  return best
}

/** Parts with a text of their own are the ones to learn, so they come before others. */
const TOLD = 1.7

/**
 * @param {{ cells: Map<string, number[][]>, columns: number, rows: number }} seen
 * @param {{ byId: Map<string, object> }} index
 * @param {{ most: number, first?: string[] }} options `first` are parts that get a label anyway
 * @returns {{ id, name, latin, side, u, v }[]} from the top of the picture down
 */
export function chooseLabels({ cells, columns, rows }, index, { most, first = [] }) {
  const wanted = new Set(first)
  const groups = new Map()
  for (const [id, places] of cells) {
    const part = index.byId.get(id)
    if (!part) continue
    // Left and right of the same thing need one label, unless both were asked for.
    const key = wanted.has(id) ? id : part.name
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push({ id, part, places })
  }
  const asked = new Set(
    [...groups].filter(([key]) => wanted.has(key)).map(([, [{ part }]]) => part.name),
  )
  const chosen = [...groups]
    .filter(([key, [{ part }]]) => wanted.has(key) || !asked.has(part.name))
    .map(([key, members]) => {
      members.sort((a, b) => b.places.length - a.places.length)
      const [{ part, places }] = members
      const score = places.length * (part.hasContent ? TOLD : 1) * (wanted.has(key) ? 1e6 : 1)
      return { members: members.filter((each) => each.places.length * 2 > places.length), score }
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, most)
    .map(({ members }) =>
      members.map(({ id, part, places }) => {
        const [x, y] = placeInside(places)
        return {
          id,
          name: part.name,
          latin: part.latin ?? null,
          side: part.side ?? null,
          u: (x + 0.5) / columns,
          v: (y + 0.5) / rows,
        }
      }),
    )
  return balanced(chosen).sort((a, b) => a.v - b.v || a.u - b.u)
}

/** Of a pair, takes the one on the side of the picture that has fewer labels so far. */
function balanced(groups) {
  let leaning = 0
  const count = (label) => {
    leaning += label.u < 0.5 ? -1 : 1
    return label
  }
  const pairs = groups.filter((members) => members.length > 1).sort(([a], [b]) => a.v - b.v)
  return [
    ...groups.filter((members) => members.length === 1).map(([label]) => count(label)),
    ...pairs.map((members) =>
      count(members.find(({ u }) => (leaning > 0 ? u < 0.5 : u >= 0.5)) ?? members[0]),
    ),
  ]
}
