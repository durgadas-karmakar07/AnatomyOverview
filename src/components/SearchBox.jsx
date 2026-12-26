// Search: a field in the top bar from 768 px, a full-screen search on phones. Results are
// grouped by layer with the Latin name as a second line; arrow keys, Enter and Esc work.
// Parts that only the other body has are offered too, with a "Man" or "Woman" label.
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { IconArrowLeft, IconSearch } from '@tabler/icons-react'
import { useMediaQuery } from '../lib/useMediaQuery.js'
import { otherBody } from '../viewer/data.js'
import { LAYER_BY_ID } from '../viewer/layers.js'
import { createSearch, runSearch } from '../viewer/search.js'
import { useViewer } from '../viewer/store.js'
import { BODY_LABELS, SIDE_LABELS, layerDot, layerLabel } from './labels.js'
import { iconButton } from './ui.js'

const RECENT_KEY = 'ao.recent'
const RECENT_MAX = 6
const SUGGESTED_LAYERS = ['skeleton', 'muscles', 'heart', 'brain', 'digestive', 'respiratory']

function loadRecent() {
  try {
    const list = JSON.parse(window.localStorage.getItem(RECENT_KEY) ?? '[]')
    return Array.isArray(list) ? list.filter((id) => typeof id === 'string') : []
  } catch {
    return []
  }
}

function saveRecent(id) {
  const list = [id, ...loadRecent().filter((each) => each !== id)].slice(0, RECENT_MAX)
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(list))
  } catch {
    // Storage can be blocked; recent searches then last for this visit only.
  }
  return list
}

/** A recent search, rebuilt from the index so it shows like a result. */
function recentResult(index, id) {
  if (id.startsWith('layer:')) {
    const layer = LAYER_BY_ID.get(id.slice('layer:'.length))
    return layer && index.layerParts.has(layer.id)
      ? { id, name: layer.label, type: 'layer', layer: layer.id }
      : null
  }
  const structure = index.byId.get(id)
  const first = index.ownParts(id)[0]
  if (!structure || !first) return null
  return {
    id,
    name: structure.name,
    latin: structure.latin,
    type: structure.mesh ? 'part' : 'group',
    layer: index.layers.get(first),
    side: structure.side,
    parts: index.ownParts(id).length,
  }
}

function ResultRow({ result, active, optionId, onChoose }) {
  const detail =
    result.type === 'layer'
      ? 'Layer'
      : result.type === 'group'
        ? `${result.parts} parts`
        : (SIDE_LABELS[result.side] ?? '')
  return (
    <div
      id={optionId}
      role="option"
      aria-selected={active}
      className="flex cursor-pointer items-center gap-3 rounded-control px-3 py-2 aria-selected:bg-panel-2 hover:bg-panel-2"
      onMouseDown={(event) => {
        event.preventDefault()
        onChoose(result)
      }}
    >
      <div className="min-w-0 flex-1">
        <p className="truncate text-ui text-text">{result.name}</p>
        {result.latin && (
          <p className="truncate font-serif text-small text-text-muted italic">{result.latin}</p>
        )}
      </div>
      {result.body && (
        <span className="shrink-0 rounded-badge border border-line-2 px-1.5 text-micro text-text-body">
          {BODY_LABELS[result.body]}
        </span>
      )}
      {detail && <span className="shrink-0 text-micro text-text-muted">{detail}</span>}
    </div>
  )
}

function Results({
  listId,
  groups,
  flat,
  active,
  query,
  filter,
  layers,
  setFilter,
  onChoose,
  ready,
  recent,
  suggested,
}) {
  const optionId = (index) => `${listId}-option-${index}`
  // Where each group starts in the flat list that the arrow keys move through.
  const starts = []
  let count = 0
  for (const group of groups) {
    starts.push(count)
    count += group.results.length
  }

  if (!ready) {
    return <p className="px-3 py-4 text-small text-text-muted">Preparing search…</p>
  }

  if (!query.trim()) {
    if (!recent.length) {
      return (
        <p className="px-3 py-4 text-small text-text-muted">
          Type a part, a Latin name or a system, for example “femur”, “os femoris” or “heart”.
        </p>
      )
    }
    return (
      <div role="group" aria-label="Recent searches">
        <p className="px-3 pt-3 pb-1 text-micro font-medium text-text-muted uppercase">Recent</p>
        {recent.map((result, i) => (
          <ResultRow
            key={result.id}
            result={result}
            active={i === active}
            optionId={optionId(i)}
            onChoose={onChoose}
          />
        ))}
      </div>
    )
  }

  if (!flat.length) {
    return (
      <div className="px-3 py-4">
        <p className="text-small text-text-muted">No match. Try the Latin name or a system.</p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {suggested.map((id) => (
            <button
              key={id}
              type="button"
              className="flex h-9 items-center gap-1.5 rounded-full bg-panel-2 px-3 text-small text-text-body hover:text-text md:h-8"
              onMouseDown={(event) => {
                event.preventDefault()
                onChoose({ id: `layer:${id}`, name: layerLabel(id), type: 'layer', layer: id })
              }}
            >
              <span aria-hidden="true" className={`size-2 rounded-full ${layerDot(id)}`} />
              {layerLabel(id)}
            </button>
          ))}
        </div>
      </div>
    )
  }

  return (
    <>
      {layers.length > 1 && (
        <div
          role="group"
          aria-label="Filter by system"
          className="flex flex-wrap gap-1.5 px-3 pt-3"
        >
          {[null, ...layers.slice(0, 8)].map((id) => (
            <button
              key={id ?? 'all'}
              type="button"
              aria-pressed={filter === id}
              className="flex h-9 items-center gap-1.5 rounded-full border border-line-2 px-2.5 text-micro text-text-muted hover:text-text aria-pressed:border-accent aria-pressed:bg-accent-soft aria-pressed:text-accent md:h-7"
              onMouseDown={(event) => {
                event.preventDefault()
                setFilter(id)
              }}
            >
              {id && <span aria-hidden="true" className={`size-2 rounded-full ${layerDot(id)}`} />}
              {id ? layerLabel(id) : 'All'}
            </button>
          ))}
        </div>
      )}
      {groups.map((group, groupIndex) => (
        <div key={group.layer} role="group" aria-label={layerLabel(group.layer) || 'Other'}>
          <p className="flex items-center gap-2 px-3 pt-3 pb-1 text-micro font-medium text-text-muted uppercase">
            <span aria-hidden="true" className={`size-2 rounded-full ${layerDot(group.layer)}`} />
            {layerLabel(group.layer) || 'Other'}
          </p>
          {group.results.map((result, i) => (
            <ResultRow
              key={result.id}
              result={result}
              active={starts[groupIndex] + i === active}
              optionId={optionId(starts[groupIndex] + i)}
              onChoose={onChoose}
            />
          ))}
        </div>
      ))}
    </>
  )
}

export default function SearchBox() {
  const index = useViewer((state) => state.index)
  const other = useViewer((state) => otherBody(state.body))
  const otherIndex = useViewer((state) => state.indexes[otherBody(state.body)])
  const wide = useMediaQuery('(min-width: 768px)')
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [filter, setFilter] = useState(null)
  const [active, setActive] = useState(0)
  // One search per body, by its index, made when it is first needed.
  const [searches, setSearches] = useState(() => new Map())
  const [recentIds, setRecentIds] = useState(loadRecent)
  const building = useRef(new Set())
  const input = useRef(null)
  const listId = useId()

  const search = searches.get(index)
  const otherSearch = searches.get(otherIndex)

  // The other body's search follows once this one's is ready, so it never holds it up.
  const prepare = () => {
    const next = search ? otherIndex : index
    if (!next || building.current.has(next)) return
    building.current.add(next)
    createSearch(next).then((made) => setSearches((map) => new Map(map).set(next, made)))
  }

  const { groups, layers } = useMemo(() => {
    if (!search) return { groups: [], layers: [] }
    const extra = otherSearch && {
      body: other,
      search: otherSearch,
      isHere: (id) => index.partsUnder(id).length > 0,
    }
    return runSearch(search, query, filter, extra)
  }, [search, otherSearch, other, index, query, filter])
  const recent = useMemo(() => {
    if (!index) return []
    const inOther = (id) => {
      const result = otherIndex && !id.startsWith('layer:') ? recentResult(otherIndex, id) : null
      return result && { ...result, body: other }
    }
    return recentIds.map((id) => recentResult(index, id) ?? inOther(id)).filter(Boolean)
  }, [index, otherIndex, other, recentIds])
  const flat = query.trim() ? groups.flatMap((group) => group.results) : recent

  const close = () => {
    setOpen(false)
    setQuery('')
    setFilter(null)
    input.current?.blur()
  }

  const choose = (result) => {
    useViewer.getState().showStructure(result.id, result.body)
    setRecentIds(saveRecent(result.id))
    close()
  }

  // "/" opens the search from anywhere except a text field.
  useEffect(() => {
    const onKey = (event) => {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return
      if (event.target.closest?.('input, textarea, select, [contenteditable="true"]')) return
      event.preventDefault()
      setOpen(true)
      setTimeout(() => input.current?.focus(), 0)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    if (open) prepare()
  })

  // The parts of the other body are read in the background once the search is used.
  useEffect(() => {
    if (open && index) useViewer.getState().loadIndex(other)
  }, [open, index, other])

  const onKeyDown = (event) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActive((value) => Math.min(flat.length - 1, value + 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActive((value) => Math.max(0, value - 1))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      if (flat[active]) choose(flat[active])
    } else if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      close()
    }
  }

  const field = (
    <div className="relative flex-1">
      <IconSearch
        size={18}
        stroke={1.5}
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-text-muted"
      />
      <input
        ref={input}
        type="search"
        role="combobox"
        aria-label="Search parts, Latin names or systems"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && flat[active] ? `${listId}-option-${active}` : undefined}
        placeholder="Search parts, Latin names, systems"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value)
          setActive(0)
          setFilter(null)
          setOpen(true)
        }}
        onFocus={() => {
          setOpen(true)
          prepare()
        }}
        onBlur={() => {
          if (wide) setOpen(false)
        }}
        onKeyDown={onKeyDown}
        className="h-[42px] w-full rounded-control border border-line-2 bg-panel-2 pr-10 pl-10 text-ui text-text placeholder:text-text-muted"
      />
      {wide && (
        <kbd className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 rounded-badge border border-line-2 px-1.5 text-micro text-text-muted">
          /
        </kbd>
      )}
    </div>
  )

  const results = (
    <Results
      listId={listId}
      groups={groups}
      flat={flat}
      active={active}
      query={query}
      filter={filter}
      layers={layers}
      setFilter={(id) => {
        setFilter(id)
        setActive(0)
      }}
      onChoose={choose}
      ready={Boolean(search)}
      recent={recent}
      suggested={SUGGESTED_LAYERS.filter((id) => index?.layerParts.has(id))}
    />
  )

  if (wide) {
    return (
      <div className="relative w-[min(440px,40vw)] xl:max-2xl:w-100">
        {field}
        {open && (
          <div
            id={listId}
            role="listbox"
            aria-label="Search results"
            className="glass absolute top-12 right-0 left-0 z-30 max-h-[70vh] overflow-y-auto rounded-card p-1"
          >
            {results}
          </div>
        )}
      </div>
    )
  }

  // Phones: a search button that opens a full-screen search.
  return (
    <>
      <button
        type="button"
        aria-label="Search"
        className={iconButton}
        onClick={() => {
          setOpen(true)
          setTimeout(() => input.current?.focus(), 0)
        }}
      >
        <IconSearch size={20} stroke={1.5} aria-hidden="true" />
      </button>
      {open && (
        <div role="dialog" aria-label="Search" className="fixed inset-0 z-50 flex flex-col bg-bg">
          <div className="flex items-center gap-2 border-b border-line bg-panel p-3">
            <button type="button" aria-label="Close search" className={iconButton} onClick={close}>
              <IconArrowLeft size={20} stroke={1.5} aria-hidden="true" />
            </button>
            {field}
          </div>
          <div
            id={listId}
            role="listbox"
            aria-label="Search results"
            className="flex-1 overflow-y-auto p-1"
          >
            {results}
          </div>
        </div>
      )}
    </>
  )
}
