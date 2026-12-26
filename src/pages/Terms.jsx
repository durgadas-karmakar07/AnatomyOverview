import TextPage, { Section, pageLink } from '../components/TextPage.jsx'

export default function Terms() {
  return (
    <TextPage title="Terms and medical disclaimer">
      <Section title="For education only">
        <p>
          AnatomyOverview helps you to study the human body. It is not medical advice, not a
          diagnosis and no medical device. Never delay or change a treatment because of something
          you read or see here. If you have a question about your health, ask a qualified health
          professional; in an emergency, call your local emergency number.
        </p>
      </Section>
      <Section title="What the 3D body can and cannot show">
        <p>
          Real bodies differ from each other. The models are simplified, colours are chosen to tell
          things apart, and some parts are fitted from one body to the other; such parts say so. The
          pages about diseases show in pictures what their sources say. They do not show the course
          of a disease in a real person.
        </p>
      </Section>
      <Section title="Texts">
        <p>
          The texts come from open articles that anyone can edit. Each one names its source and
          revision. Check important facts in a textbook or with your teacher.
        </p>
      </Section>
      <Section title="Using our work">
        <p>
          The site is free. The code is under the MIT licence; the models and texts are under CC
          BY-SA 4.0. You may use pictures and study sheets from here when you name the sources, as
          listed on the page{' '}
          <a className={pageLink} href="/credits">
            Credits and licences
          </a>
          , and share changes under the same licence.
        </p>
        <p>
          The site comes as it is, without any warranty, and may change or be unavailable at times.
        </p>
      </Section>
    </TextPage>
  )
}
