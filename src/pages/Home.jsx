import { Suspense, lazy, useEffect, useState } from 'react'
import {
  IconActivityHeartbeat,
  IconArrowRight,
  IconCards,
  IconDeviceMobile,
  IconGhost2,
  IconGitCompare,
  IconLink,
  IconListTree,
  IconNote,
  IconPhotoDown,
  IconSearch,
  IconStack2,
  IconVirus,
} from '@tabler/icons-react'
import { HAS_ACCOUNTS } from '../account/config.js'
import { SiteFooter, SiteHeader } from '../components/SiteFrame.jsx'
import { primaryButton, textButton } from '../components/ui.js'
import { EXPLORE_PATH, STUDY_PATH } from '../lib/pages.js'
import { lessonFor } from '../study/lessons.js'
import { PlateCard } from '../study/PlateCard.jsx'
import { LAYERS } from '../viewer/layers.js'

const HeroBody = lazy(() => import('./HeroBody.jsx'))

// The organ layers on their own, framed on the trunk: a view link like any other.
const ORGANS_VIEW = `${EXPLORE_PATH}#v=1&on=brain,sense,respiratory,heart,digestive,urinary,reproductive,endocrine&cam=0,1.2,0.02,0,1.571,1.7`

const LESSONS = ['blood', 'food', 'skull-bones', 'brain-parts', 'down-the-spine', 'sight']

const FEATURES = [
  {
    icon: IconStack2,
    title: `${LAYERS.length} layers to peel`,
    text: 'Show skin, muscles, bones, vessels, nerves and organs one by one, peel them away, or cut the body in half.',
  },
  {
    icon: IconGitCompare,
    title: 'A man and a woman',
    text: 'Two whole bodies with the same layers. Change from one to the other and keep the part you study.',
  },
  {
    icon: IconGhost2,
    title: 'Isolate and ghost',
    text: 'Keep the parts you are studying solid and turn everything around them into glass, or hide the rest.',
  },
  {
    icon: IconSearch,
    title: 'Search in English or Latin',
    text: 'Find any of about 4,000 parts by its name or its Terminologia Anatomica term, even with a typo.',
  },
  {
    icon: IconVirus,
    title: 'Diseases on the body',
    text: 'See step by step where a disease begins, how it moves through the body and what treatment does.',
  },
  {
    icon: IconActivityHeartbeat,
    title: 'Watch it move',
    text: 'The heartbeat, breathing, the blood flow and muscles at work, as fast or as slow as you like.',
  },
  {
    icon: IconCards,
    title: 'Test yourself',
    text: 'Quizzes on the 3D body, and flashcards that come back when it is time to see them again.',
  },
  {
    icon: IconNote,
    title: 'Notes and study sets',
    text: `Save parts and views, write notes and collect sets for an exam. ${
      HAS_ACCOUNTS ? 'Sign in if you want them on all your devices.' : 'They stay in your browser.'
    }`,
  },
  {
    icon: IconPhotoDown,
    title: 'Diagrams and study sheets',
    text: 'Turn any view into a labelled picture, or print it with its texts and your own notes.',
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
    text: 'Light models on phones, detailed ones on desktops. No account needed, and it also works offline.',
  },
]

const externalLink = 'rounded-badge underline decoration-line-2 underline-offset-4 hover:text-text'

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
      <SiteHeader page="home">
        <a href={EXPLORE_PATH} className={`${primaryButton} max-sm:hidden`}>
          Open the atlas
        </a>
      </SiteHeader>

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
              <div className="mt-8 flex flex-wrap items-center gap-3">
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

        <section aria-labelledby="home-study" className="border-b border-line bg-panel">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
            <h2 id="home-study" className="font-serif text-page font-medium text-text">
              Learn step by step
            </h2>
            <p className="mt-2 max-w-[60ch] text-body text-text-body">
              Guided journeys through the body, a card for every organ, bone and muscle, and quizzes
              to test what you know.
            </p>
            <ul className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6 lg:gap-4">
              {LESSONS.map((id) => (
                <li key={id}>
                  <PlateCard id={id} title={lessonFor(id).title} body="man" />
                </li>
              ))}
            </ul>
            <a href={STUDY_PATH} className={`${textButton} mt-8`}>
              All lessons and quizzes
              <IconArrowRight size={18} stroke={1.5} aria-hidden="true" />
            </a>
          </div>
        </section>

        <section aria-labelledby="home-features" className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <h2 id="home-features" className="font-serif text-page font-medium text-text">
            What you can do
          </h2>
          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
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
                , based on BodyParts3D by the Database Center for Life Science, Japan, and from the
                Human Reference Atlas of the HuBMAP Consortium. Shared under CC BY-SA.
              </li>
              <li>Latin names from Terminologia Anatomica (TA2), as compiled by Z-Anatomy.</li>
              <li>
                Texts from Wikipedia and Simple English Wikipedia, word for word, each with its
                source, licence and date.
              </li>
              <li>
                Every source, library and font is listed with its licence in the{' '}
                <a href="/credits" className={externalLink}>
                  credits
                </a>
                .
              </li>
            </ul>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  )
}
