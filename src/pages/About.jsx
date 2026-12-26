import TextPage, { Section, pageLink } from '../components/TextPage.jsx'
import { REPOSITORY } from '../components/SiteFrame.jsx'

const DATA = 'https://github.com/durgadas-karmakar07/AnatomyOverview-data'

export default function About() {
  return (
    <TextPage
      title="About AnatomyOverview"
      lead="A free 3D atlas of the human body for students. Turn it, peel it, find any part, and read what trusted open sources say about it."
    >
      <Section title="Who it is for">
        <p>
          For students of medicine, nursing, physiotherapy and dentistry, for schools, and for
          everybody who is curious. Every text comes in two depths: Basic uses plain words, MBBS is
          the full text with Latin names.
        </p>
      </Section>
      <Section title="Where the body comes from">
        <p>
          The man is adapted from Z-Anatomy, which is based on BodyParts3D. The woman has her own
          skeleton and organs from the Human Reference Atlas, made from scans of a real body; her
          other parts are fitted from the man. Each part says where it comes from.
        </p>
        <p>
          Every author, model, library and font is named on the page{' '}
          <a className={pageLink} href="/credits">
            Credits and licences
          </a>
          .
        </p>
      </Section>
      <Section title="Where the text comes from">
        <p>
          No text about the body is written by this project. It is taken from open articles of
          Wikipedia and Simple English Wikipedia by a script, and every section shows its article,
          the exact revision, its authors and its licence. A part without a source shows no text.
        </p>
      </Section>
      <Section title="Found a mistake?">
        <p>
          Every text has a link to report an error. You can also{' '}
          <a className={pageLink} href={`${REPOSITORY}/issues`}>
            open an issue
          </a>{' '}
          for anything else. The code is open under the MIT licence, and the{' '}
          <a className={pageLink} href={DATA}>
            models and texts
          </a>{' '}
          are shared under CC BY-SA 4.0.
        </p>
      </Section>
    </TextPage>
  )
}
