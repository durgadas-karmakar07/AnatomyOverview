// The part of the shared state that belongs to the story of a disease page: which step is on
// screen, whether it plays, and what the 3D view has to show for it.
import { lessMotion } from '../lib/settings.js'
import { planOf } from './diseaseStory.js'
import { LAYERS } from './layers.js'

/** How far the step on screen has got, 0 to 1. Kept out of the state: it changes every frame. */
let moved = 0

/** The state while no story is open. */
export const NO_STORY = {
  /** The file of the open page (diseases/<id>.json), once it is read. */
  diseasePage: null,
  /** The step on screen, from 0, and what it shows (see diseaseStory.js). */
  diseaseStep: 0,
  diseasePlan: null,
  diseasePlaying: false,
  /** 'wait' until the models are there, 'move' while things move, 'read' once they stand still. */
  diseasePhase: 'read',
  /** Where in the step the picture starts, 0 to 1. */
  diseaseAt: 1,
  /** Counts up whenever a step is started, so that the same step can play again. */
  diseaseRun: 0,
  /** Set by a link that brings its own camera: the first step then leaves it alone. */
  diseaseKeepsCamera: false,
}

export function diseaseSlice(set, get, { loadVisibleLayers, clearSelection, applyLinked }) {
  return {
    ...NO_STORY,
    /** 1 or 0.5. */
    diseaseSpeed: 1,
    /** A page named by a link, until its list is read: { id, step, keepsCamera }. */
    pendingDisease: null,

    /** The file of the open page has arrived: its first step (or the one of a link) starts. */
    tellDisease(page) {
      const { disease, diseasePage, pendingDisease } = get()
      if (disease?.id !== page.id || diseasePage?.id === page.id) return
      set({ diseasePage: page, pendingDisease: null })
      const linked = pendingDisease?.id === page.id ? pendingDisease : null
      if (!page.story?.length) {
        if (linked?.view) applyLinked(linked.view)
        return
      }
      set({ diseaseKeepsCamera: Boolean(linked?.keepsCamera) })
      // A link shows the finished picture of its step; a chosen page starts to play.
      get().goToStep(linked?.step ?? 0, linked ? { playing: false } : { playing: true })
      if (linked?.view) applyLinked(linked.view)
    },

    /**
     * Shows a step of the open story. `at` is where its movement starts; a story that stands
     * still, and people who prefer less motion, get the finished picture. `keeps` leaves the
     * side, the hidden parts and the peel as they are.
     */
    goToStep(wanted, { playing = get().diseasePlaying, at = playing ? 0 : 1, keeps } = {}) {
      const { diseasePage: page, studyMode, index, layers, diseaseRun } = get()
      if (!page?.story?.length || !index) return
      const step = Math.min(page.story.length - 1, Math.max(0, wanted))
      const plan = planOf(page, step, studyMode, index)
      const start = lessMotion() ? 1 : at
      const shown = new Set(plan.layers)
      moved = start
      set({
        diseaseStep: step,
        diseasePlan: plan,
        diseasePlaying: playing,
        diseasePhase: start < 1 ? 'wait' : 'read',
        diseaseAt: start,
        diseaseRun: diseaseRun + 1,
        layers: Object.fromEntries(
          LAYERS.map(({ id }) => [id, { ...layers[id], visible: shown.has(id), opacity: 1 }]),
        ),
        solo: null,
        ...(!keeps && { hidden: [], side: 'both', peel: 0 }),
        focus: {
          mode: 'ghost',
          ids: plan.marked,
          marked: true,
          story: `${page.id}.${step + 1}`,
        },
      })
      clearSelection()
      loadVisibleLayers()
      // What the next step needs is fetched meanwhile, so that it can start at once.
      const next = planOf(page, step + 1, studyMode, index)
      next?.layers.forEach((id) => get().loadLayer(id))
    },

    /** Play or pause; at the end of the last step it starts again from the first. */
    toggleDisease() {
      const { diseasePlaying, diseasePhase, diseaseStep, diseasePage, focus } = get()
      if (!diseasePage?.story) return
      if (diseasePlaying) {
        get().pauseDisease()
        return
      }
      const last = diseaseStep === diseasePage.story.length - 1
      if (diseasePhase === 'read' && last) get().goToStep(0, { playing: true })
      else if (diseasePhase === 'read' || !focus?.story) {
        get().goToStep(diseaseStep, { playing: true })
      } else set({ diseasePlaying: true })
    },

    pauseDisease() {
      if (get().diseasePlaying) set({ diseasePlaying: false, diseaseAt: moved })
    },

    setDiseaseSpeed(diseaseSpeed) {
      set({ diseaseSpeed, diseaseAt: get().diseasePhase === 'read' ? 1 : moved })
    },

    /** Called by the 3D view for every frame it moves on. */
    diseaseMoved(share) {
      moved = share
      const { diseasePhase } = get()
      if (share >= 1 && diseasePhase !== 'read') set({ diseasePhase: 'read', diseaseAt: 1 })
      else if (diseasePhase === 'wait') set({ diseasePhase: 'move' })
    },

    /** The time to read a step is over: on to the next, or stop after the last. */
    diseaseRead() {
      const { diseaseStep, diseasePage, diseasePlaying } = get()
      if (!diseasePlaying) return
      if (diseaseStep + 1 < diseasePage.story.length) get().goToStep(diseaseStep + 1)
      else set({ diseasePlaying: false })
    },

    /** Selects the parts a word of a sentence stands for, and stops so they can be studied. */
    selectNamed(ids) {
      const { index } = get()
      const parts = ids.flatMap((id) => (index.byId.get(id)?.mesh ? [id] : index.ownParts(id)))
      if (!parts.length) return
      get().pauseDisease()
      get().chooseParts([...new Set(parts)])
    },
  }
}
