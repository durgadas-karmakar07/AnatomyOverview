// The Study page: guided journeys, a picture card for every system, organ, bone and muscle, the
// quizzes and the pages about diseases. Everything opens in the atlas.
import { useEffect, useState } from 'react'
import {
  IconActivityHeartbeat,
  IconBone,
  IconBrain,
  IconHeart,
  IconHeartbeat,
  IconLink,
  IconMan,
  IconStretching,
  IconWoman,
} from '@tabler/icons-react'
import { SiteFooter, SiteHeader } from '../components/SiteFrame.jsx'
import { segment } from '../components/ui.js'
import { EXPLORE_PATH } from '../lib/pages.js'
import { keepSaved, loadSaved } from '../lib/saved.js'
import { MOTIONS } from '../motion/motions.js'
import { SECTIONS } from '../study/catalogue.js'
import { JOURNEYS } from '../study/journeys.js'
import { lessonFor } from '../study/lessons.js'
import { lessonLink, quizLink } from '../study/links.js'
import { JourneyCard, MotionCard, PlateCard } from '../study/PlateCard.jsx'
import { useProgress } from '../study/progress.js'
import { QUIZZES } from '../study/quizzes.js'
import { useDataFile } from '../viewer/content.js'

const BODY_KEY = 'ao.studyBody'
const BODIES = [
  { id: 'man', label: 'Man', icon: IconMan },
  { id: 'woman', label: 'Woman', icon: IconWoman },
]

const QUIZ_ICONS = {
  bones: IconBone,
  muscles: IconStretching,
  organs: IconHeart,
  brain: IconBrain,
  vessels: IconHeartbeat,
  nerves: IconActivityHeartbeat,
  joints: IconLink,
}

const AREAS = [
  ['journeys', 'Journeys'],
  ['animations', 'Animations'],
  ...SECTIONS.map(({ id, title }) => [id, title]),
  ['quizzes', 'Quizzes'],
  ['diseases', 'Diseases'],
]

const isFor = (body) => (each) => !each.only || each.only === body

function Area({ id, title, text, children }) {
  return (
    <section aria-labelledby={`study-${id}`} id={id} className="scroll-mt-[128px] pt-12">
      <h2 id={`study-${id}`} className="font-serif text-page font-medium text-text">
        {title}
      </h2>
      {text && <p className="mt-1 text-ui text-text-muted">{text}</p>}
      <div className="mt-6">{children}</div>
    </section>
  )
}

/** The last lesson that was left before its end, and how much is seen in all. */
function Progress({ body }) {
  const lessons = useProgress((state) => state.lessons)
  const quizzes = useProgress((state) => state.quizzes)
  const started = Object.keys(lessons).filter((id) => lessonFor(id))
  const played = Object.keys(quizzes)
  if (!started.length && !played.length) return null
  const open = started.filter((id) => lessons[id].length < lessonFor(id).steps.length).at(-1)
  const best = played.length
    ? Math.round(played.reduce((sum, id) => sum + quizzes[id].best, 0) / played.length)
    : null
  const numbers = [
    [started.length, started.length === 1 ? 'lesson opened' : 'lessons opened'],
    [Object.values(lessons).flat().length, 'steps seen'],
    ...(best === null ? [] : [[`${best}%`, 'best quiz results on average']]),
  ]
  return (
    <section
      aria-label="Your progress"
      className="mt-8 flex flex-wrap items-center gap-x-8 gap-y-3 rounded-card border border-line bg-panel px-5 py-4"
    >
      {numbers.map(([number, label]) => (
        <p key={label} className="text-small text-text-muted">
          <span className="mr-1.5 font-serif text-brand font-medium text-text">{number}</span>
          {label}
        </p>
      ))}
      {open && (
        <a
          href={lessonLink(open, body)}
          className="ml-auto text-ui font-medium text-accent underline-offset-4 hover:underline"
        >
          Continue: {lessonFor(open).title}
        </a>
      )}
    </section>
  )
}

function Quizzes({ body }) {
  const quizzes = useProgress((state) => state.quizzes)
  return (
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {QUIZZES.map(({ id, title, text }) => {
        const Icon = QUIZ_ICONS[id]
        return (
          <li key={id}>
            <a
              href={quizLink(id, body)}
              className="flex h-full items-center gap-3 rounded-card border border-line bg-panel p-4 transition-colors duration-(--duration-fast) hover:border-text-dim"
            >
              <span
                aria-hidden="true"
                className="grid size-10 shrink-0 place-items-center rounded-control bg-accent-soft text-accent"
              >
                <Icon size={20} stroke={1.5} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-ui font-medium text-text">{title}</span>
                <span className="block text-small text-text-muted">{text}</span>
              </span>
              {quizzes[id] && (
                <span className="text-small font-medium text-accent">
                  <span className="sr-only">Best result </span>
                  {quizzes[id].best}%
                </span>
              )}
            </a>
          </li>
        )
      })}
    </ul>
  )
}

function Diseases() {
  const list = useDataFile('diseases/index.json')
  if (list.status === 'error') {
    return (
      <p className="text-ui text-text-muted">
        Couldn&apos;t load the list.{' '}
        <button type="button" className="text-accent underline" onClick={list.retry}>
          Try again
        </button>
      </p>
    )
  }
  if (!list.data) return <p className="text-ui text-text-muted">Loading the list…</p>
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {list.data.groups.map((group) => {
        const pages = list.data.pages.filter((page) => page.group === group.id)
        if (!pages.length) return null
        return (
          <div key={group.id} className="rounded-card border border-line bg-panel p-5">
            <h3 className="font-serif text-latin font-medium text-text">{group.label}</h3>
            <ul className="mt-3 flex flex-wrap gap-1.5">
              {pages.map(({ id, name }) => (
                <li key={id}>
                  <a
                    href={`${EXPLORE_PATH}#v=2&dis=${id}`}
                    className="flex min-h-11 items-center rounded-full bg-panel-2 px-3 text-small text-text-body hover:bg-line hover:text-text md:min-h-8"
                  >
                    {name}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )
      })}
    </div>
  )
}

export default function Study() {
  const [body, setBody] = useState(() =>
    loadSaved(BODY_KEY, (saved) => (saved === 'woman' ? 'woman' : 'man')),
  )
  const choose = (id) => {
    setBody(id)
    keepSaved(BODY_KEY, id)
  }
  // The page is loaded after its address was read, so a link to a section scrolls here.
  useEffect(() => {
    document.getElementById(window.location.hash.slice(1))?.scrollIntoView()
  }, [])
  return (
    <div className="flex min-h-full flex-col">
      <SiteHeader page="study" />
      <div className="sticky top-[62px] z-20 border-b border-line bg-panel/95 backdrop-blur">
        <nav
          aria-label="On this page"
          className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-3 py-2 [scrollbar-width:none] sm:px-5"
        >
          {AREAS.map(([id, label]) => (
            <a
              key={id}
              href={`#${id}`}
              className="flex h-11 shrink-0 items-center rounded-full px-3 text-small text-text-muted hover:bg-panel-2 hover:text-text md:h-8"
            >
              {label}
            </a>
          ))}
        </nav>
      </div>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-10 pb-16 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <h1 className="font-serif text-display-sm font-medium text-text">Study</h1>
            <p className="mt-3 max-w-[56ch] text-lead text-text-body">
              Follow a journey through the body, look at one organ, bone or muscle at a time, and
              test what you know. Every lesson opens in 3D.
            </p>
          </div>
          <div
            role="group"
            aria-label="Body in the pictures"
            className="flex gap-1 rounded-control border border-line-2 bg-panel p-1"
          >
            {BODIES.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                aria-pressed={body === id}
                className={`${segment} flex items-center gap-1`}
                onClick={() => choose(id)}
              >
                <Icon size={18} stroke={1.5} aria-hidden="true" />
                {label}
              </button>
            ))}
          </div>
        </div>
        <Progress body={body} />

        <Area
          id="journeys"
          title="Guided journeys"
          text="Step by step, with the text of each stop."
        >
          <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {JOURNEYS.filter(isFor(body)).map(({ id, title }) => (
              <li key={id}>
                <JourneyCard id={id} title={title} body={body} />
              </li>
            ))}
          </ul>
        </Area>
        <Area
          id="animations"
          title="Animations"
          text="See how it moves, as fast or slow as you like."
        >
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:gap-4">
            {MOTIONS.map(({ id, title }) => (
              <li key={id}>
                <MotionCard id={id} title={title} body={body} />
              </li>
            ))}
          </ul>
        </Area>
        {SECTIONS.map(({ id, title, text, cards }) => (
          <Area key={id} id={id} title={title} text={text}>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 lg:gap-4">
              {cards.filter(isFor(body)).map((card) => (
                <li key={card.id}>
                  <PlateCard id={card.id} title={card.title} body={body} />
                </li>
              ))}
            </ul>
          </Area>
        ))}
        <Area id="quizzes" title="Quizzes" text="Ten questions each: find the part, or name it.">
          <Quizzes body={body} />
        </Area>
        <Area
          id="diseases"
          title="Diseases"
          text="What the sources say, step by step on the 3D body."
        >
          <Diseases />
        </Area>
      </main>
      <SiteFooter />
    </div>
  )
}
