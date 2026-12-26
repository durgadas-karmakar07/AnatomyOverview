import { describe, expect, it } from 'vitest'
import { chooseLabels, placeInside } from '../src/diagram/labels.js'
import { PAGES, layoutPage, screenPage, wrap } from '../src/diagram/layout.js'
import { winAnsi, writePdf } from '../src/diagram/pdf.js'
import { titleOf, viewpointOf } from '../src/activities/diagram/diagramState.js'

const measure = (text, size) => text.length * size * 0.5

const square = (left, top, size) =>
  Array.from({ length: size * size }, (_, i) => [left + (i % size), top + Math.floor(i / size)])

const part = (id, more) => [id, { id, name: id.replace(/-(left|right)$/, ''), ...more }]
const index = {
  byId: new Map([
    part('femur-left', { side: 'left', latin: 'Os femoris', hasContent: true }),
    part('femur-right', { side: 'right', latin: 'Os femoris', hasContent: true }),
    part('sacrum', { latin: 'Os sacrum' }),
    part('patella'),
  ]),
  layerParts: new Map([['skeleton', 4]]),
}
const seen = {
  columns: 20,
  rows: 40,
  aspect: 0.5,
  crop: { x: 0, y: 0, width: 1, height: 1 },
  cells: new Map([
    ['femur-left', square(12, 10, 5)],
    ['femur-right', square(2, 10, 6)],
    ['sacrum', square(8, 2, 5)],
    ['patella', square(5, 25, 1)],
    ['unknown', square(0, 0, 9)],
  ]),
}

describe('Labels of a diagram', () => {
  it('points well inside what is seen of a part', () => {
    expect(placeInside(square(4, 4, 5))).toEqual([6, 6])
    // The middle of a ring is not on the ring, the label is.
    const ring = square(0, 0, 7).filter(([x, y]) => Math.max(Math.abs(x - 3), Math.abs(y - 3)) > 1)
    expect(ring).toContainEqual(placeInside(ring))
  })

  it('names the largest parts first, and left and right only once', () => {
    const labels = chooseLabels(seen, index, { most: 2 })
    expect(labels.map(({ name }) => name)).toEqual(['sacrum', 'femur'])
    expect(chooseLabels(seen, index, { most: 9 })).toHaveLength(3)
  })

  it('spreads the labels of pairs over both sides', () => {
    const many = Array.from({ length: 6 }, (_, i) => `bone${i}`)
    const both = many.flatMap((name, i) => [
      [`${name}-left`, square(13, i * 6, 4)],
      [`${name}-right`, square(3, i * 6, 4)],
    ])
    const parts = new Map(both.map(([id]) => part(id)))
    const labels = chooseLabels(
      { columns: 20, rows: 40, cells: new Map(both) },
      { byId: parts },
      { most: 9 },
    )
    expect(labels.filter(({ u }) => u < 0.5)).toHaveLength(3)
    expect(labels).toHaveLength(6)
  })

  it('always names the chosen parts', () => {
    const labels = chooseLabels(seen, index, { most: 1, first: ['patella'] })
    expect(labels.map(({ id }) => id)).toEqual(['patella'])
    const left = chooseLabels(seen, index, { most: 9, first: ['femur-left'] })
    expect(left.map(({ id }) => id)).not.toContain('femur-right')
  })
})

describe('The page of a diagram', () => {
  const content = {
    title: 'Skeleton',
    subtitle: 'Man, front view',
    notes: ['A note about the sources that is long enough to need more than one line. '.repeat(3)],
    aspect: 0.5,
    items: chooseLabels(seen, index, { most: 9 }),
    mode: 'names',
    latin: false,
  }

  it('breaks long names and cuts very long ones', () => {
    expect(wrap('deep branch of radial nerve', 12, (t) => t.length)).toEqual([
      'deep branch',
      'of radial',
      'nerve',
    ])
    expect(wrap('a b c d e f', 1, (t) => t.length, 2)).toEqual(['a', 'b c d e f…'])
  })

  it.each([
    ['A4', PAGES.a4],
    ['PNG', PAGES.picture],
    ['a phone', screenPage(375, 600)],
    ['a desktop', screenPage(700, 720)],
  ])('keeps everything on the page: %s', (_, page) => {
    const { picture, shapes } = layoutPage(page, content, measure)
    expect(picture.width / picture.height).toBeCloseTo(0.5)
    expect(picture.width).toBeGreaterThan(40)
    for (const shape of shapes.filter(({ kind }) => kind === 'text')) {
      const wide = measure(shape.text, shape.size)
      const left = shape.align === 'end' ? shape.x - wide : shape.x
      expect(left).toBeGreaterThanOrEqual(0)
      expect(left + wide).toBeLessThanOrEqual(page.width + 0.5)
      expect(shape.y).toBeLessThanOrEqual(page.height)
    }
    // No label lies over the picture.
    for (const shape of shapes.filter(({ id }) => id)) {
      if (shape.align === 'end') expect(shape.x).toBeLessThan(picture.x)
      else expect(shape.x).toBeGreaterThan(picture.x + picture.width)
    }
    const words = shapes.filter(({ kind }) => kind === 'text').map(({ text }) => text)
    expect(words).toContain('sacrum')
  })

  it('writes numbers for the self-test and Latin for MBBS', () => {
    const texts = (more) =>
      layoutPage(PAGES.a4, { ...content, ...more }, measure)
        .shapes.filter(({ kind }) => kind === 'text')
        .map(({ text }) => text)
    expect(texts({ mode: 'numbers' })).toEqual(expect.arrayContaining(['1', '2', '3']))
    expect(texts({ mode: 'numbers' })).not.toContain('sacrum')
    expect(texts({ latin: true })).toEqual(expect.arrayContaining(['Os sacrum', 'patella']))
  })

  it('writes a PDF whose table points at its objects', () => {
    const layout = layoutPage(PAGES.a4, content, measure)
    const jpeg = { bytes: new Uint8Array([255, 216, 255, 217]), width: 1, height: 1 }
    const black = [0, 0, 0]
    const colours = { paper: [255, 255, 255], ink: black, soft: black, line: black, accent: black }
    const file = writePdf([layout], jpeg, { colours, measure, title: 'Café – 1' })
    const text = Buffer.from(file).toString('latin1')
    expect(text.startsWith('%PDF-1.4')).toBe(true)
    expect(text.endsWith('%%EOF\n')).toBe(true)
    const table = Number(/startxref\n(\d+)/.exec(text)[1])
    expect(text.slice(table, table + 4)).toBe('xref')
    const starts = [...text.slice(table).matchAll(/^(\d{10}) 00000 n/gm)].map(([, at]) =>
      Number(at),
    )
    starts.forEach((start, i) => expect(text.slice(start)).toMatch(new RegExp(`^${i + 1} 0 obj`)))
    expect(winAnsi('é–ő')).toEqual([233, 150, 111])
  })
})

describe('The title of a diagram', () => {
  it('names the layers, the parts or the disease', () => {
    const layers = { skeleton: { visible: true } }
    expect(titleOf({ layers, focus: null, index })).toBe('Skeleton')
    expect(titleOf({ layers, focus: { ids: ['sacrum', 'patella'] }, index })).toBe(
      'sacrum and patella',
    )
    expect(titleOf({ layers, focus: null, index, disease: { name: 'Gout' } })).toBe('Gout')
  })

  it('says from where the camera looks', () => {
    const at = (azimuth, polar = 1.5) => viewpointOf({ azimuth, polar })
    expect(at(0)).toBe('front view')
    expect(at(Math.PI / 2)).toBe('left side')
    expect(at(-Math.PI / 2)).toBe('right side')
    expect(at(3 * Math.PI)).toBe('back view')
    expect(at(0, 0.2)).toBe('from above')
  })
})
