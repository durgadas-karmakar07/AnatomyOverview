import { describe, expect, it } from 'vitest'
import { addLatin, cleanName, findTerm, parseTa2 } from '../pipeline/models/latin.js'

const csv = [
  '\uFEFF',
  '"TA2ID;English;Latin;Français;Español;Portugues;Italiano;Parsi"',
  '"1360;Femur;Os femoris;Fémur;Fémur;Fêmur;Femore;ران"',
  '"2901;Stomach;Gaster;Estomac;Estómago;Estômago;Stomaco;معده"',
  '"3000;Accessory parotid gland;Glandula parotidea accessoria;;;;;"',
  '"4000;Body;Corpus;;;;;"',
  '"4001;Body;Truncus;;;;;"',
].join('\n')

const terms = parseTa2(csv)

describe('TA2 Latin names', () => {
  it('reads the English and Latin columns', () => {
    expect(terms.get('femur')).toEqual([{ id: '1360', latin: 'Os femoris' }])
  })

  it('refuses a file with other columns', () => {
    expect(() => parseTa2('"ID;Name;Other"\n"1;A;B"')).toThrow(/unexpected columns/)
  })

  it('cleans names only where the meaning stays the same', () => {
    expect(cleanName('(Accessory parotid gland)')).toBe('Accessory parotid gland')
    expect(cleanName("Central canal'")).toBe('Central canal')
    expect(cleanName('Insula*')).toBe('Insula')
    expect(cleanName('Adductor longus (insertion)')).toBe('Adductor longus (insertion)')
  })

  it('finds a term by name, ignoring case', () => {
    expect(findTerm('femur', terms).latin).toBe('Os femoris')
    expect(findTerm('(Accessory parotid gland)', terms).latin).toBe('Glandula parotidea accessoria')
  })

  it('gives no term to attachment areas or ambiguous names', () => {
    expect(findTerm('Femur (insertion)', terms)).toBeNull()
    expect(findTerm('Body', terms)).toBeNull()
  })

  it('adds latin and ta2 fields and records the source', () => {
    const index = {
      version: 1,
      structures: [
        { id: 'femur-left', name: 'Femur' },
        { id: 'stomach', name: 'Stomach', latin: 'old' },
        { id: 'adductor-longus-insertion', name: 'Adductor longus (insertion)', latin: 'old' },
      ],
    }
    const source = { name: 'TA2', revision: 'abc' }
    const { index: out, missing } = addLatin(index, terms, source)
    expect(out.structures[0]).toEqual({
      id: 'femur-left',
      name: 'Femur',
      latin: 'Os femoris',
      ta2: '1360',
    })
    expect(out.structures[1].latin).toBe('Gaster')
    expect(out.structures[2].latin).toBeUndefined()
    expect(out.sources.latin).toEqual(source)
    expect(missing).toEqual(['Adductor longus (insertion)'])
  })
})
