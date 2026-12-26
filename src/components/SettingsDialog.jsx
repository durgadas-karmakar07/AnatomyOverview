// Settings: theme, 3D quality, label size, motion and the depth of the text.
import { useId } from 'react'
import { LABEL_SIZES, MOTIONS, THEMES, useSettings } from '../lib/settings.js'
import { QUALITY_OPTIONS } from '../viewer/quality.js'
import { useViewer } from '../viewer/store.js'
import Dialog from './Dialog.jsx'
import { primaryButton, segment } from './ui.js'

const DEPTHS = [
  { id: 'basic', label: 'Basic' },
  { id: 'mbbs', label: 'MBBS' },
]

function Choice({ label, hint, options, value, onChange }) {
  const id = useId()
  return (
    <div className="border-b border-line py-4 first:pt-0 last:border-0 last:pb-0">
      <p id={id} className="text-ui font-medium text-text">
        {label}
      </p>
      <p className="mt-0.5 text-small text-text-muted">{hint}</p>
      <div
        role="group"
        aria-labelledby={id}
        className="mt-3 flex gap-1 rounded-control border border-line-2 bg-panel-2 p-1"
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
    </div>
  )
}

export default function SettingsDialog({ onClose }) {
  const { theme, labels, motion, change } = useSettings()
  const quality = useViewer((state) => state.quality)
  const setQuality = useViewer((state) => state.setQuality)
  const studyMode = useViewer((state) => state.studyMode)
  const setStudyMode = useViewer((state) => state.setStudyMode)

  return (
    <Dialog
      title="Settings"
      onClose={onClose}
      footer={
        <button type="button" className={primaryButton} onClick={onClose}>
          Close
        </button>
      }
    >
      <Choice
        label="Theme"
        hint="System follows the light or dark setting of your device."
        options={THEMES}
        value={theme}
        onChange={(value) => change('theme', value)}
      />
      <Choice
        label="3D quality"
        hint="Low is for phones and older computers. High needs a good graphics chip."
        options={QUALITY_OPTIONS}
        value={quality}
        onChange={setQuality}
      />
      <Choice
        label="Labels in the 3D view"
        hint="The size of the names you pin to parts."
        options={LABEL_SIZES}
        value={labels}
        onChange={(value) => change('labels', value)}
      />
      <Choice
        label="Motion"
        hint="Less: the camera jumps instead of flying, and nothing pulses."
        options={MOTIONS}
        value={motion}
        onChange={(value) => change('motion', value)}
      />
      <Choice
        label="Depth of the text"
        hint="Basic uses plain words. MBBS is the full text with Latin names."
        options={DEPTHS}
        value={studyMode}
        onChange={setStudyMode}
      />
    </Dialog>
  )
}
