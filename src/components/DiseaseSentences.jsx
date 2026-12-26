// The sentences of one step, word for word from the article. Body parts they name are links to
// the part in the 3D view.
import { piecesOf } from '../viewer/diseaseStory.js'
import { useViewer } from '../viewer/store.js'

const link = 'text-accent underline-offset-2 hover:underline'

export function DiseaseSentences({ told, className = '' }) {
  const index = useViewer((state) => state.index)
  const selectNamed = useViewer((state) => state.selectNamed)
  if (!told) return null
  return (
    <div className={`space-y-2 ${className}`}>
      {told.sentences.map((sentence) => (
        <p key={sentence.text}>
          {piecesOf(sentence).map(({ text, ids }, i) =>
            // A part that only the other body has stays plain text.
            ids?.some((id) => index?.partsUnder(id).length) ? (
              <button
                key={i}
                type="button"
                title="Show in 3D"
                className="inline rounded-badge text-left font-medium text-accent underline decoration-dotted underline-offset-4 hover:decoration-solid"
                onClick={() => selectNamed(ids)}
              >
                {text}
              </button>
            ) : (
              text
            ),
          )}
        </p>
      ))}
    </div>
  )
}

export function DiseaseSource({ source }) {
  if (!source) return null
  return (
    <p className="text-micro text-text-muted">
      Source: {source.name}, “
      <a className={link} href={source.url} target="_blank" rel="noreferrer">
        {source.title}
      </a>
      ”
      {source.authors && (
        <>
          {' '}
          (
          <a className={link} href={source.authors} target="_blank" rel="noreferrer">
            authors
          </a>
          )
        </>
      )}
      ,{' '}
      <a className={link} href={source.licenceUrl} target="_blank" rel="noreferrer">
        {source.licence}
      </a>
    </p>
  )
}
