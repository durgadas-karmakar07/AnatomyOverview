// The skin tone of both bodies, from light to dark.
import { SKIN_TONES } from '../viewer/colours.js'
import { useViewer } from '../viewer/store.js'

const TRACK = `linear-gradient(to right, ${SKIN_TONES.join(', ')})`

export default function SkinTone() {
  const tone = useViewer((state) => state.skinTone)
  const setSkinTone = useViewer((state) => state.setSkinTone)
  return (
    <label className="mt-1 flex items-center gap-3 pl-9">
      <span className="text-micro text-text-muted">Tone</span>
      <input
        type="range"
        min="0"
        max={SKIN_TONES.length - 1}
        step="1"
        value={tone}
        aria-label="Skin tone, from light to dark"
        aria-valuetext={`Tone ${tone + 1} of ${SKIN_TONES.length}`}
        onChange={(event) => setSkinTone(Number(event.target.value))}
        style={{ '--track': TRACK, '--thumb': SKIN_TONES[tone] }}
        className="tone-slider h-6 min-w-0 flex-1"
      />
    </label>
  )
}
