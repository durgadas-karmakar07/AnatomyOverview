// The view in the address bar: body, camera, camera style, layers, selection, hidden parts,
// isolate or ghost, body side and peel. Kept short (only what differs from the opening
// view) and versioned, so links made today keep working when the format grows.
import { activityText, hasOwnView, parseActivity } from './activitySlice.js'
import { parseStoryLink } from './diseaseStory.js'
import { FIRST_LAYER, LAYERS, LAYER_BY_ID, PEEL_MAX, PEEL_STYLES } from './layers.js'

export const LINK_VERSION = 2
const MOST_LINKED_LABELS = 20

/**
 * The peel of a link in today's steps. In version 1 the fasciae belonged to the muscles; now
 * they are a layer of their own, so everything below the skin comes off one step later.
 */
const peelOf = (value, version) => (version === 1 && value > 1 ? value + 1 : value)

const round = (value, digits = 3) => Number(value.toFixed(digits))
const ids = (list) => list.join(',')
const splitIds = (text) => (text ? text.split(',').filter(Boolean) : [])

/**
 * Turns a view into the text after "#". Returns '' for the opening view. `shorten` may
 * write long lists of parts briefly (whole groups instead of their parts).
 */
export function encodeView(view, shorten = (list) => list) {
  const params = new URLSearchParams()

  if (view.body === 'woman') params.set('body', 'woman')
  if (view.activity) {
    params.set('do', activityText(view.activity))
    // A journey or a quiz makes its own view (and must not give an answer away).
    if (hasOwnView(view.activity.kind)) return `v=${LINK_VERSION}&${params}`
  }
  // A step of a disease page stands for its layers and marked parts, so those are left out.
  const story = view.focus?.story
  if (story) params.set('dis', story)
  const shown = LAYERS.filter((layer) => view.layers[layer.id]?.visible).map((layer) => {
    const percent = Math.round((view.layers[layer.id].opacity ?? 1) * 100)
    return percent === 100 ? layer.id : `${layer.id}.${percent}`
  })
  if (!story && shown.join(',') !== FIRST_LAYER) params.set('on', shown.join(',') || '-')

  if (view.selected?.length) params.set('sel', ids(view.selected))
  if (view.hidden?.length) params.set('hide', ids(shorten(view.hidden)))
  if (!story && view.focus?.ids.length)
    params.set(view.focus.mode === 'ghost' ? 'ghost' : 'iso', ids(shorten(view.focus.ids)))
  if (view.side && view.side !== 'both') params.set('side', view.side)
  if (view.peel > 0) params.set('peel', String(round(view.peel, 2)))
  if (view.peelStyle && view.peelStyle !== 'whole') params.set('cut', view.peelStyle)
  if (view.pinned?.length) params.set('lab', ids(view.pinned))
  if (view.mode === 'capsule') params.set('mode', 'capsule')
  if (view.camera) {
    const { target, azimuth, polar, distance } = view.camera
    params.set('cam', [...target, azimuth, polar, distance].map((n) => round(n)).join(','))
  }

  if (![...params.keys()].length) return ''
  return `v=${LINK_VERSION}&${params.toString().replace(/%2C/g, ',')}`
}

/** Reads a view from the text after "#". Unknown or broken values are left out. */
export function decodeView(hash) {
  const params = new URLSearchParams(hash.replace(/^#/, ''))
  const version = Number(params.get('v'))
  if (version !== 1 && version !== LINK_VERSION) return null

  const view = {
    body: params.get('body') === 'woman' ? 'woman' : 'man',
    layers: null,
    selected: splitIds(params.get('sel')),
    hidden: splitIds(params.get('hide')),
    focus: null,
    side: ['left', 'right'].includes(params.get('side')) ? params.get('side') : 'both',
    peel: 0,
    peelStyle: PEEL_STYLES.includes(params.get('cut')) ? params.get('cut') : 'whole',
    pinned: splitIds(params.get('lab')).slice(0, MOST_LINKED_LABELS),
    mode: params.get('mode') === 'capsule' ? 'capsule' : 'orbit',
    camera: null,
  }

  // A part to show, from the Library page. The address then turns into that of the full view.
  const show = params.get('show')
  if (/^[\w-]{1,80}$/.test(show ?? '')) view.show = show

  const activity = parseActivity(params.get('do'))
  if (activity) view.activity = activity

  // The open disease page and its step: { id, step }.
  const disease = parseStoryLink(params.get('dis'))
  if (disease) view.disease = disease

  if (params.has('on')) {
    view.layers = Object.fromEntries(
      LAYERS.map((layer) => [layer.id, { visible: false, opacity: 1 }]),
    )
    for (const item of splitIds(params.get('on'))) {
      const [id, percent] = item.split('.')
      if (!LAYER_BY_ID.has(id)) continue
      const opacity = percent === undefined ? 1 : Number(percent) / 100
      view.layers[id] = {
        visible: true,
        opacity: Number.isFinite(opacity) ? Math.min(1, Math.max(0, opacity)) : 1,
      }
    }
  }

  for (const mode of ['iso', 'ghost']) {
    const list = splitIds(params.get(mode))
    if (list.length) view.focus = { mode: mode === 'ghost' ? 'ghost' : 'isolate', ids: list }
  }

  const peel = peelOf(Number(params.get('peel')), version)
  if (Number.isFinite(peel)) view.peel = Math.min(PEEL_MAX, Math.max(0, peel))

  const camera = splitIds(params.get('cam')).map(Number)
  if (camera.length === 6 && camera.every(Number.isFinite) && camera[5] > 0) {
    const [x, y, z, azimuth, polar, distance] = camera
    view.camera = { target: [x, y, z], azimuth, polar, distance }
  }

  return view
}
