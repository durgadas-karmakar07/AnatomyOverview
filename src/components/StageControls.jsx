// Everything that floats over the 3D view: man or woman, camera style, view controls, peel slider,
// loading status, hover label, selected part, and the layers and details drawers on
// smaller screens.
import { Suspense, useEffect, useRef } from 'react'
import {
  IconBook2,
  IconBookmark,
  IconBookmarkFilled,
  IconFocusCentered,
  IconHome,
  IconMan,
  IconMinus,
  IconPlus,
  IconStack2,
  IconTag,
  IconWoman,
  IconX,
} from '@tabler/icons-react'
import { useMediaQuery } from '../lib/useMediaQuery.js'
import { useLibrary } from '../library/store.js'
import { BODIES } from '../viewer/data.js'
import { LAYERS, PEEL_MAX, peelStop } from '../viewer/layers.js'
import { isSwitching, useViewer } from '../viewer/store.js'
import { BODY_LABELS, SIDE_LABELS, layerDot, layerLabel } from './labels.js'
import LayersPanel from './LayersPanel.jsx'
import PhoneSheet from './PhoneSheet.jsx'
import PinnedLabels from './PinnedLabels.jsx'
import SelectionDetails from './SelectionDetails.jsx'
import SelectionTray from './SelectionTray.jsx'
import Toast from './Toast.jsx'
import ToolBar from './ToolBar.jsx'
import { iconButton, segment, textButton } from './ui.js'

const VIEWS = [
  { label: 'Front view', direction: [0, 0, 1] },
  { label: 'Back view', direction: [0, 0, -1] },
  { label: 'Left side view', direction: [1, 0, 0] },
  { label: 'Right side view', direction: [-1, 0, 0] },
  { label: 'Top view', direction: [0, 1, 0] },
  { label: 'Bottom view', direction: [0, -1, 0] },
]

const BODY_ICONS = { man: IconMan, woman: IconWoman }

function BodySwitch() {
  // The body asked for is marked at once, also while its list of parts is still loading.
  const chosen = useViewer((state) => state.pendingBody ?? state.body)
  const setBody = useViewer((state) => state.setBody)

  return (
    <div role="group" aria-label="Man or woman" className="glass flex gap-1 rounded-card p-1">
      {BODIES.map((body) => {
        const Icon = BODY_ICONS[body]
        return (
          <button
            key={body}
            type="button"
            aria-pressed={chosen === body}
            title={`Show the ${body}'s body`}
            className={`${segment} flex items-center gap-1`}
            onClick={() => setBody(body)}
          >
            <Icon size={18} stroke={1.5} aria-hidden="true" className="hidden md:block" />
            {BODY_LABELS[body]}
          </button>
        )
      })}
    </div>
  )
}

function CameraStyle() {
  const mode = useViewer((state) => state.cameraMode)
  const setCameraMode = useViewer((state) => state.setCameraMode)
  const options = [
    { id: 'orbit', label: 'Orbit', hint: 'Turn freely around the body or the selected part' },
    { id: 'capsule', label: 'Capsule', hint: 'Stay level and move up and down the body' },
  ]

  return (
    <div role="group" aria-label="Camera style" className="glass flex gap-1 rounded-card p-1">
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          aria-pressed={mode === option.id}
          title={option.hint}
          className={segment}
          onClick={() => setCameraMode(option.id)}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

function ViewControls() {
  const sendCamera = useViewer((state) => state.sendCamera)

  return (
    <div className="pointer-events-auto absolute top-[84px] right-6 flex flex-col items-end gap-2 md:top-[112px] md:right-[46px]">
      <div role="group" aria-label="View" className="glass flex flex-col rounded-card p-0.5">
        <button
          type="button"
          aria-label="Zoom in"
          title="Zoom in"
          className={iconButton}
          onClick={() => sendCamera('zoom', { factor: 0.7 })}
        >
          <IconPlus size={18} stroke={1.5} aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label="Zoom out"
          title="Zoom out"
          className={iconButton}
          onClick={() => sendCamera('zoom', { factor: 1.4 })}
        >
          <IconMinus size={18} stroke={1.5} aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label="Reset view"
          title="Reset view (R)"
          className={iconButton}
          onClick={() => sendCamera('reset')}
        >
          <IconHome size={18} stroke={1.5} aria-hidden="true" />
        </button>
      </div>
      {/* The view cube is drawn in the canvas; these buttons give the same views to keyboards. */}
      <div
        role="group"
        aria-label="View presets"
        className="sr-only flex-col gap-1 focus-within:not-sr-only focus-within:flex"
      >
        {VIEWS.map((view) => (
          <button
            key={view.label}
            type="button"
            className={`${textButton} glass`}
            onClick={() => sendCamera('view', { direction: view.direction })}
          >
            {view.label}
          </button>
        ))}
      </div>
    </div>
  )
}

const PEEL_OPTIONS = [
  { id: 'whole', label: 'Whole', hint: 'The slider takes layers off the whole body' },
  { id: 'half', label: 'Half', hint: "The slider takes layers off the body's left half (S)" },
  { id: 'xray', label: 'X-ray', hint: 'Outer layers become glowing outlines (X)' },
]

/** What the slider does with the layers it passes. */
function PeelStyle({ vertical }) {
  const style = useViewer((state) => state.peelStyle)
  const setPeelStyle = useViewer((state) => state.setPeelStyle)
  return (
    <div
      role="group"
      aria-label="How layers come off"
      className={vertical ? 'flex w-full flex-col gap-0.5' : 'flex shrink-0 gap-0.5'}
    >
      {/* Phones have room for two: pressing the chosen one again goes back to the whole body. */}
      {PEEL_OPTIONS.filter(({ id }) => vertical || id !== 'whole').map((option) => (
        <button
          key={option.id}
          type="button"
          aria-pressed={style === option.id}
          title={option.hint}
          className={`${segment} ${vertical ? 'w-full flex-none md:h-7' : 'px-2.5'} text-small whitespace-nowrap`}
          onClick={() => setPeelStyle(!vertical && style === option.id ? 'whole' : option.id)}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

function PeelSlider() {
  const peel = useViewer((state) => state.peel)
  const setPeel = useViewer((state) => state.setPeel)
  const vertical = useMediaQuery('(min-width: 768px)')
  const stopName = peelStop(peel).label

  const slider = (
    <input
      id="peel"
      type="range"
      min="0"
      max={PEEL_MAX}
      step="0.01"
      value={peel}
      aria-orientation={vertical ? 'vertical' : 'horizontal'}
      aria-valuetext={`Outer layer: ${stopName}`}
      onChange={(event) => setPeel(Number(event.target.value))}
      className={
        vertical
          ? 'h-44 w-6 accent-accent [direction:ltr] [writing-mode:vertical-lr]'
          : 'h-6 min-w-0 flex-1 accent-accent'
      }
    />
  )

  if (vertical) {
    return (
      <div className="glass pointer-events-auto absolute top-1/2 left-4 flex w-28 -translate-y-1/2 flex-col items-center gap-2 rounded-float px-2 py-3">
        <label htmlFor="peel" className="text-section text-text-muted uppercase">
          Peel
        </label>
        <span className="text-micro text-text-muted">Outside</span>
        {slider}
        <span className="text-micro text-text-muted">Inside</span>
        <p
          className="line-clamp-2 min-h-8 text-center text-micro text-text-body"
          aria-hidden="true"
        >
          {stopName}
        </p>
        <PeelStyle vertical />
      </div>
    )
  }

  return (
    <div className="glass pointer-events-auto absolute inset-x-3 bottom-3 flex items-center gap-2 rounded-float py-1.5 pr-1.5 pl-4">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <label htmlFor="peel" className="text-section text-text-muted uppercase">
            Peel
          </label>
          {slider}
        </div>
        <p className="truncate text-micro text-text-body" aria-hidden="true">
          Outer layer: {stopName}
        </p>
      </div>
      <PeelStyle />
    </div>
  )
}

const statusPill =
  'glass absolute top-[136px] left-3 rounded-float px-3 py-1.5 text-small text-text-body md:top-[68px] md:left-4'
/** Keeps a long text away from the zoom buttons. */
const besideZoom = 'pointer-events-none max-w-[calc(100%-100px)] md:max-w-[480px]'

/** The download of the other body, while the one before stays on screen. */
function SwitchProgress() {
  const body = useViewer((state) => state.pendingBody ?? state.body)
  // The mean progress of the visible layers' files; 0 while the list of parts is read.
  const progress = useViewer((state) => {
    if (state.pendingBody) return 0
    const files = new Set(
      LAYERS.filter(({ id }) => state.layers[id].visible && state.index.layerParts.has(id)).map(
        (layer) => layer.system,
      ),
    )
    const done = [...files].reduce((sum, id) => sum + (state.systems[id]?.progress ?? 0), 0)
    return files.size ? done / files.size : 1
  })
  return (
    <p className={`${statusPill} ${besideZoom}`}>
      Loading the {body}&apos;s body{' '}
      <span className="text-text-muted">{Math.round(progress * 100)}%</span>
    </p>
  )
}

/** The other body could not be opened; the one on screen keeps working. */
function BodyError({ error }) {
  return (
    <div className={`${statusPill} pointer-events-auto flex max-w-[272px] items-center gap-1`}>
      <p role="alert">
        Couldn&apos;t load the {error.body}&apos;s body. Check your connection and{' '}
        <button type="button" className="text-accent underline" onClick={error.retry}>
          try again
        </button>
        .
      </p>
      <button
        type="button"
        aria-label="Close message"
        className={iconButton}
        onClick={() => useViewer.setState({ bodyError: null })}
      >
        <IconX size={16} stroke={1.5} aria-hidden="true" />
      </button>
    </div>
  )
}

function LoadingStatus() {
  const layers = useViewer((state) => state.layers)
  const systems = useViewer((state) => state.systems)
  const switching = useViewer((state) => state.pendingBody !== null || isSwitching(state))
  const bodyError = useViewer((state) => state.bodyError)
  if (switching) return <SwitchProgress />
  if (bodyError) return <BodyError error={bodyError} />

  // Each file being downloaded, named by the visible layers that wait for it.
  const loading = Object.entries(systems)
    .filter(([, download]) => download.status === 'loading')
    .map(([system, download]) => {
      const waiting = LAYERS.filter((layer) => layer.system === system && layers[layer.id].visible)
      return { system, progress: download.progress, names: waiting.map((layer) => layer.label) }
    })
    .filter((item) => item.names.length)
  if (!loading.length) return null

  return (
    <div className={`${statusPill} ${besideZoom}`}>
      {loading.map((item) => (
        <p key={item.system}>
          Loading {item.names.join(', ')}{' '}
          <span className="text-text-muted">{Math.round(item.progress * 100)}%</span>
        </p>
      ))}
    </div>
  )
}

function StageMessage() {
  const indexStatus = useViewer((state) => state.indexStatus)
  const anyVisible = useViewer((state) =>
    Object.values(state.layers).some((layer) => layer.visible),
  )
  const start = useViewer((state) => state.start)
  const body = useViewer((state) => state.body)
  // Which of the visible layers this body has, as one text so the view renders on change only.
  const present = useViewer((state) =>
    LAYERS.filter(({ id }) => state.layers[id].visible && state.index?.layerParts.has(id))
      .map((layer) => layer.id)
      .join(' '),
  )
  // Every file of the visible layers failed, so there is nothing to see.
  const failed = useViewer((state) => {
    const files = LAYERS.filter(({ id }) => present.split(' ').includes(id)).map((l) => l.system)
    return (
      !isSwitching(state) &&
      files.length > 0 &&
      files.every((id) => state.systems[id]?.status === 'error' && !state.models[id])
    )
  })
  const loadLayer = useViewer((state) => state.loadLayer)

  let message = null
  if (indexStatus === 'error') {
    message = (
      <>
        Couldn&apos;t load the body. Check your connection and{' '}
        <button type="button" className="text-accent underline" onClick={start}>
          try again
        </button>
        .
      </>
    )
  } else if (indexStatus !== 'ready') {
    message = 'Loading the body…'
  } else if (!anyVisible) {
    message = 'All layers are off. Turn one on in Layers.'
  } else if (!present) {
    message = `The ${body}'s model has no parts in the layers that are on. Turn on another one in Layers.`
  } else if (failed) {
    message = (
      <>
        Couldn&apos;t load the 3D model. Check your connection and{' '}
        <button
          type="button"
          className="text-accent underline"
          onClick={() => present.split(' ').forEach(loadLayer)}
        >
          try again
        </button>
        .
      </>
    )
  }
  if (!message) return null

  return (
    <div className="pointer-events-none absolute inset-0 grid place-items-center px-6">
      <p className="pointer-events-auto max-w-xs text-center text-ui text-text-muted">{message}</p>
    </div>
  )
}

/** The name of the part under the mouse, next to the pointer. */
function HoverLabel({ stageRef }) {
  const hoveredId = useViewer((state) => state.hoveredId)
  const part = useViewer((state) => (hoveredId ? state.index?.byId.get(hoveredId) : null))
  const label = useRef(null)

  useEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    const onMove = (event) => {
      const box = stage.getBoundingClientRect()
      if (label.current) {
        label.current.style.transform = `translate(${event.clientX - box.left + 14}px, ${event.clientY - box.top + 18}px)`
      }
    }
    stage.addEventListener('pointermove', onMove)
    return () => stage.removeEventListener('pointermove', onMove)
  }, [stageRef])

  return (
    <div
      ref={label}
      aria-hidden="true"
      className={`glass pointer-events-none absolute top-0 left-0 rounded-full px-3 py-1 text-small whitespace-nowrap text-text ${part ? '' : 'hidden'}`}
    >
      {part?.name}
      {part && SIDE_LABELS[part.side] && (
        <span className="text-text-muted"> · {SIDE_LABELS[part.side]}</span>
      )}
    </div>
  )
}

const cardTool =
  'flex h-11 items-center justify-center gap-1.5 rounded-control bg-panel-2 text-small text-text-body aria-pressed:text-accent'

/** The selected part on phones; several parts use the tray. */
function SelectionCard({ onRead }) {
  const selectedId = useViewer((state) =>
    state.selectedIds.length === 1 ? state.selectedId : null,
  )
  const part = useViewer((state) => (selectedId ? state.index?.byId.get(selectedId) : null))
  const layer = useViewer((state) => (part ? state.index?.layers.get(part.id) : null))
  const select = useViewer((state) => state.select)
  const flyTo = useViewer((state) => state.flyTo)
  const labelled = useViewer((state) => state.labelsShown && state.pinned.includes(selectedId))
  const saved = useLibrary((state) => state.marks.includes(selectedId))
  if (!part) return null

  return (
    <div className="glass pointer-events-auto absolute inset-x-3 bottom-[136px] rounded-float p-3 md:hidden">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-micro text-text-muted">
            <span aria-hidden="true" className={`size-2 rounded-full ${layerDot(layer)}`} />
            {layerLabel(layer)}
            {SIDE_LABELS[part.side] && <span>· {SIDE_LABELS[part.side]}</span>}
          </p>
          <p className="mt-0.5 font-serif text-brand font-medium text-text">{part.name}</p>
          {part.latin && (
            <p className="truncate font-serif text-small text-text-muted italic">{part.latin}</p>
          )}
        </div>
        <button
          type="button"
          aria-label="Clear selection"
          title="Clear selection (Esc)"
          className={iconButton}
          onClick={() => select(null)}
        >
          <IconX size={18} stroke={1.5} aria-hidden="true" />
        </button>
      </div>
      <div className="mt-2 grid grid-cols-4 gap-1">
        <button type="button" className={`${cardTool} text-accent`} onClick={onRead}>
          <IconBook2 size={18} stroke={1.5} aria-hidden="true" />
          Read
        </button>
        <button
          type="button"
          aria-label="Fly to the selected part"
          className={cardTool}
          onClick={() => flyTo()}
        >
          <IconFocusCentered size={18} stroke={1.5} aria-hidden="true" />
          Fly to
        </button>
        <button
          type="button"
          aria-pressed={labelled}
          className={cardTool}
          onClick={() => useViewer.getState().toggleLabels([part.id])}
        >
          <IconTag size={18} stroke={1.5} aria-hidden="true" />
          Label
        </button>
        <button
          type="button"
          aria-pressed={saved}
          className={cardTool}
          onClick={() => useLibrary.getState().toggleMark(part.id)}
        >
          {saved ? (
            <IconBookmarkFilled size={18} aria-hidden="true" />
          ) : (
            <IconBookmark size={18} stroke={1.5} aria-hidden="true" />
          )}
          {saved ? 'Saved' : 'Save'}
        </button>
      </div>
    </div>
  )
}

/** The open disease page on phones, while no part is selected. */
function DiseaseCard({ onRead }) {
  const disease = useViewer((state) => (state.selectedIds.length ? null : state.disease))
  const closeDisease = useViewer((state) => state.closeDisease)
  if (!disease) return null

  return (
    <div className="glass pointer-events-auto absolute inset-x-3 bottom-3 flex items-center gap-2 rounded-float p-3 md:hidden">
      <p className="min-w-0 flex-1 truncate font-serif text-brand font-medium text-text">
        {disease.name}
      </p>
      <button type="button" className={`${textButton} shrink-0`} onClick={onRead}>
        <IconBook2 size={18} stroke={1.5} aria-hidden="true" />
        Read
      </button>
      <button
        type="button"
        aria-label={`Close ${disease.name}`}
        className={iconButton}
        onClick={closeDisease}
      >
        <IconX size={18} stroke={1.5} aria-hidden="true" />
      </button>
    </div>
  )
}

/**
 * The text of the selected part, the open disease page or the activity, on phones. It closes
 * with what it is about.
 */
function ReadingSheet({ activity }) {
  const setSheet = useViewer((state) => state.setSheet)
  const title = useViewer((state) => {
    if (activity) return activity.label
    return state.index?.byId.get(state.selectedId)?.name ?? state.disease?.name ?? null
  })
  const empty = title === null
  useEffect(() => {
    if (empty) setSheet(null)
  }, [empty, setSheet])
  if (empty) return null
  return (
    <PhoneSheet title={title}>
      <Suspense fallback={null}>{activity ? <activity.Side /> : <SelectionDetails />}</Suspense>
    </PhoneSheet>
  )
}

/**
 * The details of the selected part or the activity from 768 to 1023 px, as a drawer on the
 * right below the view controls and above the toolbar. Several selected parts use the tray.
 */
function DetailsDrawer({ activity }) {
  const single = useViewer(
    (state) => state.selectedIds.length === 1 || (state.disease && !state.selectedIds.length),
  )
  if (!single && !activity) return null

  return (
    <aside
      aria-label="Details"
      className="glass pointer-events-auto absolute top-[240px] right-3 bottom-[76px] hidden w-[300px] animate-[drawer-in_var(--duration-slow)_var(--ease-emphasized)] overflow-y-auto rounded-float p-5 md:block lg:hidden"
    >
      <Suspense fallback={null}>{activity ? <activity.Side /> : <SelectionDetails />}</Suspense>
    </aside>
  )
}

function LayersDrawer({ tab, onTabChange, onClose }) {
  const closeRef = useRef(null)

  useEffect(() => {
    closeRef.current?.focus()
    // Captured first, so Esc closes the drawer without also clearing the selection.
    const onKey = (event) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])

  return (
    <div
      role="dialog"
      aria-label="Layers"
      className="glass pointer-events-auto absolute inset-y-3 left-3 z-20 w-[min(300px,calc(100%-24px))] rounded-float p-4 xl:hidden"
    >
      <LayersPanel
        tab={tab}
        onTabChange={onTabChange}
        onClose={onClose}
        closeRef={closeRef}
        idPrefix="drawer"
      />
    </div>
  )
}

/**
 * `panel` is the tab the layers drawer shows below 1280 px, or null when it is closed. On
 * phones the Layers button opens it; from 768 px the icon rail does. While an activity runs
 * (see src/activities) its own controls take the place of the tools and cards.
 */
export default function StageControls({
  stageRef,
  panel,
  onOpenPanel,
  onClosePanel,
  onPanelTab,
  activity,
}) {
  const reading = useViewer((state) => state.sheet !== null)
  const openReading = () => useViewer.getState().setSheet('half')
  const wide = useMediaQuery('(min-width: 768px)')
  // An open disease page needs the room on a phone; the tools come back with a selected part.
  const roomForTools = useViewer(
    (state) => !activity && (wide || !state.disease || state.selectedIds.length > 0),
  )
  return (
    <div className="pointer-events-none absolute inset-0">
      <StageMessage />
      {!activity?.quiet && <PinnedLabels />}
      {!activity?.quiet && <HoverLabel stageRef={stageRef} />}
      {/* Phones: Layers and the body in the first row, the camera style in the second, clear of
          the view cube on the right. */}
      <div className="absolute top-3 left-3 flex max-w-[calc(100%-88px)] flex-wrap items-center gap-2 *:pointer-events-auto md:top-4 md:left-4 md:max-w-none">
        <button
          type="button"
          aria-expanded={panel !== null}
          className={`${textButton} glass md:hidden ${activity?.quiet ? 'invisible absolute' : ''}`}
          onClick={(event) => (panel ? onClosePanel() : onOpenPanel('layers', event.currentTarget))}
        >
          <IconStack2 size={18} stroke={1.5} aria-hidden="true" />
          Layers
        </button>
        <BodySwitch />
        <CameraStyle />
      </div>
      <ViewControls />
      {roomForTools && <PeelSlider />}
      <LoadingStatus />
      {!activity && (
        <>
          <SelectionCard onRead={openReading} />
          <DiseaseCard onRead={openReading} />
          <SelectionTray />
        </>
      )}
      <DetailsDrawer activity={activity} />
      {roomForTools && <ToolBar />}
      <Toast />
      {reading && !wide && <ReadingSheet activity={activity} />}
      {panel && <LayersDrawer tab={panel} onTabChange={onPanelTab} onClose={onClosePanel} />}
    </div>
  )
}
