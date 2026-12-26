import { BufferGeometry, Group, Mesh } from 'three'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { prepare, samplesOf } from '../src/viewer/diseaseAhead.js'
import { stainedMaterial } from '../src/viewer/diseaseStain.js'
import { materialsFor } from '../src/viewer/materials.js'

const part = (layer) => ({ layer, meshes: [new Mesh(new BufferGeometry())] })
const parts = new Map([
  ['liver', part('digestive')],
  ['stomach', part('digestive')],
])
const index = {
  colours: new Map([
    ['liver', 'liver'],
    ['stomach', 'liver'],
  ]),
}
const plan = {
  layers: ['skin', 'digestive'],
  groups: [
    { parts: ['liver', 'stomach'], glass: false },
    { parts: ['liver', 'missing'], glass: true },
  ],
}

beforeAll(() => {
  vi.stubGlobal('window', {
    matchMedia: () => ({ matches: false }),
    screen: { width: 1280, height: 800 },
  })
})

describe('getting the next step ready', () => {
  it('takes every stained material once, the same one the step will use', () => {
    const samples = samplesOf(plan, parts, index.colours)
    expect(samples).toHaveLength(2)
    const plain = materialsFor('digestive').get('liver', 'focus', { detail: false, pattern: false })
    expect(samples.some(({ material }) => material === stainedMaterial(plain, 1, true))).toBe(true)
  })

  it('compiles them with the layers that are not on screen yet', () => {
    const root = new Group()
    const compiled = []
    const gl = { compileAsync: (each) => Promise.resolve(compiled.push(each)) }
    const state = {
      parts,
      index,
      models: { visceral: { layers: new Map([['digestive', root]]) } },
      layers: { skin: { visible: true }, digestive: { visible: false } },
    }
    prepare(plan, state, { gl })
    expect(compiled).toHaveLength(2)
    expect(compiled).toContain(root)
  })
})
