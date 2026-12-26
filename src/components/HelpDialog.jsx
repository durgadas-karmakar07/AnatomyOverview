// Help: how to move around the body, and every keyboard shortcut.
import Dialog from './Dialog.jsx'
import { SHORTCUTS } from './shortcuts.js'

const BASICS = [
  ['Turn the body', 'Drag with the mouse or one finger'],
  ['Move the view', 'Drag with the right mouse button or two fingers'],
  ['Zoom', 'Scroll, or pinch with two fingers'],
  ['Choose a part', 'Click or tap it'],
  ['Go to a part', 'Double-click it, or press F'],
  ['Choose several', 'Hold Shift while clicking, or turn on Multi-select'],
]

function Rows({ rows, keys = false }) {
  return (
    <dl className="mt-2 divide-y divide-line">
      {rows.map(([name, text]) => (
        <div key={name} className="flex items-center justify-between gap-4 py-2">
          <dt className="text-ui text-text-body">{name}</dt>
          <dd className="text-right text-small text-text-muted">
            {keys ? (
              <kbd className="rounded-badge border border-line-2 bg-panel-2 px-2 py-0.5 text-small text-text">
                {text}
              </kbd>
            ) : (
              text
            )}
          </dd>
        </div>
      ))}
    </dl>
  )
}

export default function HelpDialog({ onClose }) {
  return (
    <Dialog title="Help" wide onClose={onClose}>
      <div className="grid gap-x-10 gap-y-6 md:grid-cols-2">
        <section aria-labelledby="help-basics">
          <h3 id="help-basics" className="text-section text-text-muted uppercase">
            Moving around
          </h3>
          <Rows rows={BASICS} />
        </section>
        <section aria-labelledby="help-keys">
          <h3 id="help-keys" className="text-section text-text-muted uppercase">
            Keyboard
          </h3>
          <Rows rows={SHORTCUTS} keys />
        </section>
      </div>
    </Dialog>
  )
}
