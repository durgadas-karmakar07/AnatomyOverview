import { describe, expect, it } from 'vitest'
import { BufferAttribute, BufferGeometry, Matrix4, Vector3 } from 'three'
import { anchorOf, facing } from '../src/viewer/anchors.js'
import { placeLabels, spread } from '../src/viewer/labelLayout.js'

const BOX = { left: 100, right: 700, top: 50, bottom: 650 }

const label = (id, x, y, height = 28) => ({ id, x, y, width: 90, height })

/** Whether two labels of the same column touch. */
function touching(items, places) {
  const boxes = items.map(({ id, width, height }) => {
    const { x, y } = places.get(id)
    return { left: x, right: x + width, top: y - height / 2, bottom: y + height / 2 }
  })
  return boxes.some((a, i) =>
    boxes.some(
      (b, j) =>
        j > i &&
        a.left < b.right &&
        b.left < a.right &&
        a.top < b.bottom - 0.01 &&
        b.top < a.bottom - 0.01,
    ),
  )
}

describe('label layout', () => {
  it('leaves labels with room at the height of their parts', () => {
    const middles = spread(
      [100, 200, 300].map((want) => ({ want, size: 20 })),
      0,
      400,
      6,
    )
    expect(middles).toEqual([100, 200, 300])
  })

  it('shares the shift between labels that would touch', () => {
    const middles = spread(
      [100, 100, 100].map((want) => ({ want, size: 20 })),
      0,
      400,
      6,
    )
    expect(middles[1]).toBeCloseTo(100)
    expect(middles[1] - middles[0]).toBeCloseTo(26)
    expect(middles[2] - middles[1]).toBeCloseTo(26)
  })

  it('keeps a column inside its room', () => {
    const middles = spread(
      [2, 3, 395].map((want) => ({ want, size: 20 })),
      0,
      400,
      6,
    )
    expect(middles[0]).toBeGreaterThanOrEqual(10)
    expect(middles[2]).toBeLessThanOrEqual(390)
  })

  it('never lays one label over another and stays in the room', () => {
    const items = Array.from({ length: 20 }, (_, i) =>
      label(`part-${i}`, 350 + 60 * Math.sin(i * 7), 300 + 40 * Math.cos(i * 5)),
    )
    const places = placeLabels(items, BOX)
    expect(places.size).toBe(20)
    expect(touching(items, places)).toBe(false)
    for (const { x, y } of places.values()) {
      expect(x).toBeGreaterThanOrEqual(BOX.left)
      expect(x + 90).toBeLessThanOrEqual(BOX.right)
      expect(y).toBeGreaterThanOrEqual(BOX.top)
      expect(y).toBeLessThanOrEqual(BOX.bottom)
    }
  })

  it('puts labels on the side of their part and keeps the side near the middle', () => {
    const items = [label('a', 300, 100), label('b', 500, 100)]
    const places = placeLabels(items, BOX)
    expect(places.get('a').side).toBe('left')
    expect(places.get('b').side).toBe('right')
    const moved = [
      label('a', 410, 100),
      label('b', 390, 100),
      label('c', 300, 200),
      label('d', 500, 200),
    ]
    const before = new Map([
      ['a', 'left'],
      ['b', 'right'],
    ])
    expect(placeLabels(moved, BOX, { before }).get('a').side).toBe('left')
    expect(placeLabels(moved, BOX).get('a').side).toBe('right')
  })
})

describe('label anchors', () => {
  const partOf = (points, normals) => {
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(points.flat()), 3))
    geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals.flat()), 3))
    return { meshes: [{ geometry, matrixWorld: new Matrix4().makeTranslation(1, 0, 0) }] }
  }

  it('ties the label to the middle of an open side and knows where it faces', () => {
    const points = [-0.1, 0, 0.1].flatMap((x) => [-0.1, 0, 0.1].map((y) => [x, y, 0]))
    const { place, out } = anchorOf(
      partOf(
        points,
        points.map(() => [0, 0, -1]),
      ),
    )
    expect(place.toArray()).toEqual([1, 0, 0])
    expect(out.z).toBeCloseTo(-1)
  })

  it('gives a part that is open all around no side', () => {
    const ways = [
      [1, 0, 0],
      [-1, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
      [0, 0, 1],
      [0, 0, -1],
    ]
    expect(anchorOf(partOf(ways, ways)).out).toBeNull()
  })

  it('fades the label of a part that turned away or lies on the far side', () => {
    const front = new Vector3(0, 1, 3)
    const back = new Vector3(0, 1, -3)
    const onBack = { place: new Vector3(0.1, 1, -0.1), out: new Vector3(0, 0, -1) }
    expect(facing(onBack, back)).toBe(1)
    expect(facing(onBack, front)).toBe(0)
    const breastbone = { place: new Vector3(0, 1.3, 0.12), out: null }
    expect(facing(breastbone, front)).toBe(1)
    expect(facing(breastbone, back)).toBe(0)
    const shin = { place: new Vector3(0.1, 0.3, -0.02), out: null }
    expect(facing(shin, front)).toBe(1)
  })
})
