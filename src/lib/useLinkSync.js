import { useEffect } from 'react'
import { compressIds } from '../viewer/data.js'
import { decodeView, encodeView } from '../viewer/link.js'
import { useViewer } from '../viewer/store.js'

const LINKED = [
  'activity',
  'body',
  'layers',
  'selectedIds',
  'hidden',
  'focus',
  'side',
  'peel',
  'peelStyle',
  'pinned',
  'cameraMode',
  'cameraView',
]

function viewOf(state) {
  return {
    activity: state.activity,
    body: state.body,
    layers: state.layers,
    selected: state.selectedIds,
    hidden: state.hidden,
    focus: state.focus,
    side: state.side,
    peel: state.peel,
    peelStyle: state.peelStyle,
    pinned: state.pinned,
    mode: state.cameraMode,
    // Until the camera has settled once, keep the camera a link brought in.
    camera: state.cameraView ?? state.pendingCamera,
  }
}

/** The text after "#" for a state: long part lists are written as whole groups. */
function hashOf(state) {
  const shorten = (list) => (state.index ? compressIds(state.index, list) : list)
  return encodeView(viewOf(state), shorten)
}

/** The text after "#" of the current view, for a saved view. */
export const currentView = () => hashOf(useViewer.getState()) || 'v=2'

/** The address of the current view, for the Copy link button. */
export function currentLink() {
  const hash = hashOf(useViewer.getState())
  return `${window.location.origin}${window.location.pathname}${hash ? `#${hash}` : ''}`
}

/**
 * Keeps the view in the address bar: reads it once before loading (and again when the
 * address changes), then writes it back a moment after each change, without adding
 * browser history entries.
 */
export function useLinkSync() {
  useEffect(() => {
    const current = () => window.location.hash.replace(/^#/, '')
    let written = current()
    const read = () => {
      const view = decodeView(current())
      if (view) useViewer.getState().applyView(view)
      return view
    }
    const show = (view) => {
      if (view?.show) useViewer.getState().showStructure(view.show, view.body)
    }
    const first = read()
    useViewer
      .getState()
      .start()
      .then(() => show(first))

    let timer = null
    const write = () => {
      const hash = hashOf(useViewer.getState())
      if (hash === written) return
      written = hash
      const { pathname, search } = window.location
      window.history.replaceState(window.history.state, '', hash ? `#${hash}` : pathname + search)
    }
    const unsubscribe = useViewer.subscribe((state, previous) => {
      if (!LINKED.some((key) => state[key] !== previous[key])) return
      clearTimeout(timer)
      timer = setTimeout(write, 400)
    })
    const onHashChange = () => {
      if (current() === written) return
      written = current()
      show(read())
    }
    window.addEventListener('hashchange', onHashChange)
    return () => {
      unsubscribe()
      clearTimeout(timer)
      window.removeEventListener('hashchange', onHashChange)
    }
  }, [])
}
