import { describe, expect, it } from 'vitest'
import { BUDGETS, validate } from '../pipeline/models/validate.js'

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
