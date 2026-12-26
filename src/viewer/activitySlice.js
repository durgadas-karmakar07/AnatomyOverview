// The part of the shared state for activities: something that takes over the 3D view for a
// while (a guided journey, a quiz, flashcards, an animation, the diagram). The view from before
// is remembered and comes back when the activity is closed. What each one does is in
// src/activities.
import { LAYERS } from './layers.js'
import { GHOST_OPACITY } from './visibility.js'

/** Activities that make their own view, so a link to them holds only their place. */
const OWN_VIEW = new Set(['tour', 'quiz', 'cards', 'motion'])

export const hasOwnView = (kind) => OWN_VIEW.has(kind)

/** Reads "tour.blood.2" from a link: { kind: 'tour', at: 'blood.2' }, or null. */
export function parseActivity(text) {
  const [, kind, at = ''] =
    /^(tour|quiz|cards|motion|diagram)(?:\.([\w.-]{1,80}))?$/.exec(text ?? '') ?? []
  return kind ? { kind, at } : null
}

export const activityText = ({ kind, at }) => (at ? `${kind}.${at}` : kind)

/** Nothing hidden, peeled or cut away. */
const PLAIN = { solo: null, hidden: [], side: 'both', peel: 0, peelStyle: 'whole' }

/** With more parts than this alight, whole layers are shown instead of single parts. */
const MOST_LIT = 200

/** Whether these parts are all there is in their layers, a whole system. */
function isWhole(ids, shown, index) {
  const all = [...shown].reduce((sum, layer) => sum + (index.layerParts.get(layer) ?? 0), 0)
  return ids.length > MOST_LIT && ids.length > all - 3
}

export function activitySlice(
  set,
  get,
  { save, bringBack, clearSelection, loadVisibleLayers, flyWhenLoaded },
) {
  return {
    /** The open activity { kind, at }, or null. `at` is its place, as written in links. */
    activity: null,
    /** The view to come back to: { peel, peelStyle, pinned, camera, … }. */
    beforeActivity: null,

    openActivity(kind, at = '') {
      if (get().disease) get().closeDisease()
      const before = get().beforeActivity ?? (hasOwnView(kind) ? save() : null)
      set({ activity: { kind, at }, beforeActivity: before })
    },

    /** The activity went on to another place (a step, a phase). */
    moveActivity(at) {
      const { activity } = get()
      if (activity && activity.at !== at) set({ activity: { ...activity, at } })
    },

    closeActivity() {
      const { activity, beforeActivity } = get()
      set({ activity: null, beforeActivity: null })
      if (activity && hasOwnView(activity.kind)) bringBack(beforeActivity)
    },

    /** Shows these layers without the `hidden` parts and nothing else, for an activity. */
    showLayers(shown, hidden = []) {
      set({
        layers: Object.fromEntries(
          LAYERS.map(({ id }) => [id, { id, visible: shown.includes(id), opacity: 1 }]),
        ),
        ...PLAIN,
        hidden,
        focus: null,
      })
      clearSelection()
      loadVisibleLayers()
    },

    /**
     * Lights parts up inside a body of glass. `layers` stand around them as glass, and
     * `flight` says how the camera goes there (see CameraRig): { turn, margin, lift }.
     * `looks` gives single parts a look of their own (see materials.js).
     */
    lightUp(ids, { layers = [], flight = {}, looks = null } = {}) {
      const { index } = get()
      const shown = new Set([...layers, ...ids.map((id) => index.layers.get(id))])
      const whole = isWhole(ids, new Set(ids.map((id) => index.layers.get(id))), index)
      const opacityOf = (id) => (whole && id === 'skin' && !layers.includes(id) ? GHOST_OPACITY : 1)
      set({
        layers: Object.fromEntries(
          LAYERS.map(({ id }) => [
            id,
            { id, visible: shown.has(id) || id === 'skin', opacity: opacityOf(id) },
          ]),
        ),
        ...PLAIN,
        focus: whole ? null : { mode: 'ghost', ids, ...(looks && { looks }) },
      })
      clearSelection()
      loadVisibleLayers()
      if (flight) flyWhenLoaded(ids, { ...flight, whole: whole || flight.whole })
    },
  }
}
