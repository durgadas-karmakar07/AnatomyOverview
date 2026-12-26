import { beforeEach, describe, expect, it, vi } from 'vitest'
import { buildIndex } from '../src/viewer/data.js'
import { decodeView, encodeView } from '../src/viewer/link.js'
import { useViewer } from '../src/viewer/store.js'

const viewer = () => useViewer.getState()

const index = buildIndex({
  systems: [{ id: 'visceral' }, { id: 'skeletal' }],
  structures: [
    { id: 'respiratory-system', name: 'r', system: 'visceral', parent: null, children: ['lung'] },
    { id: 'lung', name: 'Lung', system: 'visceral', parent: 'respiratory-system', mesh: {} },
    { id: 'digestive-system', name: 'd', system: 'visceral', parent: null, children: ['liver'] },
    { id: 'liver', name: 'Liver', system: 'visceral', parent: 'digestive-system', mesh: {} },
    { id: 'femur', name: 'Femur', system: 'skeletal', parent: null, mesh: {} },
  ],
})

const step = (id, words, part) => ({
  id,
  mbbs: {
    source: 'enwiki',
    sentences: [
      { text: words, section: 's', parts: [{ at: 0, words, ids: [part], role: 'target' }] },
    ],
  },
})
const entry = { id: 'Q1', name: 'Test', structures: ['lung'], steps: 2 }
const page = {
  id: 'Q1',
  name: 'Test',
  group: 'infections',
  story: [step('entry', 'Lung', 'lung'), step('harm', 'Liver', 'liver')],
}
const visible = () =>
  Object.values(viewer().layers)
    .filter((layer) => layer.visible)
    .map(({ id }) => id)

const open = () => {
  viewer().openDisease(entry)
  viewer().tellDisease(page)
}

beforeEach(() => {
  vi.stubGlobal('fetch', () => new Promise(() => {}))
  useViewer.setState({
    ...useViewer.getInitialState(),
    index,
    indexes: { man: index },
    indexStatus: 'ready',
  })
})

describe('the story of a disease page', () => {
  it('starts to play once its file is there, and marks each step', () => {
    viewer().openDisease(entry)
    viewer().tellDisease(page)
    expect(viewer()).toMatchObject({ diseaseStep: 0, diseasePlaying: true, diseasePhase: 'wait' })
    expect(viewer().focus).toMatchObject({ ids: ['lung'], story: 'Q1.1' })
    viewer().goToStep(1)
    expect(viewer().focus).toMatchObject({ ids: ['liver'], story: 'Q1.2' })
    expect(visible()).toEqual(['skin', 'digestive'])
  })

  it('ignores the file of a page that is no longer open', () => {
    viewer().openDisease(entry)
    viewer().tellDisease({ ...page, id: 'Q9' })
    expect(viewer().diseasePage).toBeNull()
  })

  it('pauses where it is, goes on, turns to the next step and stops after the last', () => {
    viewer().openDisease(entry)
    viewer().tellDisease(page)
    viewer().diseaseMoved(0.4)
    expect(viewer().diseasePhase).toBe('move')
    viewer().toggleDisease()
    expect(viewer()).toMatchObject({ diseasePlaying: false, diseaseAt: 0.4 })
    viewer().toggleDisease()
    viewer().diseaseMoved(1)
    expect(viewer().diseasePhase).toBe('read')
    viewer().diseaseRead()
    expect(viewer().diseaseStep).toBe(1)
    viewer().diseaseMoved(1)
    viewer().diseaseRead()
    expect(viewer()).toMatchObject({ diseaseStep: 1, diseasePlaying: false })
    viewer().toggleDisease()
    expect(viewer()).toMatchObject({ diseaseStep: 0, diseasePlaying: true })
  })

  it('shows finished steps without movement to people who prefer that', () => {
    vi.stubGlobal('window', { matchMedia: () => ({ matches: true }) })
    viewer().openDisease(entry)
    viewer().tellDisease(page)
    expect(viewer()).toMatchObject({ diseaseAt: 1, diseasePhase: 'read' })
    vi.unstubAllGlobals()
  })

  it('selects a named part and pauses', () => {
    viewer().openDisease(entry)
    viewer().tellDisease(page)
    viewer().selectNamed(['lung'])
    expect(viewer()).toMatchObject({ selectedIds: ['lung'], diseasePlaying: false })
  })

  it('shows the finished picture of another step while it is paused', () => {
    open()
    viewer().pauseDisease()
    viewer().goToStep(1)
    expect(viewer()).toMatchObject({ diseaseStep: 1, diseaseAt: 1, diseasePhase: 'read' })
  })

  it('undoes the choice of a part first, then a change in the page, then the page', () => {
    open()
    viewer().setSide('left')
    viewer().selectNamed(['lung'])
    viewer().undo()
    expect(viewer()).toMatchObject({ selectedIds: [], disease: entry, side: 'left' })
    viewer().undo()
    expect(viewer()).toMatchObject({ disease: entry, side: 'both', diseasePage: page })
    expect(viewer().focus.story).toBe('Q1.1')
    viewer().undo()
    expect(viewer()).toMatchObject({ disease: null, diseasePlan: null, focus: null })
    expect(visible()).toEqual(['skeleton'])
  })

  it('leaves nothing of a closed page to undo', () => {
    open()
    viewer().setSide('left')
    viewer().closeDisease()
    expect(viewer().past).toEqual([])
    viewer().undo()
    expect(viewer()).toMatchObject({ disease: null, focus: null })
  })

  it('closes the page with Escape, and gives the step back after Isolate', () => {
    open()
    useViewer.setState({ focus: { mode: 'isolate', ids: ['lung'] } })
    viewer().clearFocus()
    expect(viewer().focus.story).toBe('Q1.1')
    viewer().clearFocus()
    expect(viewer()).toMatchObject({ disease: null, diseasePlaying: false, focus: null })
  })

  it('brings the peel back when it is closed', () => {
    viewer().setPeel(0.3)
    open()
    expect(viewer().peel).toBe(0)
    viewer().closeDisease()
    expect(viewer().peel).toBe(0.3)
  })

  it('stays on this body when the other one lacks the organ of the page', () => {
    const bones = buildIndex({
      systems: [{ id: 'skeletal' }],
      structures: [{ id: 'femur', name: 'Femur', system: 'skeletal', parent: null, mesh: {} }],
    })
    useViewer.setState({ indexes: { man: index, woman: bones } })
    open()
    viewer().setBody('woman')
    expect(viewer()).toMatchObject({ body: 'man', disease: entry })
    expect(viewer().toast.message).toContain('Lung')
  })

  it('brings the earlier view and camera back when it is closed', () => {
    const camera = { target: [0, 1, 0], azimuth: 1, polar: 1, distance: 2 }
    viewer().setCameraView(camera)
    viewer().openDisease(entry)
    viewer().tellDisease(page)
    viewer().closeDisease()
    expect(visible()).toEqual(['skeleton'])
    expect(viewer()).toMatchObject({
      disease: null,
      diseasePlan: null,
      focus: null,
      pendingCamera: camera,
      command: { type: 'restore' },
    })
  })
})

describe('a link to a step', () => {
  it('names the page and step instead of its layers and parts', () => {
    viewer().openDisease(entry)
    viewer().tellDisease(page)
    viewer().goToStep(1)
    const hash = encodeView({ ...viewer(), selected: [], mode: 'orbit', camera: null })
    expect(hash).toBe('v=2&dis=Q1.2')
    expect(decodeView(hash).disease).toEqual({ id: 'Q1', step: 1 })
    expect(decodeView('v=2&on=skin')).not.toHaveProperty('disease')
  })

  it('keeps the selection, side, hidden parts and peel of the view', () => {
    const link = 'v=2&dis=Q1.2&sel=liver&hide=lung&side=left&peel=0.2'
    viewer().applyView(decodeView(link))
    open()
    expect(viewer()).toMatchObject({
      diseaseStep: 1,
      selectedIds: ['liver'],
      hidden: ['lung'],
      side: 'left',
      peel: 0.2,
    })
    const { selectedIds, ...view } = viewer()
    const again = encodeView({ ...view, selected: selectedIds, mode: 'orbit', camera: null })
    expect(decodeView(again)).toEqual(decodeView(link))
  })

  it('opens the finished picture of that step, with the camera of the link', () => {
    viewer().applyView(decodeView('v=2&dis=Q1.2&cam=0,1,0,0,1.5,2'))
    expect(viewer().pendingDisease).toEqual({ id: 'Q1', step: 1, keepsCamera: true })
    viewer().openDisease(entry)
    viewer().tellDisease(page)
    expect(viewer()).toMatchObject({
      diseaseStep: 1,
      diseasePlaying: false,
      diseaseAt: 1,
      diseaseKeepsCamera: true,
      pendingDisease: null,
    })
  })
})
