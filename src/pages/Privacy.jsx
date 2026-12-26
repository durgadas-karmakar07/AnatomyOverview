import { HAS_ACCOUNTS } from '../account/config.js'
import TextPage, { Section, pageLink } from '../components/TextPage.jsx'
import { LIBRARY_PATH } from '../lib/pages.js'

/** What signing in changes; only for a site that has accounts. */
function AccountSection() {
  return (
    <Section title="If you sign in with Google">
      <p>
        Signing in is up to you. It keeps your library in an account, so that you find it on your
        other devices. Before you open the sign-in, nothing is loaded from Google.
      </p>
      <p>
        <strong>What we get:</strong> your name, your email address and your profile photo. We never
        see your password, and we get no access to your mail, contacts or files. The account holds
        your notes, saved parts, saved views, study sets, flashcards and progress, the parts you
        opened last, and two settings: the theme and the depth of the texts.
      </p>
      <p>
        <strong>Where it lies:</strong> with Firebase, a service of Google. The library is stored in
        Mumbai, India; the sign-in runs in the United States and keeps IP addresses for a few weeks
        to stop abuse. Google&apos;s window uses cookies of Google. Their rules apply, too:{' '}
        <a className={pageLink} href="https://firebase.google.com/support/privacy">
          Firebase
        </a>
        ,{' '}
        <a className={pageLink} href="https://policies.google.com/privacy">
          Google
        </a>
        .
      </p>
      <p>
        <strong>Who can read it:</strong> no other user. Whoever runs this site can open the
        database, but only does so to keep the accounts working. Nothing in it is sold, passed on or
        used for advertising.
      </p>
      <p>
        <strong>How to delete it:</strong> open your account at the top of any page and choose
        &ldquo;Delete my account&rdquo;. Everything in it is deleted at once; Google removes the
        last copies of the sign-in within 180 days. In your Google account you can also{' '}
        <a className={pageLink} href="https://myaccount.google.com/connections">
          remove the connection
        </a>{' '}
        to this site.
      </p>
    </Section>
  )
}

export default function Privacy() {
  return (
    <TextPage
      title="Privacy"
      lead="You can use everything here without an account. There is no tracking and no advertising, and this site sets no cookies."
    >
      <Section title="What is kept in your browser">
        <p>
          Your settings, notes, bookmarks, saved views, study sets, flashcards and progress are kept
          in the storage of this browser, on this device.{' '}
          {HAS_ACCOUNTS ? 'As long as you do not sign in, they' : 'They'} are not sent to us or to
          anybody else, and we cannot read them.
        </p>
        <p>
          On the page{' '}
          <a className={pageLink} href={LIBRARY_PATH}>
            My library
          </a>{' '}
          you can download all of it as one file, load it on another device, or delete it. Clearing
          the website data of your browser deletes it, too.
        </p>
      </Section>
      {HAS_ACCOUNTS && <AccountSection />}
      <Section title="What the servers see">
        <p>
          The site is delivered by Netlify, and the 3D models and texts by GitHub Pages. Like every
          web server, theirs receive your IP address and the name of your browser with each request.
          Their own rules apply:{' '}
          <a className={pageLink} href="https://www.netlify.com/privacy/">
            Netlify
          </a>
          ,{' '}
          <a
            className={pageLink}
            href="https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement"
          >
            GitHub
          </a>
          .
        </p>
      </Section>
      <Section title="Links you share">
        <p>
          A copied link holds the view: the body, layers, selected parts and camera. It never holds
          your notes.
        </p>
      </Section>
    </TextPage>
  )
}
