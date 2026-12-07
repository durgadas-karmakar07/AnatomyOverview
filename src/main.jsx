import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import '@fontsource-variable/newsreader'
import './index.css'
import { pageFor } from './lib/pages.js'
import Root from './Root.jsx'

// An old view link on "/" moves to /explore without a reload.
const { page, redirect } = pageFor(window.location)
if (redirect) window.history.replaceState(null, '', redirect)
if (page === 'explore') document.title = 'Explore the body · AnatomyOverview'

// A view link pasted into the address bar on Home changes only the hash: open the atlas.
window.addEventListener('hashchange', () => {
  const next = pageFor(window.location)
  if (next.page !== page) window.location.replace(next.redirect ?? window.location.href)
})

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Root page={page} />
  </StrictMode>,
)
