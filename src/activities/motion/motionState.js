// Where the animation stands and how it plays. The 3D view moves it on while it plays.
import { create } from 'zustand'
import { lessMotion } from '../../lib/settings.js'

export const SPEEDS = [1, 0.5, 0.25, 2]

export const useMotion = create((set) => ({
  /** Place within one round of the animation, from 0 to 1, and all rounds since the start. */
  share: 0,
  turns: 0,
  playing: true,
  speed: 1,
  /** The heart: its walls are glass, so that the valves and the blood can be seen. */
  inside: false,

  /** Starts an animation; it stands still for people who want less motion. */
  start: (slow) =>
    set({ share: 0, turns: 0, playing: !lessMotion(), speed: slow ? 0.5 : 1, inside: false }),
  pass: (rounds) =>
    set((state) => {
      const turns = state.turns + rounds
      return { turns, share: turns % 1 }
    }),
  goTo: (share) =>
    set((state) => ({ share, turns: Math.floor(state.turns) + share, playing: false })),
  toggle: () => set((state) => ({ playing: !state.playing })),
  nextSpeed: () =>
    set((state) => ({ speed: SPEEDS[(SPEEDS.indexOf(state.speed) + 1) % SPEEDS.length] })),
  toggleInside: () => set((state) => ({ inside: !state.inside })),
}))
