import { Suspense, lazy, useEffect, useRef } from 'react'
import ErrorBoundary from './components/ErrorBoundary.jsx'
import { SIDE_LABELS, layerLabel } from './components/labels.js'
import LayersPanel from './components/LayersPanel.jsx'
import SelectionDetails from './components/SelectionDetails.jsx'
import StageControls from './components/StageControls.jsx'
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

/** Keyboard shortcuts from the design system: F fly to selection, R reset view, Esc clear. */
function useShortcuts() {
  useEffect(() => {
    const onKey = (event) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return
      if (event.target.closest?.('input, textarea, select, [contenteditable="true"]')) return
      const viewer = useViewer.getState()
      const key = event.key.toLowerCase()
      if (key === 'f') viewer.flyTo()
      else if (key === 'r') viewer.sendCamera('reset')
      else if (key === 'escape') viewer.select(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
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

export default function App() {
  const stageRef = useRef(null)
  useShortcuts()

  useEffect(() => {
    useViewer.getState().start()
  }, [])

  return (
    <div className="grid h-dvh grid-rows-[62px_minmax(0,1fr)]">
      <header className="flex items-center gap-5 border-b border-line bg-panel px-4 sm:px-5">
        <a href="/" className="flex items-center gap-3 rounded-control">
          <img src="/favicon.svg" alt="" width="34" height="34" />
          <span>
            <span className="block font-serif text-brand font-medium text-text">
              AnatomyOverview
            </span>
            <span className="hidden text-small text-text-muted sm:block">3D anatomy atlas</span>
          </span>
        </a>
      </header>

      <main className="grid min-h-0 grid-cols-1 xl:grid-cols-[256px_minmax(0,1fr)_368px]">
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
          <StageControls stageRef={stageRef} />
        </section>

        <aside aria-label="Details" className="hidden border-l border-line bg-panel p-5 xl:block">
          <SelectionDetails />
        </aside>
      </main>
    </div>
  )
}
