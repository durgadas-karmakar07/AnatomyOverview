import { beforeEach, describe, expect, it } from 'vitest'
import { buildIndex } from '../src/viewer/data.js'
import { useViewer } from '../src/viewer/store.js'

const index = buildIndex({
  systems: [
    { id: 'skeletal', models: {} },
    { id: 'muscular', models: {} },
  ],
  structures: [
    { id: 'femur-left', system: 'skeletal', side: 'left', mesh: { node: 'Femur.l' } },
    { id: 'gracilis-left', system: 'muscular', side: 'left', mesh: { node: 'Gracilis.l' } },
    { id: 'sacrum', system: 'skeletal', mesh: { node: 'Sacrum' } },
  ],
})

const initial = useViewer.getState()

beforeEach(() => {
  // Nothing is downloaded in these tests.
  useViewer.setState({ ...initial, index, loadSystem: () => {} })
})

describe('viewer state', () => {
  it('shows only the skeleton at first', () => {
    const visible = Object.values(initial.layers).filter((layer) => layer.visible)
    expect(visible.map((layer) => layer.id)).toEqual(['skeleton'])
  })

  it('solos one layer and brings the others back on a second press', () => {
    const viewer = useViewer.getState()
    viewer.setLayerVisible('muscles', true)
    viewer.setPeel(2)
    viewer.toggleSolo('muscles')
    let state = useViewer.getState()
    expect(state.layers.skeleton.visible).toBe(false)
    expect(state.layers.muscles.visible).toBe(true)
    expect(state.peel).toBe(0)

    state.toggleSolo('muscles')
    state = useViewer.getState()
    expect(state.layers.skeleton.visible).toBe(true)
    expect(state.layers.muscles.visible).toBe(true)
    expect(state.solo).toBeNull()
  })

  it('shows only a whole section, and brings the rest back on a second press', () => {
    const viewer = useViewer.getState()
    viewer.toggleSolo('group:organs', ['heart', 'digestive'])
    let state = useViewer.getState()
    expect(state.layers.heart.visible).toBe(true)
    expect(state.layers.digestive.visible).toBe(true)
    expect(state.layers.skeleton.visible).toBe(false)
    state.toggleSolo('group:organs', ['heart', 'digestive'])
    state = useViewer.getState()
    expect(state.layers.skeleton.visible).toBe(true)
    expect(state.layers.heart.visible).toBe(false)
  })

  it('clears the selection when its layer is switched off', () => {
    const viewer = useViewer.getState()
    viewer.select('femur-left')
    viewer.setLayerVisible('muscles', false)
    expect(useViewer.getState().selectedId).toBe('femur-left')
    viewer.setLayerVisible('skeleton', false)
    expect(useViewer.getState().selectedId).toBeNull()
  })

  it('clears the selection when its body side is hidden, but keeps midline parts', () => {
    const viewer = useViewer.getState()
    viewer.select('sacrum')
    viewer.setSide('right')
    expect(useViewer.getState().selectedId).toBe('sacrum')
    viewer.setSide('both')
    viewer.select('femur-left')
    viewer.setSide('right')
    expect(useViewer.getState().selectedId).toBeNull()
  })

  it('numbers camera requests so the same request can be sent twice', () => {
    const viewer = useViewer.getState()
    viewer.sendCamera('reset')
    const first = useViewer.getState().command
    viewer.sendCamera('reset')
    const second = useViewer.getState().command
    expect(second.type).toBe('reset')
    expect(second.count).toBeGreaterThan(first.count)
  })

  it('flies to the selection only when there is one', () => {
    const viewer = useViewer.getState()
    viewer.flyTo()
    expect(useViewer.getState().command).toBeNull()
    viewer.select('femur-left')
    viewer.flyTo()
    expect(useViewer.getState().command).toMatchObject({ type: 'fly', ids: ['femur-left'] })
  })
})

describe('peel styles', () => {
  it('shows a second layer when the half view would have nothing under the first', () => {
    const viewer = useViewer.getState()
    viewer.setPeelStyle('half')
    let state = useViewer.getState()
    expect(state.peelStyle).toBe('half')
    expect(state.layers.muscles.visible).toBe(true)
    expect(state.layers.skeleton.visible).toBe(true)
    // The slider has passed the muscles, so the cut shows at once.
    expect(state.peel).toBe(3)
    state.undo()
    state = useViewer.getState()
    expect(state.layers.muscles.visible).toBe(false)
  })

  it('puts the skin around the skeleton for the X-ray and keeps other choices', () => {
    const viewer = useViewer.getState()
    viewer.setPeelStyle('xray')
    expect(useViewer.getState().layers.skin.visible).toBe(true)
    expect(useViewer.getState().layers.sense.visible).toBe(false)
    viewer.setPeelStyle('nothing')
    expect(useViewer.getState().peelStyle).toBe('xray')
    viewer.setPeelStyle('whole')
    expect(useViewer.getState().peelStyle).toBe('whole')
  })

  it('leaves the layers alone when there are enough of them', () => {
    const viewer = useViewer.getState()
    viewer.setLayerVisible('heart', true)
    viewer.setPeelStyle('xray')
    expect(useViewer.getState().layers.skin.visible).toBe(false)
  })
})

describe('labels', () => {
  it('pins labels to the selection and takes them off again', () => {
    const viewer = useViewer.getState()
    viewer.select('femur-left')
    viewer.toggleLabels()
    expect(useViewer.getState().pinned).toEqual(['femur-left'])
    viewer.toggleLabels(['sacrum', 'femur-left'])
    expect(useViewer.getState().pinned).toEqual(['sacrum', 'femur-left'])
    viewer.toggleLabels()
    expect(useViewer.getState().pinned).toEqual(['sacrum'])
  })

  it('hides and shows all labels when nothing is selected', () => {
    const viewer = useViewer.getState()
    viewer.toggleLabels(['sacrum'])
    viewer.toggleLabels()
    expect(useViewer.getState().labelsShown).toBe(false)
    viewer.toggleLabels()
    expect(useViewer.getState().labelsShown).toBe(true)
    viewer.clearLabels()
    expect(useViewer.getState().pinned).toEqual([])
  })

  it('leaves out parts it does not know', () => {
    useViewer.getState().toggleLabels(['nothing'])
    expect(useViewer.getState().pinned).toEqual([])
  })
})

describe('selection tools', () => {
  it('adds and removes parts with multi-select; the last one is the main one', () => {
    const viewer = useViewer.getState()
    viewer.select('femur-left')
    viewer.toggleSelected('sacrum')
    let state = useViewer.getState()
    expect(state.selectedIds).toEqual(['femur-left', 'sacrum'])
    expect(state.selectedId).toBe('sacrum')
    state.toggleSelected('sacrum')
    state = useViewer.getState()
    expect(state.selectedIds).toEqual(['femur-left'])
    expect(state.selectedId).toBe('femur-left')
  })

  it('isolates the selection, flies to it, and shows everything on a second press', () => {
    const viewer = useViewer.getState()
    viewer.select('femur-left')
    viewer.toggleSelected('sacrum')
    viewer.toggleIsolate()
    let state = useViewer.getState()
    expect(state.focus).toEqual({ mode: 'isolate', ids: ['femur-left', 'sacrum'] })
    expect(state.command).toMatchObject({ type: 'fly', ids: ['femur-left', 'sacrum'] })
    state.toggleIsolate()
    expect(useViewer.getState().focus).toBeNull()
  })

  it('does nothing for Isolate or Ghost without a selection', () => {
    const viewer = useViewer.getState()
    viewer.toggleIsolate()
    viewer.toggleGhost()
    expect(useViewer.getState().focus).toBeNull()
    expect(useViewer.getState().past).toHaveLength(0)
  })

  it('ghosts everything but the selection', () => {
    const viewer = useViewer.getState()
    viewer.select('sacrum')
    viewer.toggleGhost()
    expect(useViewer.getState().focus).toEqual({ mode: 'ghost', ids: ['sacrum'] })
  })

  it('hides the selection and shows it again with Unhide all', () => {
    const viewer = useViewer.getState()
    viewer.select('femur-left')
    viewer.hideSelected()
    let state = useViewer.getState()
    expect(state.hidden).toEqual(['femur-left'])
    expect(state.selectedIds).toEqual([])
    state.unhideAll()
    expect(useViewer.getState().hidden).toEqual([])
  })

  it('undoes and redoes visibility changes', () => {
    const viewer = useViewer.getState()
    viewer.setLayerVisible('muscles', true)
    viewer.select('femur-left')
    viewer.hideSelected()
    viewer.undo()
    let state = useViewer.getState()
    expect(state.hidden).toEqual([])
    expect(state.layers.muscles.visible).toBe(true)
    state.undo()
    state = useViewer.getState()
    expect(state.layers.muscles.visible).toBe(false)
    expect(state.past).toHaveLength(0)
    state.redo()
    state.redo()
    state = useViewer.getState()
    expect(state.layers.muscles.visible).toBe(true)
    expect(state.hidden).toEqual(['femur-left'])
  })

  it('counts one slider drag as one undo step', () => {
    const viewer = useViewer.getState()
    viewer.setLayerOpacity('skeleton', 0.9)
    viewer.setLayerOpacity('skeleton', 0.6)
    viewer.setLayerOpacity('skeleton', 0.3)
    expect(useViewer.getState().past).toHaveLength(1)
    useViewer.getState().undo()
    expect(useViewer.getState().layers.skeleton.opacity).toBe(1)
  })

  it('applies a view from a link and starts the undo history again', () => {
    const viewer = useViewer.getState()
    viewer.setLayerVisible('muscles', true)
    viewer.applyView({
      layers: { heart: { visible: true, opacity: 0.5 } },
      selected: ['sacrum'],
      hidden: ['femur-left'],
      focus: { mode: 'isolate', ids: ['sacrum'] },
      side: 'left',
      peel: 1,
      mode: 'capsule',
      camera: { target: [0, 1, 0], azimuth: 0, polar: 1.5, distance: 2 },
    })
    const state = useViewer.getState()
    expect(state.layers.heart).toMatchObject({ visible: true, opacity: 0.5 })
    expect(state.layers.skeleton.visible).toBe(false)
    expect(state.selectedIds).toEqual(['sacrum'])
    expect(state.focus.mode).toBe('isolate')
    expect(state.cameraMode).toBe('capsule')
    expect(state.pendingCamera.distance).toBe(2)
    expect(state.past).toHaveLength(0)
  })
})

describe('search and tree actions', () => {
  it('shows a part from search: its layer on, selected, one undo step', () => {
    const viewer = useViewer.getState()
    viewer.setSide('right')
    viewer.select('femur-left')
    useViewer.setState({ hidden: ['gracilis-left'], past: [] })
    viewer.showStructure('gracilis-left')
    const state = useViewer.getState()
    expect(state.layers.muscles.visible).toBe(true)
    expect(state.hidden).toEqual([])
    expect(state.side).toBe('both')
    expect(state.selectedIds).toEqual(['gracilis-left'])
    expect(state.past).toHaveLength(1)
  })

  it('shows a part without its children', () => {
    useViewer.setState({
      index: buildIndex({
        systems: [{ id: 'skeletal', models: {} }],
        structures: [
          { id: 'femur-left', system: 'skeletal', mesh: { node: 'F' }, children: ['add-ins'] },
          { id: 'add-ins', system: 'insertions', parent: 'femur-left', mesh: { node: 'A' } },
        ],
      }),
    })
    useViewer.getState().showStructure('femur-left')
    const state = useViewer.getState()
    expect(state.layers.attachments.visible).toBe(false)
    expect(state.pendingFly).toEqual(['femur-left'])
  })

  it('turns the rest to glass for a part that lies inside an organ', () => {
    const parts = [
      { id: 'kidney-left', system: 'visceral', mesh: { node: 'K' } },
      {
        id: 'papillae',
        system: 'visceral',
        parent: 'kidney-left',
        mesh: { node: 'P' },
        inner: true,
      },
    ]
    useViewer.setState({
      index: buildIndex({ systems: [{ id: 'visceral', models: {} }], structures: parts }),
    })
    useViewer.getState().showStructure('papillae')
    expect(useViewer.getState().focus).toEqual({ mode: 'ghost', ids: ['papillae'] })
    useViewer.getState().showStructure('kidney-left')
    expect(useViewer.getState().focus).toBeNull()

    const brain = [
      { id: 'cerebrum', system: 'nervous' },
      { id: 'thalamus-left', system: 'nervous', parent: 'cerebrum', mesh: { node: 'T' } },
    ]
    useViewer.setState({
      index: buildIndex({ systems: [{ id: 'nervous', models: {} }], structures: brain }),
    })
    useViewer.getState().showStructure('thalamus-left')
    expect(useViewer.getState().focus).toEqual({ mode: 'ghost', ids: ['thalamus-left'] })
  })

  it('flies at once when the part is loaded, or once its model arrives', () => {
    const viewer = useViewer.getState()
    viewer.showStructure('sacrum')
    expect(useViewer.getState().pendingFly).toEqual(['sacrum'])
    useViewer.setState({ parts: new Map([['sacrum', {}]]), pendingFly: null })
    viewer.showStructure('sacrum')
    expect(useViewer.getState().command).toMatchObject({ type: 'fly', ids: ['sacrum'] })
  })

  it('shows a layer in full and fades the others', () => {
    const viewer = useViewer.getState()
    viewer.setLayerVisible('muscles', true)
    viewer.showStructure('layer:skeleton')
    const state = useViewer.getState()
    expect(state.layers.skeleton).toMatchObject({ visible: true, opacity: 1 })
    expect(state.layers.muscles.opacity).toBeLessThan(0.2)
  })

  it('hides a branch from the tree and shows it again with its layer', () => {
    const viewer = useViewer.getState()
    viewer.setBranchHidden('femur-left', true)
    expect(useViewer.getState().hidden).toEqual(['femur-left'])
    viewer.setLayerVisible('skeleton', false)
    viewer.setBranchHidden('femur-left', false)
    const state = useViewer.getState()
    expect(state.hidden).toEqual([])
    expect(state.layers.skeleton.visible).toBe(true)
  })
})
