// The Diseases tab: infections, cancers, other diseases and microbes. Choosing one turns the
// body to glass, marks the body parts its sources name, and opens its page.
import { useState } from 'react'
import { IconPlayerPlay } from '@tabler/icons-react'
import { useDataFile } from '../viewer/content.js'
import { useViewer } from '../viewer/store.js'
import { StandingBadge } from './DiseaseFacts.jsx'

export default function DiseasesList({ onChosen }) {
  const file = useDataFile('diseases/index.json')
  const [query, setQuery] = useState('')
  const disease = useViewer((state) => state.disease)
  const openDisease = useViewer((state) => state.openDisease)

  if (file.status === 'loading') {
    return <p className="mt-3 text-small text-text-muted">Loading the list…</p>
  }
  if (file.status === 'error') {
    return (
      <p className="mt-3 text-small text-text-muted">
        Couldn&apos;t load the list of diseases. Check your connection and{' '}
        <button type="button" className="text-accent underline" onClick={file.retry}>
          try again
        </button>
        .
      </p>
    )
  }

  const wanted = query.trim().toLowerCase()
  const pages = file.data.pages.filter((page) => page.name.toLowerCase().includes(wanted))

  return (
    <>
      <input
        type="search"
        value={query}
        aria-label="Filter diseases"
        placeholder="Filter diseases"
        className="mt-2 h-11 w-full rounded-control border border-line-2 bg-panel-2 px-3 text-ui text-text placeholder:text-text-muted md:h-9"
        onChange={(event) => setQuery(event.target.value)}
      />
      <div className="relative mt-2 -mr-2 min-h-0 flex-1 overflow-y-auto pr-2 pb-2">
        {!pages.length && (
          <p className="mt-2 text-small text-text-muted">No match. Try a shorter word.</p>
        )}
        {file.data.groups.map((group) => {
          const own = pages.filter((page) => page.group === group.id)
          if (!own.length) return null
          return (
            <section key={group.id} className="mt-3 first:mt-1">
              <h3 className="text-micro font-medium text-text-muted uppercase">{group.label}</h3>
              <ul className="mt-1">
                {own.map((page) => (
                  <li key={page.id}>
                    <button
                      type="button"
                      aria-pressed={disease?.id === page.id}
                      className="flex min-h-11 w-full items-center rounded-control px-2 text-left text-ui text-text-body hover:bg-panel-2 hover:text-text aria-pressed:bg-accent-soft aria-pressed:text-accent md:min-h-8"
                      onClick={() => {
                        openDisease(page)
                        onChosen?.()
                      }}
                    >
                      <span className="min-w-0 flex-1 py-1">
                        {page.name}
                        {page.standing && (
                          <span className="mt-0.5 flex flex-wrap gap-x-2.5">
                            {page.standing.map((key) => (
                              <StandingBadge key={key} standing={key} small />
                            ))}
                          </span>
                        )}
                      </span>
                      {page.steps && (
                        <>
                          <IconPlayerPlay
                            size={14}
                            stroke={1.5}
                            aria-hidden="true"
                            className="ml-2 shrink-0 text-text-dim"
                          />
                          <span className="sr-only">, with a moving picture</span>
                        </>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )
        })}
      </div>
    </>
  )
}
