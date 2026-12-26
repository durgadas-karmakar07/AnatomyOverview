// The two CREDITS.md files, so that this page always says the same as the repositories.
import { useEffect, useState } from 'react'
import appCredits from '../../CREDITS.md?raw'
import Markdown from '../components/Markdown.jsx'
import TextPage, { pageLink } from '../components/TextPage.jsx'
import { DATA_URL } from '../viewer/data.js'

const ONLINE = 'https://github.com/durgadas-karmakar07/AnatomyOverview-data/blob/main/CREDITS.md'

/** The files start with a "Credits" heading of their own; the page has it already. */
const withoutTitle = (text) => text.replace(/^#\s.*\r?\n/, '')

function DataCredits() {
  const [text, setText] = useState(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    fetch(new URL('CREDITS.md', DATA_URL), { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        return response.text()
      })
      .then(setText)
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true)
      })
    return () => controller.abort()
  }, [])
  if (text) return <Markdown text={withoutTitle(text)} topLevel={2} />
  return (
    <p className="text-body text-text-body">
      {failed ? "The list couldn't be loaded. " : 'Loading the list… '}
      <a className={pageLink} href={ONLINE}>
        Read it on GitHub
      </a>
      .
    </p>
  )
}

export default function Credits() {
  return (
    <TextPage
      wide
      title="Credits and licences"
      lead="AnatomyOverview is built on the work of many people. Thank you to all of them."
    >
      <section aria-labelledby="credits-data">
        <h2 id="credits-data" className="mb-4 font-serif text-page font-medium text-text">
          Body and texts
        </h2>
        <DataCredits />
      </section>
      <section aria-labelledby="credits-app" className="mt-14 border-t border-line pt-10">
        <h2 id="credits-app" className="mb-4 font-serif text-page font-medium text-text">
          App
        </h2>
        <Markdown text={withoutTitle(appCredits)} topLevel={2} />
      </section>
    </TextPage>
  )
}
