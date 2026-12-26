// What a disease page says at a glance: whether its microbe helps or harms, the germs behind
// it, and short facts. Each comes with the sentence or the source that says so.
import {
  IconAlertTriangle,
  IconHeartHandshake,
  IconScale,
  IconShieldCheck,
} from '@tabler/icons-react'
import { DiseaseSource } from './DiseaseSentences.jsx'

const STANDINGS = {
  helpful: { label: 'Helpful', icon: IconHeartHandshake, tone: 'text-success' },
  companion: { label: 'Normally harmless', icon: IconShieldCheck, tone: 'text-info' },
  sometimes: { label: 'Can turn harmful', icon: IconScale, tone: 'text-warning' },
  harmful: { label: 'Causes disease', icon: IconAlertTriangle, tone: 'text-danger' },
}

const GERM_KINDS = {
  bacterium: 'Bacterium',
  virus: 'Virus',
  parasite: 'Parasite',
  fungus: 'Fungus',
}

const FACT_LABELS = {
  cause: 'Cause',
  way: 'Passed on by',
  symptoms: 'Signs',
  // Wikidata lists oxygen, exercise and implants here, too, not only medicines.
  drugs: 'Treated with',
  treatments: 'Kinds of treatment',
  specialty: 'Field of medicine',
}

const chip = 'rounded-full border border-line-2 px-2.5 py-1 text-small text-text-body'

/** The words of a sentence that carry the statement stand out. */
function Quote({ text, words }) {
  const at = text.indexOf(words)
  if (at < 0) return text
  return (
    <>
      {text.slice(0, at)}
      <strong className="font-medium text-text">{words}</strong>
      {text.slice(at + words.length)}
    </>
  )
}

export function StandingBadge({ standing, small = false }) {
  const { label, icon: Icon, tone } = STANDINGS[standing]
  return (
    <span
      className={`inline-flex items-center gap-1 font-medium ${small ? 'text-micro' : 'text-small'} ${tone}`}
    >
      <Icon size={small ? 13 : 16} stroke={1.75} aria-hidden="true" />
      {label}
    </span>
  )
}

/** "Good or bad": every standing with the sentence that says so, each sentence once. */
export function DiseaseStanding({ standing = [], source }) {
  const known = standing.filter(({ key }) => STANDINGS[key])
  if (!known.length) return null
  const sentences = [...new Set(known.map(({ text }) => text))]
  return (
    <div className="mt-3 space-y-2">
      {sentences.map((text) => {
        const said = known.filter((each) => each.text === text)
        return (
          <div key={text}>
            <p className="flex flex-wrap gap-x-3 gap-y-1">
              {said.map(({ key }) => (
                <StandingBadge key={key} standing={key} />
              ))}
            </p>
            <blockquote className="mt-1 text-small text-text-muted">
              “<Quote text={text} words={said[0].words} />”
            </blockquote>
          </div>
        )
      })}
      {source && <DiseaseSource source={source} />}
    </div>
  )
}

function Germ({ germ }) {
  const { name, kind, form, standing, source, evidence = [] } = germ
  const label = GERM_KINDS[kind] ?? kind
  if (!name) return <li className={`${chip} inline-block`}>{label}</li>
  const said = standing?.length ? standing : null
  return (
    <li>
      <details className="group rounded-control border border-line-2">
        <summary className="flex min-h-11 cursor-pointer items-center gap-2 px-3 py-1.5 marker:content-none md:min-h-9">
          <span className="min-w-0 flex-1">
            <span className="font-serif text-ui text-text italic">{name}</span>{' '}
            <span className="text-small text-text-muted">
              {label}
              {form && `, ${form}`}
            </span>
          </span>
          <span
            aria-hidden="true"
            className="text-ui text-text-muted transition-transform duration-(--duration-fast) group-open:rotate-45"
          >
            +
          </span>
        </summary>
        <div className="space-y-2 px-3 pb-3 text-small text-text-body">
          {evidence.map((text) => (
            <p key={text}>{text}</p>
          ))}
          {said && <DiseaseStanding standing={said} />}
          <DiseaseSource source={source} />
        </div>
      </details>
    </li>
  )
}

export function DiseaseGerms({ germs }) {
  if (!germs?.length) return null
  return (
    <section className="mt-5">
      <h4 className="text-section text-text-muted uppercase">Germs</h4>
      <ul className="mt-2 space-y-1.5">
        {germs.map((germ, i) => (
          <Germ key={germ.id ?? i} germ={germ} />
        ))}
      </ul>
    </section>
  )
}

export function DiseaseFacts({ facts, source }) {
  const shown = (facts ?? []).filter(({ key }) => FACT_LABELS[key])
  if (!shown.length) return null
  return (
    <section className="mt-5">
      <h4 className="text-section text-text-muted uppercase">Facts</h4>
      <dl className="mt-2 space-y-2.5">
        {shown.map(({ key, items }) => (
          <div key={key}>
            <dt className="text-small text-text-muted">{FACT_LABELS[key]}</dt>
            <dd className="mt-1 flex flex-wrap gap-1.5">
              {items.map(({ id, label }) => (
                <span key={id} className={chip}>
                  {label}
                </span>
              ))}
            </dd>
          </div>
        ))}
      </dl>
      <div className="mt-2">
        <DiseaseSource source={source} />
      </div>
    </section>
  )
}
