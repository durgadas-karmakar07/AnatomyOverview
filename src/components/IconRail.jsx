// From 768 to 1279 px the layers panel folds into this 64 px rail. Each button opens the
// panel on its tab as a drawer over the 3D view; pressing it again closes the drawer.
import { IconListTree, IconStack2, IconVirus } from '@tabler/icons-react'

const ITEMS = [
  { id: 'layers', label: 'Layers', icon: IconStack2 },
  { id: 'parts', label: 'Parts', icon: IconListTree },
  { id: 'diseases', label: 'Diseases', icon: IconVirus },
]

/** `quiet` keeps the buttons away while a quiz runs: the panels would give the answers. */
export default function IconRail({ panel, onOpen, quiet }) {
  return (
    <nav
      aria-label="Panels"
      className="hidden flex-col items-center gap-1 border-r border-line bg-panel py-3 md:flex xl:hidden"
    >
      {ITEMS.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          type="button"
          disabled={quiet}
          aria-expanded={panel === id}
          className="flex w-14 flex-col items-center gap-1 rounded-control py-2 text-micro text-text-muted transition-[background-color,color,transform] duration-(--duration-fast) ease-standard hover:bg-panel-2 hover:text-text active:scale-[0.97] disabled:pointer-events-none disabled:opacity-40 aria-expanded:bg-accent-soft aria-expanded:text-accent"
          onClick={(event) => onOpen(id, event.currentTarget)}
        >
          <Icon size={20} stroke={1.5} aria-hidden="true" />
          {label}
        </button>
      ))}
    </nav>
  )
}
