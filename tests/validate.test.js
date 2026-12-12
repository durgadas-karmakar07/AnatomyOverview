import { describe, expect, it } from 'vitest'
import { BUDGETS, validate, validateContent } from '../pipeline/models/validate.js'

const files = new Map([
  ['models/skeleton.glb', 3_000_000],
  ['structures.json', 10_000],
])

const good = {
  firstView: ['models/skeleton.glb'],
  structures: [
    {
      id: 'skeletal-system',
      system: 'skeletal',
      kind: 'part',
      parent: null,
      children: ['femur-left'],
    },
    {
      id: 'femur-left',
      system: 'skeletal',
      kind: 'bone',
      parent: 'skeletal-system',
      children: [],
      mesh: { file: 'models/skeleton.glb', node: 'Femur.l' },
    },
  ],
}

describe('validate', () => {
  it('passes a consistent index within budget', () => {
    expect(validate(good, files)).toEqual([])
  })

  it('reports missing ids, systems and duplicates', () => {
    const index = {
      structures: [{ system: 'skeletal' }, { id: 'a', system: '' }, { id: 'a', system: 'x' }],
    }
    const problems = validate(index, files)
    expect(problems).toContain(
      'entry 0: missing or invalid id (lowercase letters, digits and hyphens)',
    )
    expect(problems).toContain('"a": missing system')
    expect(problems.some((p) => p.includes('duplicate id'))).toBe(true)
  })

  it('reports broken parent, child and mesh references', () => {
    const index = {
      structures: [
        { id: 'a', system: 's', parent: 'missing', children: ['b'] },
        { id: 'b', system: 's', parent: null, mesh: { file: 'models/none.glb', node: 'B' } },
      ],
    }
    const problems = validate(index, files)
    expect(problems).toContain('"a": parent "missing" does not exist')
    expect(problems).toContain('"a": child "b" names another parent')
    expect(problems).toContain('"b": mesh file "models/none.glb" does not exist')
  })

  it('checks systems, model files and part names', () => {
    const index = {
      systems: [
        { id: 'skeletal', models: { desktop: 'models/skeleton.glb', phone: 'models/x.glb' } },
      ],
      structures: [
        good.structures[1],
        { ...good.structures[1], id: 'femur-copy' },
        { id: 'tibia-left', system: 'skeletal', mesh: { file: 'models/skeleton.glb', node: 'T' } },
        { id: 'heart', system: 'cardiac' },
      ],
    }
    const nodes = new Map([['models/skeleton.glb', new Set(['Femur.l'])]])
    const problems = validate(index, files, nodes)
    expect(problems).toContain('system "skeletal": phone model "models/x.glb" does not exist')
    expect(problems).toContain('"femur-copy": same part as "femur-left"')
    expect(problems).toContain('"tibia-left": part "T" is not in models/skeleton.glb')
    expect(problems).toContain('"heart": unknown system "cardiac"')
  })

  it('reports files and first view over budget', () => {
    const big = new Map([['models/big.glb', BUDGETS.fileBytes + 1]])
    const index = { firstView: ['models/big.glb'], structures: [] }
    const problems = validate(index, big)
    expect(problems.some((p) => p.startsWith('models/big.glb'))).toBe(true)
    expect(problems.some((p) => p.startsWith('first view'))).toBe(true)
  })
})

describe('validateContent', () => {
  const index = {
    structures: [
      { id: 'femur-left', wikidata: 'Q1', hasContent: true },
      { id: 'femur-right', wikidata: 'Q1', hasContent: true },
      { id: 'tibia-left', wikidata: 'Q2', hasContent: false },
    ],
  }
  const source = {
    name: 'English Wikipedia',
    url: 'https://en.wikipedia.org/w/index.php?title=A&oldid=1',
    licence: 'CC BY-SA 4.0',
    revision: 1,
    importedAt: '2026-12-11',
  }
  const content = () => ({
    version: 1,
    id: 'Q1',
    structures: ['femur-left', 'femur-right'],
    sources: { enwiki: source },
    sections: {
      overview: {
        mbbs: { source: 'enwiki', heading: null, blocks: [{ type: 'p', text: 'Text.' }] },
      },
    },
    facts: {},
  })

  it('passes a complete content file', () => {
    expect(validateContent(index, new Map([['content/Q1.json', content()]]))).toEqual([])
  })

  it('needs a source with licence and revision for every section', () => {
    const bad = content()
    bad.sources.enwiki = { ...source, licence: '' }
    bad.sections.overview.basic = { source: 'simplewiki', blocks: [{ type: 'h', text: 'Only' }] }
    const problems = validateContent(index, new Map([['content/Q1.json', bad]]))
    expect(problems).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/source "enwiki" has no licence/),
        expect.stringMatching(/overview\.basic: source "simplewiki" is not listed/),
        expect.stringMatching(/overview\.basic: has no text/),
      ]),
    )
  })

  it('keeps hasContent and the listed structures in step', () => {
    const problems = validateContent(index, new Map())
    expect(problems).toContain('"femur-left": hasContent is true but no content file lists it')
    const wrongId = { ...content(), structures: ['tibia-left'] }
    expect(validateContent(index, new Map([['content/Q1.json', wrongId]]))).toEqual(
      expect.arrayContaining([expect.stringMatching(/"tibia-left" has Wikidata id Q2/)]),
    )
  })

  it('refuses other file names and unknown facts', () => {
    const facts = content()
    facts.facts.arterialSupply = {
      source: 'wikidata',
      items: [{ wikidata: 'Q5', name: 'Artery', ids: ['missing'] }],
    }
    const problems = validateContent(
      index,
      new Map([
        ['content/femur.json', content()],
        ['content/Q1.json', facts],
      ]),
    )
    expect(problems).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/content\/femur\.json: content files are named/),
        expect.stringMatching(/fact "arterialSupply" has no listed source/),
        expect.stringMatching(/unknown structure "missing"/),
      ]),
    )
  })
})
