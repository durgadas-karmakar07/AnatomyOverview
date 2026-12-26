// A dialog in the middle of the page (a sheet from below on phones). The browser's own dialog
// element keeps the focus inside, closes on Escape and gives the focus back afterwards.
import { useId, useLayoutEffect, useRef } from 'react'
import { IconX } from '@tabler/icons-react'
import { iconButton } from './ui.js'

export default function Dialog({ title, onClose, wide = false, children, footer }) {
  const dialog = useRef(null)
  const titleId = useId()

  // A layout effect closes the window while it is still on the page: only then does the browser
  // give the focus back.
  useLayoutEffect(() => {
    const element = dialog.current
    if (!element.open) element.showModal()
    return () => element.close()
  }, [])

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      className={`m-auto max-h-[min(86dvh,760px)] w-[calc(100%-24px)] rounded-float border border-line-2 bg-panel p-0 text-text shadow-float backdrop:bg-black/55 max-md:mb-3 ${wide ? 'max-w-[860px]' : 'max-w-[480px]'}`}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      // Keys pressed here must not reach the shortcuts of the page.
      onKeyDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        if (event.target === dialog.current) onClose()
      }}
    >
      <div className="flex max-h-[min(86dvh,760px)] flex-col">
        <div className="flex items-center gap-3 border-b border-line py-2 pr-2 pl-5">
          <h2 id={titleId} className="flex-1 font-serif text-brand font-medium">
            {title}
          </h2>
          <button type="button" aria-label="Close" className={iconButton} onClick={onClose}>
            <IconX size={18} stroke={1.5} aria-hidden="true" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
        {footer && (
          <div className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3">
            {footer}
          </div>
        )}
      </div>
    </dialog>
  )
}
