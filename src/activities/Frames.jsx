// The card of an activity that asks questions: in the details column, and on phones at the foot
// of the 3D view.
import { IconX } from '@tabler/icons-react'
import { iconButton } from '../components/ui.js'
import { useViewer } from '../viewer/store.js'

function CloseButton({ label, className = '' }) {
  const closeActivity = useViewer((state) => state.closeActivity)
  return (
    <button
      type="button"
      aria-label={`Close: ${label}`}
      title="Close"
      className={`${iconButton} ${className}`}
      onClick={closeActivity}
    >
      <IconX size={18} stroke={1.5} aria-hidden="true" />
    </button>
  )
}

export function SideFrame({ label, title, children }) {
  return (
    <>
      <div className="mb-5 flex items-start gap-2">
        <div className="flex-1">
          <p className="text-section text-text-muted uppercase">{label}</p>
          <h2 className="mt-1 font-serif text-brand font-medium text-text">
            {title ?? 'Choose a topic'}
          </h2>
        </div>
        {/* On phones the sheet around this has a button of its own, back to the 3D view. */}
        <CloseButton label={label} className="max-md:hidden" />
      </div>
      {children}
    </>
  )
}

export function StageFrame({ label, title, children }) {
  return (
    <section
      aria-label={label}
      className="glass absolute inset-x-3 bottom-3 max-h-[56%] overflow-y-auto rounded-float p-4 md:hidden"
    >
      <CloseButton label={label} className="float-right -mt-2 -mr-2" />
      <p className="mb-2 text-section text-text-muted uppercase">
        {label}
        {title && ` · ${title}`}
      </p>
      {children}
    </section>
  )
}
