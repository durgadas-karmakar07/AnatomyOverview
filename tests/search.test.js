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
  systems: [{ id: 'skeletal', models: {} }],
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
    expect(index.roots).toEqual(['skeletal-system'])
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

  it('returns nothing for an empty query', async () => {
    const search = await createSearch(index)
    expect(runSearch(search, '   ').groups).toEqual([])
  })
})
