// The window of the account: signing in with Google, what happens with what is in this browser
// already, whether everything is saved, signing out, and deleting the account.
import { useEffect, useRef, useState } from 'react'
import {
  IconCloudCheck,
  IconCloudOff,
  IconCloudUp,
  IconDownload,
  IconLogout,
} from '@tabler/icons-react'
import {
  cancelSignIn,
  connect,
  deleteAccount,
  enter,
  problemOf,
  signIn,
  signOut,
  syncNow,
  whatLiesHere,
} from '../account/session.js'
import { closeAccount, useAccount } from '../account/store.js'
import { downloadLibrary } from '../library/file.js'
import { LIBRARY_PATH } from '../lib/pages.js'
import Avatar from './Avatar.jsx'
import Dialog from './Dialog.jsx'
import GoogleButton from './GoogleButton.jsx'
import { dangerButton, primaryButton, textButton } from './ui.js'

const PROBLEMS = {
  offline: 'There is no connection. Everything but the account works without one.',
  blocked: 'Your browser held back the window of Google. Press the button once more.',
  domain: 'Signing in does not work at this address of the site.',
  mismatch: 'That was another Google account. Choose the one you are signed in with.',
  cookies: 'Your browser blocks what Google needs to sign in. Allow cookies, then try again.',
  busy: 'Too many people use the accounts right now. Try again later.',
  room: 'Your browser has no room left to save this.',
  ended: 'Google wants to know again who you are. Sign in once more.',
  other: 'That did not work. Try again in a moment.',
}

const STATES = {
  saved: { icon: IconCloudCheck, text: 'Everything is saved in your account.' },
  saving: { icon: IconCloudUp, text: 'Saving…' },
  waiting: {
    icon: IconCloudOff,
    text: 'Not everything is in your account yet. It is safe in this browser and is sent by itself as soon as possible.',
  },
}

const body = 'text-ui text-text-body'
const small = 'text-small text-text-muted'
const link = 'text-accent underline-offset-2 hover:underline'
const buttons = 'mt-5 flex flex-wrap items-center justify-end gap-2'

/** Runs one action at a time for the views: { act, busy, problem }. */
function useActions() {
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState(null)
  const turn = useRef(0)
  const act = async (work) => {
    turn.current += 1
    const mine = turn.current
    setBusy(true)
    setProblem(null)
    let problem = null
    try {
      await work()
    } catch (error) {
      problem = problemOf(error)
    }
    // Google's window can be opened a second time: only the last one counts.
    if (mine !== turn.current) return
    setBusy(false)
    setProblem(problem)
  }
  return { act, busy, problem }
}

function Problem({ problem }) {
  return (
    <p role="alert" className="mt-3 text-small text-warning empty:hidden">
      {problem && PROBLEMS[problem]}
    </p>
  )
}

function SignIn({ account, state, ready, onLeave }) {
  const { act, busy, problem } = useActions()
  return (
    <>
      <p className={body}>
        {account
          ? `Google wants to know again who you are. What you saved as ${account.email || account.name} is safe in this browser. Sign in, and all your devices are the same again.`
          : 'With an account your notes, saved parts, study sets and progress are on all your devices. Everything also works without one.'}
      </p>
      {state === 'gone' && !account && (
        <p className={`mt-3 ${body}`}>
          Your last account was deleted on another device. What it held is still in this browser.
        </p>
      )}
      <div className="mt-5">
        <GoogleButton disabled={!ready} onClick={() => act(signIn)} />
      </div>
      <p role="status" className={`mt-3 ${small} empty:hidden`}>
        {busy && 'Choose your account in the window of Google.'}
      </p>
      <Problem problem={problem} />
      {account ? (
        <div className={buttons}>
          <button type="button" className={textButton} onClick={onLeave}>
            Sign out
          </button>
        </div>
      ) : (
        <p className={`mt-4 ${small}`}>
          Google tells us your name, email address and photo, nothing else.{' '}
          <a className={link} href="/privacy">
            What is stored
          </a>
        </p>
      )}
    </>
  )
}

/** Somebody signed in, but this browser already holds something: is it theirs? */
function Question({ person }) {
  const { act, busy, problem } = useActions()
  const [mine] = useState(whatLiesHere)
  return (
    <>
      <p className={body}>
        This browser holds {mine}. Add this to the account of{' '}
        <strong className="font-medium text-text">{person.name || person.email}</strong>, or keep it
        out: then it comes back here when you sign out.
      </p>
      <Problem problem={problem} />
      <div className={buttons}>
        <button
          type="button"
          className={textButton}
          disabled={busy}
          onClick={() => act(() => enter(person, false))}
        >
          Keep it out
        </button>
        <button
          type="button"
          autoFocus
          className={primaryButton}
          disabled={busy}
          onClick={() => act(() => enter(person, true))}
        >
          Add to my account
        </button>
      </div>
    </>
  )
}

function Account({ account, state, onLeave, onDelete }) {
  const { icon: Icon, text } = STATES[state] ?? STATES.saved
  const mine = whatLiesHere()
  return (
    <>
      <div className="flex items-center gap-4">
        <Avatar account={account} className="size-12 text-brand" />
        <div className="min-w-0">
          <p className="truncate text-ui font-medium text-text">{account.name}</p>
          <p className="truncate text-small text-text-muted">{account.email}</p>
        </div>
      </div>
      <div className="mt-5 rounded-control bg-panel-2 p-4">
        <p role="status" className={`flex gap-3 ${body}`}>
          <Icon
            size={20}
            stroke={1.5}
            aria-hidden="true"
            className={`shrink-0 ${state === 'waiting' ? 'text-warning' : 'text-accent'}`}
          />
          {text}
        </p>
        {state === 'waiting' && (
          <button type="button" className={`mt-3 ml-8 ${textButton}`} onClick={() => syncNow()}>
            Try now
          </button>
        )}
        {mine && state !== 'waiting' && (
          <p className={`mt-1 ml-8 ${small}`}>
            It holds {mine}.{' '}
            <a className={link} href={LIBRARY_PATH}>
              Open my library
            </a>
          </p>
        )}
      </div>
      <div className="mt-5 flex flex-wrap gap-2">
        <button type="button" className={textButton} onClick={downloadLibrary}>
          <IconDownload size={18} stroke={1.5} aria-hidden="true" />
          Download my data
        </button>
        <button type="button" autoFocus className={textButton} onClick={onLeave}>
          <IconLogout size={18} stroke={1.5} aria-hidden="true" />
          Sign out
        </button>
      </div>
      <p className="mt-5 border-t border-line pt-3">
        <button
          type="button"
          className="min-h-11 rounded-badge text-small text-text-muted underline-offset-2 hover:text-danger hover:underline md:min-h-0"
          onClick={onDelete}
        >
          Delete my account
        </button>
      </p>
    </>
  )
}

/** Something is not in the account yet, and signing out would lose it. */
function Leaving({ onBack, onDone }) {
  const { act, busy, problem } = useActions()
  return (
    <>
      <p className={body}>
        Your last changes are not in your account yet. If you sign out now, they are lost. Download
        your data first, or wait until there is a connection.
      </p>
      <Problem problem={problem} />
      <div className={buttons}>
        <button type="button" className={textButton} onClick={downloadLibrary}>
          <IconDownload size={18} stroke={1.5} aria-hidden="true" />
          Download my data
        </button>
        <button
          type="button"
          className={textButton}
          disabled={busy}
          onClick={() => act(() => signOut(true).then(onDone))}
        >
          Sign out anyway
        </button>
        <button type="button" autoFocus className={primaryButton} onClick={onBack}>
          Stay signed in
        </button>
      </div>
    </>
  )
}

function Deleting({ onBack, onDone }) {
  const { act, busy, problem } = useActions()
  const [keep, setKeep] = useState(true)
  return (
    <>
      <p className={body}>
        This deletes your account and everything in it for good: notes, saved parts, views, study
        sets, flashcards and progress. Other browsers in which you are signed in keep their own copy
        until you delete it there.
      </p>
      <label className={`mt-4 flex min-h-11 cursor-pointer items-center gap-3 ${body}`}>
        <input
          type="checkbox"
          checked={keep}
          className="size-5 shrink-0 accent-accent"
          onChange={(event) => setKeep(event.target.checked)}
        />
        Keep a copy in this browser
      </label>
      <p className={`mt-2 ${small}`}>Google asks you once more to choose your account.</p>
      <Problem problem={problem} />
      <div className={buttons}>
        <button type="button" autoFocus className={textButton} onClick={onBack}>
          Keep my account
        </button>
        <button
          type="button"
          className={dangerButton}
          disabled={busy}
          onClick={() => act(() => deleteAccount(keep).then(onDone))}
        >
          Delete my account
        </button>
      </div>
    </>
  )
}

function Done({ children, onClose }) {
  return (
    <>
      <p className={body}>{children}</p>
      <div className={buttons}>
        <button type="button" autoFocus className={primaryButton} onClick={onClose}>
          Close
        </button>
      </div>
    </>
  )
}

const TITLES = {
  signIn: 'Sign in',
  again: 'Sign in again',
  question: 'Is this yours?',
  account: 'Your account',
  signingOut: 'Sign out',
  leaving: 'Not everything is saved',
  signedOut: 'You are signed out',
  deleting: 'Delete your account?',
  deleted: 'Your account is deleted',
}

export default function AccountDialog() {
  const { account, person, state } = useAccount()
  const [step, setStep] = useState(null)
  const [ready, setReady] = useState(false)
  const start = !account ? 'signIn' : state === 'ended' ? 'again' : 'account'
  const view = person ? 'question' : (step ?? start)

  useEffect(() => {
    // Loaded before the first click: some browsers open the window of Google at once or never.
    const done = () => setReady(true)
    connect(true).then(done, done)
    syncNow()
  }, [])

  const close = () => {
    if (person) cancelSignIn()
    closeAccount()
  }
  const leave = async () => {
    setStep('signingOut')
    setStep((await signOut()) ? 'signedOut' : 'leaving')
  }

  return (
    <Dialog title={TITLES[view]} onClose={close}>
      {(view === 'signIn' || view === 'again') && (
        <SignIn account={account} state={state} ready={ready} onLeave={leave} />
      )}
      {view === 'question' && <Question person={person} />}
      {view === 'account' && (
        <Account
          account={account}
          state={state}
          onLeave={leave}
          onDelete={() => setStep('deleting')}
        />
      )}
      {view === 'signingOut' && <p className={body}>Saving your last changes…</p>}
      {view === 'leaving' && (
        <Leaving onBack={() => setStep(null)} onDone={() => setStep('signedOut')} />
      )}
      {view === 'signedOut' && (
        <Done onClose={close}>
          Your account is as you left it. This browser no longer holds anything of it.
        </Done>
      )}
      {view === 'deleting' && (
        <Deleting onBack={() => setStep(null)} onDone={() => setStep('deleted')} />
      )}
      {view === 'deleted' && <Done onClose={close}>Everything in it is deleted, too.</Done>}
    </Dialog>
  )
}
