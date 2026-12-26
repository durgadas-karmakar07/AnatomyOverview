// The page of a disease, a cancer topic or a microbe, next to the marked body: its story as a
// moving picture, the germs and facts behind it, and the full text.
import { IconX } from '@tabler/icons-react'
import { useDataFile } from '../viewer/content.js'
import { useViewer } from '../viewer/store.js'
import { DiseaseFacts, DiseaseGerms, DiseaseStanding } from './DiseaseFacts.jsx'
import DiseasePlayer from './DiseasePlayer.jsx'
import { SIDE_LABELS } from './labels.js'
import SourcedText from './SourcedText.jsx'
import { iconButton } from './ui.js'

// The top group of the skin layer is called "Regions of human body" in the data.
const SKIN_GROUP = 'regions-of-human-body'

const BASIS = {
  wikidata: 'Marked in 3D (location from Wikidata)',
  story: 'Marked in 3D (named in the article)',
  introduction: 'Marked in 3D (named in the article’s introduction)',
}

export default function DiseaseDetails() {
  const disease = useViewer((state) => state.disease)
  const index = useViewer((state) => state.index)
  const showStructure = useViewer((state) => state.showStructure)
  const closeDisease = useViewer((state) => state.closeDisease)
  const file = useDataFile(disease ? `diseases/${disease.id}.json` : null)
  if (!disease) return null
  const places = disease.structures.map((id) => index?.byId.get(id)).filter(Boolean)

  return (
    <div className="mt-4">
      <div className="flex items-start justify-between gap-2">
        <h3 className="font-serif text-page font-medium text-balance text-text">{disease.name}</h3>
        <button
          type="button"
          aria-label={`Close ${disease.name}`}
          title="Close"
          className={`${iconButton} max-md:hidden`}
          onClick={closeDisease}
        >
          <IconX size={18} stroke={1.5} aria-hidden="true" />
        </button>
      </div>
      <p className="mt-1 text-small text-text-muted">
        For learning only, not medical advice. If you feel unwell, see a doctor.
      </p>
      {file.data && (
        <DiseaseStanding standing={file.data.standing} source={file.data.sources.enwiki} />
      )}
      <DiseasePlayer />
      {places.length > 0 && file.data && !file.data.story && (
        <div className="mt-3">
          <p className="text-micro text-text-muted">{BASIS[file.data.basis]}</p>
          <ul className="mt-1.5 flex flex-wrap gap-1.5">
            {places.map((place) => (
              <li key={place.id}>
                <button
                  type="button"
                  className="h-11 rounded-full border border-line-2 px-3 text-small text-text-body hover:border-text-dim hover:text-text md:h-7"
                  onClick={() => showStructure(place.id)}
                >
                  {place.id === SKIN_GROUP ? 'Skin' : place.name}
                  {place.side && SIDE_LABELS[place.side] && ` (${place.side})`}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {file.data && <DiseaseGerms germs={file.data.germs} />}
      {file.data && <DiseaseFacts facts={file.data.facts} source={file.data.sources.wikidata} />}
      <SourcedText file={file} />
    </div>
  )
}
