import { Suspense, lazy } from 'react'

// Each page is its own chunk, so Home does not download the atlas interface and the other
// way round.
const Explore = lazy(() => import('./App.jsx'))
const Home = lazy(() => import('./pages/Home.jsx'))

/** `page` is "home" or "explore" (see lib/pages.js). */
export default function Root({ page }) {
  const Page = page === 'explore' ? Explore : Home
  return (
    <Suspense fallback={null}>
      <Page />
    </Suspense>
  )
}
