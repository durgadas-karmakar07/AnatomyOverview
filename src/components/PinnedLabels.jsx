// The labels pinned to parts: a pill, a leader line and a dot on the part. The 3D view moves
// them (see viewer/LabelRig.jsx).
import { useEffect, useRef } from 'react'
import { IconX } from '@tabler/icons-react'
import { useSettings } from '../lib/settings.js'
import { setLabel } from '../viewer/labelLayer.js'
import { useViewer } from '../viewer/store.js'
import { SIDE_LABELS } from './labels.js'

/** The straight piece of a leader line next to its pill, in pixels. */
const STUB = 12

function Label({ id }) {
  const part = useViewer((state) => state.index?.byId.get(id))
  // MBBS students learn the Latin names.
  const latin = useViewer((state) => state.studyMode === 'mbbs')
  const twin = useViewer((state) =>
    state.pinned.some((each) => each !== id && state.index?.byId.get(each)?.name === part?.name),
  )
  const name = (latin && part?.latin) || part?.name
  // Another text size changes the size of the pill, which is measured below.
  const size = useSettings((state) => state.labels)
  const side = twin ? { left: ' (left)', right: ' (right)' }[part?.side] : null
  const group = useRef(null)
  const line = useRef(null)
  const dot = useRef(null)
  const pill = useRef(null)

  useEffect(() => {
    if (!name) return
    const set = (strength) => {
      for (const element of [group.current, pill.current]) {
        element.style.opacity = strength
        element.style.visibility = strength ? 'visible' : 'hidden'
      }
    }
    setLabel(id, {
      width: pill.current.offsetWidth,
      height: pill.current.offsetHeight,
      show({ side: column, x, y, from, strength }) {
        const height = pill.current.offsetHeight
        pill.current.style.transform = `translate(${x.toFixed(1)}px, ${(y - height / 2).toFixed(1)}px)`
        const edge = column === 'left' ? x + pill.current.offsetWidth : x
        const bend = column === 'left' ? edge + STUB : edge - STUB
        line.current.setAttribute(
          'points',
          [edge, y, bend, y, from.x, from.y].map((n) => n.toFixed(1)).join(' '),
        )
        dot.current.setAttribute('cx', from.x.toFixed(1))
        dot.current.setAttribute('cy', from.y.toFixed(1))
        set(strength)
      },
      hide: () => set(0),
    })
    return () => setLabel(id, null)
  }, [id, name, side, size])

  if (!name) return null
  const spoken = part.side ? `${name}, ${SIDE_LABELS[part.side]?.toLowerCase()}` : name
  return (
    <>
      <svg className="absolute inset-0 size-full overflow-hidden" aria-hidden="true">
        <g ref={group} style={{ visibility: 'hidden' }}>
          <polyline
            ref={line}
            fill="none"
            className="stroke-text-body"
            strokeWidth="1"
            strokeLinejoin="round"
          />
          <circle ref={dot} r="3.5" className="fill-accent stroke-accent-ink" strokeWidth="1.5" />
        </g>
      </svg>
      <div
        ref={pill}
        style={{ visibility: 'hidden' }}
        className="label-pill glass group pointer-events-auto absolute top-0 left-0 flex max-w-[124px] items-center rounded-full text-micro text-text md:max-w-[190px] md:text-small"
      >
        <button
          type="button"
          title={part.name}
          className={`line-clamp-2 min-h-8 rounded-full py-1 pr-1 pl-3 text-left leading-4 md:min-h-7 ${latin && part.latin ? 'font-serif italic' : ''}`}
          onClick={() => useViewer.getState().select(id)}
        >
          {name}
          {side}
        </button>
        <button
          type="button"
          aria-label={`Take off the label of ${spoken}`}
          className="grid h-8 w-6 shrink-0 place-items-center rounded-full pr-1 text-text-muted hover:text-text md:h-7"
          onClick={() => useViewer.getState().toggleLabels([id])}
        >
          <IconX size={12} stroke={2} aria-hidden="true" />
        </button>
      </div>
    </>
  )
}

export default function PinnedLabels() {
  const pinned = useViewer((state) => state.pinned)
  const shown = useViewer((state) => state.labelsShown)
  if (!shown || !pinned.length) return null
  return (
    <div role="group" aria-label="Labels" className="pointer-events-none absolute inset-0">
      {pinned.map((id) => (
        <Label key={id} id={id} />
      ))}
    </div>
  )
}
