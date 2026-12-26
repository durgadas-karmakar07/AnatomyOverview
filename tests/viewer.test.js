import { describe, expect, it } from 'vitest'
import { baseColour, colourKeyFor, partAlpha } from '../src/viewer/colours.js'
import {
  LAYERS,
  LAYER_BY_ID,
  PEEL_MAX,
  layerFor,
  layerOpacity,
  isCut,
  isEdges,
  peelFactor,
  peelStop,
  sideAllows,
} from '../src/viewer/layers.js'
import { modelVariant, outlinesEnabled, pixelRatioRange } from '../src/viewer/quality.js'
import { buildIndex } from '../src/viewer/data.js'

const part = (id, system, parent, extra = {}) => ({
  id,
  system,
  parent,
  mesh: { node: id },
  ...extra,
})
const group = (id, system, parent) => ({ id, system, parent })

const index = buildIndex({
  systems: [
    { id: 'skeletal', models: { desktop: 'models/skeletal-desktop.glb' } },
    { id: 'cardiovascular', models: { desktop: 'models/cardiovascular-desktop.glb' } },
    { id: 'joints', models: { desktop: 'models/joints-desktop.glb' } },
    { id: 'visceral', models: { desktop: 'models/visceral-desktop.glb' } },
    { id: 'nervous', models: { desktop: 'models/nervous-desktop.glb' } },
  ],
  structures: [
    group('skeletal-system', 'skeletal'),
    part('femur-left', 'skeletal', 'skeletal-system', { kind: 'bone', side: 'left' }),
    group('arterial-system', 'cardiovascular'),
    group('heart', 'cardiovascular', 'arterial-system'),
    part('left-atrium', 'cardiovascular', 'heart', { kind: 'part' }),
    part('aorta', 'cardiovascular', 'arterial-system', { kind: 'artery' }),
    group('venous-system', 'cardiovascular'),
    part('superior-vena-cava', 'cardiovascular', 'venous-system', { kind: 'vein' }),
    part('acl', 'joints', undefined, { kind: 'ligament' }),
    part('articular-capsule', 'joints', undefined, { kind: 'joint' }),
    group('visceral-systems', 'visceral'),
    group('digestive-system', 'visceral', 'visceral-systems'),
    part('liver', 'visceral', 'digestive-system', { kind: 'organ' }),
    part('posterior-segment-of-liver-i', 'visceral', 'liver', { kind: 'organ' }),
    part('stomach', 'visceral', 'digestive-system', { kind: 'organ' }),
    part('mucosa-of-stomach', 'visceral', 'stomach', { kind: 'organ' }),
    group('respiratory-system', 'visceral', 'visceral-systems'),
    group('lungs', 'visceral', 'respiratory-system'),
    part('superior-lobe-of-right-lung', 'visceral', 'lungs', { kind: 'organ' }),
    group('thoracic-cavity', 'visceral', 'visceral-systems'),
    part('pleura', 'visceral', 'thoracic-cavity', { kind: 'organ' }),
    group('urinary-system', 'visceral', 'visceral-systems'),
    part('kidney-left', 'visceral', 'urinary-system', { kind: 'organ', side: 'left' }),
    part('urinary-bladder', 'visceral', 'urinary-system', { kind: 'organ' }),
    group('central-nervous-system', 'nervous'),
    group('brain', 'nervous', 'central-nervous-system'),
    group('cerebrum', 'nervous', 'brain'),
    part('thalamus-left', 'nervous', 'cerebrum', { side: 'left' }),
    part('third-ventricle', 'nervous', 'cerebrum'),
    group('meninges', 'nervous', 'central-nervous-system'),
    part('falx-cerebri', 'nervous', 'meninges'),
    group('peripheral-nervous-system', 'nervous'),
    part('femoral-nerve-left', 'nervous', 'peripheral-nervous-system', { kind: 'nerve' }),
    group('sense-organs', 'nervous'),
    part('lens-left', 'nervous', 'sense-organs'),
  ],
})

describe('structure index', () => {
  it('finds parts by system and original node name', () => {
    expect(index.partByNode('skeletal', 'femur-left').id).toBe('femur-left')
    expect(index.partByNode('cardiovascular', 'femur-left')).toBeNull()
  })

  it('counts the parts of each system and layer', () => {
    expect(index.systems.get('cardiovascular').parts).toBe(3)
    expect(index.layerParts.get('heart')).toBe(1)
    expect(index.layerParts.get('arteries')).toBe(1)
  })

  it('marks parts inside a whole organ as inner details', () => {
    expect(index.innerDetails.has('posterior-segment-of-liver-i')).toBe(true)
    expect(index.innerDetails.has('mucosa-of-stomach')).toBe(true)
    expect(index.innerDetails.has('liver')).toBe(false)
  })

  it('finds inner details at any depth, but only in an organ that has a mesh', () => {
    const inside = (kidney) =>
      buildIndex({
        systems: [{ id: 'visceral', models: {} }],
        structures: [
          kidney,
          group('renal-pyramids-left', 'visceral', 'kidney-left'),
          part('renal-pyramid-left', 'visceral', 'renal-pyramids-left'),
        ],
      }).innerDetails
    expect([...inside(part('kidney-left', 'visceral'))]).toEqual(['renal-pyramid-left'])
    expect([...inside(group('kidney-left', 'visceral'))]).toEqual([])
  })

  it('takes a part that the data marks as inner for an inner detail', () => {
    const { innerDetails } = buildIndex({
      systems: [{ id: 'visceral', models: {} }],
      structures: [
        part('pancreas', 'visceral'),
        part('head-of-pancreas', 'visceral', 'pancreas', { inner: true }),
        part('pancreatic-duct', 'visceral', 'pancreas'),
      ],
    })
    expect([...innerDetails]).toEqual(['head-of-pancreas'])
  })
})

describe('layers', () => {
  it('splits the systems into the layers of the plan', () => {
    const layerOf = (id) => index.layers.get(id)
    expect(layerOf('left-atrium')).toBe('heart')
    expect(layerOf('aorta')).toBe('arteries')
    expect(layerOf('superior-vena-cava')).toBe('veins')
    expect(layerOf('acl')).toBe('tendons')
    expect(layerOf('articular-capsule')).toBe('joints')
    expect(layerOf('liver')).toBe('digestive')
    expect(layerOf('pleura')).toBe('respiratory')
    expect(layerOf('kidney-left')).toBe('urinary')
    expect(layerOf('thalamus-left')).toBe('brain')
    expect(layerOf('femoral-nerve-left')).toBe('nerves')
    expect(layerOf('lens-left')).toBe('sense')
  })

  it('draws every layer from one of the nine model files', () => {
    const systems = new Set(LAYERS.map((layer) => layer.system))
    expect(systems.size).toBe(9)
    expect(new Set(LAYERS.map((layer) => layer.id)).size).toBe(LAYERS.length)
    expect(LAYER_BY_ID.get('heart').system).toBe('cardiovascular')
  })

  it('falls back to the system when no group matches', () => {
    expect(layerFor({ system: 'regions' }, new Map())).toBe('skin')
    expect(layerFor({ system: 'insertions' }, new Map())).toBe('attachments')
  })

  it('keeps the sheets around the muscles in a layer of their own', () => {
    const byId = new Map([['fasciae', { id: 'fasciae', system: 'muscular' }]])
    expect(layerFor({ parent: 'fasciae', system: 'muscular' }, byId)).toBe('fasciae')
    expect(layerFor({ system: 'muscular' }, byId)).toBe('muscles')
  })

  it('shows midline parts on either body side', () => {
    expect(sideAllows('left', 'both')).toBe(true)
    expect(sideAllows('left', 'left')).toBe(true)
    expect(sideAllows('left', 'right')).toBe(false)
    expect(sideAllows(undefined, 'right')).toBe(true)
  })
})

describe('part colours', () => {
  it('uses the nearest coloured group, so heart parts are not arteries', () => {
    expect(index.colours.get('left-atrium')).toBe('heart')
    expect(index.colours.get('aorta')).toBe('artery')
  })

  it('gives organs of one system their own shade', () => {
    expect(index.colours.get('liver')).toBe('liver')
    expect(index.colours.get('posterior-segment-of-liver-i')).toBe('liver')
    expect(index.colours.get('stomach')).toBe('stomach')
    expect(index.colours.get('kidney-left')).toBe('kidney')
    expect(index.colours.get('urinary-bladder')).toBe('urinary')
    expect(index.colours.get('thalamus-left')).toBe('deep-brain')
    expect(index.colours.get('third-ventricle')).toBe('ventricle')
    expect(baseColour('liver')).not.toBe(baseColour('digestive'))
  })

  it('keeps green for lymph nodes and gives the organs of that system their own colour', () => {
    const byId = new Map([['thymus', { id: 'thymus', parent: 'lymphoid-system' }]])
    const at = (id, parent) => colourKeyFor({ id, parent, system: 'lymphoid' }, byId)
    expect(at('axillary-lymph-node', 'lymphoid-system')).toBe('lymphatic')
    expect(at('spleen', 'lymphoid-system')).toBe('spleen')
    expect(at('left-lobe-of-thymus', 'thymus')).toBe('thymus')
    expect(at('palatine-tonsil-left', 'lymphoid-system')).toBe('mouth')
  })

  it('tells the surface of the brain from what lies in its depth', () => {
    const byId = new Map([
      ['cerebrum', { id: 'cerebrum', parent: 'central-nervous-system' }],
      ['frontal-lobe', { id: 'frontal-lobe', parent: 'cerebrum' }],
    ])
    const at = (parent) => colourKeyFor({ parent, system: 'nervous' }, byId)
    expect(at('frontal-lobe')).toBe('brain')
    expect(at('cerebrum')).toBe('deep-brain')
  })

  it('falls back to the kind, then the system', () => {
    expect(index.colours.get('acl')).toBe('tendon')
    expect(index.colours.get('femur-left')).toBe('bone')
  })

  it('draws covering sheets see-through and everything else solid', () => {
    expect(index.colours.get('pleura')).toBe('respiratory~sheet')
    expect(index.colours.get('falx-cerebri')).toBe('brain~sheet')
    const byId = new Map([['fasciae', { id: 'fasciae', system: 'muscular' }]])
    const fascia = colourKeyFor({ parent: 'fasciae', kind: 'part', system: 'muscular' }, byId)
    expect(fascia).toBe('tendon~sheet')
    expect(partAlpha(fascia)).toBeLessThan(0.5)
    expect(baseColour(fascia)).toBe(baseColour('tendon'))
    expect(partAlpha('muscle')).toBe(1)
  })

  it('stops on a parent cycle', () => {
    const byId = new Map([
      ['a', { id: 'a', parent: 'b' }],
      ['b', { id: 'b', parent: 'a' }],
    ])
    expect(colourKeyFor({ parent: 'a', system: 'skeletal' }, byId)).toBe('bone')
  })
})

describe('peel slider', () => {
  it('starts with the skin and ends with the organs', () => {
    expect(LAYERS[0].id).toBe('skin')
    expect(LAYERS[PEEL_MAX].group).toBe('organs')
  })

  it('fades layers from the outside in', () => {
    expect(peelFactor('skin', 0)).toBe(1)
    expect(peelFactor('skin', 0.5)).toBe(0.5)
    expect(peelFactor('skin', 1)).toBe(0)
    expect(peelFactor('muscles', 2.5)).toBe(0.5)
    expect(peelFactor(LAYERS[PEEL_MAX].id, PEEL_MAX)).toBe(1)
  })

  it('names the outermost layer left', () => {
    expect(peelStop(0).id).toBe('skin')
    expect(peelStop(2.2).id).toBe('muscles')
    expect(peelStop(PEEL_MAX).id).toBe(LAYERS[PEEL_MAX].id)
  })

  it('takes only the left half of a layer away in the half view', () => {
    const skin = { id: 'skin', visible: true, opacity: 0.8 }
    expect(layerOpacity(skin, 1, 'half')).toBe(0.8)
    expect(isCut('skin', { peel: 1, peelStyle: 'half' })).toBe(true)
    expect(isCut('skin', { peel: 0.4, peelStyle: 'half' })).toBe(false)
    expect(isCut('muscles', { peel: 1, peelStyle: 'half' })).toBe(false)
    expect(isCut('skin', { peel: 1, peelStyle: 'whole' })).toBe(false)
  })

  it('turns what lies over the inner parts into edges in the X-ray', () => {
    const on = (...ids) =>
      Object.fromEntries(LAYERS.map(({ id }) => [id, { visible: ids.includes(id) }]))
    const state = {
      layers: on('skin', 'muscles', 'skeleton', 'sense'),
      peel: 0,
      peelStyle: 'xray',
      selectedIds: [],
      index: { layers: new Map([['biceps', 'muscles']]) },
      broughtEyes: true,
    }
    const edges = (more = {}) =>
      ['skin', 'muscles', 'skeleton'].filter((id) => isEdges(id, { ...state, ...more }))
    // The eyes came with the skin, so the skeleton is what the X-ray shows.
    expect(edges()).toEqual(['skin', 'muscles'])
    expect(edges({ selectedIds: ['biceps'] })).toEqual(['skin'])
    expect(edges({ peel: 1 })).toEqual(['skin'])
    expect(edges({ peelStyle: 'whole' })).toEqual([])
  })

  it('combines a layer opacity with the peel', () => {
    expect(layerOpacity({ id: 'skin', visible: true, opacity: 0.8 }, 0.5)).toBeCloseTo(0.4)
    expect(layerOpacity({ id: 'skin', visible: false, opacity: 1 }, 0)).toBe(0)
  })
})

describe('quality setting', () => {
  const desktop = { coarsePointer: false, screenWidth: 1920, screenHeight: 1080 }
  const phone = { coarsePointer: true, screenWidth: 393, screenHeight: 873 }
  const smallScreen = { coarsePointer: false, screenWidth: 412, screenHeight: 915 }
  const laptop = { coarsePointer: false, screenWidth: 1280, screenHeight: 720 }

  it('picks phone models on touch or small screens when on Auto', () => {
    expect(modelVariant('auto', desktop)).toBe('desktop')
    expect(modelVariant('auto', phone)).toBe('phone')
    expect(modelVariant('auto', smallScreen)).toBe('phone')
    expect(modelVariant('auto', laptop)).toBe('desktop')
    expect(modelVariant('auto', { coarsePointer: false, screenWidth: 0, screenHeight: 0 })).toBe(
      'desktop',
    )
  })

  it('lets High and Low override the device', () => {
    expect(modelVariant('high', phone)).toBe('desktop')
    expect(modelVariant('low', desktop)).toBe('phone')
  })

  it('limits the pixel ratio', () => {
    expect(pixelRatioRange('auto', 3)).toEqual([1, 2])
    expect(pixelRatioRange('high', 1.5)).toEqual([1.5, 1.5])
    expect(pixelRatioRange('low', 2)).toEqual([1, 1])
  })

  it('draws outlines on High, and on Auto except on phones', () => {
    expect(outlinesEnabled('low', desktop)).toBe(false)
    expect(outlinesEnabled('auto', desktop)).toBe(true)
    expect(outlinesEnabled('auto', phone)).toBe(false)
    expect(outlinesEnabled('high', phone)).toBe(true)
  })
})
