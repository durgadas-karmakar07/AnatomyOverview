// Everything that floats over the 3D view: camera style, view controls, peel slider,
// loading status, hover label, selected part, and the layers and details drawers on
// smaller screens.
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  IconBook2,
  IconFocusCentered,
  IconHome,
  IconMinus,
  IconPlus,
  IconStack2,
  IconX,
} from '@tabler/icons-react'
import { useMediaQuery } from '../lib/useMediaQuery.js'
import { LAYERS, PEEL_MAX, peelStop } from '../viewer/layers.js'
import { useViewer } from '../viewer/store.js'
import { SIDE_LABELS, layerDot, layerLabel } from './labels.js'
import LayersPanel from './LayersPanel.jsx'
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
          ? 'h-56 w-6 accent-accent [direction:ltr] [writing-mode:vertical-lr]'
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
        <span className="text-micro text-text-dim">Outside</span>
        {slider}
        <span className="text-micro text-text-dim">Inside</span>
        <p
          className="line-clamp-2 min-h-8 text-center text-micro text-text-body"
          aria-hidden="true"
        >
          {stopName}
        </p>
      </div>
    )
  }

  return (
    <div className="glass pointer-events-auto absolute inset-x-3 bottom-3 rounded-float px-4 py-2">
      <div className="flex items-center gap-3">
        <label htmlFor="peel" className="text-section text-text-muted uppercase">
          Peel
        </label>
        {slider}
      </div>
      <p className="truncate text-micro text-text-body" aria-hidden="true">
        Outer layer: {stopName}
      </p>
    </div>
  )
}

function LoadingStatus() {
  const layers = useViewer((state) => state.layers)
  const systems = useViewer((state) => state.systems)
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
    <div className="glass pointer-events-none absolute top-[72px] left-3 rounded-full px-3 py-1.5 text-small text-text-body md:top-4 md:left-1/2 md:-translate-x-1/2">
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

/** The selected part on phones; several parts use the tray. */
function SelectionCard({ onRead }) {
  const selectedId = useViewer((state) =>
    state.selectedIds.length === 1 ? state.selectedId : null,
  )
  const part = useViewer((state) => (selectedId ? state.index?.byId.get(selectedId) : null))
  const layer = useViewer((state) => (part ? state.index?.layers.get(part.id) : null))
  const select = useViewer((state) => state.select)
  const flyTo = useViewer((state) => state.flyTo)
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
          aria-label={`Read about ${part.name}`}
          title="Read"
          className={`${iconButton} text-accent`}
          onClick={onRead}
        >
          <IconBook2 size={20} stroke={1.5} aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label="Fly to the selected part"
          title="Fly to (F)"
          className={iconButton}
          onClick={() => flyTo()}
        >
          <IconFocusCentered size={18} stroke={1.5} aria-hidden="true" />
        </button>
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
    </div>
  )
}

/** The open disease page on phones, while no part is selected. */
function DiseaseCard({ onRead }) {
  const disease = useViewer((state) => (state.selectedIds.length ? null : state.disease))
  const closeDisease = useViewer((state) => state.closeDisease)
  if (!disease) return null

  return (
    <div className="glass pointer-events-auto absolute inset-x-3 bottom-[136px] flex items-center gap-2 rounded-float p-3 md:hidden">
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

/** The full text on phones: a sheet over the lower part of the 3D view. */
function ReadingSheet({ onClose }) {
  const closeRef = useRef(null)
  const empty = useViewer((state) => !state.selectedId && !state.disease)

  useEffect(() => {
    closeRef.current?.focus()
    const onKey = (event) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])

  // Closing the page or clearing the part inside the sheet closes the sheet with it.
  useEffect(() => {
    if (empty) onClose()
  }, [empty, onClose])

  return (
    <div
      role="dialog"
      aria-label="Details"
      className="pointer-events-auto absolute inset-x-0 top-[28%] bottom-0 z-20 overflow-y-auto rounded-t-float border-t border-line-2 bg-panel p-5 md:hidden"
    >
      <button
        ref={closeRef}
        type="button"
        className={`${textButton} sticky top-0 z-10 float-right bg-panel`}
        onClick={onClose}
      >
        Back to 3D
      </button>
      <SelectionDetails />
    </div>
  )
}

/**
 * The details of the selected part from 768 to 1023 px, as a drawer on the right below the
 * view controls and above the toolbar. Several selected parts use the tray instead.
 */
function DetailsDrawer() {
  const single = useViewer(
    (state) => state.selectedIds.length === 1 || (state.disease && !state.selectedIds.length),
  )
  if (!single) return null

  return (
    <aside
      aria-label="Details"
      className="glass pointer-events-auto absolute top-[240px] right-3 bottom-[76px] hidden w-[300px] animate-[drawer-in_var(--duration-slow)_var(--ease-emphasized)] overflow-y-auto rounded-float p-5 md:block lg:hidden"
    >
      <SelectionDetails />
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
 * phones the Layers button opens it; from 768 px the icon rail does.
 */
export default function StageControls({ stageRef, panel, onOpenPanel, onClosePanel, onPanelTab }) {
  const [reading, setReading] = useState(false)
  const openReading = useCallback(() => setReading(true), [])
  const closeReading = useCallback(() => setReading(false), [])
  return (
    <div className="pointer-events-none absolute inset-0">
      <StageMessage />
      <HoverLabel stageRef={stageRef} />
      <div className="pointer-events-auto absolute top-3 left-3 flex gap-2 md:top-4 md:left-4">
        <button
          type="button"
          aria-expanded={panel !== null}
          className={`${textButton} glass md:hidden`}
          onClick={(event) => (panel ? onClosePanel() : onOpenPanel('layers', event.currentTarget))}
        >
          <IconStack2 size={18} stroke={1.5} aria-hidden="true" />
          Layers
        </button>
        <CameraStyle />
      </div>
      <ViewControls />
      <PeelSlider />
      <LoadingStatus />
      <SelectionCard onRead={openReading} />
      <DiseaseCard onRead={openReading} />
      <DetailsDrawer />
      <SelectionTray />
      <ToolBar />
      <Toast />
      {reading && <ReadingSheet onClose={closeReading} />}
      {panel && <LayersDrawer tab={panel} onTabChange={onPanelTab} onClose={onClosePanel} />}
    </div>
  )
}
