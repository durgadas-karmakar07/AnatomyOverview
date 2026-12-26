// The text on phones: a sheet that rises over the 3D view, half or nearly all of it. It is
// dragged by its head, or changed with the buttons there.
import { useEffect, useRef, useState } from 'react'
import { IconChevronDown, IconChevronUp, IconX } from '@tabler/icons-react'
import { useViewer } from '../viewer/store.js'
import { HEIGHTS, restOf } from './sheet.js'
import { iconButton } from './ui.js'

function useDrag(sheet, onRest) {
  const [height, setHeight] = useState(null)
  const drag = useRef(null)
  return {
    height,
    handlers: {
      onPointerDown(event) {
        if (event.target.closest('button')) return
        const room = event.currentTarget.parentElement.parentElement.clientHeight
        event.currentTarget.setPointerCapture(event.pointerId)
        const at = performance.now()
        drag.current = {
          y: event.clientY,
          room,
          from: HEIGHTS[sheet],
          last: event.clientY,
          at,
          speed: 0,
        }
      },
      onPointerMove(event) {
        const state = drag.current
        if (!state) return
        const now = performance.now()
        const passed = Math.max(1, now - state.at) / 1000
        state.speed = (state.last - event.clientY) / state.room / passed
        state.last = event.clientY
        state.at = now
        const next = state.from + (state.y - event.clientY) / state.room
        setHeight(Math.min(HEIGHTS.full, Math.max(0.12, next)))
      },
      onPointerUp() {
        const state = drag.current
        drag.current = null
        if (height !== null) onRest(restOf(height, state?.speed ?? 0))
        setHeight(null)
      },
      onPointerCancel() {
        drag.current = null
        setHeight(null)
      },
    },
  }
}

export default function PhoneSheet({ title, children }) {
  const sheet = useViewer((state) => state.sheet)
  const setSheet = useViewer((state) => state.setSheet)
  const { height, handlers } = useDrag(sheet, setSheet)
  const closeRef = useRef(null)
  const opener = useRef(null)
  const open = Boolean(sheet)

  // The focus goes into the sheet and back to the button that opened it.
  useEffect(() => {
    if (!open) return
    opener.current = document.activeElement
    closeRef.current?.focus({ preventScroll: true })
    return () => opener.current?.focus?.({ preventScroll: true })
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKey = (event) => {
      if (event.key !== 'Escape' || document.querySelector('dialog[open]')) return
      event.preventDefault()
      setSheet(null)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [open, setSheet])

  if (!open) return null
  const full = sheet === 'full'
  return (
    <div
      role="dialog"
      aria-label={title}
      style={{ height: `${(height ?? HEIGHTS[sheet]) * 100}%` }}
      className={`pointer-events-auto absolute inset-x-0 bottom-0 z-20 flex flex-col rounded-t-float border-t border-line-2 bg-panel shadow-float md:hidden ${height === null ? 'transition-[height] duration-(--duration-slow) ease-emphasized' : ''}`}
    >
      <div
        className="relative flex shrink-0 cursor-grab touch-none items-center gap-1 border-b border-line py-1 pr-1 pl-5"
        {...handlers}
      >
        <span
          aria-hidden="true"
          className="absolute top-1.5 left-1/2 h-1 w-9 -translate-x-1/2 rounded-full bg-line-2"
        />
        <p className="min-w-0 flex-1 truncate pt-1 text-small text-text-muted">{title}</p>
        <button
          type="button"
          aria-label={full ? 'Make the text smaller' : 'Make the text larger'}
          className={iconButton}
          onClick={() => setSheet(full ? 'half' : 'full')}
        >
          {full ? (
            <IconChevronDown size={20} stroke={1.5} aria-hidden="true" />
          ) : (
            <IconChevronUp size={20} stroke={1.5} aria-hidden="true" />
          )}
        </button>
        <button
          ref={closeRef}
          type="button"
          aria-label="Back to 3D"
          className={iconButton}
          onClick={() => setSheet(null)}
        >
          <IconX size={18} stroke={1.5} aria-hidden="true" />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-5">{children}</div>
    </div>
  )
}
