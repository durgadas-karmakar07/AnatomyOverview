import { describe, expect, it } from 'vitest'
import { LAYERS } from '../src/viewer/layers.js'
import { decodeView, encodeView } from '../src/viewer/link.js'

const layers = (shown) =>
  Object.fromEntries(
    LAYERS.map(({ id }) => [id, { visible: id in shown, opacity: shown[id] ?? 1 }]),
  )

const opening = {
  layers: layers({ skeleton: 1 }),
  selected: [],
  hidden: [],
  focus: null,
  side: 'both',
  peel: 0,
  mode: 'orbit',
  camera: null,
}

describe('view link', () => {
  it('leaves the opening view out of the address', () => {
    expect(encodeView(opening)).toBe('')
  })

  it('keeps every part of a view through a round trip', () => {
    const view = {
      layers: layers({ skeleton: 1, muscles: 0.5, heart: 1 }),
      selected: ['femur-left', 'tibia-left'],
      hidden: ['patella-left'],
      focus: { mode: 'ghost', ids: ['femur-left'] },
      side: 'left',
      peel: 1.25,
      mode: 'capsule',
      camera: { target: [0, 0.9, 0.012], azimuth: 0.5, polar: 1.4, distance: 2.75 },
    }
    const hash = encodeView(view)
    expect(hash.startsWith('v=1&')).toBe(true)
    expect(hash).toContain('on=muscles.50,skeleton,heart')
    expect(decodeView(`#${hash}`)).toEqual(view)
  })

  it('writes isolate as iso', () => {
    const hash = encodeView({ ...opening, focus: { mode: 'isolate', ids: ['heart-x'] } })
    expect(decodeView(hash).focus).toEqual({ mode: 'isolate', ids: ['heart-x'] })
  })

  it('ignores links of another version and broken values', () => {
    expect(decodeView('#v=9&sel=femur-left')).toBeNull()
    expect(decodeView('')).toBeNull()
    const view = decodeView('#v=1&on=skeleton,unknown,heart.x&peel=99&side=up&cam=1,2,3')
    expect(view.layers.heart).toEqual({ visible: true, opacity: 1 })
    expect(view.layers.unknown).toBeUndefined()
    expect(view.peel).toBe(LAYERS.length - 1)
    expect(view.side).toBe('both')
    expect(view.camera).toBeNull()
  })

  it('can say that every layer is off', () => {
    const hash = encodeView({ ...opening, layers: layers({}) })
    expect(Object.values(decodeView(hash).layers).every((layer) => !layer.visible)).toBe(true)
  })
})
