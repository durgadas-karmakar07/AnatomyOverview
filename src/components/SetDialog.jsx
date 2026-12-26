// Puts a part into study sets, or into a new one.
import { useId, useState } from 'react'
import { MOST_NAME } from '../library/library.js'
import { useLibrary } from '../library/store.js'
import Dialog from './Dialog.jsx'
import { field, textButton } from './ui.js'

export default function SetDialog({ part, onClose }) {
  const sets = useLibrary((state) => state.sets)
  const { toggleInSet, addSet } = useLibrary.getState()
  const [name, setName] = useState('')
  const id = useId()
  return (
    <Dialog title={`Study sets with ${part.name}`} onClose={onClose}>
      {sets.length > 0 && (
        <ul className="mb-5">
          {sets.map((set) => (
            <li key={set.id}>
              <label className="flex min-h-11 items-center gap-3 rounded-control px-2 text-ui text-text-body hover:bg-panel-2">
                <input
                  type="checkbox"
                  className="size-4 accent-accent"
                  checked={set.parts.includes(part.id)}
                  onChange={() => toggleInSet(set.id, part.id)}
                />
                <span className="min-w-0 flex-1 truncate">{set.name}</span>
                <span className="text-small text-text-muted">{set.parts.length}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (!name.trim()) return
          addSet(name, [part.id])
          setName('')
        }}
      >
        <label htmlFor={id} className="mb-1.5 block text-small text-text-muted">
          New study set
        </label>
        <div className="flex gap-2">
          <input
            id={id}
            value={name}
            maxLength={MOST_NAME}
            placeholder="For example: Bones of the hand"
            autoComplete="off"
            className={`${field} min-w-0 flex-1`}
            onChange={(event) => setName(event.target.value)}
          />
          <button type="submit" className={textButton} disabled={!name.trim()}>
            Create
          </button>
        </div>
      </form>
      <p className="mt-4 text-small text-text-muted">
        Practise a set with flashcards from your library.
      </p>
    </Dialog>
  )
}
