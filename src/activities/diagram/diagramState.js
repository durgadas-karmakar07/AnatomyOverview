// The diagram of the present view: its picture, its labels and how it is shown.
import { create } from 'zustand'
import { chooseLabels } from '../../diagram/labels.js'
import { layerLabel } from '../../components/labels.js'
import { notesFor, readTexts, subjectsOf } from '../../diagram/sheet.js'
import { useLibrary } from '../../library/store.js'
import { LAYERS } from '../../viewer/layers.js'
import { useViewer } from '../../viewer/store.js'

export const LEAST_LABELS = 4
export const MOST_LABELS = 32
/** Height of the picture on the screen, in pixels. */
const SCREEN_HEIGHT = 1500
/** And on a study sheet: about 300 dots per inch. */
const SHEET_HEIGHT = 1900

const MAN =
  '3D model: Z-Anatomy (CC BY-SA 4.0), based on BodyParts3D, © The Database Center for Life Science (CC BY-SA 2.1 Japan); some parts from the Human Reference Atlas, HuBMAP Consortium (CC BY 4.0).'
const WOMAN =
  '3D model: Human Reference Atlas, HuBMAP Consortium (CC BY 4.0), and Z-Anatomy (CC BY-SA 4.0), based on BodyParts3D, © The Database Center for Life Science (CC BY-SA 2.1 Japan), fitted to her body.'
const PICTURE =
  'Names: Terminologia Anatomica (TA2) and Wikipedia. Picture made with AnatomyOverview, CC BY-SA 4.0. For education only, not medical advice.'

const listOf = (names) =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`

/** What the view shows, as a title. */
export function titleOf({ layers, focus, index, disease }) {
  if (disease) return disease.name
  if (focus?.ids.length) {
    const names = [...new Set(focus.ids.map((id) => index.byId.get(id)?.name))].filter(Boolean)
    if (names.length < 4) return listOf(names)
  }
  const shown = LAYERS.filter(({ id }) => layers[id]?.visible && index.layerParts.has(id))
  if (shown.length > 3) return 'The human body'
  const text = listOf(shown.map(({ id }) => layerLabel(id).toLowerCase()))
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** From which side the camera looks. The left side of the body is on the right in front. */
export function viewpointOf(camera) {
  if (!camera) return 'front view'
  if (camera.polar < 0.55) return 'from above'
  if (camera.polar > 2.6) return 'from below'
  const turn = ((((camera.azimuth * 180) / Math.PI) % 360) + 360) % 360
  if (turn < 45 || turn >= 315) return 'front view'
  if (turn < 135) return 'left side'
  return turn < 225 ? 'back view' : 'right side'
}

export const useDiagram = create((set, get) => ({
  /** 'draw' while the picture is made, 'ready', 'empty' or 'failed'. */
  phase: 'draw',
  /** What was seen: { crop, aspect, cells, columns, rows }, and the picture as an address. */
  seen: null,
  url: null,
  /** Parts that get a label anyway: the ones that were selected or had a label. */
  first: [],
  mode: 'names',
  most: 18,
  paper: 'light',
  /** A title of one's own, or null for the usual one. */
  title: null,
  saving: false,
  /** The study sheet while it is printed, and whether one's own notes are on it. */
  sheet: null,
  withNotes: true,

  change: (patch) => set(patch),

  /** Takes a new picture of the view. */
  async look() {
    // The code that draws needs three.js, which only the atlas loads.
    const [{ survey }, { pictureOn, blobOf }] = await Promise.all([
      import('../../diagram/capture.js'),
      import('../../diagram/export.js'),
    ])
    try {
      const seen = survey()
      if (!seen) {
        set({ phase: 'empty', seen: null })
        return
      }
      const { paper, url } = get()
      const picture = pictureOn(seen.crop, SCREEN_HEIGHT, paper)
      const next = URL.createObjectURL(await blobOf(picture, 'image/png'))
      set({ phase: 'ready', seen, url: next })
      if (url) URL.revokeObjectURL(url)
    } catch (error) {
      console.error(error)
      set({ phase: 'failed' })
    }
  },

  async save(kind, scale) {
    const { seen, paper, saving } = get()
    if (!seen || saving) return
    set({ saving: true })
    try {
      const { savePdf, savePng } = await import('../../diagram/export.js')
      const content = contentOf(get(), useViewer.getState())
      if (kind === 'pdf') await savePdf(content, seen.crop, paper)
      else await savePng(content, seen.crop, paper, scale)
    } catch (error) {
      console.error(error)
      useViewer.getState().showToast("Couldn't save the picture. Try a smaller size.")
    }
    set({ saving: false })
  },

  /** Gathers the pages of the study sheet; the stage prints them. */
  async openSheet() {
    const { seen, saving, withNotes } = get()
    if (!seen || saving) return
    set({ saving: true })
    const viewer = useViewer.getState()
    try {
      const { pictureOn, blobOf, PAPERS } = await import('../../diagram/export.js')
      const content = contentOf(get(), viewer)
      const subjects = subjectsFor(get(), viewer)
      const white = { ...PAPERS.light, paper: '#ffffff' }
      const [read, picture] = await Promise.all([
        readTexts(subjects, viewer.studyMode),
        blobOf(pictureOn(seen.crop, SHEET_HEIGHT, 'light', white), 'image/jpeg', 0.9),
      ])
      const notes = withNotes
        ? notesFor(useLibrary.getState().notes, viewer.index, subjects, content.items)
        : []
      const url = URL.createObjectURL(picture)
      set({ sheet: { ...read, content, notes, url, aspect: seen.aspect } })
    } catch (error) {
      console.error(error)
      viewer.showToast("Couldn't load the text for the study sheet. Check your connection.")
    }
    set({ saving: false })
  },

  closeSheet() {
    const { sheet } = get()
    if (sheet) URL.revokeObjectURL(sheet.url)
    set({ sheet: null })
  },
}))

/** What the texts of the study sheet are about. */
export const subjectsFor = ({ first, seen }, { index, disease, focus }) =>
  disease
    ? [{ id: disease.id, name: disease.name, path: `diseases/${disease.id}.json` }]
    : subjectsOf(index, { first, focus, seen })

/** Everything a page of the diagram shows (see layoutPage). */
export function contentOf({ seen, mode, most, first, title }, viewer) {
  const { index, body, cameraView, studyMode } = viewer
  return {
    title: title || titleOf(viewer),
    subtitle: `${body === 'woman' ? 'Woman' : 'Man'}, ${viewpointOf(cameraView)}`,
    notes: [body === 'woman' ? WOMAN : MAN, PICTURE],
    aspect: seen.aspect,
    items: chooseLabels(seen, index, { most, first }),
    mode,
    latin: studyMode === 'mbbs',
  }
}
