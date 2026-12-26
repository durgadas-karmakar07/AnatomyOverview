import { describe, expect, it } from 'vitest'
import { KINDS, kindOf, withKinds } from '../pipeline/content/kinds.js'
import { validateContent } from '../pipeline/models/validate.js'
import { textOwner } from '../src/viewer/content.js'

describe('articles about a kind of structure', () => {
  it('are found by the name of a part', () => {
    expect(kindOf('Distal phalanx of second finger of hand')).toBe('Phalanx bone')
    expect(kindOf('Dorsum of foot')).toBe('Foot')
    expect(kindOf('Heel region')).toBe('Heel')
    expect(kindOf('Lateral part of longitudinal arch of foot')).toBe('Arches of the foot')
    expect(kindOf('Left common carotid artery')).toBe('Common carotid artery')
    expect(kindOf('Nucleus pulposus L4-L5')).toBe('Intervertebral disc')
    expect(kindOf('Vertebra T12')).toBe('Thoracic vertebrae')
    expect(kindOf('Hairs of vestibule of nose')).toBe('Nasal hair')
  })

  it('take the special row before the general one', () => {
    expect(kindOf('Deep infrapatellar bursa')).toBe('Knee bursae')
    expect(kindOf('Subtendinous calcaneal bursa')).toBe('Synovial bursa')
    expect(kindOf('Posterior region of knee')).toBe('Popliteal fossa')
  })

  it('are not guessed for other parts', () => {
    expect(kindOf('Culmen')).toBeNull()
    expect(kindOf('Middle hepatic vein')).toBeNull()
    expect(KINDS.every(([title, fits]) => title && fits instanceof RegExp && !fits.global)).toBe(
      true,
    )
  })
})

describe('texts of a body', () => {
  const structures = [
    { id: 'femur-left', name: 'Femur', hasContent: true, wikidata: 'Q1', about: 'Q9' },
    { id: 'palm-left', name: 'Palm', hasContent: false },
    { id: 'culmen', name: 'Culmen', hasContent: false, about: 'Q9' },
    {
      id: 'deltoid-muscle-left',
      name: 'Deltoid muscle',
      system: 'muscular',
      kind: 'muscle',
      hasContent: true,
      wikidata: 'Q2',
    },
    {
      id: 'acromial-part-of-deltoid-muscle-left',
      name: 'Acromial part of deltoid muscle',
      system: 'muscular',
      kind: 'muscle',
      parent: 'deltoid-muscle-left',
      hasContent: false,
    },
    { id: 'deltoid-insertion', name: 'Deltoid muscle (insertion)', hasContent: false },
    {
      id: 'deltoid-origin',
      name: 'Acromial part of deltoid muscle (origin 1)',
      hasContent: false,
    },
  ]
  const files = new Set(['Q1', 'Q2', 'Q3'])
  const done = withKinds(structures, new Map([['Hand', 'Q3']]), files)
  const about = Object.fromEntries(done.map((s) => [s.id, s.about]))

  it('stay as they are where a part has its own', () => {
    expect(about['femur-left']).toBeUndefined()
    expect(about['deltoid-muscle-left']).toBeUndefined()
  })

  it('come from the kind, or from the muscle that is attached there', () => {
    expect(about['palm-left']).toBe('Q3')
    expect(about['deltoid-insertion']).toBe('Q2')
    expect(about['deltoid-origin']).toBe('Q2')
    expect(about.culmen).toBeUndefined()
  })

  it('are shown before those of a wider structure', () => {
    const byId = new Map([
      ['hand', { id: 'hand', hasContent: true, wikidata: 'Q5' }],
      ['palm', { id: 'palm', hasContent: false, about: 'Q3', parent: 'hand' }],
      ['crease', { id: 'crease', hasContent: false, parent: 'palm' }],
    ])
    expect(textOwner({ byId }, 'crease').about).toBe('Q3')
    expect(textOwner({ byId }, 'hand').about).toBeUndefined()
  })

  it('need a content file, and none of their own', () => {
    const problems = (structure) =>
      validateContent(
        { structures: [{ id: 'palm-left', hasContent: false, ...structure }] },
        new Map(),
      )
    expect(problems({ about: 'Q3' }).join()).toContain('Q3, which has no content file')
    expect(problems({ about: 'Q3', hasContent: true }).join()).toContain('text of its own')
    expect(problems({})).toEqual([])
  })
})
