import { useEffect, useState } from 'react'
import { useViewer } from '../viewer/store.js'

const SHOW_MS = 3000

/** A short message that rises in and leaves after 3 seconds. */
export default function Toast() {
  const toast = useViewer((state) => state.toast)
  const [hiddenId, setHiddenId] = useState(null)

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setHiddenId(toast.id), SHOW_MS)
    return () => clearTimeout(timer)
  }, [toast])

  const shown = toast && toast.id !== hiddenId
  return (
    <div className="pointer-events-none absolute inset-x-0 top-[124px] flex justify-center px-3 md:top-16">
      <p
        role="status"
        className={`glass rounded-full px-4 py-2 text-small text-text ${
          shown ? 'animate-[toast-in_var(--duration-base)_var(--ease-standard)]' : 'opacity-0'
        }`}
      >
        {shown ? toast.message : ''}
      </p>
    </div>
  )
}
