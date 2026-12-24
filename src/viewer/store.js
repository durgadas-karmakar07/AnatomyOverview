// Shared state of the 3D view: layers, peel, body side, selection, hidden parts, isolate and
// ghost, undo and redo, camera and quality.
import { create } from 'zustand'
import { loadStudyMode, saveStudyMode } from './content.js'
import { expandIds, fetchIndex, fetchWithProgress, modelUrl } from './data.js'
import { FIRST_LAYER, LAYERS, LAYER_BY_ID, peelFactor, sideAllows, withEyes } from './layers.js'
import {
  browserEnv,
  isPhoneLike,
  loadQuality,
  modelVariant,
  outlinesEnabled,
  saveQuality,
} from './quality.js'
import { GHOST_OPACITY, partTest } from './visibility.js'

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

  // Flies to parts now if they are loaded, or as soon as their models arrive.
  const flyWhenLoaded = (ids) => {
    if (ids.every((id) => get().parts.has(id))) get().sendCamera('fly', { ids })
    else set({ pendingFly: ids })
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
    /** True while the sense organs are on only because the skin or muscles are. */
    broughtEyes: false,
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
    /** Parts to fly to once their models have loaded (search and tree results). */
    pendingFly: null,
    /** Depth of the text: 'basic' or 'mbbs'. */
    studyMode: inBrowser ? loadStudyMode() : 'basic',
    /** The open disease page ({ id, name, structures }), or null. */
    disease: null,
    /** Which layers were on before the disease page opened, to bring them back. */
    beforeDisease: null,
    toast: null,

    async start() {
      const { indexStatus } = get()
      if (indexStatus === 'loading' || indexStatus === 'ready') return
      set({ indexStatus: 'loading' })
      try {
        const index = await fetchIndex()
        // A link may name groups (written for short links) or ids the data does not know:
        // groups become their parts and unknown ids are left out.
        set((state) => ({
          index,
          indexStatus: 'ready',
          hidden: expandIds(index, state.hidden),
          focus: state.focus ? { ...state.focus, ids: expandIds(index, state.focus.ids) } : null,
        }))
        setSelection(get().selectedIds.filter((id) => index.byId.get(id)?.mesh))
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
        const pending = get().pendingFly
        if (pending?.every((part) => get().parts.has(part))) {
          set({ pendingFly: null })
          get().sendCamera('fly', { ids: pending })
        }
      } catch {
        if (!controller.signal.aborted) patchSystem(id, { status: 'error' })
      } finally {
        if (loads.get(id)?.controller === controller) loads.delete(id)
      }
    },

    setLayerVisible(id, visible) {
      record()
      const { layers, broughtEyes } = get()
      const ids = visible ? withEyes([id]) : [id]
      if (visible && ids.includes('sense') && id !== 'sense' && !layers.sense.visible) {
        set({ broughtEyes: true })
      } else if (id === 'sense') {
        set({ broughtEyes: false })
      }
      for (const each of ids) patchLayer(each, { visible })
      // Eyes that came with the skin or muscles leave with the last of them.
      const now = get().layers
      if (!visible && broughtEyes && !now.skin.visible && !now.muscles.visible) {
        patchLayer('sense', { visible: false })
        set({ broughtEyes: false })
      }
      set({ solo: null })
      if (visible) for (const each of ids) get().loadLayer(each)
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
        const shown = new Set(withEyes(layerIds))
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

    /**
     * Shows a search or tree result. A part is selected; a group is kept solid while the
     * rest turns to glass; a layer is shown with the other layers faded. Whatever stands in
     * the way (layer off, peeled, hidden, other body side, Isolate) is cleared, as one undo
     * step, and the camera flies to it.
     */
    showStructure(target) {
      const { index } = get()
      if (!index) return
      if (target.startsWith('layer:')) {
        get().focusLayer(target.slice('layer:'.length))
        return
      }
      const structure = index.byId.get(target)
      // A part stands for itself, and a group for the parts of its own system: the muscle
      // attachment areas filed under bones are separate parts of another system.
      const ids = structure?.mesh ? [target] : index.ownParts(target)
      if (!structure || !ids.length) return
      record()
      const state = get()
      const wanted = new Set(ids)
      const neededLayers = new Set(ids.map((id) => index.layers.get(id)))
      const layers = { ...state.layers }
      for (const layerId of neededLayers) {
        const layer = layers[layerId]
        layers[layerId] = { ...layer, visible: true, opacity: layer.opacity || 1 }
      }
      const peeled = [...neededLayers].some((layerId) => peelFactor(layerId, state.peel) < 0.5)
      const offSide = ids.some((id) => !sideAllows(index.byId.get(id)?.side, state.side))
      const keepsFocus = state.focus && ids.every((id) => state.focus.ids.includes(id))
      set({
        layers,
        solo: null,
        hidden: state.hidden.filter((id) => !wanted.has(id)),
        side: offSide ? 'both' : state.side,
        peel: peeled ? 0 : state.peel,
        focus: structure.mesh ? (keepsFocus ? state.focus : null) : { mode: 'ghost', ids },
      })
      setSelection(structure.mesh ? [target] : [])
      loadVisibleLayers()
      flyWhenLoaded(ids)
    },

    setStudyMode(studyMode) {
      saveStudyMode(studyMode)
      set({ studyMode })
    },

    /**
     * Opens a disease page: the body becomes glass and the body parts its sources name are
     * marked. The skin stays glass when organs are marked too, since it would hide them.
     */
    openDisease(disease) {
      const { index, beforeDisease } = get()
      if (!index) return
      record()
      const saved = beforeDisease ?? snapshot(get())
      const all = disease.structures.flatMap((id) =>
        index.byId.get(id)?.mesh ? [id] : index.ownParts(id),
      )
      const inside = all.filter((id) => index.layers.get(id) !== 'skin')
      const ids = [...new Set(inside.length ? inside : all)]
      const needed = new Set([...ids.map((id) => index.layers.get(id)), 'skin'])
      set({
        disease,
        beforeDisease: saved,
        layers: Object.fromEntries(
          LAYERS.map(({ id }) => [id, { id, visible: needed.has(id), opacity: 1 }]),
        ),
        solo: null,
        hidden: [],
        side: 'both',
        peel: 0,
        focus: { mode: 'ghost', ids, marked: true },
      })
      setSelection([])
      loadVisibleLayers()
      get().sendCamera('reset')
    },

    closeDisease() {
      const { beforeDisease } = get()
      set({ disease: null, beforeDisease: null })
      if (beforeDisease) {
        record()
        restore(beforeDisease)
      }
    },

    /** Shows one layer in full, fades every other visible layer, and flies to it. */
    focusLayer(layerId) {
      if (!LAYER_BY_ID.has(layerId)) return
      record()
      const layers = Object.fromEntries(
        Object.values(get().layers).map((layer) => {
          if (layer.id === layerId) return [layer.id, { ...layer, visible: true, opacity: 1 }]
          if (!layer.visible) return [layer.id, layer]
          return [layer.id, { ...layer, opacity: Math.min(layer.opacity, GHOST_OPACITY) }]
        }),
      )
      set({ layers, solo: null, focus: null, peel: 0 })
      loadVisibleLayers()
      dropHiddenParts()
      const { index } = get()
      if (index) {
        flyWhenLoaded([...index.layers].filter(([, id]) => id === layerId).map(([part]) => part))
      }
    },

    /** Hides or shows the parts of a tree branch (showing also turns their layers on). */
    setBranchHidden(id, hide) {
      const { index, hidden, layers } = get()
      const ids = index?.ownParts(id) ?? []
      if (!ids.length) return
      record()
      if (hide) {
        set({ hidden: [...new Set([...hidden, ...ids])] })
      } else {
        const shown = new Set(ids)
        const next = { ...layers }
        for (const layerId of new Set(ids.map((part) => index.layers.get(part)))) {
          next[layerId] = { ...next[layerId], visible: true }
        }
        set({ hidden: hidden.filter((part) => !shown.has(part)), layers: next, solo: null })
        loadVisibleLayers()
      }
      dropHiddenParts()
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
      // Once the data is loaded, groups named in the link become their parts at once.
      const { index } = get()
      const expand = (list) => (index ? expandIds(index, list) : list)
      set({
        layers,
        solo: null,
        hidden: expand(view.hidden),
        focus: view.focus ? { ...view.focus, ids: expand(view.focus.ids) } : null,
        side: view.side,
        peel: view.peel,
        cameraMode: view.mode,
        pendingCamera: view.camera,
        past: [],
        future: [],
        disease: null,
        beforeDisease: null,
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
