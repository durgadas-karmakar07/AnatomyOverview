import { describe, expect, it } from 'vitest'
import { sectionsIn } from '../src/components/sections.js'
import { layoutPage, sheetPage } from '../src/diagram/layout.js'
import { mainGroup, notesFor, subjectsOf } from '../src/diagram/sheet.js'

const part = (id, parent, more) => [id, { id, name: id, parent, ...more }]
const index = {
  byId: new Map([
    part('circulation', null),
    part('heart', 'circulation', { hasContent: true, wikidata: 'Q1' }),
    part('left-ventricle', 'heart', { hasContent: true, wikidata: 'Q2' }),
    part('right-ventricle', 'heart', { hasContent: true, wikidata: 'Q3' }),
    part('septum', 'heart'),
    part('arteries', 'circulation', { hasContent: true, wikidata: 'Q4' }),
    part('coronary-artery', 'arteries', { about: 'Q5' }),
    part('femur-left', null, { side: 'left', hasContent: true, wikidata: 'Q6' }),
    part('femur-right', null, { side: 'right', hasContent: true, wikidata: 'Q6' }),
  ]),
}
const places = (count) => Array.from({ length: count }, (_, i) => [i, 0])
const seen = (counts) => ({
  cells: new Map(Object.entries(counts).map(([id, count]) => [id, places(count)])),
})
const names = (subjects) => subjects.map(({ id }) => id)

describe('What a study sheet is about', () => {
  it('takes the chosen parts, left and right once', () => {
    const view = { first: ['femur-left', 'femur-right', 'septum'], seen: seen({}) }
    // The septum has no text of its own, so the heart tells about it.
    expect(names(subjectsOf(index, view))).toEqual(['femur-left', 'heart'])
    expect(subjectsOf(index, view)[0].path).toBe('content/Q6.json')
  })

  it('finds the group that most of the picture belongs to', () => {
    const cells = { 'left-ventricle': 40, 'right-ventricle': 35, 'coronary-artery': 25 }
    expect(mainGroup(index, seen(cells).cells)).toBe('heart')
    expect(names(subjectsOf(index, { seen: seen(cells) }))).toEqual(['heart'])
    expect(mainGroup(index, seen({ 'femur-left': 5, heart: 5 }).cells)).toBeNull()
    expect(subjectsOf(index, { seen: seen({}) })).toEqual([])
  })

  it('uses the texts of a few parts in focus', () => {
    const focus = { ids: ['left-ventricle', 'coronary-artery'] }
    const subjects = subjectsOf(index, { focus, seen: seen({ heart: 9 }) })
    expect(subjects.map(({ path }) => path)).toEqual(['content/Q2.json', 'content/Q5.json'])
  })

  it('finds the notes about both sides of a label, newest first', () => {
    const notes = {
      'femur-right': { text: 'right', at: 5 },
      heart: { text: 'pump', at: 9 },
      septum: { text: 'not in the picture', at: 10 },
    }
    const found = notesFor(notes, index, [{ id: 'heart' }], [{ id: 'femur-left', side: 'left' }])
    expect(found.map(({ text }) => text)).toEqual(['pump', 'right'])
  })
})

describe('Sections of a text', () => {
  const file = {
    sections: {
      overview: { basic: { blocks: [1] }, mbbs: { blocks: [2] } },
      function: { mbbs: { blocks: [3] } },
    },
  }

  it('gives those of the study mode with their names', () => {
    expect(sectionsIn(file, 'basic')).toEqual({
      mode: 'basic',
      sections: [{ key: 'overview', label: 'Overview', blocks: [1] }],
    })
    expect(sectionsIn(file, 'mbbs').sections).toHaveLength(2)
  })

  it('says when only the other mode has a text', () => {
    const { mode, sections } = sectionsIn(
      { sections: { function: file.sections.function } },
      'basic',
    )
    expect(mode).toBe('mbbs')
    expect(sections[0].label).toBe('Function')
  })
})

describe('The picture on a sheet', () => {
  const measure = (text, size) => text.length * size * 0.5
  const content = {
    title: 'Heart',
    subtitle: 'Man, front view',
    notes: ['Sources'],
    aspect: 1.2,
    items: [{ id: 'a', name: 'Left ventricle', u: 0.6, v: 0.5 }],
    latin: false,
  }

  it('has no title and no notes of its own', () => {
    const { shapes } = layoutPage(sheetPage(1.2), { ...content, mode: 'names' }, measure)
    expect(shapes.filter(({ kind }) => kind === 'text').map(({ text }) => text)).toEqual([
      'Left ventricle',
    ])
  })

  it('uses the whole width without labels', () => {
    const page = sheetPage(1.2)
    const named = layoutPage(page, { ...content, mode: 'names' }, measure)
    const plain = layoutPage(page, { ...content, mode: 'none' }, measure)
    expect(plain.shapes).toEqual([])
    expect(plain.picture.width).toBeGreaterThanOrEqual(named.picture.width)
  })
})
