import { describe, expect, it } from 'vitest'
import {
  buildStructures,
  formatIndex,
  groupName,
  guessKind,
  parseObjectName,
  regionsOf,
  slugify,
} from '../pipeline/models/structures.js'

const DIV = 'Bonus collection/Regions of human body/Main divisions/'

describe('structure helpers', () => {
  it('makes lowercase hyphenated slugs', () => {
    expect(slugify('Trigeminal nerve (V)')).toBe('trigeminal-nerve-v')
    expect(slugify("Central canal'")).toBe('central-canal')
    expect(slugify('Orbital part of  inferior frontal gyrus')).toBe(
      'orbital-part-of-inferior-frontal-gyrus',
    )
  })

  it('reads the side and insertion areas from object names', () => {
    expect(parseObjectName('Femur.l', 'skeletal')).toEqual({ name: 'Femur', side: 'left' })
    expect(parseObjectName('Sacrum', 'skeletal')).toEqual({ name: 'Sacrum', side: null })
    expect(parseObjectName('Subscapularis muscle.or', 'insertions')).toEqual({
      name: 'Subscapularis muscle (origin)',
      side: 'right',
    })
    expect(parseObjectName('Internal abdominal oblique muscle.e2', 'insertions')).toEqual({
      name: 'Internal abdominal oblique muscle (insertion 2)',
      side: null,
    })
    // ".o" only marks an area in the insertions system
    expect(parseObjectName('Something.o', 'skeletal').name).toBe('Something.o')
  })

  it('names groups without their suffix', () => {
    expect(groupName('Urinary system.g')).toBe('Urinary system')
    expect(groupName('Grey matter of medulla oblongata.')).toBe('Grey matter of medulla oblongata')
  })

  it('guesses a kind from the system and name', () => {
    expect(guessKind('skeletal', 'Femur', 'MESH')).toBe('bone')
    expect(guessKind('skeletal', 'Costal cartilage', 'MESH')).toBe('part')
    expect(guessKind('cardiovascular', 'Inferior vein of left ventricle', 'CURVE')).toBe('vein')
    expect(guessKind('cardiovascular', 'Left renal artery', 'CURVE')).toBe('artery')
    expect(guessKind('nervous', 'Nucleus of trochlear nerve', 'MESH')).toBe('part')
    expect(guessKind('nervous', 'Vagus nerve (X)', 'CURVE')).toBe('nerve')
    expect(guessKind('joints', 'Arcuate popliteal ligament', 'MESH')).toBe('ligament')
    expect(guessKind('muscular', 'Abductor hallucis', 'MESH')).toBe('muscle')
    expect(guessKind('muscular', 'Tensor fasciae latae', 'MESH')).toBe('muscle')
    expect(guessKind('muscular', 'Fascia lata', 'MESH')).toBe('part')
    expect(guessKind('muscular', 'Subacromial bursa', 'MESH')).toBe('part')
    expect(guessKind('cardiovascular', 'Aortic arch', 'MESH')).toBe('artery')
    expect(guessKind('cardiovascular', 'Left ventricle', 'MESH')).toBe('part')
  })

  it('maps main divisions to coarse regions without sides', () => {
    expect(regionsOf([`${DIV}Right foot`, `${DIV}Left lower limb`, `${DIV}Trunk`])).toEqual([
      'trunk',
      'lower-limb',
    ])
    expect(regionsOf(['1: Skeletal system'])).toEqual([])
  })
})

describe('buildStructures', () => {
  const objects = [
    { name: 'Skeletal system.g', type: 'MESH', parent: null, collections: ['1: Skeletal system'] },
    {
      name: 'Bones of lower limb.g',
      type: 'FONT',
      parent: 'Skeletal system.g',
      collections: ['1: Skeletal system'],
    },
    {
      name: 'Femur.l',
      type: 'MESH',
      parent: 'Bones of lower limb.g',
      collections: ['1: Skeletal system', `${DIV}Left lower limb`],
    },
    {
      name: 'Femur.r',
      type: 'MESH',
      parent: 'Bones of lower limb.g',
      collections: ['1: Skeletal system', `${DIV}Right lower limb`],
    },
    { name: 'Head of femur.t', type: 'FONT', parent: 'Femur.r', collections: [] },
    {
      name: 'Gluteus medius muscle.el',
      type: 'MESH',
      parent: 'Head of femur.t',
      collections: ['2: Muscular insertions'],
    },
    { name: 'Unused group.g', type: 'FONT', parent: null, collections: ['1: Skeletal system'] },
    { name: '????', type: 'CURVE', parent: null, collections: ['5: Cardiovascular system'] },
  ]
  const exported = new Map([
    ['skeletal', ['Femur.l', 'Femur.r']],
    ['insertions', ['Gluteus medius muscle.el']],
    ['cardiovascular', ['????']],
  ])
  const { structures, review } = buildStructures(objects, exported)
  const byId = new Map(structures.map((s) => [s.id, s]))

  it('makes one entry per part and per used group', () => {
    expect([...byId.keys()].sort()).toEqual([
      'bones-of-lower-limb',
      'femur-left',
      'femur-right',
      'gluteus-medius-muscle-insertion-left',
      'skeletal-system',
    ])
  })

  it('links parents and children through groups, skipping labels', () => {
    expect(byId.get('femur-left').parent).toBe('bones-of-lower-limb')
    expect(byId.get('bones-of-lower-limb').children).toEqual(['femur-left', 'femur-right'])
    expect(byId.get('skeletal-system').parent).toBe(null)
  })

  it('keeps a part under the parent of its own side', () => {
    expect(byId.get('gluteus-medius-muscle-insertion-left').parent).toBe('femur-left')
  })

  it('fills mesh, kind and regions, inheriting regions from the parent', () => {
    const femur = byId.get('femur-left')
    expect(femur.mesh).toEqual({ file: 'models/skeletal-desktop.glb', node: 'Femur.l' })
    expect(femur.kind).toBe('bone')
    expect(femur.regions).toEqual(['lower-limb'])
    expect(byId.get('gluteus-medius-muscle-insertion-left').regions).toEqual(['lower-limb'])
  })

  it('leaves unreadable names out and lists them for review', () => {
    expect(review.unreadableNames).toEqual(['cardiovascular: ????'])
  })

  it('formats one structure per line as valid JSON', () => {
    const text = formatIndex({ version: 1, structures })
    expect(JSON.parse(text).structures).toEqual(structures)
    expect(text.split('\n').filter((l) => l.startsWith('    {"id"'))).toHaveLength(5)
  })
})
