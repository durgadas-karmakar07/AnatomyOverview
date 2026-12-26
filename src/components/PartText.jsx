// The sourced text of a part, or of what it is or belongs to, which is then named first.
import { textOwner, useDataFile } from '../viewer/content.js'
import { useViewer } from '../viewer/store.js'
import SourcedText from './SourcedText.jsx'

const Name = ({ children }) => <strong className="font-medium text-text">{children}</strong>

/** `brief` shows only the first section, with a button for the rest. */
export default function PartText({ part, brief = false }) {
  const index = useViewer((state) => state.index)
  const owner = textOwner(index, part.id)
  const file = useDataFile(owner ? `content/${owner.about ?? owner.wikidata}.json` : null)
  if (!owner) {
    return <p className="mt-5 text-small text-text-muted">No sourced text for this part yet.</p>
  }
  const ownName = owner.about ? file.data?.name : owner.id !== part.id && owner.name
  return (
    <div className="mt-5">
      {ownName && (
        <p className="text-small text-text-muted">
          No text of its own yet. This is about <Name>{ownName}</Name>
          {owner.about ? '.' : ', which it belongs to.'}
        </p>
      )}
      <SourcedText file={file} brief={brief} />
    </div>
  )
}
