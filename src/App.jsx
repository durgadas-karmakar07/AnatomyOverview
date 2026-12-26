import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import { IconArtboard, IconBookmarkPlus, IconLink } from '@tabler/icons-react'
import { ACTIVITIES } from './activities/index.js'
import DiseaseStage from './components/DiseaseStage.jsx'
import ErrorBoundary from './components/ErrorBoundary.jsx'
import IconRail from './components/IconRail.jsx'
import { SIDE_LABELS, layerLabel } from './components/labels.js'
import LayersPanel from './components/LayersPanel.jsx'
import NameDialog from './components/NameDialog.jsx'
import SearchBox from './components/SearchBox.jsx'
import SelectionDetails from './components/SelectionDetails.jsx'
import { Brand, SiteLinks, SiteMenu } from './components/SiteFrame.jsx'
import StageControls from './components/StageControls.jsx'
import Welcome from './components/Welcome.jsx'
import { textButton } from './components/ui.js'
import { currentLink, currentView, useLinkSync } from './lib/useLinkSync.js'
import { useLibrary } from './library/store.js'
import { hasOwnView } from './viewer/activitySlice.js'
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

/** Esc must not end a quiz or a round of flashcards by accident. */
const CLOSED_BY_ESC = new Set(['tour', 'motion', 'diagram'])

function toggleDiagram() {
  const { activity, openActivity, closeActivity } = useViewer.getState()
  if (activity?.kind === 'diagram') closeActivity()
  else openActivity('diagram')
}

/**
 * Keyboard shortcuts from the design system: F fly to selection, R reset view, I isolate,
 * G ghost, H hide, L label, S half view, X X-ray, D diagram, Ctrl+Z undo, Ctrl+Y or Ctrl+Shift+Z redo, Esc
 * clear the selection (then leave Isolate or Ghost), Space play or pause the story of a disease
 * page. A journey, a quiz or an animation makes its own view, so there only F, R and Esc work.
 */
function useShortcuts() {
  useEffect(() => {
    const onKey = (event) => {
      if (event.defaultPrevented || event.altKey) return
      if (event.target.closest?.('input, textarea, select, [contenteditable="true"]')) return
      const viewer = useViewer.getState()
      const key = event.key.toLowerCase()
      const own = viewer.activity && hasOwnView(viewer.activity.kind)
      if (own && !['f', 'r', 'escape'].includes(key)) return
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
      else if (key === 'l') viewer.toggleLabels()
      else if (key === 's') viewer.setPeelStyle(viewer.peelStyle === 'half' ? 'whole' : 'half')
      else if (key === 'x') viewer.setPeelStyle(viewer.peelStyle === 'xray' ? 'whole' : 'xray')
      else if (key === 'd') toggleDiagram()
      else if (key === ' ' && viewer.diseasePage?.story) {
        // On a button or a link the space bar keeps its own meaning.
        if (event.target.closest?.('button, a, summary')) return
        event.preventDefault()
        viewer.toggleDisease()
      } else if (key === 'escape') {
        if (viewer.selectedIds.length) viewer.select(null)
        else if (CLOSED_BY_ESC.has(viewer.activity?.kind)) viewer.closeActivity()
        else if (!viewer.activity) viewer.clearFocus()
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

/** Remembers the parts that were looked at, for the Library page. */
function useRecentParts() {
  useEffect(
    () =>
      useViewer.subscribe(({ selectedId, activity }, previous) => {
        if (!selectedId || selectedId === previous.selectedId || activity) return
        useLibrary.getState().sawPart(selectedId)
      }),
    [],
  )
}

/** A name to start with for a saved view: what it is about. */
function nameOfView() {
  const { index, selectedId, focus, disease } = useViewer.getState()
  const about = index?.byId.get(selectedId ?? focus?.ids[0])?.name ?? disease?.name
  return (
    about ??
    `View of ${new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}`
  )
}

function saveView(name) {
  useLibrary.getState().addScene(name, currentView())
  useViewer.getState().showToast('View saved in your library.')
}

/** Screen-reader text: what the 3D view shows, and an announcement when a part is selected. */
function StageDescription() {
  const body = useViewer((state) => state.body)
  const shown = useViewer((state) =>
    Object.values(state.layers)
      .filter((layer) => layer.visible && state.index?.layerParts.has(layer.id))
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
        Interactive 3D model of a {body}&apos;s body. Drag to turn it, scroll or pinch to zoom,
        click a part to select it. Shown: {shown || 'nothing'}.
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
  const kind = useViewer((state) => state.activity?.kind)
  const activity = ACTIVITIES[kind]
  const [saving, setSaving] = useState(false)
  useShortcuts()
  useRecentParts()
  // Reads the view from the address bar, starts loading, and keeps the address up to date.
  useLinkSync()

  return (
    <div className="grid h-dvh grid-cols-[minmax(0,1fr)] grid-rows-[62px_minmax(0,1fr)]">
      <header className="flex items-center gap-2 border-b border-line bg-panel px-3 sm:px-5 md:gap-3 2xl:gap-5">
        <Brand tagline="3D anatomy atlas" />
        <SiteLinks page="explore" className="ml-2 hidden xl:flex" />
        <div className="ml-auto flex shrink-0 items-center gap-2 md:mx-auto">
          {!activity?.quiet && <SearchBox />}
        </div>
        <button
          type="button"
          title="Copy a link to this exact view"
          className={`${textButton} shrink-0 max-md:hidden`}
          onClick={copyLink}
        >
          <IconLink size={18} stroke={1.5} aria-hidden="true" />
          <span className="max-lg:sr-only">Copy link</span>
        </button>
        <button
          type="button"
          title="Keep this view in your library"
          className={`${textButton} shrink-0 max-md:hidden`}
          onClick={() => setSaving(true)}
        >
          <IconBookmarkPlus size={18} stroke={1.5} aria-hidden="true" />
          <span className="max-2xl:sr-only">Save view</span>
        </button>
        <SiteMenu
          page="explore"
          wideFrom="xl"
          actions={[
            { label: 'Copy a link to this view', icon: IconLink, onSelect: copyLink },
            { label: 'Make a diagram', icon: IconArtboard, onSelect: toggleDiagram },
            { label: 'Save this view', icon: IconBookmarkPlus, onSelect: () => setSaving(true) },
          ]}
        />
        {saving && (
          <NameDialog
            title="Save this view"
            label="Name of the view"
            start={nameOfView()}
            onDone={saveView}
            onClose={() => setSaving(false)}
          />
        )}
      </header>

      {/* Phones: the 3D view only. 768 px: icon rail. 1024 px: details column. 1280 px: layers
          panel; a quiz takes its place for the 3D view. */}
      <main
        className={`grid min-h-0 grid-cols-1 md:grid-cols-[64px_minmax(0,1fr)] lg:grid-cols-[64px_minmax(0,1fr)_368px] ${activity?.quiet ? 'xl:grid-cols-[minmax(0,1fr)_368px]' : 'xl:grid-cols-[256px_minmax(0,1fr)_368px]'}`}
      >
        <IconRail panel={panel} onOpen={openPanel} quiet={activity?.quiet} />
        {!activity?.quiet && (
          <aside
            aria-label="Layers"
            className="hidden min-h-0 border-r border-line bg-panel p-5 xl:block"
          >
            <LayersPanel />
          </aside>
        )}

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
            activity={activity}
          />
          <DiseaseStage />
          <Suspense fallback={null}>{activity && <activity.Stage />}</Suspense>
          <Welcome />
        </section>

        <aside
          aria-label="Details"
          className="relative hidden min-h-0 overflow-y-auto border-l border-line bg-panel p-5 lg:block"
        >
          <Suspense fallback={null}>{activity ? <activity.Side /> : <SelectionDetails />}</Suspense>
        </aside>
      </main>
    </div>
  )
}
