import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import '@fontsource-variable/newsreader'
import './index.css'
import { startAccount } from './account/store.js'
import { pageFor, titleFor } from './lib/pages.js'
import { startOffline } from './lib/offline.js'
import { startSettings } from './lib/settings.js'
import Root from './Root.jsx'

// An old view link on "/" moves to /explore without a reload.
const { page, redirect } = pageFor(window.location)
if (redirect) window.history.replaceState(null, '', redirect)
document.title = titleFor(page)
startSettings()
startOffline()
startAccount()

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
