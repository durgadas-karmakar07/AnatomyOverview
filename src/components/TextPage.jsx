// The frame of the pages that are only read: About, Credits, Privacy and Terms.
import { SiteFooter, SiteHeader } from './SiteFrame.jsx'

export default function TextPage({ title, lead, wide = false, children }) {
  return (
    <div className="flex min-h-full flex-col">
      <SiteHeader />
      <main
        className={`mx-auto w-full flex-1 px-4 py-12 sm:px-6 ${wide ? 'max-w-5xl' : 'max-w-3xl'}`}
      >
        <h1 className="font-serif text-page font-medium text-balance text-text">{title}</h1>
        {lead && <p className="mt-4 max-w-[68ch] text-lead text-text-body">{lead}</p>}
        <div className="mt-8">{children}</div>
      </main>
      <SiteFooter />
    </div>
  )
}

/** A part of such a page with its own heading. */
export function Section({ title, children }) {
  return (
    <section className="mt-9 first:mt-0">
      <h2 className="font-serif text-brand font-medium text-text">{title}</h2>
      <div className="mt-3 max-w-[68ch] space-y-3 text-body text-text-body">{children}</div>
    </section>
  )
}

export const pageLink = 'text-accent underline-offset-2 hover:underline'
