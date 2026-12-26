// What someone can keep about a part: save it, put it into study sets, write a note.
import { useId, useState } from 'react'
import { IconBookmark, IconBookmarkFilled, IconCards, IconNote } from '@tabler/icons-react'
import { useAccount } from '../account/store.js'
import { MOST_NOTE } from '../library/library.js'
import { useLibrary } from '../library/store.js'
import SetDialog from './SetDialog.jsx'
import { textButton } from './ui.js'

const pressed = 'aria-pressed:border-accent aria-pressed:text-accent'

export default function PartTools({ part }) {
  const { id } = part
  const saved = useLibrary((state) => state.marks.includes(id))
  const inSet = useLibrary((state) => state.sets.some(({ parts }) => parts.includes(id)))
  const note = useLibrary((state) => state.notes[id]?.text)
  const full = useLibrary((state) => state.full)
  const signedIn = useAccount((state) => state.account !== null)
  const { toggleMark, setNote } = useLibrary.getState()
  const [writing, setWriting] = useState(false)
  const [sets, setSets] = useState(false)
  const field = useId()
  const open = writing || Boolean(note)

  return (
    <>
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          aria-pressed={saved}
          title="Keep this part in your library"
          className={`${textButton} ${pressed}`}
          onClick={() => toggleMark(id)}
        >
          {saved ? (
            <IconBookmarkFilled size={18} aria-hidden="true" />
          ) : (
            <IconBookmark size={18} stroke={1.5} aria-hidden="true" />
          )}
          {saved ? 'Saved' : 'Save'}
        </button>
        <button
          type="button"
          aria-pressed={inSet}
          title="Put this part into a study set"
          className={`${textButton} ${pressed}`}
          onClick={() => setSets(true)}
        >
          <IconCards size={18} stroke={1.5} aria-hidden="true" />
          Study set
        </button>
        {!open && (
          <button type="button" className={textButton} onClick={() => setWriting(true)}>
            <IconNote size={18} stroke={1.5} aria-hidden="true" />
            Note
          </button>
        )}
      </div>
      {open && (
        <div className="mt-4">
          <label htmlFor={field} className="mb-1.5 block text-section text-text-muted uppercase">
            My note
          </label>
          <textarea
            id={field}
            autoFocus={writing}
            rows={4}
            maxLength={MOST_NOTE}
            value={note ?? ''}
            placeholder="Write what helps you to remember"
            className="w-full resize-y rounded-control border border-line-2 bg-panel-2 p-3 text-ui text-text placeholder:text-text-muted"
            onChange={(event) => setNote(id, event.target.value)}
          />
          <p className="text-micro text-text-muted">
            {full
              ? 'Your browser has no room left, so the last change is not saved.'
              : signedIn
                ? 'Kept in this browser and in your account.'
                : 'Kept in this browser only.'}
          </p>
        </div>
      )}
      {sets && <SetDialog part={part} onClose={() => setSets(false)} />}
    </>
  )
}
