// The hierarchy tree of structures.json: every group and part, with a checkbox that shows
// or hides the whole branch and a count of its parts. It is also the keyboard and screen
// reader way to explore the body: arrows move and open branches, Enter shows the part,
// Space switches its checkbox.
import { useEffect, useMemo, useRef, useState } from 'react'
import { IconChevronRight } from '@tabler/icons-react'
import { useViewer } from '../viewer/store.js'
import { SIDE_LABELS, layerDot } from './labels.js'

function childrenOf(index, id) {
  return (index.byId.get(id)?.children ?? []).filter((child) => index.partsUnder(child).length)
}

function Checkbox({ state, label, onToggle }) {
  const box = useRef(null)
  useEffect(() => {
    if (box.current) box.current.indeterminate = state === 'mixed'
  }, [state])
  return (
    <input
      ref={box}
      type="checkbox"
      tabIndex={-1}
      aria-label={label}
      checked={state === 'all'}
      onChange={onToggle}
      className="size-4 shrink-0 accent-accent"
    />
  )
}

export default function PartsTree() {
  const index = useViewer((state) => state.index)
  const hidden = useViewer((state) => state.hidden)
  const layers = useViewer((state) => state.layers)
  const selectedIds = useViewer((state) => state.selectedIds)
  const [expanded, setExpanded] = useState(() => new Set())
  const [focusId, setFocusId] = useState(null)
  const list = useRef(null)

  const rows = useMemo(() => {
    if (!index) return []
    const out = []
    const walk = (id, level, parent) => {
      const children = childrenOf(index, id)
      out.push({ id, level, parent, hasChildren: children.length > 0 })
      if (expanded.has(id)) for (const child of children) walk(child, level + 1, id)
    }
    for (const root of index.roots) if (index.partsUnder(root).length) walk(root, 1, null)
    return out
  }, [index, expanded])

  // How much of a branch shows: every part, none, or some (layer on and not hidden).
  const shownState = useMemo(() => {
    if (!index) return () => 'none'
    const hiddenSet = new Set(hidden)
    return (id) => {
      const parts = index.ownParts(id)
      const shown = parts.filter(
        (part) => layers[index.layers.get(part)]?.visible && !hiddenSet.has(part),
      ).length
      return shown === parts.length ? 'all' : shown === 0 ? 'none' : 'some'
    }
  }, [index, hidden, layers])

  if (!index) return <p className="mt-3 text-small text-text-muted">Loading the list of parts…</p>

  const current = rows.some((row) => row.id === focusId) ? focusId : rows[0]?.id
  const focusRow = (id) => {
    setFocusId(id)
    setTimeout(() => list.current?.querySelector(`[data-id="${id}"]`)?.focus(), 0)
  }
  const toggleOpen = (id, open) =>
    setExpanded((set) => {
      const next = new Set(set)
      if (open ?? !next.has(id)) next.add(id)
      else next.delete(id)
      return next
    })
  const toggleShown = (id) => useViewer.getState().setBranchHidden(id, shownState(id) === 'all')
  const show = (id) => useViewer.getState().showStructure(id)

  const onKeyDown = (event, row, position) => {
    const keys = {
      ArrowDown: () => rows[position + 1] && focusRow(rows[position + 1].id),
      ArrowUp: () => rows[position - 1] && focusRow(rows[position - 1].id),
      Home: () => focusRow(rows[0].id),
      End: () => focusRow(rows.at(-1).id),
      ArrowRight: () => {
        if (!row.hasChildren) return
        if (!expanded.has(row.id)) toggleOpen(row.id, true)
        else if (rows[position + 1]) focusRow(rows[position + 1].id)
      },
      ArrowLeft: () => {
        if (row.hasChildren && expanded.has(row.id)) toggleOpen(row.id, false)
        else if (row.parent) focusRow(row.parent)
      },
      Enter: () => show(row.id),
      ' ': () => toggleShown(row.id),
    }
    if (!keys[event.key]) return
    event.preventDefault()
    keys[event.key]()
  }

  return (
    <ul
      ref={list}
      role="tree"
      aria-label="Parts of the body"
      className="-mr-2 mt-1 min-h-0 flex-1 overflow-y-auto pr-2 pb-2"
    >
      {rows.map((row, position) => {
        const structure = index.byId.get(row.id)
        const parts = index.ownParts(row.id)
        const state = shownState(row.id)
        const open = expanded.has(row.id)
        const side = SIDE_LABELS[structure.side]
        const name = side ? `${structure.name}, ${side.toLowerCase()}` : structure.name
        return (
          <li
            key={row.id}
            data-id={row.id}
            role="treeitem"
            aria-level={row.level}
            aria-expanded={row.hasChildren ? open : undefined}
            aria-selected={selectedIds.includes(row.id)}
            aria-label={`${name}, ${parts.length} ${parts.length === 1 ? 'part' : 'parts'}`}
            tabIndex={row.id === current ? 0 : -1}
            onFocus={() => setFocusId(row.id)}
            onKeyDown={(event) => onKeyDown(event, row, position)}
            style={{ paddingLeft: `${(row.level - 1) * 8}px` }}
            className="flex min-h-11 items-center gap-1.5 rounded-control pr-1 text-ui outline-offset-[-2px] aria-selected:bg-accent-soft md:min-h-8"
          >
            {row.hasChildren ? (
              <button
                type="button"
                tabIndex={-1}
                aria-hidden="true"
                className="grid size-7 shrink-0 place-items-center rounded-badge text-text-muted hover:text-text md:size-6"
                onClick={() => toggleOpen(row.id)}
              >
                <IconChevronRight
                  size={16}
                  stroke={1.5}
                  className={`transition-transform duration-(--duration-fast) ${open ? 'rotate-90' : ''}`}
                />
              </button>
            ) : (
              <span aria-hidden="true" className="w-2 shrink-0" />
            )}
            <Checkbox state={state} label={`Show ${name}`} onToggle={() => toggleShown(row.id)} />
            {row.level < 3 && (
              <span
                aria-hidden="true"
                className={`size-2 shrink-0 rounded-full ${layerDot(index.layers.get(parts[0]))}`}
              />
            )}
            <button
              type="button"
              tabIndex={-1}
              className="min-w-0 flex-1 py-1 text-left leading-snug break-words text-text hover:text-accent"
              title={structure.latin ? `${name} (${structure.latin})` : name}
              onClick={() => show(row.id)}
            >
              {structure.name}
              {side && <span className="text-text-muted">, {structure.side}</span>}
            </button>
            {parts.length > 1 && (
              <span className="shrink-0 text-micro text-text-muted tabular-nums">
                {parts.length}
              </span>
            )}
          </li>
        )
      })}
    </ul>
  )
}
