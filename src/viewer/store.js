// Shared state of the 3D view: layers, peel, body side, hover, selection, camera and quality.
import { create } from 'zustand'
import { fetchIndex, fetchWithProgress, modelUrl } from './data.js'
import { FIRST_LAYER, LAYERS, LAYER_BY_ID, sideAllows } from './layers.js'
import {
  browserEnv,
  isPhoneLike,
  loadQuality,
  modelVariant,
  outlinesEnabled,
  saveQuality,
} from './quality.js'

const inBrowser = typeof window !== 'undefined'
const env = inBrowser
  ? browserEnv()
  : { coarsePointer: false, screenWidth: 1920, screenHeight: 1080 }
const startQuality = inBrowser ? loadQuality() : 'auto'

// Model downloads in flight, by system id: { variant, controller }.
const loads = new Map()
let commandCount = 0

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

  // A part on a layer that was just switched off, or on the body side just hidden, can no
  // longer be selected or hovered.
  const dropHiddenParts = () => {
    const { index, layers, side, selectedId, hoveredId } = get()
    const hidden = (id) =>
      id &&
      (!layers[index?.layers.get(id)]?.visible || !sideAllows(index?.byId.get(id)?.side, side))
    if (hidden(selectedId)) set({ selectedId: null })
    if (hidden(hoveredId)) set({ hoveredId: null })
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
    hoveredId: null,
    selectedId: null,
    cameraMode: 'orbit',
    command: null,

    async start() {
      const { indexStatus } = get()
      if (indexStatus === 'loading' || indexStatus === 'ready') return
      set({ indexStatus: 'loading' })
      try {
        set({ index: await fetchIndex(), indexStatus: 'ready' })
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
      patchLayer(id, { visible })
      set({ solo: null })
      if (visible) get().loadLayer(id)
      else dropHiddenParts()
    },

    setLayerOpacity(id, opacity) {
      patchLayer(id, { opacity })
    },

    /**
     * Shows only some layers (one layer's Solo, or a whole section); pressing the same
     * button again brings the earlier layers back.
     */
    toggleSolo(key, layerIds = [key]) {
      const { solo, layers } = get()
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
      set({ side })
      dropHiddenParts()
    },

    hover(id) {
      if (get().hoveredId !== id) set({ hoveredId: id })
    },

    select(id) {
      if (get().selectedId !== id) set({ selectedId: id })
    },

    setCameraMode(cameraMode) {
      set({ cameraMode })
    },

    /** Camera requests (fly, reset, view, zoom) are picked up by the camera rig in the canvas. */
    sendCamera(type, details = {}) {
      commandCount += 1
      set({ command: { type, ...details, count: commandCount } })
    },

    flyTo(id = get().selectedId) {
      if (id) get().sendCamera('fly', { id })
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
