// The study sheet: A4 pages with the picture, the names in it, the sourced text, the notes and
// all sources. It is only on paper (see index.css): the browser prints it or saves it as a PDF.
import { useEffect, useMemo } from 'react'
import { createPortal } from 'react-dom'
import Markdown from '../../components/Markdown.jsx'
import { MODE_NAMES } from '../../components/sections.js'
import { PAPERS, measureWith } from '../../diagram/export.js'
import { layoutPage, sheetPage } from '../../diagram/layout.js'
import DiagramPage from './DiagramPage.jsx'

/** Some browsers still read the page after they say that printing is over, in milliseconds. */
const AFTER = 1000

/** Opens the print window as soon as the picture is there; the title becomes the file name. */
function usePrint({ url, content }, onDone) {
  useEffect(() => {
    const { title } = document
    let current = true
    let timer = null
    const done = () => {
      document.title = title
      timer = setTimeout(onDone, AFTER)
    }
    window.addEventListener('afterprint', done)
    const image = new Image()
    image.src = url
    Promise.all([image.decode(), document.fonts.ready])
      .catch(() => {})
      .then(() => {
        if (!current) return
        document.title = `${content.title} · AnatomyOverview`
        window.print()
      })
    return () => {
      current = false
      clearTimeout(timer)
      document.title = title
      window.removeEventListener('afterprint', done)
    }
  }, [url, content, onDone])
}

const heading = 'mt-[6mm] mb-[2mm] break-after-avoid font-serif text-[15pt] font-medium text-text'
const small = 'text-[7.8pt] leading-[1.45] text-text-muted'

function Names({ items, title, numbered = false }) {
  if (!items.length) return null
  return (
    <section>
      <h2 className={heading}>{title}</h2>
      <ol className="columns-3 gap-[7mm] text-[8.6pt] leading-[1.5]">
        {items.map(({ id, name, latin }, i) => (
          <li key={id} className="flex break-inside-avoid gap-[2mm]">
            {numbered && (
              <span className="w-[4mm] shrink-0 text-right text-text-muted">{i + 1}</span>
            )}
            <span>
              {name}
              {latin && <em className="block font-serif text-text-muted">{latin}</em>}
            </span>
          </li>
        ))}
      </ol>
    </section>
  )
}

function Block({ block }) {
  if (block.type === 'h') {
    return <h4 className="mt-[2.5mm] break-after-avoid font-medium text-text">{block.text}</h4>
  }
  if (block.type === 'list') {
    return (
      <ul className="mt-[1.5mm] list-disc pl-[4.5mm]">
        {block.items.map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ul>
    )
  }
  return <p className="mt-[1.5mm]">{block.text}</p>
}

function Text({ text: { name, latin, mode, sections, file } }) {
  return (
    <section>
      <h2 className={`${heading} mb-0`}>{name}</h2>
      <p className={small}>
        {latin && <em className="font-serif text-[10pt]">{latin}. </em>}
        {MODE_NAMES[mode]} text
        {file.name !== name && `, from the article about ${file.name}`}
      </p>
      <div className="mt-[2.5mm] columns-2 gap-[8mm] text-[9.4pt] leading-[1.48] text-text-body">
        {sections.map(({ key, label, blocks }) => (
          <div key={key} className="mb-[3.5mm]">
            <h3 className="break-after-avoid text-[8pt] font-semibold tracking-[0.06em] text-accent uppercase">
              {label}
            </h3>
            {blocks.map((block, i) => (
              <Block key={i} block={block} />
            ))}
          </div>
        ))}
      </div>
    </section>
  )
}

function Sources({ sources, notes }) {
  return (
    <section className="mt-[6mm] break-inside-avoid border-t border-line-2 pt-[3mm]">
      <h2 className="mb-[1.5mm] font-serif text-[11pt] font-medium text-text">
        Sources and licences
      </h2>
      <ul className={small}>
        {sources.map(({ url, name, title, licence, authors }) => (
          <li key={url}>
            {name}, “<a href={url}>{title}</a>”, {licence}. Authors: <a href={authors}>{authors}</a>
          </li>
        ))}
        {notes.map((note) => (
          <li key={note}>{note}</li>
        ))}
      </ul>
    </section>
  )
}

export default function StudySheet({ sheet, onDone }) {
  const { url, aspect, content, texts, sources, notes } = sheet
  usePrint(sheet, onDone)
  const layout = useMemo(
    () => layoutPage(sheetPage(aspect), content, measureWith('screen')),
    [aspect, content],
  )
  return createPortal(
    <article data-theme="light" className="study-sheet font-sans text-text-body">
      <header className="flex items-baseline justify-between gap-[6mm] border-b border-line-2 pb-[3mm]">
        <h1 className="font-serif text-[23pt] leading-[1.1] font-medium text-text">
          {content.title}
        </h1>
        <p className={`${small} shrink-0`}>{content.subtitle}. AnatomyOverview study sheet</p>
      </header>
      <DiagramPage
        layout={layout}
        url={url}
        colours={PAPERS.light}
        title={content.title}
        className="mt-[4mm] w-full break-inside-avoid"
      />
      {content.mode === 'names' && <Names items={content.items} title="In this picture" />}
      {texts.map((text) => (
        <Text key={text.id} text={text} />
      ))}
      {notes.length > 0 && (
        <section>
          <h2 className={heading}>My notes</h2>
          {notes.map(({ id, name, text }) => (
            <div key={id} className="mb-[3mm] text-[9.4pt] leading-[1.48]">
              <h3 className="break-after-avoid font-medium text-text">{name}</h3>
              <Markdown text={text} topLevel={4} className="text-[9.4pt] leading-[1.48]" />
            </div>
          ))}
        </section>
      )}
      {content.mode === 'numbers' && (
        <div className="break-before-page">
          <Names items={content.items} title="Key to the numbers" numbered />
        </div>
      )}
      <Sources sources={sources} notes={content.notes} />
    </article>,
    document.body,
  )
}
