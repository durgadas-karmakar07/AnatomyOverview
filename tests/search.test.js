import { describe, expect, it } from 'vitest'
import { buildIndex, compressIds, expandIds } from '../src/viewer/data.js'
import { createSearch, runSearch, searchDocuments } from '../src/viewer/search.js'

const part = (id, name, parent, extra = {}) => ({
  id,
  name,
  system: 'skeletal',
  parent,
  mesh: { node: id },
  ...extra,
})

const index = buildIndex({
  systems: [
    { id: 'skeletal', models: {} },
    { id: 'cardiovascular', models: {} },
  ],
  structures: [
    {
      id: 'skeletal-system',
      name: 'Skeletal system',
      system: 'skeletal',
      children: ['bones-of-lower-limb', 'clavicle-left'],
    },
    {
      id: 'bones-of-lower-limb',
      name: 'Bones of lower limb',
      system: 'skeletal',
      parent: 'skeletal-system',
      children: ['femur-left', 'femur-right'],
    },
    part('femur-left', 'Femur', 'bones-of-lower-limb', {
      latin: 'Os femoris',
      side: 'left',
      children: ['femur-insertion-left'],
    }),
    part('femur-right', 'Femur', 'bones-of-lower-limb', { latin: 'Os femoris', side: 'right' }),
    part('femur-insertion-left', 'Adductor longus (insertion)', 'femur-left'),
    part('clavicle-left', 'Clavicle', 'skeletal-system', {
      latin: 'Clavicula',
      side: 'left',
      synonyms: ['collarbone', 'collar bone'],
    }),
    { id: 'heart', name: 'Heart', system: 'cardiovascular', children: ['mitral-valve'] },
    part('mitral-valve', 'Mitral valve', 'heart', { system: 'cardiovascular' }),
  ],
})

const woman = buildIndex({
  systems: [{ id: 'visceral', models: {} }],
  structures: [
    { id: 'genital-systems', name: 'Genital systems', system: 'visceral', children: ['uterus'] },
    part('uterus', 'Uterus', 'genital-systems', { system: 'visceral' }),
    part('femur-left', 'Femur', undefined, { latin: 'Os femoris', side: 'left' }),
  ],
})

describe('index tree helpers', () => {
  it('lists the parts in a branch, a part counting itself', () => {
    expect(index.partsUnder('bones-of-lower-limb')).toEqual([
      'femur-left',
      'femur-insertion-left',
      'femur-right',
    ])
    expect(index.partsUnder('clavicle-left')).toEqual(['clavicle-left'])
    expect(index.roots).toEqual(['skeletal-system', 'heart'])
  })

  it('writes whole groups for short links and reads them back', () => {
    const all = index.partsUnder('bones-of-lower-limb')
    expect(compressIds(index, all)).toEqual(['bones-of-lower-limb'])
    expect(expandIds(index, ['bones-of-lower-limb'])).toEqual(all)
  })

  it('keeps a part apart from its children', () => {
    expect(compressIds(index, ['femur-left'])).toEqual(['femur-left'])
    expect(expandIds(index, ['femur-left'])).toEqual(['femur-left'])
    expect(expandIds(index, ['unknown-part'])).toEqual([])
  })
})

describe('search', () => {
  it('has a document for every part, group and layer', () => {
    const documents = searchDocuments(index)
    expect(documents.find((d) => d.id === 'bones-of-lower-limb')).toMatchObject({
      type: 'group',
      parts: 3,
      layer: 'skeleton',
    })
    expect(documents.find((d) => d.id === 'layer:heart')).toMatchObject({ type: 'layer' })
    // A layer that this body has no part of is not offered.
    expect(documents.find((d) => d.id === 'layer:brain')).toBeUndefined()
  })

  it('finds English names, Latin names and typos', async () => {
    const search = await createSearch(index)
    const ids = (query) =>
      runSearch(search, query)
        .groups.flatMap((g) => g.results)
        .map((r) => r.id)
    expect(ids('femur')).toEqual(expect.arrayContaining(['femur-left', 'femur-right']))
    expect(ids('femer')).toEqual(expect.arrayContaining(['femur-left']))
    expect(ids('clavicula')).toContain('clavicle-left')
    expect(ids('collarbone')[0]).toBe('clavicle-left')
    expect(ids('heart')[0]).toBe('layer:heart')
  })

  it('groups results by layer and filters by one layer', async () => {
    const search = await createSearch(index)
    const all = runSearch(search, 'bones')
    expect(all.groups[0].layer).toBe('skeleton')
    expect(all.layers).toContain('skeleton')
    const filtered = runSearch(search, 'femur', 'heart')
    expect(filtered.groups).toEqual([])
  })

  it('offers what only the other body has, with its name, and nothing twice', async () => {
    const search = await createSearch(index)
    const other = {
      body: 'woman',
      search: await createSearch(woman),
      isHere: (id) => index.partsUnder(id).length > 0,
    }
    const results = (query, layer) =>
      runSearch(search, query, layer, other).groups.flatMap((g) => g.results)
    expect(results('uterus')).toHaveLength(1)
    expect(results('uterus')[0]).toMatchObject({ id: 'uterus', body: 'woman' })
    expect(results('uterus', 'heart')).toEqual([])
    const femurs = results('femur').filter((r) => r.id === 'femur-left')
    expect(femurs).toHaveLength(1)
    expect(femurs[0].body).toBeUndefined()
    expect(runSearch(search, 'uterus').groups).toEqual([])
  })

  it('returns nothing for an empty query', async () => {
    const search = await createSearch(index)
    expect(runSearch(search, '   ').groups).toEqual([])
  })
})
