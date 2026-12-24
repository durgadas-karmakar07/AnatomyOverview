import { describe, expect, it } from 'vitest'
import { diseaseSection, matchPlaces, placesInText } from '../pipeline/content/diseases.js'
import { validateDiseases } from '../pipeline/models/validate.js'
import { colourKeyFor, partAlpha } from '../src/viewer/colours.js'
import { textOwner } from '../src/viewer/content.js'
import { withEyes } from '../src/viewer/layers.js'

const structures = [
  { id: 'lungs', name: 'Lungs', system: 'visceral', wikidata: 'Q1' },
  { id: 'heart', name: 'Heart', system: 'cardiovascular' },
  { id: 'regions-of-human-body', name: 'Regions of human body', system: 'regions' },
]

describe('disease pages', () => {
  it('sorts article headings into the sections of a page', () => {
    expect(diseaseSection('Signs and symptoms')).toBe('signs')
    expect(diseaseSection('Pathophysiology')).toBe('mechanism')
    expect(diseaseSection('Management')).toBe('treatment')
    expect(diseaseSection('History')).toBeNull()
  })

  it('matches places by Wikidata id, then by name', () => {
    const places = [
      { wikidata: 'Q1', label: 'lung' },
      { wikidata: 'Q9', label: 'human heart' },
      { wikidata: 'Q8', label: 'blood' },
    ]
    const found = matchPlaces(places, structures)
    expect(found.ids).toEqual(['lungs', 'heart'])
    expect(found.unmatched.map((place) => place.label)).toEqual(['blood'])
  })

  it('finds whole organ names in an introduction, and skin only on its own', () => {
    expect(placesInText('It attacks the lung. A skin test helps.', structures)).toEqual(['lungs'])
    expect(placesInText('Heartburn is something else.', structures)).toEqual([])
    expect(placesInText('It mainly affects the skin.', structures)).toEqual([
      'regions-of-human-body',
    ])
  })

  it('reports a page without a source and an unlisted page', () => {
    const page = {
      structures: ['nope'],
      sources: {},
      sections: { overview: { mbbs: { source: 'enwiki', blocks: [{ type: 'p', text: 'x' }] } } },
    }
    const pages = new Map([
      ['diseases/index.json', { groups: [], pages: [] }],
      ['diseases/Q5.json', page],
    ])
    const problems = validateDiseases({ structures }, pages).join('\n')
    expect(problems).toContain('not in diseases/index.json')
    expect(problems).toContain('structure "nope" does not exist')
    expect(problems).toContain('source is not listed')
  })
})

describe('eyes, hair and text of the parts', () => {
  it('colours the eye and hair, and keeps the clear parts of the eye clear', () => {
    const colour = (id) => colourKeyFor({ id, system: 'nervous' }, new Map())
    expect(colour('iris-left')).toBe('iris')
    expect(colour('hairs-of-head')).toBe('hair')
    expect(partAlpha(colour('cornea-left'))).toBeLessThan(0.2)
    expect(partAlpha(colour('sclera-left'))).toBe(1)
  })

  it('brings the eyes along with the skin and the muscles only', () => {
    expect(withEyes(['skin'])).toEqual(['skin', 'sense'])
    expect(withEyes(['skeleton'])).toEqual(['skeleton'])
  })

  it('falls back to the structure a part belongs to for its text', () => {
    const byId = new Map([
      ['heart', { id: 'heart', hasContent: true }],
      ['valve', { id: 'valve', parent: 'heart' }],
      ['alone', { id: 'alone' }],
    ])
    expect(textOwner({ byId }, 'valve').id).toBe('heart')
    expect(textOwner({ byId }, 'alone')).toBeNull()
  })
})
