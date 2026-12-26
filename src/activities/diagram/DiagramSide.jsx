// The options of the diagram and the list of its labels, which is the key for the self-test.
import { useId, useMemo, useState } from 'react'
import { IconPrinter } from '@tabler/icons-react'
import { MODE_NAMES } from '../../components/sections.js'
import { field, segment, textButton } from '../../components/ui.js'
import { notesFor } from '../../diagram/sheet.js'
import { useLibrary } from '../../library/store.js'
import { useViewer } from '../../viewer/store.js'
import { SideFrame } from '../Frames.jsx'
import {
  LEAST_LABELS,
  MOST_LABELS,
  contentOf,
  subjectsFor,
  titleOf,
  useDiagram,
} from './diagramState.js'

function Choice({ label, value, options, onChange }) {
  return (
    <div className="mt-5">
      <p className="mb-1.5 text-section text-text-muted uppercase">{label}</p>
      <div
        role="group"
        aria-label={label}
        className="flex gap-1 rounded-control border border-line-2 bg-panel-2 p-1"
      >
        {options.map(([id, text]) => (
          <button
            key={id}
            type="button"
            aria-pressed={value === id}
            className={segment}
            onClick={() => onChange(id)}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  )
}

function Key({ items, mode }) {
  const [told, setTold] = useState(() => new Set())
  const closeActivity = useViewer((state) => state.closeActivity)
  const select = useViewer((state) => state.select)
  return (
    <ol className="mt-2">
      {items.map(({ id, name, latin }, i) => {
        const hidden = mode === 'numbers' && !told.has(id)
        return (
          <li key={id} className="flex items-baseline gap-2 border-b border-line last:border-0">
            <span className="w-6 shrink-0 text-right text-small text-text-muted">{i + 1}</span>
            <button
              type="button"
              className="min-h-11 flex-1 rounded-control px-2 py-1 text-left text-ui text-text-body hover:bg-panel-2 hover:text-text md:min-h-9"
              onClick={() => {
                if (hidden) setTold(new Set([...told, id]))
                else {
                  closeActivity()
                  select(id)
                }
              }}
            >
              {hidden ? (
                <span className="text-text-muted">Show the name</span>
              ) : (
                <>
                  {name}
                  {latin && (
                    <span className="block font-serif text-small text-text-muted italic">
                      {latin}
                    </span>
                  )}
                </>
              )}
            </button>
          </li>
        )
      })}
    </ol>
  )
}

const listed = (names) =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`

/** The button for the study sheet, and what will be on it. */
function SheetOptions({ items }) {
  const diagram = useDiagram()
  const viewer = useViewer()
  const saved = useLibrary((state) => state.notes)
  const { seen, saving, withNotes, change, openSheet } = diagram
  const { index, studyMode, setStudyMode } = viewer
  const ready = Boolean(seen && index)
  const subjects = ready ? subjectsFor(diagram, viewer) : []
  const notes = ready ? notesFor(saved, index, subjects, items) : []
  return (
    <section className="mt-6 border-t border-line pt-5">
      <h3 className="font-serif text-latin font-medium text-text">Study sheet</h3>
      <p className="mt-1 text-small text-text-muted">
        {subjects.length > 0
          ? `This picture on A4 pages, with the text about ${listed(subjects.map(({ name }) => name))} and its sources.`
          : 'This picture on A4 pages, with its names. Select a part first, and its text comes along.'}
      </p>
      {subjects.length > 0 && (
        <Choice
          label="Text"
          value={studyMode}
          options={Object.entries(MODE_NAMES)}
          onChange={setStudyMode}
        />
      )}
      {notes.length > 0 && (
        <label className="mt-3 flex min-h-11 cursor-pointer items-center gap-2.5 text-ui text-text-body md:min-h-9">
          <input
            type="checkbox"
            checked={withNotes}
            className="size-4 accent-accent"
            onChange={(event) => change({ withNotes: event.target.checked })}
          />
          With my notes ({notes.length})
        </label>
      )}
      <button
        type="button"
        className={`${textButton} mt-3`}
        disabled={!ready || saving}
        onClick={openSheet}
      >
        <IconPrinter size={18} stroke={1.5} aria-hidden="true" />
        Print or save as PDF
      </button>
    </section>
  )
}

export default function DiagramSide() {
  // The form stands twice in the page, for wide and for narrow windows.
  const formId = useId()
  const diagram = useDiagram()
  const viewer = useViewer()
  const { seen, mode, most, first, title, paper, saving, change, save } = diagram
  const { index } = viewer
  const items = useMemo(
    () =>
      seen && index ? contentOf({ seen, mode, most, first, title }, useViewer.getState()) : {},
    [seen, mode, most, first, title, index],
  ).items

  return (
    <SideFrame label="Diagram" title="Your picture of this view">
      <label
        htmlFor={`${formId}-title`}
        className="mb-1.5 block text-section text-text-muted uppercase"
      >
        Title
      </label>
      <input
        id={`${formId}-title`}
        value={title ?? ''}
        maxLength={80}
        autoComplete="off"
        placeholder={index ? titleOf(viewer) : ''}
        className={field}
        onChange={(event) => change({ title: event.target.value })}
      />
      <Choice
        label="Labels"
        value={mode}
        options={[
          ['names', 'Names'],
          ['numbers', 'Numbers'],
          ['none', 'None'],
        ]}
        onChange={(id) => change({ mode: id })}
      />
      <div className={mode === 'none' ? 'hidden' : 'mt-5'}>
        <label
          htmlFor={`${formId}-most`}
          className="mb-1.5 flex justify-between text-section text-text-muted uppercase"
        >
          How many
          <span className="text-text-body">{most}</span>
        </label>
        <input
          id={`${formId}-most`}
          type="range"
          min={LEAST_LABELS}
          max={MOST_LABELS}
          value={most}
          className="h-6 w-full accent-accent"
          onChange={(event) => change({ most: Number(event.target.value) })}
        />
      </div>
      <Choice
        label="Paper"
        value={paper}
        options={[
          ['light', 'Light'],
          ['dark', 'Dark'],
          ['clear', 'Clear'],
        ]}
        onChange={(id) => change({ paper: id })}
      />
      <p className="mt-5 mb-1.5 text-section text-text-muted uppercase">Save</p>
      <div className="flex flex-wrap gap-2">
        {[1, 2, 4].map((scale) => (
          <button
            key={scale}
            type="button"
            className={textButton}
            disabled={!seen || saving}
            title={`${1200 * scale} × ${1500 * scale} pixels`}
            onClick={() => save('png', scale)}
          >
            PNG {scale}×
          </button>
        ))}
        <button
          type="button"
          className={textButton}
          disabled={!seen || saving}
          onClick={() => save('pdf')}
        >
          PDF, A4
        </button>
      </div>
      <p className="mt-3 text-small text-text-muted">
        To change the view, close the diagram, turn the body and press D again. Sources are printed
        at the foot of what you save.
      </p>
      <SheetOptions items={items ?? []} />
      {items?.length > 0 && (
        <>
          <h3 className="mt-6 text-section text-text-muted uppercase">
            {mode === 'numbers' ? 'Key' : 'Parts'}
          </h3>
          <Key key={mode} items={items} mode={mode} />
        </>
      )}
    </SideFrame>
  )
}
