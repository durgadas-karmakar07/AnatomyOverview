// Asks for a name: for a saved view, a study set, or a new name of either.
import { useEffect, useId, useRef, useState } from 'react'
import { MOST_NAME } from '../library/library.js'
import Dialog from './Dialog.jsx'
import { field, primaryButton, textButton } from './ui.js'

export default function NameDialog({ title, label, start = '', action = 'Save', onDone, onClose }) {
  const [name, setName] = useState(start)
  const input = useRef(null)
  const id = useId()

  // autoFocus would come too early: nothing in a window can have the focus before it is open.
  useEffect(() => input.current.focus(), [])

  return (
    <Dialog title={title} onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (!name.trim()) return
          onDone(name)
          onClose()
        }}
      >
        <label htmlFor={id} className="mb-1.5 block text-small text-text-muted">
          {label}
        </label>
        <input
          id={id}
          ref={input}
          value={name}
          maxLength={MOST_NAME}
          autoComplete="off"
          className={field}
          onChange={(event) => setName(event.target.value)}
          onFocus={(event) => event.target.select()}
        />
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className={textButton} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={primaryButton} disabled={!name.trim()}>
            {action}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
