import { IconFocusCentered, IconTag, IconX } from '@tabler/icons-react'
import { useViewer } from '../viewer/store.js'
import DiseaseDetails from './DiseaseDetails.jsx'
import { SIDE_LABELS, layerDot, layerLabel } from './labels.js'
import PartText from './PartText.jsx'
import PartTools from './PartTools.jsx'
import { textButton } from './ui.js'

const link = 'text-accent underline-offset-2 hover:underline'

/**
 * The scan a part of the man was taken from. The name of his source lists them in brackets, the
 * usual one first: "... (Visible Human Male; brain: Allen reference brain; ...)".
 */
function scanOf(source, { name, system }) {
  const [usual, ...others] = /\(([^)]*)\)/.exec(source?.name)?.[1].split('; ') ?? []
  const about = system === 'nervous' ? 'brain' : name.toLowerCase()
  return others.find((each) => each.startsWith(`${about}: `))?.slice(about.length + 2) ?? usual
}

/** Where a part comes from when it is not of the man's own model. */
function OriginLine({ part }) {
  const { origin } = part
  const sources = useViewer((state) => state.index?.sources)
  const body = useViewer((state) => state.body)
  if (origin === 'fitted') {
    return (
      <p className="mt-3 text-micro text-text-muted">
        Fitted from the male model to her body; position and size are approximate
      </p>
    )
  }
  if (origin === 'drawn') {
    return (
      <p className="mt-3 text-micro text-text-muted">
        Drawn for this atlas to show where it lies; not from a scan
      </p>
    )
  }
  if (origin !== 'scan') return null
  const source = Object.values(sources ?? {}).find(({ name }) =>
    name?.includes('Human Reference Atlas'),
  )
  const scan = body === 'man' ? scanOf(source, part) : 'Visible Human Female'
  const atlas = ['Human Reference Atlas', scan].filter(Boolean).join(', ')
  return (
    <p className="mt-3 text-micro text-text-muted">
      From a real body:{' '}
      {source?.url ? (
        <a className={link} href={source.url} target="_blank" rel="noreferrer">
          {atlas}
        </a>
      ) : (
        atlas
      )}
      {source?.licenceUrl && (
        <>
          ,{' '}
          <a className={link} href={source.licenceUrl} target="_blank" rel="noreferrer">
            {source.licence}
          </a>
        </>
      )}
    </p>
  )
}

export default function SelectionDetails() {
  const selectedId = useViewer((state) => state.selectedId)
  const part = useViewer((state) => (selectedId ? state.index?.byId.get(selectedId) : null))
  const layer = useViewer((state) => (part ? state.index?.layers.get(part.id) : null))
  const others = useViewer((state) => state.selectedIds.length - 1)
  const select = useViewer((state) => state.select)
  const flyTo = useViewer((state) => state.flyTo)
  const disease = useViewer((state) => state.disease)
  const toggleLabels = useViewer((state) => state.toggleLabels)
  const labelled = useViewer((state) => state.labelsShown && state.pinned.includes(selectedId))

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
          <OriginLine part={part} />
          {others > 0 && (
            <p className="mt-1 text-small text-text-muted">
              and {others} more selected (see the tray below the 3D view)
            </p>
          )}
          <div className="mt-5 flex flex-wrap gap-2">
            <button type="button" className={textButton} onClick={() => flyTo()}>
              <IconFocusCentered size={18} stroke={1.5} aria-hidden="true" />
              Fly to
              <kbd className="rounded-badge border border-line-2 px-1.5 text-micro text-text-muted">
                F
              </kbd>
            </button>
            <button
              type="button"
              aria-pressed={labelled}
              className={`${textButton} aria-pressed:border-accent aria-pressed:text-accent`}
              onClick={() => toggleLabels([selectedId])}
            >
              <IconTag size={18} stroke={1.5} aria-hidden="true" />
              Label
              <kbd className="rounded-badge border border-line-2 px-1.5 text-micro text-text-muted">
                L
              </kbd>
            </button>
            <button type="button" className={textButton} onClick={() => select(null)}>
              <IconX size={18} stroke={1.5} aria-hidden="true" />
              Clear
              <kbd className="rounded-badge border border-line-2 px-1.5 text-micro text-text-muted">
                Esc
              </kbd>
            </button>
          </div>
          <PartTools key={part.id} part={part} />
          {disease && (
            <button
              type="button"
              className="mt-3 text-small text-accent hover:underline"
              onClick={() => select(null)}
            >
              Back to {disease.name}
            </button>
          )}
          <PartText part={part} />
        </div>
      ) : disease ? (
        <DiseaseDetails />
      ) : (
        <p className="mt-3 text-small text-text-muted">Click any part of the body to study it.</p>
      )}
    </>
  )
}
