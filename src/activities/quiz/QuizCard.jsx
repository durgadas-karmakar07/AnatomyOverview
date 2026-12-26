// The card of the quiz: choosing a round, the question, the answer and the result.
import { IconCheck, IconRefresh, IconX } from '@tabler/icons-react'
import { primaryButton, segment, textButton } from '../../components/ui.js'
import { resultOf } from '../../study/quiz.js'
import { QUIZZES } from '../../study/quizzes.js'
import { useProgress } from '../../study/progress.js'
import { useViewer } from '../../viewer/store.js'
import { useQuiz } from './quizState.js'

const KIND_OPTIONS = [
  { id: 'mixed', label: 'Mixed' },
  { id: 'find', label: 'Find it' },
  { id: 'name', label: 'Name it' },
]

/** The name to learn: Latin for MBBS where there is one, English for Basic. */
function useNameOf() {
  const latin = useViewer((state) => state.studyMode === 'mbbs')
  return (entry) => (latin && entry?.latin) || entry?.name
}

function Start() {
  const { topic, kind, setKind, start } = useQuiz()
  const best = useProgress((state) => state.quizzes[topic?.id]?.best)
  const moveActivity = useViewer((state) => state.moveActivity)
  return (
    <>
      <ul className="flex flex-wrap gap-1.5" aria-label="Topic">
        {QUIZZES.map(({ id, title }) => (
          <li key={id}>
            <button
              type="button"
              aria-pressed={topic?.id === id}
              className="h-11 rounded-full border border-line-2 px-3 text-small text-text-body hover:text-text aria-pressed:border-accent aria-pressed:bg-accent-soft aria-pressed:text-accent md:h-8"
              onClick={() => moveActivity(id)}
            >
              {title}
            </button>
          </li>
        ))}
      </ul>
      <div
        role="group"
        aria-label="Kind of question"
        className="mt-4 flex gap-1 rounded-control border border-line-2 bg-panel-2 p-1"
      >
        {KIND_OPTIONS.map((option) => (
          <button
            key={option.id}
            type="button"
            aria-pressed={kind === option.id}
            className={segment}
            onClick={() => setKind(option.id)}
          >
            {option.label}
          </button>
        ))}
      </div>
      <p className="mt-3 text-small text-text-muted">
        Ten questions. Find it: click the part in the 3D view. Name it: choose the name of the lit
        part.{best !== undefined && ` Your best so far: ${best}%.`}
      </p>
      <button
        type="button"
        className={`${primaryButton} mt-4`}
        disabled={!topic}
        onClick={() => start()}
      >
        Start the quiz
      </button>
    </>
  )
}

function Progress({ at, questions, answers }) {
  return (
    <div className="flex items-center gap-1" aria-hidden="true">
      {questions.map((question, i) => {
        const answer = answers[i]
        const colour = answer
          ? answer.right
            ? 'bg-success'
            : 'bg-danger'
          : i === at
            ? 'bg-accent'
            : 'bg-line-2'
        return (
          <span
            key={`${question.target.id}-${i}`}
            className={`h-1 flex-1 rounded-full ${colour}`}
          />
        )
      })}
    </div>
  )
}

function Question() {
  const { phase, questions, answers, at, answer, next } = useQuiz()
  const nameOf = useNameOf()
  const { kind, target, choices } = questions[at]
  const given = phase === 'told' ? answers[at] : null
  const name = nameOf(target)
  return (
    <>
      <p className="mb-2 text-small text-text-muted">
        Question {at + 1} of {questions.length}
      </p>
      <Progress at={at} questions={questions} answers={answers} />
      <div aria-live="polite">
        {kind === 'find' ? (
          <h3 className="mt-4 font-serif text-brand font-medium text-balance text-text">
            Find: {name}
          </h3>
        ) : (
          <h3 className="mt-4 font-serif text-brand font-medium text-text">
            {given ? name : 'What is the lit part called?'}
          </h3>
        )}
        {given && target.latin && (
          <p className="mt-0.5 font-serif text-latin text-text-body italic">
            {name === target.latin ? target.name : target.latin}
          </p>
        )}
        {given && (
          <p
            className={`mt-2 flex items-center gap-1.5 text-ui ${given.right ? 'text-success' : 'text-danger'}`}
          >
            {given.right ? (
              <IconCheck size={18} stroke={2} aria-hidden="true" />
            ) : (
              <IconX size={18} stroke={2} aria-hidden="true" />
            )}
            {given.right
              ? 'Right.'
              : given.said
                ? `Not quite. You chose ${nameOf(given.said)}.`
                : 'Here it is.'}
          </p>
        )}
      </div>
      {kind === 'name' && !given && (
        <ol className="mt-3 grid gap-1.5">
          {choices.map((entry, i) => (
            <li key={entry.id}>
              <button
                type="button"
                className="flex min-h-11 w-full items-center gap-3 rounded-control border border-line-2 px-3 py-1.5 text-left text-ui text-text-body hover:border-accent hover:text-text md:min-h-10"
                onClick={() => answer({ entry })}
              >
                <span className="text-micro text-text-muted">{i + 1}</span>
                {nameOf(entry)}
              </button>
            </li>
          ))}
        </ol>
      )}
      <div className="mt-3 flex items-center gap-2">
        {given ? (
          <button type="button" className={primaryButton} onClick={next}>
            {at + 1 < questions.length ? 'Next' : 'See the result'}
          </button>
        ) : (
          <>
            {kind === 'find' && (
              <p className="flex-1 text-small text-text-muted">Click it in the 3D view.</p>
            )}
            <button type="button" className={textButton} onClick={() => answer({})}>
              Show me
            </button>
          </>
        )}
      </div>
    </>
  )
}

function Result() {
  const { topic, questions, answers, start } = useQuiz()
  const nameOf = useNameOf()
  const closeActivity = useViewer((state) => state.closeActivity)
  const showStructure = useViewer((state) => state.showStructure)
  const { right, total, percent, missed } = resultOf(questions, answers)
  return (
    <>
      <h3 className="font-serif text-page font-medium text-text">
        {right} of {total} right
      </h3>
      <p className="mt-1 text-ui text-text-body">
        {percent === 100 ? 'All of them. Well done.' : `${topic.title}: ${percent}%`}
      </p>
      {missed.length > 0 && (
        <>
          <h4 className="mt-5 text-section text-text-muted uppercase">To look at again</h4>
          <ul className="mt-2 grid gap-1">
            {missed.map((entry) => (
              <li key={entry.id}>
                <button
                  type="button"
                  className="min-h-11 w-full rounded-control px-2 text-left text-ui text-text-body hover:bg-panel-2 hover:text-text md:min-h-9"
                  onClick={() => {
                    closeActivity()
                    showStructure(entry.id)
                  }}
                >
                  {nameOf(entry)}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="mt-5 flex flex-wrap gap-2">
        <button type="button" className={primaryButton} onClick={() => start()}>
          <IconRefresh size={18} stroke={1.5} aria-hidden="true" />
          New round
        </button>
        {missed.length > 3 && (
          <button type="button" className={textButton} onClick={() => start(missed)}>
            Only the missed ones
          </button>
        )}
      </div>
    </>
  )
}

export default function QuizCard() {
  const phase = useQuiz((state) => state.phase)
  if (phase === 'load') return <p className="text-ui text-text-muted">Loading the models…</p>
  if (phase === 'choose') return <Start />
  return phase === 'done' ? <Result /> : <Question />
}
