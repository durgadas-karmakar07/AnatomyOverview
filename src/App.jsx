import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import { IconLink } from '@tabler/icons-react'
import ErrorBoundary from './components/ErrorBoundary.jsx'
import IconRail from './components/IconRail.jsx'
import { SIDE_LABELS, layerLabel } from './components/labels.js'
import LayersPanel from './components/LayersPanel.jsx'
import SearchBox from './components/SearchBox.jsx'
import SelectionDetails from './components/SelectionDetails.jsx'
import StageControls from './components/StageControls.jsx'
import { textButton } from './components/ui.js'
import { currentLink, useLinkSync } from './lib/useLinkSync.js'
import { useViewer } from './viewer/store.js'

const Viewer = lazy(() => import('./viewer/Viewer.jsx'))

const STAGE_FAILED = (
  <div className="absolute inset-0 grid place-items-center px-6">
    <p className="max-w-xs text-center text-ui text-text-muted">
      The 3D view couldn&apos;t start. Reload the page, or try another browser if this keeps
      happening.
    </p>
  </div>
)

/**
 * Keyboard shortcuts from the design system: F fly to selection, R reset view, I isolate,
 * G ghost, H hide, Ctrl+Z undo, Ctrl+Y or Ctrl+Shift+Z redo, Esc clear the selection (then
 * leave Isolate or Ghost).
 */
function useShortcuts() {
  useEffect(() => {
    const onKey = (event) => {
      if (event.defaultPrevented || event.altKey) return
      if (event.target.closest?.('input, textarea, select, [contenteditable="true"]')) return
      const viewer = useViewer.getState()
      const key = event.key.toLowerCase()
      if (event.ctrlKey || event.metaKey) {
        if (key === 'z' && !event.shiftKey) viewer.undo()
        else if (key === 'y' || (key === 'z' && event.shiftKey)) viewer.redo()
        else return
        event.preventDefault()
        return
      }
      if (key === 'f') viewer.flyTo()
      else if (key === 'r') viewer.sendCamera('reset')
      else if (key === 'i') viewer.toggleIsolate()
      else if (key === 'g') viewer.toggleGhost()
      else if (key === 'h') viewer.hideSelected()
      else if (key === 'escape') {
        if (viewer.selectedIds.length) viewer.select(null)
        else viewer.clearFocus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}

async function copyLink() {
  const { showToast } = useViewer.getState()
  try {
    await navigator.clipboard.writeText(currentLink())
    showToast('Link copied. It opens this exact view.')
  } catch {
    showToast("Couldn't copy. Copy the address from the address bar instead.")
  }
}

/** Screen-reader text: what the 3D view shows, and an announcement when a part is selected. */
function StageDescription() {
  const shown = useViewer((state) =>
    Object.values(state.layers)
      .filter((layer) => layer.visible)
      .map((layer) => layerLabel(layer.id))
      .join(', '),
  )
  const part = useViewer((state) =>
    state.selectedId ? state.index?.byId.get(state.selectedId) : null,
  )
  const layer = useViewer((state) => (part ? state.index?.layers.get(part.id) : null))
  const side = part && SIDE_LABELS[part.side] ? `, ${SIDE_LABELS[part.side].toLowerCase()}` : ''

  return (
    <>
      <p id="stage-description" className="sr-only">
        Interactive 3D model of the human body. Drag to turn it, scroll or pinch to zoom, click a
        part to select it. Shown: {shown || 'nothing'}.
      </p>
      <p className="sr-only" aria-live="polite">
        {part ? `${part.name}${side} selected, ${layerLabel(layer)}` : ''}
      </p>
    </>
  )
}

/**
 * The layers panel as a drawer below 1280 px: which tab it shows, or null when closed.
 * Closing returns focus to the button that opened it.
 */
function usePanelDrawer() {
  const [panel, setPanel] = useState(null)
  const opener = useRef(null)
  const openPanel = useCallback((id, button) => {
    opener.current = button
    setPanel((current) => (current === id ? null : id))
  }, [])
  const closePanel = useCallback(() => {
    setPanel(null)
    opener.current?.focus()
  }, [])
  return { panel, setPanel, openPanel, closePanel }
}

export default function App() {
  const stageRef = useRef(null)
  const { panel, setPanel, openPanel, closePanel } = usePanelDrawer()
  useShortcuts()
  // Reads the view from the address bar, starts loading, and keeps the address up to date.
  useLinkSync()

  return (
    <div className="grid h-dvh grid-cols-[minmax(0,1fr)] grid-rows-[62px_minmax(0,1fr)]">
      <header className="flex items-center gap-2 border-b border-line bg-panel px-3 sm:gap-5 sm:px-5">
        {/* On the narrowest phones the name shortens rather than pushing the buttons off screen. */}
        <a href="/" className="flex min-w-0 items-center gap-3 rounded-control">
          <img src="/favicon.svg" alt="" width="34" height="34" className="shrink-0" />
          <span className="min-w-0">
            <span className="block truncate font-serif text-brand font-medium text-text">
              AnatomyOverview
            </span>
            <span className="hidden text-small text-text-muted sm:block">3D anatomy atlas</span>
          </span>
        </a>
        <div className="ml-auto flex shrink-0 items-center gap-2 md:mx-auto">
          <SearchBox />
        </div>
        <button
          type="button"
          title="Copy a link to this exact view"
          className={`${textButton} shrink-0 md:ml-0`}
          onClick={copyLink}
        >
          <IconLink size={18} stroke={1.5} aria-hidden="true" />
          <span className="hidden sm:inline">Copy link</span>
          <span className="sr-only sm:hidden">Copy link</span>
        </button>
      </header>

      {/* Phones: the 3D view only. 768 px: icon rail. 1024 px: details column. 1280 px: layers panel. */}
      <main className="grid min-h-0 grid-cols-1 md:grid-cols-[64px_minmax(0,1fr)] lg:grid-cols-[64px_minmax(0,1fr)_368px] xl:grid-cols-[256px_minmax(0,1fr)_368px]">
        <IconRail panel={panel} onOpen={openPanel} />
        <aside
          aria-label="Layers"
          className="hidden min-h-0 border-r border-line bg-panel p-5 xl:block"
        >
          <LayersPanel />
        </aside>

        <section
          ref={stageRef}
          aria-label="3D view"
          aria-describedby="stage-description"
          className="stage relative min-h-0 overflow-hidden select-none"
        >
          <StageDescription />
          <ErrorBoundary fallback={STAGE_FAILED}>
            <Suspense fallback={null}>
              <div className="absolute inset-0">
                <Viewer />
              </div>
            </Suspense>
          </ErrorBoundary>
          <StageControls
            stageRef={stageRef}
            panel={panel}
            onOpenPanel={openPanel}
            onClosePanel={closePanel}
            onPanelTab={setPanel}
          />
        </section>

        <aside
          aria-label="Details"
          className="relative hidden min-h-0 overflow-y-auto border-l border-line bg-panel p-5 lg:block"
        >
          <SelectionDetails />
        </aside>
      </main>
    </div>
  )
}
