import { IconFocusCentered, IconX } from '@tabler/icons-react'
import { useViewer } from '../viewer/store.js'
import { SIDE_LABELS, layerDot, layerLabel } from './labels.js'
import { textButton } from './ui.js'

export default function SelectionDetails() {
  const selectedId = useViewer((state) => state.selectedId)
  const part = useViewer((state) => (selectedId ? state.index?.byId.get(selectedId) : null))
  const layer = useViewer((state) => (part ? state.index?.layers.get(part.id) : null))
  const others = useViewer((state) => state.selectedIds.length - 1)
  const select = useViewer((state) => state.select)
  const flyTo = useViewer((state) => state.flyTo)

  return (
    <>
      <h2 className="text-section text-text-muted uppercase">Details</h2>
      {part ? (
        <div className="mt-4">
          <p className="inline-flex items-center gap-1.5 rounded-full bg-panel-2 px-2.5 py-1 text-micro text-text-body">
            <span aria-hidden="true" className={`size-2 rounded-full ${layerDot(layer)}`} />
            {layerLabel(layer)}
          </p>
          <h3 className="mt-3 font-serif text-title font-medium text-balance text-text">
            {part.name}
          </h3>
          {part.latin && (
            <p className="mt-1 font-serif text-latin text-text-body italic">{part.latin}</p>
          )}
          {SIDE_LABELS[part.side] && (
            <p className="mt-1 text-ui text-text-muted">{SIDE_LABELS[part.side]}</p>
          )}
          {others > 0 && (
            <p className="mt-1 text-small text-text-muted">
              and {others} more selected (see the tray below the 3D view)
            </p>
          )}
          <div className="mt-5 flex flex-wrap gap-2">
            <button type="button" className={textButton} onClick={() => flyTo()}>
              <IconFocusCentered size={18} stroke={1.5} aria-hidden="true" />
              Fly to
              <kbd className="rounded-badge border border-line-2 px-1.5 text-micro text-text-dim">
                F
              </kbd>
            </button>
            <button type="button" className={textButton} onClick={() => select(null)}>
              <IconX size={18} stroke={1.5} aria-hidden="true" />
              Clear
              <kbd className="rounded-badge border border-line-2 px-1.5 text-micro text-text-dim">
                Esc
              </kbd>
            </button>
          </div>
        </div>
      ) : (
        <p className="mt-3 text-small text-text-muted">Select a part to see its details.</p>
      )}
    </>
  )
}
