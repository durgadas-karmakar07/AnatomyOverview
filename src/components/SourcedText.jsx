// Sourced text in sections, in Basic or MBBS depth. Every section ends with its source: the
// article, the exact revision, its authors and its licence. Nothing is shown without one.
import { useViewer } from '../viewer/store.js'
import { segment } from './ui.js'

const SECTION_LABELS = {
  overview: 'Overview',
  structure: 'Structure and location',
  bloodSupply: 'Blood supply',
  nerveSupply: 'Nerve supply',
  lymphaticDrainage: 'Lymphatic drainage',
  development: 'Development',
  variation: 'Variation',
  function: 'Function',
  clinical: 'Clinical relevance',
  signs: 'Signs and symptoms',
  cause: 'Causes',
  transmission: 'How it spreads',
  mechanism: 'What happens in the body',
  types: 'Types and stages',
  biology: 'Biology',
  role: 'Role in health and disease',
  diagnosis: 'Diagnosis',
  prevention: 'Prevention',
  treatment: 'Treatment',
  outlook: 'Outlook',
  epidemiology: 'How common it is',
}

const ISSUES = 'https://github.com/durgadas-karmakar07/AnatomyOverview/issues/new'

const MODES = [
  { id: 'basic', label: 'Basic' },
  { id: 'mbbs', label: 'MBBS' },
]

const link = 'text-accent underline-offset-2 hover:underline'

function StudyMode() {
  const mode = useViewer((state) => state.studyMode)
  const setStudyMode = useViewer((state) => state.setStudyMode)
  return (
    <div
      role="group"
      aria-label="Study mode"
      className="flex gap-1 rounded-control border border-line-2 bg-panel-2 p-1"
    >
      {MODES.map(({ id, label }) => (
        <button
          key={id}
          type="button"
          aria-pressed={mode === id}
          className={segment}
          onClick={() => setStudyMode(id)}
        >
          {label}
        </button>
      ))}
    </div>
  )
}

function Block({ block }) {
  if (block.type === 'h')
    return <h5 className="pt-1 text-ui font-medium text-text">{block.text}</h5>
  if (block.type === 'list') {
    return (
      <ul className="list-disc space-y-1 pl-5">
        {block.items.map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ul>
    )
  }
  return <p>{block.text}</p>
}

function SourceLine({ source, page, section }) {
  const report = `${ISSUES}?${new URLSearchParams({
    title: `Text error: ${page}, ${section}`,
    body: `Page: ${page}\nSection: ${section}\nSource: ${source.url}\n\nWhat is wrong, and which source shows it?\n`,
  })}`
  return (
    <p className="mt-2 text-micro text-text-muted">
      Source: {source.name}, “
      <a className={link} href={source.url} target="_blank" rel="noreferrer">
        {source.title}
      </a>
      ” (
      <a className={link} href={source.authors} target="_blank" rel="noreferrer">
        authors
      </a>
      ),{' '}
      <a className={link} href={source.licenceUrl} target="_blank" rel="noreferrer">
        {source.licence}
      </a>
      .{' '}
      <a className={link} href={report} target="_blank" rel="noreferrer">
        Report an error
      </a>
    </p>
  )
}

/** `file` is what useDataFile returns for a content or disease file. */
export default function SourcedText({ file }) {
  const mode = useViewer((state) => state.studyMode)
  if (file.status === 'loading') {
    return <p className="mt-4 text-small text-text-muted">Loading the text…</p>
  }
  if (file.status === 'error') {
    return (
      <p className="mt-4 text-small text-text-muted">
        Couldn&apos;t load the text. Check your connection and{' '}
        <button type="button" className="text-accent underline" onClick={file.retry}>
          try again
        </button>
        .
      </p>
    )
  }

  const { name, sections, sources } = file.data
  const all = Object.entries(sections)
  const chosen = all.filter(([, modes]) => modes[mode])
  // Many topics have no Simple English article: the full text is shown then, and says so.
  const shownMode = chosen.length ? mode : mode === 'basic' ? 'mbbs' : 'basic'
  const shown = chosen.length ? chosen : all.filter(([, modes]) => modes[shownMode])

  return (
    <div className="mt-4">
      <StudyMode />
      {!chosen.length && (
        <p className="mt-3 text-small text-text-muted">
          No {mode === 'basic' ? 'Basic' : 'MBBS'} text yet for this topic. Showing the{' '}
          {shownMode === 'basic' ? 'Basic' : 'MBBS'} text.
        </p>
      )}
      <div className="mt-3 divide-y divide-line">
        {shown.map(([key, modes], i) => {
          const { blocks, source } = modes[shownMode]
          const label = SECTION_LABELS[key] ?? key
          return (
            <details key={`${file.data.id}-${key}`} open={i === 0} className="group py-3">
              <summary className="flex min-h-11 cursor-pointer items-center justify-between rounded-badge text-section text-text uppercase marker:content-none md:min-h-7">
                <h4>{label}</h4>
                <span
                  aria-hidden="true"
                  className="text-ui text-text-muted transition-transform duration-(--duration-fast) group-open:rotate-45"
                >
                  +
                </span>
              </summary>
              <div className="mt-2 max-w-[68ch] space-y-2.5 text-body break-words text-text-body">
                {blocks.map((block, n) => (
                  <Block key={n} block={block} />
                ))}
              </div>
              <SourceLine source={sources[source]} page={name} section={label} />
            </details>
          )
        })}
      </div>
    </div>
  )
}
