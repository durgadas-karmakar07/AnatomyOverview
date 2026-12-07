import { Suspense, lazy, useEffect, useState } from 'react'
import {
  IconArrowRight,
  IconBrandGithub,
  IconDeviceMobile,
  IconGhost2,
  IconLink,
  IconListTree,
  IconSearch,
  IconStack2,
} from '@tabler/icons-react'
import { primaryButton, textButton } from '../components/ui.js'
import { EXPLORE_PATH } from '../lib/pages.js'

const HeroBody = lazy(() => import('./HeroBody.jsx'))

const REPOSITORY = 'https://github.com/durgadas-karmakar07/AnatomyOverview'
const CREDITS = `${REPOSITORY}/blob/main/CREDITS.md`
const DATA_CREDITS =
  'https://github.com/durgadas-karmakar07/AnatomyOverview-data/blob/main/CREDITS.md'

// The organ layers on their own, framed on the trunk: a view link like any other.
const ORGANS_VIEW = `${EXPLORE_PATH}#v=1&on=brain,sense,respiratory,heart,digestive,urinary,reproductive,endocrine&cam=0,1.2,0.02,0,1.571,1.7`

const FEATURES = [
  {
    icon: IconStack2,
    title: '18 layers to peel',
    text: 'Show skin, muscles, bones, vessels, nerves and organs one by one, or peel them away from the outside in.',
  },
  {
    icon: IconGhost2,
    title: 'Isolate and ghost',
    text: 'Keep the parts you are studying solid and turn everything around them into glass, or hide the rest.',
  },
  {
    icon: IconSearch,
    title: 'Search in English or Latin',
    text: 'Find any of more than 3,600 parts by its name or its Terminologia Anatomica term, even with a typo.',
  },
  {
    icon: IconListTree,
    title: 'Browse the parts tree',
    text: 'Open the body system by system, from whole groups down to single parts, by mouse or keyboard.',
  },
  {
    icon: IconLink,
    title: 'Share the exact view',
    text: 'The address always holds the camera, layers and selection. Send it, and others see the same view.',
  },
  {
    icon: IconDeviceMobile,
    title: 'Works on any screen',
    text: 'Light models on phones, detailed ones on desktops. Nothing to install and no account needed.',
  },
]

const externalLink = 'rounded-badge underline decoration-line-2 underline-offset-4 hover:text-text'

function Brand() {
  return (
    <a href="/" className="flex min-w-0 items-center gap-3 rounded-control">
      <img src="/favicon.svg" alt="" width="34" height="34" className="shrink-0" />
      <span className="truncate font-serif text-brand font-medium text-text">AnatomyOverview</span>
    </a>
  )
}

/** The 3D body starts loading once the browser is idle, so the text is drawn first. */
function Hero3D() {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    const whenIdle = window.requestIdleCallback ?? ((callback) => setTimeout(callback, 200))
    const cancel = window.cancelIdleCallback ?? clearTimeout
    const id = whenIdle(() => setReady(true), { timeout: 1500 })
    return () => cancel(id)
  }, [])
  if (!ready) return null
  return (
    <Suspense fallback={null}>
      <HeroBody />
    </Suspense>
  )
}

export default function Home() {
  return (
    <div className="flex min-h-full flex-col">
      <header className="flex h-[62px] shrink-0 items-center gap-3 border-b border-line bg-panel px-3 sm:px-5">
        <Brand />
        <nav aria-label="Main" className="ml-auto flex shrink-0 items-center gap-2">
          <a href={REPOSITORY} className={`${textButton} max-sm:hidden`}>
            <IconBrandGithub size={18} stroke={1.5} aria-hidden="true" />
            Source code
          </a>
          <a href={EXPLORE_PATH} className={textButton}>
            Explore
          </a>
        </nav>
      </header>

      <main className="flex-1">
        <section
          aria-labelledby="home-title"
          className="stage overflow-hidden border-b border-line"
        >
          <div className="mx-auto grid max-w-6xl items-center gap-4 px-4 pt-10 sm:px-6 md:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)] md:py-12 lg:gap-10">
            <div className="max-w-xl">
              <p className="text-section text-accent uppercase">Free 3D anatomy atlas</p>
              <h1
                id="home-title"
                className="mt-4 font-serif text-display-sm font-medium text-balance text-text lg:text-display"
              >
                The human body, layer by layer
              </h1>
              <p className="mt-5 max-w-[52ch] text-lead text-text-body">
                Turn the body around, peel away its layers and find any part by its English or Latin
                name. Free, open source and made for students.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <a href={EXPLORE_PATH} className={primaryButton}>
                  Start exploring
                  <IconArrowRight size={18} stroke={1.5} aria-hidden="true" />
                </a>
                <a href={ORGANS_VIEW} className={textButton}>
                  See the organs
                </a>
              </div>
            </div>
            <div className="relative h-[380px] md:h-[540px]">
              <Hero3D />
            </div>
          </div>
        </section>

        <section aria-labelledby="home-features" className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <h2 id="home-features" className="font-serif text-page font-medium text-text">
            What you can do
          </h2>
          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, text }) => (
              <li key={title} className="rounded-card border border-line bg-panel p-5">
                <span
                  aria-hidden="true"
                  className="grid size-10 place-items-center rounded-control bg-accent-soft text-accent"
                >
                  <Icon size={20} stroke={1.5} />
                </span>
                <h3 className="mt-4 font-serif text-brand font-medium text-text">{title}</h3>
                <p className="mt-2 text-body text-text-body">{text}</p>
              </li>
            ))}
          </ul>
          <a href={EXPLORE_PATH} className={`${primaryButton} mt-10`}>
            Start exploring
            <IconArrowRight size={18} stroke={1.5} aria-hidden="true" />
          </a>
        </section>

        <section aria-labelledby="home-sources" className="border-t border-line bg-panel">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
            <h2 id="home-sources" className="font-serif text-page font-medium text-text">
              Built on open sources
            </h2>
            <ul className="mt-6 grid max-w-3xl gap-3 text-body text-text-body">
              <li>
                3D models adapted from{' '}
                <a
                  href="https://github.com/Z-Anatomy/Models-of-human-anatomy"
                  className={externalLink}
                >
                  Z-Anatomy
                </a>
                , based on BodyParts3D by the Database Center for Life Science, Japan. Shared under
                CC BY-SA.
              </li>
              <li>Latin names from Terminologia Anatomica (TA2), as compiled by Z-Anatomy.</li>
              <li>
                Every source, library and font is listed with its licence in the{' '}
                <a href={CREDITS} className={externalLink}>
                  app credits
                </a>{' '}
                and the{' '}
                <a href={DATA_CREDITS} className={externalLink}>
                  model credits
                </a>
                .
              </li>
            </ul>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-6 text-small text-text-muted sm:px-6 md:flex-row md:items-center md:justify-between">
          <p>
            For education only. Not medical advice, and no substitute for a qualified health
            professional.
          </p>
          <p>
            Code MIT · Models and data CC BY-SA 4.0 ·{' '}
            <a href={REPOSITORY} className={externalLink}>
              GitHub
            </a>
          </p>
        </div>
      </footer>
    </div>
  )
}
