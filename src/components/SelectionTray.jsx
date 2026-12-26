// Chips of the selected parts when more than one is selected, each removable, with
// "Show only these" and "Clear".
import { IconX } from '@tabler/icons-react'
import { useViewer } from '../viewer/store.js'
import { SIDE_LABELS, layerDot } from './labels.js'

export default function SelectionTray() {
  const selectedIds = useViewer((state) => state.selectedIds)
  const index = useViewer((state) => state.index)
  const isolated = useViewer((state) => state.focus?.mode === 'isolate')
  const labelled = useViewer(
    (state) => state.labelsShown && state.selectedIds.every((id) => state.pinned.includes(id)),
  )
  const viewer = useViewer.getState
  if (selectedIds.length < 2 || !index) return null

  return (
    <section
      aria-label="Selected parts"
      className="glass pointer-events-auto absolute inset-x-3 bottom-[136px] rounded-float p-3 md:inset-x-auto md:bottom-[86px] md:left-1/2 md:w-[min(560px,calc(100%-32px))] md:-translate-x-1/2"
    >
      <div className="flex items-center gap-2">
        <p className="flex-1 text-small text-text-muted">{selectedIds.length} parts selected</p>
        <button
          type="button"
          aria-pressed={isolated}
          className="h-11 rounded-full px-3 text-small text-accent hover:bg-accent-soft aria-pressed:bg-accent-soft md:h-8"
          onClick={() => viewer().toggleIsolate()}
        >
          {isolated ? 'Show everything' : 'Show only these'}
        </button>
        <button
          type="button"
          aria-pressed={labelled}
          className="h-11 rounded-full px-3 text-small text-accent hover:bg-accent-soft aria-pressed:bg-accent-soft md:h-8"
          onClick={() => viewer().toggleLabels()}
        >
          Label all
        </button>
        <button
          type="button"
          className="h-11 rounded-full px-3 text-small text-text-muted hover:bg-panel-2 hover:text-text md:h-8"
          onClick={() => viewer().select(null)}
        >
          Clear
        </button>
      </div>
      <ul className="mt-2 flex gap-1.5 overflow-x-auto pb-1 md:max-h-28 md:flex-wrap md:overflow-x-visible md:overflow-y-auto md:pb-0">
        {selectedIds.map((id) => {
          const part = index.byId.get(id)
          const side = SIDE_LABELS[part?.side]
          const name = side ? `${part.name}, ${side.toLowerCase()}` : part?.name
          return (
            <li
              key={id}
              className="flex h-9 shrink-0 animate-[chip-in_var(--duration-base)_var(--ease-standard)] items-center gap-1.5 rounded-full bg-panel-2 pr-1 pl-2.5 text-small text-text-body md:h-8"
            >
              <span
                aria-hidden="true"
                className={`size-2 rounded-full ${layerDot(index.layers.get(id))}`}
              />
              <span className="max-w-48 truncate">{name}</span>
              <button
                type="button"
                aria-label={`Remove ${name} from the selection`}
                className="grid size-7 place-items-center rounded-full text-text-muted hover:bg-line hover:text-text md:size-6"
                onClick={() => viewer().toggleSelected(id)}
              >
                <IconX size={14} stroke={1.5} aria-hidden="true" />
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
