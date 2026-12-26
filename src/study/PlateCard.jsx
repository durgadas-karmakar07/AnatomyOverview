// A card with a picture of the 3D view that opens its lesson in the atlas.
import { IconPlayerPlayFilled } from '@tabler/icons-react'
import { lessonLink, motionLink, plateUrl, useSeen } from './links.js'

function SeenBar({ seen, total }) {
  return (
    <span className="mt-2 block h-1 overflow-hidden rounded-full bg-line" aria-hidden="true">
      <span
        className="block h-full rounded-full bg-accent"
        style={{ width: `${(seen / total) * 100}%` }}
      />
    </span>
  )
}

const frame =
  'group block overflow-hidden rounded-card border border-line bg-panel transition-[border-color,transform] duration-(--duration-base) ease-standard hover:border-text-dim active:scale-[0.99]'
const picture =
  'block w-full bg-[#0b1017] object-cover transition-transform duration-(--duration-slow) ease-standard group-hover:scale-[1.03]'

function Plate({ id, body, className }) {
  return (
    <img
      src={plateUrl(id, body)}
      alt=""
      width="420"
      height="560"
      loading="lazy"
      crossOrigin="anonymous"
      decoding="async"
      className={`${picture} ${className}`}
    />
  )
}

/** The card of an animation. */
export function MotionCard({ id, title, body }) {
  return (
    <a href={motionLink(id, body)} className={frame}>
      <span className="relative block overflow-hidden">
        <Plate id={`motion-${id}`} body={body} className="aspect-3/4" />
        <span
          aria-hidden="true"
          className="absolute right-3 bottom-3 grid size-10 place-items-center rounded-full bg-accent text-accent-ink"
        >
          <IconPlayerPlayFilled size={18} />
        </span>
      </span>
      <span className="block px-3 pt-2.5 pb-3 text-ui font-medium text-text">{title}</span>
    </a>
  )
}

export function PlateCard({ id, title, body }) {
  const { seen, total } = useSeen(id)
  return (
    <a href={lessonLink(id, body)} className={frame}>
      <span className="block overflow-hidden">
        <Plate id={id} body={body} className="aspect-3/4" />
      </span>
      <span className="block px-3 pt-2.5 pb-3">
        <span className="block text-ui font-medium text-text">{title}</span>
        {seen > 0 && total > 1 && (
          <>
            <span className="sr-only">
              , {seen} of {total} steps seen
            </span>
            <SeenBar seen={seen} total={total} />
          </>
        )}
      </span>
    </a>
  )
}

export function JourneyCard({ id, title, body }) {
  const { seen, total } = useSeen(id)
  const note =
    seen === 0
      ? `${total} steps`
      : seen < total
        ? `${seen} of ${total} steps seen`
        : 'All steps seen'
  return (
    <a href={lessonLink(id, body)} className={`${frame} flex`}>
      <span className="block w-28 shrink-0 overflow-hidden sm:w-32">
        <Plate id={id} body={body} className="h-full min-h-36" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col p-4">
        <span className="font-serif text-latin leading-snug font-medium text-balance text-text">
          {title}
        </span>
        <span className="mt-1 text-small text-text-muted">{note}</span>
        <span className="mt-auto block pt-3 text-small font-medium text-accent">
          {seen > 0 && seen < total ? 'Continue' : seen ? 'See it again' : 'Start'}
        </span>
        {seen > 0 && <SeenBar seen={seen} total={total} />}
      </span>
    </a>
  )
}
