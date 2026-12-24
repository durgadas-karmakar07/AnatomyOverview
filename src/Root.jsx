import { Suspense, lazy } from 'react'

// Each page is its own chunk, so Home does not download the atlas interface and the other
// way round.
const Explore = lazy(() => import('./App.jsx'))
const Home = lazy(() => import('./pages/Home.jsx'))
const NotFound = lazy(() => import('./pages/NotFound.jsx'))

const PAGES = { home: Home, explore: Explore, notFound: NotFound }

/** `page` is "home", "explore" or "notFound" (see lib/pages.js). */
export default function Root({ page }) {
  const Page = PAGES[page] ?? Home
  return (
    <Suspense fallback={null}>
      <Page />
    </Suspense>
  )
}
