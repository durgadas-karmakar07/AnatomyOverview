// Shared state of the 3D view: body (man or woman), layers, peel, body side, selection, hidden parts, isolate and
// ghost, undo and redo, camera and quality.
import { create } from 'zustand'
import { loadStudyMode, saveStudyMode } from './content.js'
import { activitySlice } from './activitySlice.js'
import { NO_STORY, diseaseSlice } from './diseaseSlice.js'
import { BODIES, expandIds, fetchIndex, fetchWithProgress, modelUrl, otherBody } from './data.js'
import {
  FIRST_LAYER,
  LAYERS,
  LAYER_BY_ID,
  PEEL_STYLES,
  peelFactor,
  sideAllows,
  withEyes,
} from './layers.js'
import { loadSkinTone, saveSkinTone } from './skinTone.js'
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
// Index downloads in flight, by body.
const indexLoads = new Map()
// Models of a body that is being switched to, by system id. They wait here, and the body
// before stays on screen, until every visible layer has arrived.
let staged = {}
let commandCount = 0
let toastCount = 0

const HISTORY_LIMIT = 50
/** More pinned labels than this would cover the body. */
export const MOST_LABELS = 20
// Moves of one opacity slider within this time count as one step for undo.
const COALESCE_MS = 1200
/** Colour keys of the parts that the surface of the brain covers from every side. */
const DEEP_IN_BRAIN = new Set(['deep-brain', 'ventricle'])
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

/** Whether the 3D view still draws the body before, while the models of this one load. */
export const isSwitching = ({ body, shownBody }) => shownBody !== null && shownBody !== body

/** Whether the model of a visible layer is still on its way. */
export const isLoading = ({ index, layers, systems }) =>
  LAYERS.some(
    ({ id, system }) =>
      layers[id].visible && index.layerParts.get(id) && systems[system]?.status === 'loading',
  )

/** Frees the graphics memory of models that are no longer drawn. */
async function dispose(models) {
  const list = Object.values(models)
  if (!list.length) return
  const { disposeModel } = await import('./models.js')
  list.forEach(disposeModel)
}

/** Parts named in a view, as the parts of one body: what it does not have is left out. */
function partsOf(index, { hidden, focus }) {
  const ids = focus ? expandIds(index, focus.ids) : []
  return {
    hidden: expandIds(index, hidden),
    focus: ids.length ? { ...focus, ids } : null,
  }
}

/** What undo and redo bring back: the body and every visibility setting, not the peel or camera. */
const snapshot = (state) => ({
  body: state.body,
  layers: state.layers,
  solo: state.solo,
  hidden: state.hidden,
  focus: state.focus,
  side: state.side,
  // Changes made while a disease page is open belong to it (see undo and closeDisease).
  page: state.disease?.id ?? null,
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
    // With nothing left to wait for, the other body can show at once.
    showStagedBody()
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
  // `flight` can ask for more: the side to look from, more room, or the whole body.
  const flyWhenLoaded = (ids, flight = null) => {
    const loaded = !isSwitching(get()) && ids.every((id) => get().parts.has(id))
    if (loaded) get().sendCamera(flight?.whole ? 'reset' : 'fly', { ids, ...flight })
    else set({ pendingFly: ids, pendingFlight: flight })
  }

  const flyToPending = () => {
    const { pendingFly, pendingFlight } = get()
    if (!pendingFly) return
    set({ pendingFly: null, pendingFlight: null })
    flyWhenLoaded(pendingFly, pendingFlight)
  }

  /** The loaded models of the current body: on screen, or waiting while the body switches. */
  const ownModels = () => (isSwitching(get()) ? staged : get().models)

  // Puts the new body on screen once none of its visible layers is still loading.
  const showStagedBody = () => {
    const { body, index, models: before, pendingFront } = get()
    if (!isSwitching(get()) || isLoading(get())) return
    const models = staged
    staged = {}
    set({ models, parts: indexParts(models, index), shownBody: body, pendingFront: null })
    dispose(before)
    if (pendingFront) get().sendCamera(pendingFront.type, pendingFront.details)
    flyToPending()
  }

  const loadIndex = (body) => {
    if (get().indexes[body]) return Promise.resolve(get().indexes[body])
    if (!indexLoads.has(body)) {
      const load = fetchIndex(body)
        .then((index) => {
          set((state) => ({ indexes: { ...state.indexes, [body]: index } }))
          return index
        })
        .finally(() => indexLoads.delete(body))
      indexLoads.set(body, load)
    }
    return indexLoads.get(body)
  }

  /**
   * Runs `then` once the index of a body is there: at once if it is loaded. The body on
   * screen keeps working meanwhile, and choosing something else drops the request.
   */
  const withBody = (body, then) => {
    set({ pendingBody: null, bodyError: null })
    if (body === get().body || get().indexes[body]) {
      then()
      return
    }
    set({ pendingBody: body })
    loadIndex(body).then(
      () => {
        if (get().pendingBody !== body) return
        set({ pendingBody: null })
        then()
      },
      () => {
        if (get().pendingBody !== body) return
        set({ pendingBody: null, bodyError: { body, retry: () => withBody(body, then) } })
      },
    )
  }

  /**
   * Makes a body with a loaded index the current one, with changes to the view on top.
   * Selected, hidden and isolated parts stay when the body has them.
   */
  const enterBody = (body, view = {}) => {
    const { body: before, models, shownBody, indexes, selectedIds } = get()
    if (body === before && get().index) {
      set(view)
      return
    }
    for (const { controller } of loads.values()) controller.abort()
    loads.clear()
    dispose(staged)
    staged = {}
    const index = indexes[body]
    // Going back before the other body appeared: its models are still on screen.
    const loaded = body === shownBody ? Object.keys(models) : []
    set({
      ...view,
      ...partsOf(index, { ...get(), ...view }),
      body,
      index,
      indexStatus: 'ready',
      systems: Object.fromEntries(loaded.map((id) => [id, { status: 'ready', progress: 1 }])),
      hoveredId: null,
      pendingFly: null,
      pendingFront: null,
    })
    setSelection(selectedIds.filter((id) => index.byId.get(id)?.mesh))
  }

  const restore = (saved) => {
    const view = { ...saved }
    delete view.page
    set({ pendingBody: null, bodyError: null })
    enterBody(saved.body, view)
    loadVisibleLayers()
    dropHiddenParts()
  }

  /** Shows one part or group of a body whose index is loaded (see showStructure). */
  const reveal = (target, body) => {
    const index = body === get().body ? get().index : get().indexes[body]
    const structure = index.byId.get(target)
    // A part stands for itself, and a group for the parts of its own system: the muscle
    // attachment areas filed under bones are separate parts of another system.
    const ids = structure?.mesh ? [target] : index.ownParts(target)
    if (!structure || !ids.length) return
    record()
    enterBody(body)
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
    const glass = { mode: 'ghost', ids }
    // What lies inside an organ or deep in the brain is only seen when the rest is glass.
    const inside = index.innerDetails.has(target) || DEEP_IN_BRAIN.has(index.colours.get(target))
    const partFocus = inside ? glass : null
    set({
      layers,
      solo: null,
      hidden: state.hidden.filter((id) => !wanted.has(id)),
      side: offSide ? 'both' : state.side,
      peel: peeled ? 0 : state.peel,
      focus: structure.mesh ? (keepsFocus ? state.focus : partFocus) : glass,
    })
    setSelection(structure.mesh ? [target] : [])
    loadVisibleLayers()
    flyWhenLoaded(ids)
  }

  /** Drops the undo steps made inside a disease page: they mean nothing without it. */
  const forgetPage = () =>
    set(({ past }) => ({ past: past.filter(({ page }) => !page), future: [] }))

  /** Whether the other body lacks everything a disease page is about: its missing part. */
  const missingFor = (disease, body) => {
    const { index, indexes } = get()
    const has = (id, there) => there.partsUnder(id).length > 0
    if (!disease?.structures.length) return null
    if (disease.structures.some((id) => has(id, indexes[body]))) return null
    return index.byId.get(disease.structures.find((id) => has(id, index))) ?? null
  }

  /** Opens a disease page on a body whose index is loaded (see openDisease). */
  const markDisease = (disease, body) => {
    // From one page to the next: undo goes back to the view before the first one.
    if (get().disease) forgetPage()
    else record()
    const saved = get().beforeDisease ?? {
      ...snapshot(get()),
      peel: get().peel,
      peelStyle: get().peelStyle,
      camera: get().cameraView,
    }
    enterBody(body)
    const { index } = get()
    const all = disease.structures.flatMap((id) =>
      index.byId.get(id)?.mesh ? [id] : index.ownParts(id),
    )
    const inside = all.filter((id) => index.layers.get(id) !== 'skin')
    const ids = [...new Set(inside.length ? inside : all)]
    const needed = new Set([...ids.map((id) => index.layers.get(id)), 'skin'])
    set({
      ...NO_STORY,
      diseaseRun: get().diseaseRun,
      disease,
      beforeDisease: saved,
      layers: Object.fromEntries(
        LAYERS.map(({ id }) => [id, { id, visible: needed.has(id), opacity: 1 }]),
      ),
      solo: null,
      hidden: [],
      side: 'both',
      peel: 0,
      peelStyle: 'whole',
      focus: { mode: 'ghost', ids, marked: true },
    })
    setSelection([])
    loadVisibleLayers()
    // Each step of a story brings its own view.
    if (!disease.steps) get().sendCamera('reset')
  }

  /** What a link to a disease page changes besides its step, or nothing: { view }. */
  const ownView = ({ selected, hidden, side, peel }) =>
    selected.length || hidden.length || side !== 'both' || peel
      ? { view: { selected, hidden, side, peel } }
      : {}

  /** The own changes of a link to a disease page, once its step is on screen. */
  const applyLinked = ({ selected, hidden, side, peel }) => {
    const { index } = get()
    set({ hidden: partsOf(index, { hidden, focus: null }).hidden, side, peel })
    setSelection(selected.filter((id) => index.byId.get(id)?.mesh))
    dropHiddenParts()
  }

  /** Sets everything a link holds but the body (see applyView). */
  const setView = (view) => {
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
    const { hidden, focus } = index ? partsOf(index, view) : view
    set({
      layers,
      solo: null,
      hidden,
      focus,
      side: view.side,
      peel: view.peel,
      peelStyle: view.peelStyle ?? 'whole',
      pinned: view.pinned ?? [],
      cameraMode: view.mode,
      pendingCamera: view.camera,
      past: [],
      future: [],
      ...NO_STORY,
      activity: view.activity ?? null,
      beforeActivity: null,
      disease: null,
      beforeDisease: null,
      pendingDisease: view.disease
        ? { ...view.disease, keepsCamera: Boolean(view.camera), ...ownView(view) }
        : null,
    })
    setSelection(view.selected)
    if (view.camera && index) get().sendCamera('restore')
    loadVisibleLayers()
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
    /** The chosen body, 'man' or 'woman', and its index. */
    body: 'man',
    index: null,
    indexStatus: 'idle',
    /** The indexes read so far, by body. */
    indexes: {},
    /** The body `models` and `parts` belong to: the one before while a switch is loading. */
    shownBody: null,
    /** The body asked for while its index is still loading. */
    pendingBody: null,
    /** The body whose index could not be loaded, with a retry: { body, retry } or null. */
    bodyError: null,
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
    /** What the slider does with the layers it passes: see PEEL_STYLES. */
    peelStyle: 'whole',
    /** The skin tone of both bodies, a place in SKIN_TONES. */
    skinTone: loadSkinTone(),
    /** Parts with a label pinned to them, and whether the labels show. */
    pinned: [],
    labelsShown: true,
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
    pendingFlight: null,
    /** The front view to repeat once the body being switched to is on screen: { type, details }. */
    pendingFront: null,
    /** Depth of the text: 'basic' or 'mbbs'. */
    studyMode: inBrowser ? loadStudyMode() : 'basic',
    /** The open disease page ({ id, name, structures }), or null. */
    disease: null,
    /** Which layers were on before the disease page opened, to bring them back. */
    beforeDisease: null,
    toast: null,
    /** The sheet with the text on phones: null, 'half' or 'full'. */
    sheet: null,
    ...diseaseSlice(set, get, {
      loadVisibleLayers,
      clearSelection: () => setSelection([]),
      applyLinked,
    }),
    ...activitySlice(set, get, {
      save: () => {
        const { peel, peelStyle, pinned, multiSelect, cameraView } = get()
        return { ...snapshot(get()), peel, peelStyle, pinned, multiSelect, camera: cameraView }
      },
      clearSelection: () => setSelection([]),
      loadVisibleLayers,
      flyWhenLoaded,
      // A link can open an activity straight away: closing it then gives the opening view.
      bringBack: (saved) => {
        const { camera, ...before } = saved ?? {
          ...snapshot(get()),
          layers: initialLayers(),
          solo: null,
          hidden: [],
          focus: null,
          side: 'both',
          peel: 0,
        }
        restore(before)
        setSelection([])
        if (camera) set({ pendingCamera: camera })
        get().sendCamera(camera ? 'restore' : 'reset')
      },
    }),

    async start() {
      const { indexStatus, body } = get()
      if (indexStatus === 'loading' || indexStatus === 'ready') return
      set({ indexStatus: 'loading' })
      try {
        await loadIndex(body)
      } catch {
        if (!get().index && get().body === body) set({ indexStatus: 'error' })
        return
      }
      // Another body may have been opened meanwhile.
      if (get().index || get().body !== body) return
      // A link may name groups (written for short links) or ids the data does not know:
      // groups become their parts and unknown ids are left out.
      enterBody(body)
      loadVisibleLayers()
    },

    /** Reads the index of a body in the background, for the search. */
    loadIndex(body) {
      loadIndex(body).catch(() => {})
    },

    /**
     * Shows the other body. Layers, peel, side, tools and camera stay as they are, and so do
     * the selected, hidden and isolated parts that it has.
     */
    setBody(body) {
      if (!BODIES.includes(body)) return
      withBody(body, () => {
        const { body: before, index, selectedIds } = get()
        if (body === before) return
        const missing = get().disease && missingFor(get().disease, body)
        if (missing) {
          get().showToast(`${missing.name} isn't in the ${body}'s model.`)
          return
        }
        if (index) record()
        enterBody(body)
        const kept = new Set(get().selectedIds)
        const lost = selectedIds.filter((id) => !kept.has(id))
        loadVisibleLayers()
        dropHiddenParts()
        // The story goes on in the other body, with the parts that one has.
        if (get().diseasePlan) get().goToStep(get().diseaseStep, { at: 1 })
        if (!index || !lost.length) return
        get().showToast(
          lost.length === 1
            ? `${index.byId.get(lost[0])?.name} isn't in the ${body}'s model.`
            : `${lost.length} selected parts aren't in the ${body}'s model.`,
        )
      })
    },

    /** Makes sure the model file a layer is drawn from is loaded, in the current quality. */
    loadLayer(layerId) {
      const system = LAYER_BY_ID.get(layerId)?.system
      // A body can lack a whole layer; there is no file to ask for then.
      if (system && get().index?.layerParts.get(layerId)) get().loadSystem(system)
    },

    async loadSystem(id) {
      const { index, variant, body } = get()
      if (!index || ownModels()[id]?.variant === variant) return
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
        const previous = ownModels()[id]
        if (isSwitching(get())) {
          staged[id] = { ...model, variant }
        } else {
          set((state) => {
            const models = { ...state.models, [id]: { ...model, variant } }
            return { models, parts: indexParts(models, state.index), shownBody: body }
          })
        }
        patchSystem(id, { status: 'ready', progress: 1 })
        if (previous) disposeModel(previous)
        flyToPending()
      } catch {
        if (!controller.signal.aborted) patchSystem(id, { status: 'error' })
      } finally {
        if (loads.get(id)?.controller === controller) loads.delete(id)
        if (!controller.signal.aborted) showStagedBody()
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

    /**
     * Chooses what the slider does: 'whole', 'half' or 'xray'. The half view and the X-ray need
     * something under the outer layer, so with a single layer on they bring a second one.
     */
    setPeelStyle(peelStyle) {
      if (!PEEL_STYLES.includes(peelStyle) || peelStyle === get().peelStyle) return
      const { layers, index } = get()
      const shown = LAYERS.filter(({ id }) => layers[id].visible)
      if (peelStyle !== 'whole' && shown.length === 1) {
        const [only] = shown
        const outer = peelStyle === 'half' ? 'muscles' : 'skin'
        const partner = LAYERS.indexOf(only) > LAYERS.indexOf(LAYER_BY_ID.get(outer))
        record()
        patchLayer(partner ? outer : FIRST_LAYER, { visible: true })
        if (index) loadVisibleLayers()
      }
      set({ peelStyle })
      // The slider starts just past the outermost layer, so the cut shows at once.
      const first = LAYERS.findIndex(({ id }) => get().layers[id].visible)
      if (peelStyle === 'half' && get().peel < first + 0.5) set({ peel: first + 1 })
      if (peelStyle === 'xray') set({ peel: 0 })
    },

    setSkinTone(skinTone) {
      saveSkinTone(skinTone)
      set({ skinTone })
    },

    /** Pins labels to these parts (the selection), or takes them off when all have one. */
    toggleLabels(ids = get().selectedIds) {
      const { pinned, index } = get()
      const parts = ids.filter((id) => index?.byId.get(id)?.mesh)
      if (!parts.length) {
        if (pinned.length) set({ labelsShown: !get().labelsShown })
        return
      }
      const chosen = new Set(parts)
      if (parts.every((id) => pinned.includes(id)) && get().labelsShown) {
        set({ pinned: pinned.filter((id) => !chosen.has(id)) })
        return
      }
      const all = [...pinned.filter((id) => !chosen.has(id)), ...chosen]
      if (all.length > MOST_LABELS) {
        get().showToast(
          `Up to ${MOST_LABELS} labels fit in the view. The oldest ones were taken off.`,
        )
      }
      set({ pinned: all.slice(-MOST_LABELS), labelsShown: true })
    },

    clearLabels() {
      set({ pinned: [] })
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
      const { focus, disease, diseasePlan, diseaseStep } = get()
      if (!focus) return
      // A disease page without its glass body makes no sense: Isolate inside it gives the step
      // back, and leaving the step closes the page.
      if (disease && diseasePlan && !focus.story) get().goToStep(diseaseStep, { at: 1 })
      else if (disease) get().closeDisease()
      else {
        record()
        set({ focus: null })
      }
    },

    /**
     * Shows a search or tree result. A part is selected; a group is kept solid while the
     * rest turns to glass; a layer is shown with the other layers faded. Whatever stands in
     * the way (layer off, peeled, hidden, other body side, Isolate) is cleared, as one undo
     * step, and the camera flies to it. A part of the other body switches to that body first.
     */
    showStructure(target, body = get().body) {
      if (!get().index) return
      if (target.startsWith('layer:')) {
        get().focusLayer(target.slice('layer:'.length))
        return
      }
      withBody(body, () => reveal(target, body))
    },

    setStudyMode(studyMode) {
      saveStudyMode(studyMode)
      set({ studyMode })
      // Basic and MBBS text name different parts: the picture follows the text.
      if (get().focus?.story) get().goToStep(get().diseaseStep, { at: 1 })
    },

    /**
     * Opens a disease page: the body becomes glass and the body parts its sources name are
     * marked. The skin stays glass when organs are marked too, since it would hide them. A
     * disease of parts that only the other body has (prostate, uterus) opens on that body.
     */
    openDisease(disease) {
      if (!get().index) return
      const { body } = get()
      // A disease of a woman's or a man's organs says so itself.
      if (disease.body && disease.body !== body) {
        withBody(disease.body, () => markDisease(disease, disease.body))
        return
      }
      const missing = disease.structures.filter((id) => !get().index.partsUnder(id).length)
      // Half or more: a cancer page that names the prostate among many organs stays here.
      if (missing.length && missing.length * 2 >= disease.structures.length) {
        const other = otherBody(body)
        withBody(other, () => {
          const { partsUnder } = get().indexes[other]
          const isThere = missing.some((id) => partsUnder(id).length)
          markDisease(disease, isThere ? other : body)
        })
      } else {
        markDisease(disease, body)
      }
    },

    closeDisease() {
      const { beforeDisease } = get()
      set({ ...NO_STORY, disease: null, beforeDisease: null, pendingDisease: null })
      if (!beforeDisease) return
      const { camera, ...before } = beforeDisease
      // The view from before is back, so the step that opened the page is undone, too.
      forgetPage()
      set(({ past }) => ({ past: past.slice(0, -1) }))
      restore(before)
      if (!camera) {
        // A link opened the page: there was no view before it.
        get().sendCamera('reset')
        return
      }
      set({ pendingCamera: camera })
      get().sendCamera('restore')
    },

    /** Selects several parts at once and flies to them. */
    chooseParts(ids) {
      setSelection(ids)
      flyWhenLoaded(ids)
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
      const { past, disease, selectedIds, layers, focus, body } = get()
      if (!past.length) return
      lastRecord = { key: null, at: 0 }
      if (disease && selectedIds.length) {
        // Inside a disease page the choice of a part comes off first.
        setSelection([])
        return
      }
      const previous = past.at(-1)
      if (disease && previous.page !== disease.id) {
        // Nothing in the page is left to undo: it closes, and its list opens it again.
        get().closeDisease()
        return
      }
      set((state) => ({
        past: state.past.slice(0, -1),
        future: [...state.future, snapshot(state)],
      }))
      if (!disease) {
        restore(previous)
        return
      }
      // The step on screen stays; only what was changed around it goes back.
      const sameStep = previous.focus?.story === focus?.story
      restore(sameStep ? previous : { ...previous, layers, focus })
      if (previous.body !== body) get().goToStep(get().diseaseStep, { at: 1 })
    },

    redo() {
      const { future, disease } = get()
      if (!future.length) return
      lastRecord = { key: null, at: 0 }
      const next = future.at(-1)
      set((state) => ({
        future: state.future.slice(0, -1),
        past: [...state.past, snapshot(state)],
      }))
      restore(next)
      if (disease) get().goToStep(get().diseaseStep, { at: 1, keeps: true })
    },

    setCameraMode(cameraMode) {
      set({ cameraMode })
    },

    /** Camera requests (fly, reset, frame, view, zoom) are picked up by the rig in the canvas. */
    sendCamera(type, details = {}) {
      commandCount += 1
      // A front view is repeated once the other body is there: it has its own size.
      if (['reset', 'frame'].includes(type) && isSwitching(get())) {
        set({ pendingFront: { type, details } })
      }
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
      const body = view.body ?? 'man'
      // Before anything has loaded the view waits for its own body, and nothing else loads.
      if (!get().index) {
        const started = get().indexStatus !== 'idle'
        set({ body, pendingBody: null, bodyError: null, indexStatus: 'idle' })
        setView(view)
        if (started) get().start()
        return
      }
      withBody(body, () => {
        enterBody(body)
        setView(view)
      })
    },

    setSheet(sheet) {
      set({ sheet })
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
