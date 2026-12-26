// Shared class names for buttons, so every control has the same states.

/** 44 px on phones, 36 px from tablet width up. */
export const iconButton =
  'grid size-11 shrink-0 place-items-center rounded-control text-text-body transition-[background-color,color,transform] duration-(--duration-fast) ease-standard hover:bg-panel-2 hover:text-text active:scale-[0.97] md:size-9'

export const textButton =
  'inline-flex h-11 items-center gap-2 rounded-control border border-line-2 px-3 text-ui text-text-body transition-[background-color,color,border-color,transform] duration-(--duration-fast) ease-standard hover:border-text-dim hover:bg-panel-2 hover:text-text active:scale-[0.97] md:h-9'

/** Accent fill; brightens on hover and presses to 0.97. */
export const primaryButton =
  'inline-flex h-11 items-center gap-2 rounded-control bg-accent px-4 text-ui font-medium text-accent-ink transition-[filter,transform] duration-(--duration-fast) ease-standard hover:brightness-108 active:scale-[0.97]'

/** For what can't be undone. */
export const dangerButton =
  'inline-flex h-11 items-center gap-2 rounded-control border border-danger px-3 text-ui text-danger transition-[background-color,transform] duration-(--duration-fast) ease-standard hover:bg-danger/10 active:scale-[0.97] md:h-9'

/** One option of a segmented switch; aria-pressed marks the chosen one. */
export const segment =
  'h-11 flex-1 rounded-[8px] px-3 text-ui text-text-muted transition-[background-color,color] duration-(--duration-base) ease-standard hover:text-text aria-pressed:bg-accent-soft aria-pressed:text-accent md:h-8'

/** A line to type in. */
export const field =
  'h-11 w-full rounded-control border border-line-2 bg-panel-2 px-3 text-ui text-text placeholder:text-text-muted'
