import TextPage, { Section, pageLink } from '../components/TextPage.jsx'
import { LIBRARY_PATH } from '../lib/pages.js'

export default function Privacy() {
  return (
    <TextPage
      title="Privacy"
      lead="You can use everything here without an account. There is no tracking, no advertising and no cookie."
    >
      <Section title="What is kept in your browser">
        <p>
          Your settings, notes, bookmarks, saved views, study sets, flashcards and progress are kept
          in the storage of this browser, on this device. They are not sent to us or to anybody
          else, and we cannot read them.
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
