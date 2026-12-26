// Places labels beside what they name: one column on the left, one on the right, every label as
// near to the height of its part as the others allow, none over another. Used by the labels of
// the 3D view and by the diagram.

/**
 * Heights for a column of labels. Each wants to be at its own height; where they would touch,
 * the group shares the shift, so no label moves further than it must.
 * @param {{ want: number, size: number }[]} list sorted by `want`, the wished middle
 * @returns {number[]} the middle of each label
 */
export function spread(list, top, bottom, gap) {
  // Groups of labels that touch: where the first one would like to be, on average.
  const groups = []
  for (const { want, size } of list) {
    let group = { sum: want - size / 2, count: 1, height: size }
    while (groups.length) {
      const above = groups.at(-1)
      if (above.sum / above.count + above.height + gap <= group.sum / group.count) break
      groups.pop()
      group = {
        // Every label counts with the place the first of its group would have.
        sum: above.sum + group.sum - group.count * (above.height + gap),
        count: above.count + group.count,
        height: above.height + gap + group.height,
      }
    }
    groups.push(group)
  }
  const tops = []
  let at = 0
  for (const { sum, count } of groups) {
    let y = sum / count
    for (let i = 0; i < count; i += 1) {
      tops.push(y)
      y += list[at].size + gap
      at += 1
    }
  }
  // Keep the column inside its room: push down from the top, then up from the bottom.
  let least = top
  for (let i = 0; i < tops.length; i += 1) {
    tops[i] = Math.max(tops[i], least)
    least = tops[i] + list[i].size + gap
  }
  let most = bottom
  for (let i = tops.length - 1; i >= 0; i -= 1) {
    tops[i] = Math.min(tops[i], most - list[i].size)
    most = tops[i] - gap
  }
  return tops.map((y, i) => y + list[i].size / 2)
}

/** How far past the middle a point has to go before its label changes side, in pixels. */
const STICKY = 26

function sidesOf(items, box, before) {
  const xs = items.map(({ x }) => x)
  const least = Math.min(...xs)
  const most = Math.max(...xs)
  // Labels of a wide group part at its middle; those of one small part at the middle of the view.
  const middle = most - least > 60 ? (least + most) / 2 : (box.left + box.right) / 2
  const sides = new Map(
    items.map(({ id, x }) => {
      const kept = before?.get(id)
      if (kept && Math.abs(x - middle) < STICKY) return [id, kept]
      return [id, x < middle ? 'left' : 'right']
    }),
  )
  // A column that is too full gives the labels nearest to the middle to the other one.
  const room = box.bottom - box.top
  for (const side of ['left', 'right']) {
    const column = items.filter(({ id }) => sides.get(id) === side)
    column.sort((a, b) => Math.abs(b.x - middle) - Math.abs(a.x - middle))
    let height = column.reduce((sum, item) => sum + item.height + 6, 0)
    while (height > room && column.length > items.length / 2) {
      const moved = column.pop()
      height -= moved.height + 6
      sides.set(moved.id, side === 'left' ? 'right' : 'left')
    }
  }
  return sides
}

/**
 * @param {{ id: string, x: number, y: number, width: number, height: number }[]} items the point
 *   each label belongs to and the size of the label, in pixels
 * @param {{ left: number, top: number, right: number, bottom: number }} box the room for labels
 * @param {{ gap?: number, reach?: number, before?: Map<string, string> }} options `reach` is the
 *   space between the points and the column, `before` the sides of the last layout
 * @returns {Map<string, { side: string, x: number, y: number }>} the left edge and the middle
 */
export function placeLabels(items, box, { gap = 6, reach = 44, before } = {}) {
  const places = new Map()
  if (!items.length) return places
  const sides = sidesOf(items, box, before)
  for (const side of ['left', 'right']) {
    const column = items
      .filter(({ id }) => sides.get(id) === side)
      .sort((a, b) => a.y - b.y || a.x - b.x)
    if (!column.length) continue
    const list = column.map(({ y, height }) => ({ want: y, size: height }))
    const middles = spread(list, box.top, box.bottom, gap)
    const widest = Math.max(...column.map(({ width }) => width))
    const xs = column.map(({ x }) => x)
    // The edge that faces the parts is the same for the whole column.
    const edge =
      side === 'left'
        ? Math.max(Math.min(...xs) - reach, box.left + widest)
        : Math.min(Math.max(...xs) + reach, box.right - widest)
    column.forEach(({ id, width }, i) => {
      places.set(id, { side, x: side === 'left' ? edge - width : edge, y: middles[i] })
    })
  }
  return places
}
