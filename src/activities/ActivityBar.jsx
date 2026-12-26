// The bar of an activity at the foot of the 3D view: what is on, its buttons, and the way out.
// On phones a button opens the text in the sheet.
import { IconBook2, IconX } from '@tabler/icons-react'
import { iconButton } from '../components/ui.js'
import { useViewer } from '../viewer/store.js'

export default function ActivityBar({ label, title, note, children, readable = true }) {
  const closeActivity = useViewer((state) => state.closeActivity)
  const setSheet = useViewer((state) => state.setSheet)
  return (
    <section
      aria-label={label}
      className="glass pointer-events-auto absolute inset-x-3 bottom-3 rounded-float p-2 md:inset-x-auto md:bottom-[18px] md:left-1/2 md:flex md:w-max md:max-w-[calc(100%-32px)] md:-translate-x-1/2 md:items-center md:gap-3 md:pl-4"
    >
      <div className="flex items-center gap-2 md:min-w-0">
        <div className="min-w-0 flex-1 px-2 md:px-0">
          <p className="truncate text-micro text-text-muted">{note}</p>
          <p className="truncate font-serif text-brand font-medium text-text md:text-latin">
            {title}
          </p>
        </div>
        {readable && (
          <button
            type="button"
            aria-label="Read the text"
            title="Read"
            className={`${iconButton} text-accent md:hidden`}
            onClick={() => setSheet('half')}
          >
            <IconBook2 size={20} stroke={1.5} aria-hidden="true" />
          </button>
        )}
        <button
          type="button"
          aria-label={`Close: ${label}`}
          title="Close"
          className={`${iconButton} md:order-last md:hidden`}
          onClick={closeActivity}
        >
          <IconX size={18} stroke={1.5} aria-hidden="true" />
        </button>
      </div>
      <div className="mt-1 flex items-center justify-center gap-1 md:mt-0">{children}</div>
      <button
        type="button"
        aria-label={`Close: ${label}`}
        title="Close"
        className={`${iconButton} hidden md:grid`}
        onClick={closeActivity}
      >
        <IconX size={18} stroke={1.5} aria-hidden="true" />
      </button>
    </section>
  )
}
