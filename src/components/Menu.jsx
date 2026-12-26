// A button that opens a short list of links and actions.
import { useEffect, useId, useRef, useState } from 'react'

const itemClass =
  'flex min-h-11 w-full items-center gap-3 rounded-control px-3 text-left text-ui text-text-body hover:bg-panel-2 hover:text-text aria-[current=page]:text-accent md:min-h-9'

/**
 * @param {{ label: string, icon: Function, items: ({ label: string, icon?: Function,
 *   href?: string, current?: boolean, onSelect?: () => void } | null)[], className?: string }} props
 *   an item with `href` is a link, one with `onSelect` an action, and null draws a line
 */
export default function Menu({ label, icon: Icon, items, className = '' }) {
  const [open, setOpen] = useState(false)
  const root = useRef(null)
  const button = useRef(null)
  const id = useId()

  useEffect(() => {
    if (!open) return
    root.current.querySelector('[data-item]')?.focus()
    const onDown = (event) => {
      if (!root.current?.contains(event.target)) setOpen(false)
    }
    window.addEventListener('pointerdown', onDown)
    return () => window.removeEventListener('pointerdown', onDown)
  }, [open])

  const close = () => {
    setOpen(false)
    button.current?.focus()
  }

  const onKeyDown = (event) => {
    if (!open) return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      close()
      return
    }
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    if (!step) return
    event.preventDefault()
    const list = [...root.current.querySelectorAll('[data-item]')]
    const at = list.indexOf(document.activeElement)
    list[(at + step + list.length) % list.length]?.focus()
  }

  return (
    <div ref={root} className={`relative ${className}`} onKeyDown={onKeyDown}>
      <button
        ref={button}
        type="button"
        aria-label={label}
        title={label}
        aria-expanded={open}
        aria-controls={id}
        className="grid size-11 shrink-0 place-items-center rounded-control border border-line-2 text-text-body transition-colors duration-(--duration-fast) hover:bg-panel-2 hover:text-text aria-expanded:bg-panel-2 aria-expanded:text-text md:size-9"
        onClick={() => setOpen(!open)}
      >
        <Icon size={18} stroke={1.5} aria-hidden="true" />
      </button>
      {open && (
        <ul
          id={id}
          className="absolute top-full right-0 z-40 mt-2 w-60 rounded-card border border-line-2 bg-panel p-1.5 shadow-float"
        >
          {items.map((item, i) => {
            if (!item) return <li key={`line-${i}`} className="my-1.5 h-px bg-line" />
            const { label: text, icon: ItemIcon, href, current, onSelect } = item
            const content = (
              <>
                {ItemIcon && <ItemIcon size={18} stroke={1.5} aria-hidden="true" />}
                {text}
              </>
            )
            return (
              <li key={text}>
                {href ? (
                  <a
                    data-item
                    href={href}
                    aria-current={current ? 'page' : undefined}
                    className={itemClass}
                  >
                    {content}
                  </a>
                ) : (
                  <button
                    data-item
                    type="button"
                    className={itemClass}
                    onClick={() => {
                      close()
                      onSelect()
                    }}
                  >
                    {content}
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
