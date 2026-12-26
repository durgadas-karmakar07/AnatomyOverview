// What every page shares: the name of the site, the links between its pages, the account, and
// the footer.
import { Suspense, lazy, useEffect, useState } from 'react'
import {
  IconBooks,
  IconBrandGithub,
  IconHelp,
  IconInfoCircle,
  IconMenu2,
  IconSchool,
  IconSettings,
  IconStack2,
  IconUserCircle,
} from '@tabler/icons-react'
import { HAS_ACCOUNTS } from '../account/config.js'
import { openAccount, useAccount } from '../account/store.js'
import { EXPLORE_PATH, LIBRARY_PATH, STUDY_PATH } from '../lib/pages.js'
import Avatar from './Avatar.jsx'
import Menu from './Menu.jsx'
import { iconButton, textButton } from './ui.js'

const AccountDialog = lazy(() => import('./AccountDialog.jsx'))
const SettingsDialog = lazy(() => import('./SettingsDialog.jsx'))
const HelpDialog = lazy(() => import('./HelpDialog.jsx'))

export const REPOSITORY = 'https://github.com/durgadas-karmakar07/AnatomyOverview'

const LINKS = [
  { id: 'explore', label: 'Atlas', href: EXPLORE_PATH, icon: IconStack2 },
  { id: 'study', label: 'Study', href: STUDY_PATH, icon: IconSchool },
  { id: 'library', label: 'Library', href: LIBRARY_PATH, icon: IconBooks },
]

export function Brand({ tagline }) {
  return (
    <a href="/" className="flex min-h-11 min-w-0 items-center gap-3 rounded-control">
      <img src="/favicon.svg" alt="" width="34" height="34" className="shrink-0" />
      <span className="min-w-0">
        <span className="block truncate font-serif text-brand font-medium text-text">
          AnatomyOverview
        </span>
        {tagline && <span className="hidden text-small text-text-muted sm:block">{tagline}</span>}
      </span>
    </a>
  )
}

/** The links between the pages, in the bar at the top of wide screens. */
export function SiteLinks({ page, className = 'hidden lg:flex' }) {
  return (
    <nav aria-label="Pages" className={`${className} shrink-0 items-center gap-1`}>
      {LINKS.map(({ id, label, href }) => (
        <a
          key={id}
          href={href}
          aria-current={page === id ? 'page' : undefined}
          className="flex h-9 items-center rounded-control px-3 text-ui text-text-muted transition-colors duration-(--duration-fast) hover:bg-panel-2 hover:text-text aria-[current=page]:bg-accent-soft aria-[current=page]:text-accent"
        >
          {label}
        </a>
      ))}
    </nav>
  )
}

/** Opens the account: the photo of whoever is signed in, or the words "Sign in". */
function AccountButton() {
  const account = useAccount((state) => state.account)
  const ended = useAccount((state) => state.state === 'ended')
  if (!account) {
    return (
      <button type="button" className={`ml-1 ${textButton}`} onClick={openAccount}>
        Sign in
      </button>
    )
  }
  const label = ended ? 'Your account: sign in again' : 'Your account'
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`relative ${iconButton}`}
      onClick={openAccount}
    >
      <Avatar key={account.photo} account={account} />
      {ended && (
        <span className="absolute top-0.5 right-0.5 size-2.5 rounded-full border-2 border-panel bg-warning" />
      )}
    </button>
  )
}

/**
 * Settings, help and the account, as buttons on wide screens and inside the menu on others.
 * `actions` are more items for the top of the menu (see Menu.jsx), and `wideFrom` names the
 * width from which the links stand in the bar.
 */
export function SiteMenu({ page, actions = [], wideFrom = 'lg' }) {
  const [dialog, setDialog] = useState(null)
  const account = useAccount((state) => state.account)
  const accountOpen = useAccount((state) => state.open)
  const wide = wideFrom === 'xl' ? 'hidden xl:flex' : 'hidden lg:flex'
  const narrow = wideFrom === 'xl' ? 'xl:hidden' : 'lg:hidden'
  const close = () => setDialog(null)
  useEffect(() => {
    const onKey = (event) => {
      if (event.key !== '?' || event.defaultPrevented) return
      if (event.target.closest?.('input, textarea, select, dialog')) return
      setDialog('help')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  return (
    <>
      <div className={`${wide} shrink-0 items-center gap-1`}>
        <button
          type="button"
          aria-label="Settings"
          title="Settings"
          className={iconButton}
          onClick={() => setDialog('settings')}
        >
          <IconSettings size={18} stroke={1.5} aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label="Help and shortcuts"
          title="Help and shortcuts (?)"
          className={iconButton}
          onClick={() => setDialog('help')}
        >
          <IconHelp size={18} stroke={1.5} aria-hidden="true" />
        </button>
        {HAS_ACCOUNTS && <AccountButton />}
      </div>
      <Menu
        label="Menu"
        icon={IconMenu2}
        className={narrow}
        items={[
          ...(actions.length ? [...actions, null] : []),
          ...LINKS.map((link) => ({ ...link, current: link.id === page })),
          null,
          ...(HAS_ACCOUNTS
            ? [
                {
                  label: account ? 'Your account' : 'Sign in',
                  icon: IconUserCircle,
                  onSelect: openAccount,
                },
              ]
            : []),
          { label: 'Settings', icon: IconSettings, onSelect: () => setDialog('settings') },
          { label: 'Help and shortcuts', icon: IconHelp, onSelect: () => setDialog('help') },
          { label: 'About', icon: IconInfoCircle, href: '/about' },
        ]}
      />
      <Suspense fallback={null}>
        {dialog === 'settings' && <SettingsDialog onClose={close} />}
        {dialog === 'help' && <HelpDialog onClose={close} />}
        {accountOpen && <AccountDialog />}
      </Suspense>
    </>
  )
}

/** The bar at the top of every page but the atlas, which has the search in its bar. */
export function SiteHeader({ page, children }) {
  return (
    <header className="sticky top-0 z-30 flex h-[62px] shrink-0 items-center gap-3 border-b border-line bg-panel px-3 sm:px-5">
      <Brand />
      <SiteLinks page={page} className="ml-4 hidden md:flex" />
      <div className="ml-auto flex shrink-0 items-center gap-2">
        {children}
        <SiteMenu page={page} />
      </div>
    </header>
  )
}

const footerLink =
  'inline-flex min-h-11 min-w-11 items-center gap-1 rounded-badge underline-offset-4 hover:text-text hover:underline md:min-h-0 md:min-w-0'

export function SiteFooter() {
  return (
    <footer className="border-t border-line">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-6 text-small text-text-muted sm:px-6">
        <nav aria-label="About this site" className="flex flex-wrap gap-x-5 md:gap-y-2">
          <a href="/about" className={footerLink}>
            About
          </a>
          <a href="/credits" className={footerLink}>
            Credits and licences
          </a>
          <a href="/privacy" className={footerLink}>
            Privacy
          </a>
          <a href="/terms" className={footerLink}>
            Terms and medical disclaimer
          </a>
          <a href={REPOSITORY} className={footerLink}>
            <IconBrandGithub size={14} stroke={1.5} aria-hidden="true" />
            Source code
          </a>
        </nav>
        <p>
          For education only. Not medical advice, and no substitute for a qualified health
          professional. Code MIT · Models and data CC BY-SA 4.0
        </p>
      </div>
    </footer>
  )
}
