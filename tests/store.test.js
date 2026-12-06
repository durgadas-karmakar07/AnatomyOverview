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
    expect(useViewer.getState().command).toMatchObject({ type: 'fly', id: 'femur-left' })
  })
})
