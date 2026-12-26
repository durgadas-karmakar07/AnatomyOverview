import { useEffect } from 'react'
import { primaryButton, textButton } from '../components/ui.js'
import { EXPLORE_PATH, STUDY_PATH } from '../lib/pages.js'

export default function NotFound() {
  useEffect(() => {
    document.title = 'Page not found · AnatomyOverview'
  }, [])

  return (
    <main className="stage grid min-h-dvh place-items-center px-6 text-center">
      <div>
        <h1 className="font-serif text-page font-medium text-text">This page doesn&apos;t exist</h1>
        <p className="mt-3 text-ui text-text-body">
          Check the address, or open the atlas and search for a body part.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <a href={EXPLORE_PATH} className={primaryButton}>
            Open the atlas
          </a>
          <a href={STUDY_PATH} className={textButton}>
            Study
          </a>
          <a href="/" className={textButton}>
            Go to Home
          </a>
        </div>
      </div>
    </main>
  )
}
