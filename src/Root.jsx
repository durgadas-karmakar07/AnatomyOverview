import { Suspense, lazy } from 'react'
import ErrorBoundary from './components/ErrorBoundary.jsx'
import { primaryButton } from './components/ui.js'

// Each page is its own chunk, so Home does not download the atlas interface and the other
// way round.
const PAGES = {
  home: lazy(() => import('./pages/Home.jsx')),
  explore: lazy(() => import('./App.jsx')),
  study: lazy(() => import('./pages/Study.jsx')),
  library: lazy(() => import('./pages/Library.jsx')),
  about: lazy(() => import('./pages/About.jsx')),
  credits: lazy(() => import('./pages/Credits.jsx')),
  privacy: lazy(() => import('./pages/Privacy.jsx')),
  terms: lazy(() => import('./pages/Terms.jsx')),
  notFound: lazy(() => import('./pages/NotFound.jsx')),
}

/** Shown when the files of a page can't be loaded, for example without a connection. */
const FAILED = (
  <main className="stage grid min-h-dvh place-items-center px-6 text-center">
    <div role="alert">
      <h1 className="font-serif text-page font-medium text-text">This page couldn&apos;t load</h1>
      <p className="mt-3 text-ui text-text-body">Check your connection, then try again.</p>
      <button
        type="button"
        className={`${primaryButton} mt-8`}
        onClick={() => window.location.reload()}
      >
        Try again
      </button>
    </div>
  </main>
)

/** `page` is the name of a page from lib/pages.js. */
export default function Root({ page }) {
  const Page = PAGES[page] ?? PAGES.notFound
  return (
    <ErrorBoundary fallback={FAILED}>
      <Suspense fallback={null}>
        <Page />
      </Suspense>
    </ErrorBoundary>
  )
}
