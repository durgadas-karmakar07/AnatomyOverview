// The diagram over the 3D view: a drawn page with the picture and its labels.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { IconFileTypePdf, IconPhotoDown } from '@tabler/icons-react'
import { segment, textButton } from '../../components/ui.js'
import { PAPERS, measureWith } from '../../diagram/export.js'
import { layoutPage, screenPage } from '../../diagram/layout.js'
import { LAYERS } from '../../viewer/layers.js'
import { isSwitching, useViewer } from '../../viewer/store.js'
import ActivityBar from '../ActivityBar.jsx'
import DiagramPage from './DiagramPage.jsx'
import { contentOf, useDiagram } from './diagramState.js'
import StudySheet from './StudySheet.jsx'

const measure = measureWith('screen')

/** Everything that changes the picture. The camera rests before `cameraView` changes. */
const SHOWN = [
  'body',
  'parts',
  'layers',
  'hidden',
  'focus',
  'side',
  'peel',
  'peelStyle',
  'skinTone',
  'cameraView',
]
/** A layer fades in and a flight ends before the picture is taken, in milliseconds. */
const REST = 420

const isLoading = (state) =>
  !state.index ||
  !state.cameraView ||
  isSwitching(state) ||
  state.pendingFly !== null ||
  Object.values(state.systems).some(({ status }) => status === 'loading')

/** With every layer off no body ever arrives, so there is no view to wait for. */
const isEmpty = ({ index, layers, focus }) =>
  index && !focus && !LAYERS.some(({ id }) => layers[id]?.visible)

/** Takes the picture when everything is on screen, and again after every change. */
function usePicture() {
  const paper = useDiagram((state) => state.paper)
  useEffect(() => {
    let timer = null
    const plan = () => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        const state = useViewer.getState()
        if (isEmpty(state)) useDiagram.setState({ phase: 'empty', seen: null })
        else if (isLoading(state)) plan()
        else useDiagram.getState().look()
      }, REST)
    }
    plan()
    const unsubscribe = useViewer.subscribe((state, before) => {
      if (SHOWN.some((key) => state[key] !== before[key])) plan()
    })
    return () => {
      clearTimeout(timer)
      unsubscribe()
    }
  }, [paper])
}

let forget = null
/** Selected and labelled parts get a label; the selection itself would tint the picture. */
function useFirstParts() {
  useEffect(() => {
    clearTimeout(forget)
    const { pinned, selectedIds, select } = useViewer.getState()
    if (pinned.length || selectedIds.length) {
      useDiagram.setState({ first: [...new Set([...pinned, ...selectedIds])] })
    }
    select(null)
    useViewer.getState().hover(null)
    return () => {
      forget = setTimeout(() => {
        const { url } = useDiagram.getState()
        if (url) URL.revokeObjectURL(url)
        useDiagram.setState({ first: [], title: null, phase: 'draw', seen: null, url: null })
      }, 0)
    }
  }, [])
}

const MESSAGES = {
  draw: 'Drawing…',
  empty: 'There is nothing to draw. Turn on a layer first.',
  failed: "The picture couldn't be made. Close the diagram and try again.",
}

export default function DiagramStage() {
  const diagram = useDiagram()
  const viewer = useViewer()
  const box = useRef(null)
  const [size, setSize] = useState(null)
  usePicture()
  useFirstParts()
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([{ contentRect }]) =>
      setSize({ width: contentRect.width, height: contentRect.height }),
    )
    observer.observe(box.current)
    return () => observer.disconnect()
  }, [])

  const { phase, seen, url, mode, most, first, title, paper, saving, sheet } = diagram
  const { change, save, closeSheet } = diagram
  const { index, body, cameraView, studyMode, layers, focus, disease } = viewer
  const content = useMemo(
    () =>
      seen && index
        ? contentOf(
            { seen, mode, most, first, title },
            { index, body, cameraView, studyMode, layers, focus, disease },
          )
        : null,
    [seen, mode, most, first, title, index, body, cameraView, studyMode, layers, focus, disease],
  )
  const layout = useMemo(
    () =>
      content && size ? layoutPage(screenPage(size.width, size.height), content, measure) : null,
    [content, size],
  )
  const colours = PAPERS[paper]

  return (
    <>
      <div
        ref={box}
        className={`absolute inset-0 ${colours.paper ? '' : 'clear-paper'}`}
        style={{ backgroundColor: colours.paper ?? undefined }}
      >
        {layout && url ? (
          <DiagramPage
            layout={layout}
            url={url}
            colours={colours}
            title={content.title}
            className="absolute inset-0 size-full"
          />
        ) : (
          <p
            role="status"
            className="absolute inset-0 grid place-items-center px-6 text-center text-ui"
            style={{ color: colours.soft }}
          >
            {MESSAGES[phase] ?? MESSAGES.draw}
          </p>
        )}
      </div>
      <ActivityBar label="Diagram" title="Diagram" note="Self-test with numbers, or save it">
        <div role="group" aria-label="Labels" className="flex gap-0.5">
          {['names', 'numbers'].map((each) => (
            <button
              key={each}
              type="button"
              aria-pressed={mode === each}
              className={`${segment} px-2.5`}
              onClick={() => change({ mode: each })}
            >
              {each === 'names' ? 'Names' : 'Numbers'}
            </button>
          ))}
        </div>
        <button
          type="button"
          className={textButton}
          disabled={!seen || saving}
          title="Save as a picture"
          onClick={() => save('png', 2)}
        >
          <IconPhotoDown size={18} stroke={1.5} aria-hidden="true" />
          PNG
        </button>
        <button
          type="button"
          className={textButton}
          disabled={!seen || saving}
          title="Save as an A4 page"
          onClick={() => save('pdf')}
        >
          <IconFileTypePdf size={18} stroke={1.5} aria-hidden="true" />
          PDF
        </button>
      </ActivityBar>
      {sheet && <StudySheet sheet={sheet} onDone={closeSheet} />}
    </>
  )
}
