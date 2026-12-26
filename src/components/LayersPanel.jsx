import {
  IconAlertTriangle,
  IconBandage,
  IconBone,
  IconBowlSpoon,
  IconBrain,
  IconCircleDot,
  IconCircles,
  IconDna,
  IconDroplet,
  IconDropletHalf2,
  IconEye,
  IconEyeOff,
  IconFilter,
  IconFlask,
  IconHeart,
  IconLink,
  IconLungs,
  IconPin,
  IconStretching,
  IconTopologyStar3,
  IconUser,
  IconX,
} from '@tabler/icons-react'
import { useState } from 'react'
import { LAYERS, LAYER_GROUPS } from '../viewer/layers.js'
import { QUALITY_OPTIONS } from '../viewer/quality.js'
import { useViewer } from '../viewer/store.js'
import DiseasesList from './DiseasesList.jsx'
import { layerTile } from './labels.js'
import PartsTree from './PartsTree.jsx'
import SkinTone from './SkinTone.jsx'
import { iconButton, segment } from './ui.js'

// One fixed icon per layer (design system, section 8).
const LAYER_ICONS = {
  skin: IconUser,
  fasciae: IconBandage,
  muscles: IconStretching,
  attachments: IconPin,
  tendons: IconLink,
  joints: IconCircleDot,
  skeleton: IconBone,
  arteries: IconDroplet,
  veins: IconDropletHalf2,
  lymphatic: IconCircles,
  nerves: IconTopologyStar3,
  brain: IconBrain,
  sense: IconEye,
  respiratory: IconLungs,
  heart: IconHeart,
  digestive: IconBowlSpoon,
  urinary: IconFilter,
  reproductive: IconDna,
  endocrine: IconFlask,
}

const SIDE_OPTIONS = [
  { id: 'both', label: 'Both' },
  { id: 'left', label: 'Left' },
  { id: 'right', label: 'Right' },
]

function LayerStatus({ layer }) {
  const download = useViewer((state) => state.systems[layer.system])
  const parts = useViewer((state) => state.index?.layerParts.get(layer.id))
  const loadLayer = useViewer((state) => state.loadLayer)
  const ready = useViewer((state) => state.index !== null)

  if (ready && !parts) return <span>Not in this model</span>
  if (download?.status === 'loading') {
    return <span>Loading {Math.round(download.progress * 100)}%</span>
  }
  if (download?.status === 'error') {
    return (
      <span className="flex items-center gap-1 text-danger">
        <IconAlertTriangle size={14} stroke={1.5} aria-hidden="true" />
        Couldn&apos;t load.
        <button
          type="button"
          className="rounded-badge underline underline-offset-2 hover:text-text"
          onClick={() => loadLayer(layer.id)}
        >
          Try again
        </button>
      </span>
    )
  }
  return <span>{parts ? `${parts.toLocaleString('en')} parts` : ' '}</span>
}

function LayerRow({ layer }) {
  const state = useViewer((viewer) => viewer.layers[layer.id])
  const soloed = useViewer((viewer) => viewer.solo?.key === layer.id)
  const setLayerVisible = useViewer((viewer) => viewer.setLayerVisible)
  const setLayerOpacity = useViewer((viewer) => viewer.setLayerOpacity)
  const toggleSolo = useViewer((viewer) => viewer.toggleSolo)
  // A body can lack a whole layer: its row stays in place, switched off.
  const missing = useViewer((viewer) => viewer.index && !viewer.index.layerParts.has(layer.id))
  const Icon = LAYER_ICONS[layer.id]
  const percent = Math.round(state.opacity * 100)

  return (
    <li className="py-2">
      <div className="flex items-center gap-1.5">
        <span
          aria-hidden="true"
          className={`grid size-7 shrink-0 place-items-center rounded-badge ${layerTile(layer.id)} ${missing ? 'opacity-40' : ''}`}
        >
          <Icon size={16} stroke={1.5} />
        </span>
        <div className="min-w-0 flex-1">
          <p
            className={`text-ui xl:text-body xl:leading-5 ${missing ? 'text-text-muted' : 'text-text'}`}
          >
            {layer.label}
          </p>
          <p className="text-micro text-text-muted">
            <LayerStatus layer={layer} />
          </p>
        </div>
        <button
          type="button"
          aria-pressed={soloed}
          aria-label={`Show only ${layer.label}`}
          title="Show only this layer"
          disabled={missing}
          className="h-11 shrink-0 rounded-full border border-line-2 px-1.5 text-micro text-text-muted transition-colors duration-(--duration-fast) hover:text-text disabled:pointer-events-none disabled:opacity-40 aria-pressed:border-accent aria-pressed:bg-accent-soft aria-pressed:text-accent md:h-7"
          onClick={() => toggleSolo(layer.id)}
        >
          Solo
        </button>
        <button
          type="button"
          aria-pressed={state.visible && !missing}
          aria-label={`Show ${layer.label}`}
          title={state.visible ? 'Hide layer' : 'Show layer'}
          disabled={missing}
          className={`${iconButton} disabled:pointer-events-none disabled:opacity-40 aria-pressed:text-text`}
          onClick={() => setLayerVisible(layer.id, !state.visible)}
        >
          {state.visible && !missing ? (
            <IconEye size={18} stroke={1.5} aria-hidden="true" />
          ) : (
            <IconEyeOff size={18} stroke={1.5} aria-hidden="true" className="text-text-dim" />
          )}
        </button>
      </div>
      {state.visible && !missing && (
        <label className="mt-1 flex items-center gap-3 pl-9">
          <span className="sr-only">Opacity of {layer.label}</span>
          <input
            type="range"
            min="0"
            max="100"
            step="5"
            value={percent}
            onChange={(event) => setLayerOpacity(layer.id, Number(event.target.value) / 100)}
            className="h-6 min-w-0 flex-1 accent-accent"
          />
          <span className="w-9 text-right text-micro text-text-muted">{percent}%</span>
        </label>
      )}
      {layer.id === 'skin' && state.visible && !missing && <SkinTone />}
    </li>
  )
}

function LayerSection({ group, idPrefix }) {
  const key = `group:${group.id}`
  const soloed = useViewer((viewer) => viewer.solo?.key === key)
  const toggleSolo = useViewer((viewer) => viewer.toggleSolo)
  const layers = LAYERS.filter((layer) => layer.group === group.id)
  const headingId = `${idPrefix}-layers-${group.id}`

  return (
    <section aria-labelledby={headingId} className="mt-3 first:mt-1">
      <div className="flex items-center justify-between gap-2">
        <h3 id={headingId} className="text-micro font-medium text-text-muted uppercase">
          {group.label}
        </h3>
        <button
          type="button"
          aria-pressed={soloed}
          className="h-11 shrink-0 rounded-full px-2 text-micro whitespace-nowrap text-accent hover:underline aria-pressed:bg-accent-soft md:h-7"
          onClick={() =>
            toggleSolo(
              key,
              layers.map((layer) => layer.id),
            )
          }
        >
          {soloed ? 'Show all again' : 'Only these'}
        </button>
      </div>
      <ul className="divide-y divide-line">
        {layers.map((layer) => (
          <LayerRow key={layer.id} layer={layer} />
        ))}
      </ul>
    </section>
  )
}

function Segmented({ labelId, label, options, value, onChange }) {
  return (
    <>
      <p id={labelId} className="text-section text-text-muted uppercase">
        {label}
      </p>
      <div
        role="group"
        aria-labelledby={labelId}
        className="mt-2 flex gap-1 rounded-control border border-line-2 bg-panel-2 p-1"
      >
        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            aria-pressed={value === option.id}
            className={segment}
            onClick={() => onChange(option.id)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </>
  )
}

function Settings({ idPrefix }) {
  const side = useViewer((state) => state.side)
  const setSide = useViewer((state) => state.setSide)
  const quality = useViewer((state) => state.quality)
  const variant = useViewer((state) => state.variant)
  const setQuality = useViewer((state) => state.setQuality)

  return (
    <div className="space-y-3 border-t border-line pt-3">
      <div>
        <Segmented
          labelId={`${idPrefix}-side`}
          label="Body side"
          options={SIDE_OPTIONS}
          value={side}
          onChange={setSide}
        />
      </div>
      <div>
        <Segmented
          labelId={`${idPrefix}-quality`}
          label="3D quality"
          options={QUALITY_OPTIONS}
          value={quality}
          onChange={setQuality}
        />
        <p className="mt-1.5 text-small text-text-muted">
          {variant === 'phone' ? 'Light models, made for phones.' : 'Detailed models.'}
        </p>
      </div>
    </div>
  )
}

const TABS = [
  { id: 'layers', label: 'Layers' },
  { id: 'parts', label: 'Parts' },
  { id: 'diseases', label: 'Diseases' },
]

/** `tab` and `onTabChange` are optional: without them the panel keeps its own tab. */
export default function LayersPanel({
  tab: chosenTab,
  onTabChange,
  onClose,
  closeRef,
  idPrefix = 'panel',
}) {
  const indexStatus = useViewer((state) => state.indexStatus)
  const start = useViewer((state) => state.start)
  const [ownTab, setOwnTab] = useState('layers')
  const tab = chosenTab ?? ownTab
  const setTab = onTabChange ?? setOwnTab

  const onTabKey = (event) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
    event.preventDefault()
    const step = event.key === 'ArrowRight' ? 1 : TABS.length - 1
    const next = TABS[(TABS.findIndex((item) => item.id === tab) + step) % TABS.length].id
    setTab(next)
    document.getElementById(`${idPrefix}-tab-${next}`)?.focus()
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex min-h-9 items-center justify-between gap-2">
        <div role="tablist" aria-label="Body" className="flex gap-1" onKeyDown={onTabKey}>
          {TABS.map((item) => (
            <button
              key={item.id}
              id={`${idPrefix}-tab-${item.id}`}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              aria-controls={`${idPrefix}-panel-${item.id}`}
              tabIndex={tab === item.id ? 0 : -1}
              className="h-11 rounded-control px-2 text-section text-text-muted uppercase hover:text-text aria-selected:bg-panel-2 aria-selected:text-text md:h-8"
              onClick={() => setTab(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
        {onClose && (
          <button
            ref={closeRef}
            type="button"
            aria-label="Close layers"
            className={iconButton}
            onClick={onClose}
          >
            <IconX size={18} stroke={1.5} aria-hidden="true" />
          </button>
        )}
      </div>
      {indexStatus === 'error' ? (
        <p className="mt-3 text-small text-text-muted">
          Couldn&apos;t load the list of body parts. Check your connection and{' '}
          <button type="button" className="text-accent underline" onClick={start}>
            try again
          </button>
          .
        </p>
      ) : tab === 'layers' ? (
        <div
          id={`${idPrefix}-panel-layers`}
          role="tabpanel"
          aria-labelledby={`${idPrefix}-tab-layers`}
          className="relative -mr-2 min-h-0 flex-1 overflow-y-auto pr-2 pb-2"
        >
          {LAYER_GROUPS.map((group) => (
            <LayerSection key={group.id} group={group} idPrefix={idPrefix} />
          ))}
        </div>
      ) : tab === 'diseases' ? (
        <div
          id={`${idPrefix}-panel-diseases`}
          role="tabpanel"
          aria-labelledby={`${idPrefix}-tab-diseases`}
          className="flex min-h-0 flex-1 flex-col"
        >
          <DiseasesList onChosen={onClose} />
        </div>
      ) : (
        <div
          id={`${idPrefix}-panel-parts`}
          role="tabpanel"
          aria-labelledby={`${idPrefix}-tab-parts`}
          className="flex min-h-0 flex-1 flex-col"
        >
          <PartsTree />
        </div>
      )}
      {tab === 'layers' && <Settings idPrefix={idPrefix} />}
    </div>
  )
}
