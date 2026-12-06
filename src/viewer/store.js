// Shared state of the 3D view: layers, peel, body side, selection, hidden parts, isolate and
// ghost, undo and redo, camera and quality.
import { create } from 'zustand'
import { fetchIndex, fetchWithProgress, modelUrl } from './data.js'
import { FIRST_LAYER, LAYERS, LAYER_BY_ID } from './layers.js'
import {
  browserEnv,
  isPhoneLike,
  loadQuality,
  modelVariant,
  outlinesEnabled,
  saveQuality,
} from './quality.js'
import { partTest } from './visibility.js'

const inBrowser = typeof window !== 'undefined'
const env = inBrowser
  ? browserEnv()
  : { coarsePointer: false, screenWidth: 1920, screenHeight: 1080 }
const startQuality = inBrowser ? loadQuality() : 'auto'

// Model downloads in flight, by system id: { variant, controller }.
const loads = new Map()
let commandCount = 0
let toastCount = 0

const HISTORY_LIMIT = 50
// Moves of one opacity slider within this time count as one step for undo.
const COALESCE_MS = 1200
let lastRecord = { key: null, at: 0 }

/**
 * Every loaded part, by structure id: its system, layer and side, its own meshes (for
 * picking, framing and highlighting) and the batch instances that draw it.
 */
function indexParts(models, index) {
  const parts = new Map()
  for (const [system, model] of Object.entries(models)) {
    for (const mesh of model.meshes) {
      const id = mesh.userData.partId
      if (!parts.has(id)) {
        const layer = index.layers.get(id)
        const side = index.byId.get(id)?.side
        parts.set(id, { id, system, layer, side, meshes: [], instances: [] })
      }
      parts.get(id).meshes.push(mesh)
    }
    for (const [id, instances] of model.instances) parts.get(id)?.instances.push(...instances)
  }
  return parts
}

function initialLayers() {
  return Object.fromEntries(
    LAYERS.map(({ id }) => [id, { id, visible: id === FIRST_LAYER, opacity: 1 }]),
  )
}

/** What undo and redo bring back: every visibility setting, but not the peel or camera. */
const snapshot = (state) => ({
  layers: state.layers,
  solo: state.solo,
  hidden: state.hidden,
  focus: state.focus,
  side: state.side,
})

export const useViewer = create((set, get) => {
  const patchLayer = (id, patch) =>
    set((state) => ({ layers: { ...state.layers, [id]: { ...state.layers[id], ...patch } } }))

  const patchSystem = (id, patch) =>
    set((state) => ({ systems: { ...state.systems, [id]: { ...state.systems[id], ...patch } } }))

  const loadVisibleLayers = () => {
    for (const layer of Object.values(get().layers)) {
      if (layer.visible) get().loadLayer(layer.id)
    }
  }

  const setSelection = (selectedIds) => set({ selectedIds, selectedId: selectedIds.at(-1) ?? null })

  // Parts that can no longer show (layer off, side hidden, hidden, outside Isolate) drop out
  // of the selection and hover.
  const dropHiddenParts = () => {
    const state = get()
    const { index, layers, selectedIds, hoveredId } = state
    if (!index) return
    const allowed = partTest(state)
    const shown = (id) =>
      index.byId.has(id) &&
      layers[index.layers.get(id)]?.visible &&
      allowed(id, index.byId.get(id)?.side)
    const kept = selectedIds.filter(shown)
    if (kept.length !== selectedIds.length) setSelection(kept)
    if (hoveredId && !shown(hoveredId)) set({ hoveredId: null })
  }

  // Saves the current visibility for undo. Changes with the same key in quick succession
  // (one slider being dragged) are one step.
  const record = (key = null) => {
    const now = Date.now()
    const coalesce = key && lastRecord.key === key && now - lastRecord.at < COALESCE_MS
    lastRecord = { key, at: now }
    if (coalesce) return
    set((state) => ({ past: [...state.past, snapshot(state)].slice(-HISTORY_LIMIT), future: [] }))
  }

  const restore = (saved) => {
    set(saved)
    loadVisibleLayers()
    dropHiddenParts()
  }

  const setVisibility = (visibleOf) =>
    Object.fromEntries(
      Object.values(get().layers).map((layer) => [
        layer.id,
        { ...layer, visible: visibleOf(layer) },
      ]),
    )

  return {
    env,
    phoneLike: isPhoneLike(env),
    index: null,
    indexStatus: 'idle',
    quality: startQuality,
    variant: modelVariant(startQuality, env),
    outlines: outlinesEnabled(startQuality, env),
    layers: initialLayers(),
    /** Download state of each model file, by system id: { status, progress }. */
    systems: {},
    solo: null,
    models: {},
    parts: new Map(),
    peel: 0,
    side: 'both',
    hidden: [],
    /** Isolate or ghost: { mode: 'isolate' | 'ghost', ids } or null. */
    focus: null,
    hoveredId: null,
    selectedIds: [],
    /** The last selected part: the one the details panel shows. */
    selectedId: null,
    multiSelect: false,
    past: [],
    future: [],
    cameraMode: 'orbit',
    command: null,
    /** Where the camera rests, for the link: { target, azimuth, polar, distance }. */
    cameraView: null,
    /** A camera view from a link, applied once the body is framed. */
    pendingCamera: null,
    toast: null,

    async start() {
      const { indexStatus } = get()
      if (indexStatus === 'loading' || indexStatus === 'ready') return
      set({ indexStatus: 'loading' })
      try {
        const index = await fetchIndex()
        // Ids from a link that the data does not know are left out.
        const known = (list) => list.filter((id) => index.byId.has(id))
        set((state) => ({
          index,
          indexStatus: 'ready',
          hidden: known(state.hidden),
          focus: state.focus ? { ...state.focus, ids: known(state.focus.ids) } : null,
        }))
        setSelection(known(get().selectedIds))
        loadVisibleLayers()
      } catch {
        set({ indexStatus: 'error' })
      }
    },

    /** Makes sure the model file a layer is drawn from is loaded, in the current quality. */
    loadLayer(layerId) {
      const system = LAYER_BY_ID.get(layerId)?.system
      if (system) get().loadSystem(system)
    },

    async loadSystem(id) {
      const { index, variant } = get()
      if (!index || get().models[id]?.variant === variant) return
      const running = loads.get(id)
      if (running?.variant === variant) return
      running?.controller.abort()

      const controller = new AbortController()
      loads.set(id, { variant, controller })
      patchSystem(id, { status: 'loading', progress: 0 })
      try {
        let shown = 0
        const buffer = await fetchWithProgress(
          modelUrl(index, id, variant),
          (progress) => {
            if (progress - shown < 0.05 && progress < 1) return
            shown = progress
            patchSystem(id, { progress })
          },
          controller.signal,
        )
        const { parseModel, disposeModel } = await import('./models.js')
        const model = await parseModel(buffer, id, index)
        if (controller.signal.aborted) return disposeModel(model)
        const previous = get().models[id]
        set((state) => {
          const models = { ...state.models, [id]: { ...model, variant } }
          return { models, parts: indexParts(models, state.index) }
        })
        patchSystem(id, { status: 'ready', progress: 1 })
        if (previous) disposeModel(previous)
      } catch {
        if (!controller.signal.aborted) patchSystem(id, { status: 'error' })
      } finally {
        if (loads.get(id)?.controller === controller) loads.delete(id)
      }
    },

    setLayerVisible(id, visible) {
      record()
      patchLayer(id, { visible })
      set({ solo: null })
      if (visible) get().loadLayer(id)
      else dropHiddenParts()
    },

    setLayerOpacity(id, opacity) {
      record(`opacity:${id}`)
      patchLayer(id, { opacity })
    },

    /**
     * Shows only some layers (one layer's Solo, or a whole section); pressing the same
     * button again brings the earlier layers back.
     */
    toggleSolo(key, layerIds = [key]) {
      const { solo, layers } = get()
      record()
      if (solo?.key === key) {
        set({ solo: null, layers: setVisibility((layer) => solo.previous[layer.id]) })
      } else {
        const previous =
          solo?.previous ??
          Object.fromEntries(Object.values(layers).map((layer) => [layer.id, layer.visible]))
        const shown = new Set(layerIds)
        set({
          solo: { key, previous },
          peel: 0,
          layers: setVisibility((layer) => shown.has(layer.id)),
        })
      }
      loadVisibleLayers()
      dropHiddenParts()
    },

    setPeel(peel) {
      set({ peel })
    },

    /** Body side to show: 'both', 'left' or 'right'. Midline parts always show. */
    setSide(side) {
      if (side === get().side) return
      record()
      set({ side })
      dropHiddenParts()
    },

    hover(id) {
      if (get().hoveredId !== id) set({ hoveredId: id })
    },

    /** Selects one part, or nothing. */
    select(id) {
      const { selectedIds } = get()
      if (selectedIds.length === (id ? 1 : 0) && (!id || selectedIds[0] === id)) return
      setSelection(id ? [id] : [])
    },

    /** Adds a part to the selection, or takes it out if it is already in. */
    toggleSelected(id) {
      if (!id) return
      const { selectedIds } = get()
      setSelection(
        selectedIds.includes(id) ? selectedIds.filter((each) => each !== id) : [...selectedIds, id],
      )
    },

    setMultiSelect(multiSelect) {
      set({ multiSelect })
    },

    /** Shows only the selected parts; pressing again shows everything again. */
    toggleIsolate() {
      const { focus, selectedIds } = get()
      if (focus?.mode === 'isolate') {
        record()
        set({ focus: null })
        return
      }
      const ids = selectedIds.length ? selectedIds : focus?.ids
      if (!ids?.length) return
      record()
      set({ focus: { mode: 'isolate', ids: [...ids] } })
      dropHiddenParts()
      get().sendCamera('fly', { ids: [...ids] })
    },

    /** Keeps the selected parts and turns everything else into faint glass. */
    toggleGhost() {
      const { focus, selectedIds } = get()
      if (focus?.mode === 'ghost') {
        record()
        set({ focus: null })
        return
      }
      const ids = selectedIds.length ? selectedIds : focus?.ids
      if (!ids?.length) return
      record()
      set({ focus: { mode: 'ghost', ids: [...ids] } })
      dropHiddenParts()
    },

    clearFocus() {
      if (!get().focus) return
      record()
      set({ focus: null })
    },

    hideSelected() {
      const { selectedIds, hidden } = get()
      if (!selectedIds.length) return
      record()
      set({ hidden: [...new Set([...hidden, ...selectedIds])] })
      setSelection([])
      dropHiddenParts()
    },

    unhideAll() {
      if (!get().hidden.length) return
      record()
      set({ hidden: [] })
    },

    undo() {
      const { past } = get()
      if (!past.length) return
      lastRecord = { key: null, at: 0 }
      const previous = past.at(-1)
      set((state) => ({
        past: state.past.slice(0, -1),
        future: [...state.future, snapshot(state)],
      }))
      restore(previous)
    },

    redo() {
      const { future } = get()
      if (!future.length) return
      lastRecord = { key: null, at: 0 }
      const next = future.at(-1)
      set((state) => ({
        future: state.future.slice(0, -1),
        past: [...state.past, snapshot(state)],
      }))
      restore(next)
    },

    setCameraMode(cameraMode) {
      set({ cameraMode })
    },

    /** Camera requests (fly, reset, view, zoom) are picked up by the camera rig in the canvas. */
    sendCamera(type, details = {}) {
      commandCount += 1
      set({ command: { type, ...details, count: commandCount } })
    },

    /** Flies to one part, or to the whole selection. */
    flyTo(id) {
      const ids = id ? [id] : get().selectedIds
      if (ids.length) get().sendCamera('fly', { ids })
    },

    setCameraView(cameraView) {
      set({ cameraView })
    },

    takePendingCamera() {
      const camera = get().pendingCamera
      if (camera) set({ pendingCamera: null })
      return camera
    },

    /** Applies a view read from a link. Undo history starts again from here. */
    applyView(view) {
      const layers = view.layers
        ? Object.fromEntries(
            LAYERS.map(({ id }) => [
              id,
              { id, ...(view.layers[id] ?? { visible: false, opacity: 1 }) },
            ]),
          )
        : initialLayers()
      set({
        layers,
        solo: null,
        hidden: view.hidden,
        focus: view.focus,
        side: view.side,
        peel: view.peel,
        cameraMode: view.mode,
        pendingCamera: view.camera,
        past: [],
        future: [],
      })
      setSelection(view.selected)
      if (view.camera && get().index) get().sendCamera('restore')
      loadVisibleLayers()
    },

    showToast(message) {
      toastCount += 1
      set({ toast: { message, id: toastCount } })
    },

    setQuality(quality) {
      saveQuality(quality)
      set({
        quality,
        variant: modelVariant(quality, env),
        outlines: outlinesEnabled(quality, env),
      })
      loadVisibleLayers()
    },
  }
})
