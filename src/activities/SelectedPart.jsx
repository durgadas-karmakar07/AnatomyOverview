// The details of a part that was chosen during an activity, with the way back to it.
import { IconArrowLeft } from '@tabler/icons-react'
import SelectionDetails from '../components/SelectionDetails.jsx'
import { useViewer } from '../viewer/store.js'

export default function SelectedPart({ title }) {
  return (
    <>
      <button
        type="button"
        className="mb-4 inline-flex min-h-11 items-center gap-1.5 text-small text-accent hover:underline md:min-h-7"
        onClick={() => useViewer.getState().select(null)}
      >
        <IconArrowLeft size={16} stroke={1.5} aria-hidden="true" />
        Back to {title}
      </button>
      <SelectionDetails />
    </>
  )
}
