// The floating toolbar: Isolate, Ghost, Hide, Unhide all, Multi-select, Label, Undo and Redo.
import {
  IconArtboard,
  IconArrowBackUp,
  IconArrowForwardUp,
  IconEye,
  IconEyeOff,
  IconFocus2,
  IconGhost2,
  IconSquaresSelected,
  IconTag,
} from '@tabler/icons-react'
import { useViewer } from '../viewer/store.js'

const toolClass =
  'inline-flex h-11 min-w-11 items-center justify-center gap-2 rounded-card px-2.5 text-ui whitespace-nowrap text-text-body transition-[background-color,color,transform] duration-(--duration-fast) ease-standard hover:bg-panel-2 hover:text-text active:scale-[0.97] disabled:pointer-events-none disabled:opacity-40 aria-pressed:bg-accent-soft aria-pressed:text-accent md:h-9 md:min-w-9'

// From 1024 to 1399 px the details column leaves the 3D view too narrow for every label.
const LABEL = {
  always: 'sr-only md:not-sr-only md:whitespace-nowrap',
  roomy:
    'sr-only md:not-sr-only md:whitespace-nowrap lg:sr-only min-[1400px]:not-sr-only min-[1400px]:whitespace-nowrap',
  never: 'sr-only',
}

function Tool({
  icon: Icon,
  label,
  shortcut,
  pressed,
  disabled,
  onClick,
  labelShown = 'always',
  className = '',
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      disabled={disabled}
      title={shortcut ? `${label} (${shortcut})` : label}
      className={`${toolClass} ${className}`}
      onClick={onClick}
    >
      <Icon size={18} stroke={1.5} aria-hidden="true" />
      <span className={LABEL[labelShown]}>{label}</span>
    </button>
  )
}

export default function ToolBar() {
  const hasSelection = useViewer((state) => state.selectedIds.length > 0)
  const focus = useViewer((state) => state.focus)
  const hiddenCount = useViewer((state) => state.hidden.length)
  const multiSelect = useViewer((state) => state.multiSelect)
  const pinned = useViewer((state) => state.pinned)
  const labelled = useViewer(
    (state) =>
      state.labelsShown &&
      state.selectedIds.length > 0 &&
      state.selectedIds.every((id) => state.pinned.includes(id)),
  )
  const canUndo = useViewer((state) => state.past.length > 0)
  const canRedo = useViewer((state) => state.future.length > 0)
  const viewer = useViewer.getState

  return (
    <div
      role="toolbar"
      aria-label="Tools"
      className="glass pointer-events-auto absolute inset-x-3 bottom-[76px] flex items-center justify-center gap-0.5 rounded-float p-1 md:inset-x-auto md:bottom-[18px] md:left-1/2 md:-translate-x-1/2"
    >
      <Tool
        icon={IconFocus2}
        label="Isolate"
        shortcut="I"
        pressed={focus?.mode === 'isolate'}
        disabled={!hasSelection && focus?.mode !== 'isolate'}
        onClick={() => viewer().toggleIsolate()}
      />
      <Tool
        icon={IconGhost2}
        label="Ghost"
        shortcut="G"
        pressed={focus?.mode === 'ghost'}
        disabled={!hasSelection && focus?.mode !== 'ghost'}
        onClick={() => viewer().toggleGhost()}
      />
      <Tool
        icon={IconEyeOff}
        label="Hide"
        shortcut="H"
        disabled={!hasSelection}
        onClick={() => viewer().hideSelected()}
      />
      <Tool
        icon={IconEye}
        label={hiddenCount ? `Unhide all (${hiddenCount})` : 'Unhide all'}
        labelShown="roomy"
        disabled={!hiddenCount}
        onClick={() => viewer().unhideAll()}
      />
      <Tool
        icon={IconSquaresSelected}
        label="Multi-select"
        shortcut="Shift + click"
        labelShown="roomy"
        pressed={multiSelect}
        onClick={() => viewer().setMultiSelect(!multiSelect)}
      />
      {/* Phones have this button on the card of the selected part. */}
      <Tool
        icon={IconTag}
        label={hasSelection || !pinned.length ? 'Label' : 'Show or hide labels'}
        shortcut="L"
        labelShown="never"
        className="max-md:hidden"
        pressed={labelled}
        disabled={!hasSelection && !pinned.length}
        onClick={() => viewer().toggleLabels()}
      />
      <Tool
        icon={IconArtboard}
        label="Diagram"
        shortcut="D"
        labelShown="never"
        className="max-md:hidden"
        onClick={() => viewer().openActivity('diagram')}
      />
      <span aria-hidden="true" className="mx-1 h-6 w-px bg-line-2" />
      <Tool
        icon={IconArrowBackUp}
        label="Undo"
        shortcut="Ctrl + Z"
        labelShown="never"
        disabled={!canUndo}
        onClick={() => viewer().undo()}
      />
      <Tool
        icon={IconArrowForwardUp}
        label="Redo"
        shortcut="Ctrl + Y"
        labelShown="never"
        disabled={!canRedo}
        onClick={() => viewer().redo()}
      />
    </div>
  )
}
