// The Library page: everything someone has saved, and the file to take it along.
import { useRef, useState } from 'react'
import {
  IconBookmark,
  IconCards,
  IconDownload,
  IconPencil,
  IconTrash,
  IconUpload,
  IconX,
} from '@tabler/icons-react'
import { HAS_ACCOUNTS } from '../account/config.js'
import { openAccount, useAccount } from '../account/store.js'
import Dialog from '../components/Dialog.jsx'
import NameDialog from '../components/NameDialog.jsx'
import { SiteFooter, SiteHeader } from '../components/SiteFrame.jsx'
import { SIDE_LABELS, layerDot } from '../components/labels.js'
import { iconButton, primaryButton, textButton } from '../components/ui.js'
import { MARKS_DECK, deckOfSet } from '../library/decks.js'
import { downloadLibrary } from '../library/file.js'
import { isDue } from '../library/flashcards.js'
import { readLibraryFile } from '../library/library.js'
import { useLibrary } from '../library/store.js'
import { useParts } from '../library/useParts.js'
import { EXPLORE_PATH } from '../lib/pages.js'
import { useProgress } from '../study/progress.js'

const partLink = ({ id, body }) =>
  `${EXPLORE_PATH}#v=2${body === 'woman' ? '&body=woman' : ''}&show=${id}`
const cardsLink = (deck) => `${EXPLORE_PATH}#v=2&do=cards.${deck}`
const dayOf = (at) =>
  at
    ? new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })
    : ''

const row = 'flex items-center gap-1 border-b border-line py-1 last:border-0'
const rowLink =
  'flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-control px-2 py-1 hover:bg-panel-2'

function Area({ id, title, empty, action, children }) {
  return (
    <section
      aria-labelledby={`library-${id}`}
      className="rounded-card border border-line bg-panel p-5"
    >
      <div className="flex min-h-9 items-center gap-3">
        <h2
          id={`library-${id}`}
          className="flex-1 font-serif text-brand font-medium text-balance text-text"
        >
          {title}
        </h2>
        {action}
      </div>
      {children ? (
        <div className="mt-3">{children}</div>
      ) : (
        <p className="mt-2 max-w-[60ch] text-ui text-text-muted">{empty}</p>
      )}
    </section>
  )
}

function PartRow({ part, onRemove, removeLabel }) {
  return (
    <li className={row}>
      <a href={partLink(part)} className={rowLink}>
        <span
          aria-hidden="true"
          className={`size-2 shrink-0 rounded-full ${part.layer ? layerDot(part.layer) : 'bg-line-2'}`}
        />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-ui text-text">
            {part.name}
            {SIDE_LABELS[part.side] && (
              <span className="text-text-muted"> · {SIDE_LABELS[part.side]}</span>
            )}
          </span>
          {part.latin && (
            <span className="block truncate font-serif text-small text-text-muted italic">
              {part.latin}
            </span>
          )}
        </span>
      </a>
      {onRemove && (
        <button
          type="button"
          aria-label={`${removeLabel}: ${part.name}`}
          title={removeLabel}
          className={iconButton}
          onClick={onRemove}
        >
          <IconX size={16} stroke={1.5} aria-hidden="true" />
        </button>
      )}
    </li>
  )
}

function Row({ href, name, note, onRename, onRemove, children }) {
  return (
    <li className="border-b border-line py-1 last:border-0">
      <div className="flex items-center gap-1">
        <a href={href} className={rowLink}>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-ui text-text">{name}</span>
            <span className="block text-small text-text-muted">{note}</span>
          </span>
        </a>
        <button
          type="button"
          aria-label={`Rename ${name}`}
          title="Rename"
          className={iconButton}
          onClick={onRename}
        >
          <IconPencil size={16} stroke={1.5} aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label={`Delete ${name}`}
          title="Delete"
          className={iconButton}
          onClick={onRemove}
        >
          <IconTrash size={16} stroke={1.5} aria-hidden="true" />
        </button>
      </div>
      {children}
    </li>
  )
}

/** Download, load and delete: the library belongs to its owner. */
function YourData() {
  const account = useAccount((state) => state.account)
  const input = useRef(null)
  const [message, setMessage] = useState('')
  const [asking, setAsking] = useState(false)

  const load = async (event) => {
    const [file] = event.target.files
    event.target.value = ''
    if (!file) return
    const read = file.size < 10_000_000 ? readLibraryFile(await file.text()) : null
    if (!read) {
      setMessage('This is not a library file of AnatomyOverview.')
      return
    }
    useLibrary.getState().addLibrary(read.library)
    if (read.progress) useProgress.getState().addProgress(read.progress)
    setMessage('Loaded. Everything you had before is still here.')
  }

  return (
    <Area id="data" title="Your data">
      <p className="max-w-[60ch] text-ui text-text-body">
        {account
          ? 'Your library and your progress are kept in your account and in this browser. Download them to keep a copy of your own.'
          : 'Your library and your progress are kept in this browser, on this device. Download them to keep a copy or to move them to another device.'}
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          className={textButton}
          onClick={() => setMessage(`Saved as ${downloadLibrary()}.`)}
        >
          <IconDownload size={18} stroke={1.5} aria-hidden="true" />
          Download
        </button>
        <button type="button" className={textButton} onClick={() => input.current.click()}>
          <IconUpload size={18} stroke={1.5} aria-hidden="true" />
          Load a file
        </button>
        <input
          ref={input}
          type="file"
          accept="application/json,.json"
          aria-label="Library file"
          className="hidden"
          onChange={load}
        />
        <button type="button" className={textButton} onClick={() => setAsking(true)}>
          <IconTrash size={18} stroke={1.5} aria-hidden="true" />
          Delete everything
        </button>
      </div>
      <p role="status" className="mt-3 text-small text-text-muted">
        {message}
      </p>
      {asking && (
        <Dialog title="Delete everything?" onClose={() => setAsking(false)}>
          <p className="text-ui text-text-body">
            This deletes your saved parts, notes, views, study sets, flashcards and progress from
            this browser
            {account && ', from your account and so from all your devices'}. It cannot be undone.
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" className={textButton} onClick={() => setAsking(false)}>
              Keep them
            </button>
            <button
              type="button"
              className={primaryButton}
              onClick={() => {
                useLibrary.getState().clearLibrary()
                useProgress.getState().replaceProgress(null)
                setAsking(false)
                setMessage('Everything is deleted.')
              }}
            >
              Delete everything
            </button>
          </div>
        </Dialog>
      )}
    </Area>
  )
}

/** Where all of this is, and how to have it on every device. */
function Intro() {
  const account = useAccount((state) => state.account)
  if (account) {
    return 'Your saved parts, notes, views and study sets, the same on every device where you sign in.'
  }
  return (
    <>
      Your saved parts, notes, views and study sets. No account is needed: they stay in this
      browser.
      {HAS_ACCOUNTS && (
        <>
          {' '}
          <button
            type="button"
            className="rounded-badge text-accent underline-offset-4 hover:underline"
            onClick={openAccount}
          >
            Sign in
          </button>{' '}
          to have them on all your devices.
        </>
      )}
    </>
  )
}

export default function Library() {
  const { marks, notes, scenes, sets, recent, cards } = useLibrary()
  const { toggleMark, removeScene, renameScene, addSet, renameSet, removeSet, toggleInSet } =
    useLibrary.getState()
  const [naming, setNaming] = useState(null)
  const [now] = useState(() => Date.now())
  const partOf = useParts([
    ...new Set([...marks, ...Object.keys(notes), ...recent, ...sets.flatMap(({ parts }) => parts)]),
  ])
  const waiting = (ids) => ids.filter((id) => isDue(cards[id], now)).length
  const written = Object.entries(notes).sort(([, a], [, b]) => b.at - a.at)

  return (
    <div className="flex min-h-full flex-col">
      <SiteHeader page="library" />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-10 pb-16 sm:px-6">
        <h1 className="font-serif text-display-sm font-medium text-text">Library</h1>
        <p className="mt-3 max-w-[60ch] text-lead text-text-body">
          <Intro />
        </p>

        <div className="mt-8 grid items-start gap-4 lg:grid-cols-2">
          <Area
            id="marks"
            title="Saved parts"
            empty="Click a part in the atlas and press Save. It then waits for you here, and as a flashcard."
            action={
              marks.length > 0 && (
                <a href={cardsLink(MARKS_DECK)} className={textButton}>
                  <IconCards size={18} stroke={1.5} aria-hidden="true" />
                  Practise
                  {waiting(marks) > 0 && <span className="text-accent">{waiting(marks)}</span>}
                </a>
              )
            }
          >
            {marks.length > 0 && (
              <ul className="max-h-96 overflow-y-auto">
                {marks.map((id) => (
                  <PartRow
                    key={id}
                    part={partOf(id)}
                    removeLabel="Remove from saved parts"
                    onRemove={() => toggleMark(id)}
                  />
                ))}
              </ul>
            )}
          </Area>

          <Area
            id="sets"
            title="Study sets"
            empty="Collect parts for an exam in a set and practise them with flashcards."
            action={
              <button
                type="button"
                className={textButton}
                onClick={() =>
                  setNaming({
                    title: 'New study set',
                    label: 'Name of the set',
                    action: 'Create',
                    onDone: (name) => addSet(name),
                  })
                }
              >
                New set
              </button>
            }
          >
            {sets.length > 0 && (
              <ul>
                {sets.map((set) => (
                  <Row
                    key={set.id}
                    href={cardsLink(deckOfSet(set.id))}
                    name={set.name}
                    note={
                      set.parts.length
                        ? `${set.parts.length} ${set.parts.length === 1 ? 'part' : 'parts'}, ${waiting(set.parts)} to practise`
                        : 'Empty. Add parts with the button Study set in the atlas.'
                    }
                    onRename={() =>
                      setNaming({
                        title: 'Rename the set',
                        label: 'Name of the set',
                        start: set.name,
                        onDone: (name) => renameSet(set.id, name),
                      })
                    }
                    onRemove={() => removeSet(set.id)}
                  >
                    {set.parts.length > 0 && (
                      <details className="pb-2 pl-2">
                        <summary className="cursor-pointer text-small text-text-muted hover:text-text">
                          Show the parts
                        </summary>
                        <ul className="mt-1 max-h-72 overflow-y-auto">
                          {set.parts.map((id) => (
                            <PartRow
                              key={id}
                              part={partOf(id)}
                              removeLabel="Take out of the set"
                              onRemove={() => toggleInSet(set.id, id)}
                            />
                          ))}
                        </ul>
                      </details>
                    )}
                  </Row>
                ))}
              </ul>
            )}
          </Area>

          <Area
            id="notes"
            title="Notes"
            empty="Click a part in the atlas and press Note to write down what helps you."
          >
            {written.length > 0 && (
              <ul className="grid max-h-[32rem] gap-3 overflow-y-auto">
                {written.map(([id, { text, at }]) => {
                  const part = partOf(id)
                  return (
                    <li key={id} className="rounded-control bg-panel-2 p-4">
                      <a
                        href={partLink(part)}
                        className="font-serif text-latin font-medium text-text underline-offset-4 hover:underline"
                      >
                        {part.name}
                      </a>
                      <p className="mt-1 text-ui break-words whitespace-pre-wrap text-text-body">
                        {text}
                      </p>
                      <p className="mt-2 text-micro text-text-muted">{dayOf(at)}</p>
                    </li>
                  )
                })}
              </ul>
            )}
          </Area>

          <Area
            id="scenes"
            title="Saved views"
            empty="In the atlas, Save view keeps the camera, layers, labels and selection under a name."
          >
            {scenes.length > 0 && (
              <ul>
                {scenes.map(({ id, name, view, at }) => (
                  <Row
                    key={id}
                    href={`${EXPLORE_PATH}#${view}`}
                    name={name}
                    note={dayOf(at)}
                    onRename={() =>
                      setNaming({
                        title: 'Rename the view',
                        label: 'Name of the view',
                        start: name,
                        onDone: (text) => renameScene(id, text),
                      })
                    }
                    onRemove={() => removeScene(id)}
                  />
                ))}
              </ul>
            )}
          </Area>

          {recent.length > 0 && (
            <Area id="recent" title="Seen last">
              <ul className="flex flex-wrap gap-1.5">
                {recent.map((id) => {
                  const part = partOf(id)
                  return (
                    <li key={id}>
                      <a
                        href={partLink(part)}
                        className="flex min-h-11 items-center rounded-full bg-panel-2 px-3 text-small text-text-body hover:bg-line hover:text-text md:min-h-8"
                      >
                        {part.name}
                      </a>
                    </li>
                  )
                })}
              </ul>
            </Area>
          )}
          <YourData />
        </div>
        {!marks.length && !sets.length && !written.length && !scenes.length && (
          <a href={EXPLORE_PATH} className={`${primaryButton} mt-8`}>
            <IconBookmark size={18} stroke={1.5} aria-hidden="true" />
            Open the atlas
          </a>
        )}
      </main>
      <SiteFooter />
      {naming && <NameDialog {...naming} onClose={() => setNaming(null)} />}
    </div>
  )
}
