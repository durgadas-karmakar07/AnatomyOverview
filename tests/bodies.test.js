import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchIndex } from '../src/viewer/data.js'
import { disposeModel } from '../src/viewer/models.js'
import { isSwitching, useViewer } from '../src/viewer/store.js'

// Models are not parsed here: every part of the system becomes a bare mesh.
vi.mock('../src/viewer/models.js', () => ({
  parseModel: vi.fn(async (buffer, system, index) => ({
    meshes: [...index.byId.values()]
      .filter((structure) => structure.system === system && structure.mesh)
      .map(({ id }) => ({ userData: { partId: id } })),
    layers: new Map(),
    instances: new Map(),
    body: index.byId.has('uterus') ? 'woman' : 'man',
  })),
  disposeModel: vi.fn(),
}))

const systems = (folder) =>
  ['skeletal', 'visceral', 'muscular'].map((id) => ({
    id,
    models: { desktop: `${folder}${id}-desktop.glb`, phone: `${folder}${id}-phone.glb` },
  }))
const part = (id, system, parent) => ({ id, name: id, system, parent, mesh: { node: id } })
const group = (id, children) => ({ id, name: id, system: 'visceral', children })

const FILES = {
  'structures.json': {
    systems: systems('models/'),
    structures: [
      part('femur-left', 'skeletal'),
      part('gracilis-left', 'muscular'),
      group('digestive-system', ['liver']),
      part('liver', 'visceral', 'digestive-system'),
      group('genital-systems', ['prostate']),
      { ...part('prostate', 'visceral', 'genital-systems'), name: 'Prostate' },
    ],
  },
  'woman/structures.json': {
    body: 'woman',
    systems: systems('woman/models/'),
    structures: [
      part('femur-left', 'skeletal'),
      group('digestive-system', ['liver']),
      part('liver', 'visceral', 'digestive-system'),
      group('genital-systems', ['uterus']),
      part('uterus', 'visceral', 'genital-systems'),
    ],
  },
}

const initial = useViewer.getState()
const viewer = () => useViewer.getState()
/** Files asked for, and those that fail or wait for the test. */
let asked = []
let broken = new Set()
let gate = null

beforeEach(() => {
  asked = []
  broken = new Set()
  gate = null
  vi.stubGlobal('fetch', async (url) => {
    const file = String(url).split('AnatomyOverview-data/')[1]
    asked.push(file)
    if (file.endsWith('.glb') && gate) await gate
    if (broken.has(file)) return { ok: false, status: 404 }
    return {
      ok: true,
      headers: { get: () => null },
      json: async () => FILES[file],
      arrayBuffer: async () => new ArrayBuffer(0),
    }
  })
  disposeModel.mockClear()
  useViewer.setState(initial, true)
})

const shown = (body) => vi.waitFor(() => expect(viewer().shownBody).toBe(body))

async function open(link = {}) {
  viewer().applyView({
    layers: null,
    selected: [],
    hidden: [],
    focus: null,
    side: 'both',
    peel: 0,
    mode: 'orbit',
    camera: null,
    ...link,
  })
  viewer().start()
  await shown(link.body ?? 'man')
}

describe('two bodies', () => {
  it('starts with the man and reads the woman only when she is asked for', async () => {
    await open()
    expect(viewer().body).toBe('man')
    expect(asked).toEqual(['structures.json', 'models/skeletal-desktop.glb'])
    viewer().setBody('woman')
    await shown('woman')
    expect(asked.slice(2)).toEqual(['woman/structures.json', 'woman/models/skeletal-desktop.glb'])
    expect(viewer().index).toBe(viewer().indexes.woman)
  })

  it('opens the woman from a link without loading the man', async () => {
    await open({ body: 'woman', selected: ['uterus', 'prostate'] })
    expect(viewer().selectedIds).toEqual(['uterus'])
    expect(asked.every((file) => file.startsWith('woman/'))).toBe(true)
  })

  it('keeps the old body on screen until every visible layer of the new one is there', async () => {
    await open({ layers: { skeleton: { visible: true, opacity: 1 } } })
    viewer().setLayerVisible('digestive', true)
    await vi.waitFor(() => expect(viewer().parts.has('liver')).toBe(true))
    const before = viewer().models
    let letThrough
    gate = new Promise((resolve) => (letThrough = resolve))
    viewer().setBody('woman')
    await vi.waitFor(() => expect(viewer().body).toBe('woman'))
    expect(isSwitching(viewer())).toBe(true)
    expect(viewer().models).toBe(before)
    expect(disposeModel).not.toHaveBeenCalled()
    letThrough()
    await shown('woman')
    expect(Object.values(viewer().models).map((model) => model.body)).toEqual(['woman', 'woman'])
    await vi.waitFor(() => expect(disposeModel).toHaveBeenCalledTimes(2))
  })

  it('goes back at once when the switch is undone before the other body appeared', async () => {
    await open()
    const before = viewer().models
    gate = new Promise(() => {})
    viewer().setBody('woman')
    await vi.waitFor(() => expect(viewer().body).toBe('woman'))
    viewer().undo()
    expect(viewer().body).toBe('man')
    expect(isSwitching(viewer())).toBe(false)
    expect(viewer().models).toBe(before)
    expect(viewer().systems.skeletal.status).toBe('ready')
  })

  it('keeps what the other body has too, and says when a selected part is missing', async () => {
    await open({
      layers: {
        skeleton: { visible: true, opacity: 0.5 },
        digestive: { visible: true, opacity: 1 },
        reproductive: { visible: true, opacity: 1 },
      },
      selected: ['prostate'],
      hidden: ['femur-left', 'prostate'],
      focus: { mode: 'ghost', ids: ['liver', 'prostate'] },
      side: 'left',
      peel: 0.5,
    })
    viewer().setBody('woman')
    await shown('woman')
    const state = viewer()
    expect(state.layers.skeleton).toMatchObject({ visible: true, opacity: 0.5 })
    expect(state).toMatchObject({ side: 'left', peel: 0.5, selectedIds: [], command: null })
    expect(state.hidden).toEqual(['femur-left'])
    expect(state.focus).toEqual({ mode: 'ghost', ids: ['liver'] })
    expect(state.toast.message).toBe("Prostate isn't in the woman's model.")
  })

  it('switches without a message when the selected parts are in both', async () => {
    await open({ selected: ['femur-left'] })
    viewer().setBody('woman')
    await shown('woman')
    expect(viewer().selectedIds).toEqual(['femur-left'])
    expect(viewer().toast).toBeNull()
  })

  it('undoes and redoes across a switch', async () => {
    await open({ hidden: ['prostate'] })
    viewer().setBody('woman')
    await shown('woman')
    viewer().setLayerVisible('digestive', true)
    viewer().undo()
    expect(viewer().body).toBe('woman')
    viewer().undo()
    expect(viewer()).toMatchObject({ body: 'man', hidden: ['prostate'], past: [] })
    await shown('man')
    viewer().redo()
    viewer().redo()
    expect(viewer()).toMatchObject({ body: 'woman', hidden: [], future: [] })
    expect(viewer().layers.digestive.visible).toBe(true)
    await shown('woman')
    expect(viewer().parts.has('liver')).toBe(true)
  })

  it('keeps the man and offers a retry when the woman cannot be loaded', async () => {
    await open()
    broken.add('woman/structures.json')
    viewer().setBody('woman')
    expect(viewer().pendingBody).toBe('woman')
    await vi.waitFor(() => expect(viewer().bodyError?.body).toBe('woman'))
    expect(viewer()).toMatchObject({ body: 'man', shownBody: 'man', pendingBody: null })
    viewer().setLayerVisible('muscles', true)
    await vi.waitFor(() => expect(viewer().parts.has('gracilis-left')).toBe(true))
    broken.clear()
    viewer().bodyError.retry()
    await shown('woman')
    expect(viewer().bodyError).toBeNull()
  })

  it('stays with the man when he is chosen again before her index arrives', async () => {
    await open()
    viewer().setBody('woman')
    viewer().setBody('man')
    await vi.waitFor(() => expect(viewer().indexes.woman).toBeTruthy())
    expect(viewer()).toMatchObject({ body: 'man', pendingBody: null, past: [] })
  })

  it('asks for no model of a layer that the body lacks', async () => {
    await open({ body: 'woman' })
    viewer().setLayerVisible('muscles', true)
    expect(viewer().systems.muscular).toBeUndefined()
  })

  it('names the file of the woman when it cannot be read', async () => {
    broken.add('woman/structures.json')
    await expect(fetchIndex('woman')).rejects.toThrow('woman/structures.json returned HTTP 404')
  })
})

describe('parts and diseases of one body', () => {
  it('switches to the other body for a search result, as one undo step', async () => {
    await open()
    viewer().showStructure('uterus', 'woman')
    await shown('woman')
    expect(viewer().selectedIds).toEqual(['uterus'])
    expect(viewer().layers.reproductive.visible).toBe(true)
    expect(viewer().command).toMatchObject({ type: 'fly', ids: ['uterus'] })
    expect(viewer().past).toHaveLength(1)
    viewer().undo()
    expect(viewer().body).toBe('man')
  })

  it('opens a disease of one body there, and goes back to the earlier view', async () => {
    await open({ hidden: ['femur-left'] })
    const { layers } = viewer()
    viewer().openDisease({ id: 'Q1', name: 'Uterine cancer', structures: ['uterus', 'liver'] })
    await shown('woman')
    expect(viewer().focus).toEqual({ mode: 'ghost', ids: ['uterus', 'liver'], marked: true })
    expect(viewer().disease.id).toBe('Q1')
    viewer().closeDisease()
    expect(viewer()).toMatchObject({ body: 'man', hidden: ['femur-left'], disease: null, layers })
    await shown('man')
  })

  it('goes from the woman to the man for the prostate', async () => {
    await open({ body: 'woman' })
    viewer().openDisease({ id: 'Q2', name: 'Prostate cancer', structures: ['prostate'] })
    await shown('man')
    expect(viewer().focus.ids).toEqual(['prostate'])
  })

  it('stays in the body for a disease of many organs or of unknown parts', async () => {
    await open({ body: 'woman' })
    const cancer = { id: 'Q3', name: 'Cancer', structures: ['liver', 'femur-left', 'prostate'] }
    viewer().openDisease(cancer)
    expect(viewer()).toMatchObject({ body: 'woman', disease: cancer })
    expect(viewer().indexes.man).toBeUndefined()
    viewer().openDisease({ id: 'Q4', name: 'Other', structures: ['nowhere'] })
    await vi.waitFor(() => expect(viewer().disease.id).toBe('Q4'))
    expect(viewer().body).toBe('woman')
  })
})
