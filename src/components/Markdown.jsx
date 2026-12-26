// Draws a text with simple marks (see lib/markdown.js).
import { Fragment } from 'react'
import { readInline, readMarkdown } from '../lib/markdown.js'

const link = 'text-accent underline-offset-2 hover:underline'

function Inline({ parts }) {
  return parts.map((part, i) => {
    const children = part.children && <Inline parts={part.children} />
    switch (part.type) {
      case 'bold':
        return (
          <strong key={i} className="font-semibold text-text">
            {children}
          </strong>
        )
      case 'italic':
        return <em key={i}>{children}</em>
      case 'mark':
        return (
          <mark key={i} className="rounded-[4px] bg-warning/25 px-0.5 text-text">
            {children}
          </mark>
        )
      case 'code':
        return (
          <code key={i} className="rounded-[4px] bg-panel-2 px-1 text-[0.92em]">
            {part.text}
          </code>
        )
      case 'link':
        return (
          <a key={i} href={part.url} target="_blank" rel="noreferrer" className={link}>
            {children}
          </a>
        )
      default:
        return <Fragment key={i}>{part.text}</Fragment>
    }
  })
}

const Text = ({ text }) => <Inline parts={readInline(text)} />

const HEADINGS = {
  1: 'mt-0 font-serif text-page font-medium text-text',
  2: 'mt-10 font-serif text-brand font-medium text-text',
  3: 'mt-6 text-ui font-semibold text-text',
  4: 'mt-4 text-ui font-medium text-text',
}

function Block({ block, topLevel }) {
  if (block.type === 'h') {
    // The page has the only heading of the first level.
    const Heading = `h${Math.min(6, Math.max(topLevel, block.level + topLevel - 1))}`
    return (
      <Heading className={HEADINGS[block.level]}>
        <Text text={block.text} />
      </Heading>
    )
  }
  if (block.type === 'list') {
    const List = block.ordered ? 'ol' : 'ul'
    return (
      <List className={`space-y-1 pl-5 ${block.ordered ? 'list-decimal' : 'list-disc'}`}>
        {block.items.map((item, i) => (
          <li key={i}>
            <Text text={item} />
          </li>
        ))}
      </List>
    )
  }
  if (block.type === 'table') {
    return (
      <div
        className="overflow-x-auto rounded-card border border-line"
        tabIndex={0}
        role="group"
        aria-label="Table"
      >
        <table className="w-full min-w-[520px] text-left text-small">
          <thead className="bg-panel-2 text-text">
            <tr>
              {block.head.map((cell, i) => (
                <th key={i} scope="col" className="px-3 py-2 font-medium">
                  <Text text={cell} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {block.rows.map((row, i) => (
              <tr key={i}>
                {row.map((cell, n) => (
                  <td key={n} className="px-3 py-2 align-top break-words">
                    <Text text={cell} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )
  }
  return (
    <p>
      {block.lines.map((line, i) => (
        <Fragment key={i}>
          {i > 0 && <br />}
          <Text text={line} />
        </Fragment>
      ))}
    </p>
  )
}

/** `topLevel` is the level of a "#" heading in the page around it. */
export default function Markdown({ text, topLevel = 2, className = '' }) {
  return (
    <div className={`space-y-3 text-body break-words text-text-body ${className}`}>
      {readMarkdown(text).map((block, i) => (
        <Block key={i} block={block} topLevel={topLevel} />
      ))}
    </div>
  )
}
