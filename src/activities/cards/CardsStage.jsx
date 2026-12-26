// Runs the flashcards in the 3D view. On phones the card stands at the foot of the view.
import { useEffect } from 'react'
import { useViewer } from '../../viewer/store.js'
import { StageFrame } from '../Frames.jsx'
import { onPlainKey } from '../keys.js'
import CardsCard from './CardsCard.jsx'
import { useCards } from './cardsState.js'

/** Space or Enter turns the card, 1 is "Not yet" and 2 "I knew it". */
function onKey({ key, target }) {
  const { phase, tell, answer } = useCards.getState()
  if (phase === 'ask' && (key === ' ' || key === 'Enter')) {
    if (target.closest?.('button, a')) return false
    tell()
    return true
  }
  if (phase !== 'told' || !['1', '2'].includes(key)) return false
  answer(key === '2')
  return true
}

export default function CardsStage() {
  const place = useViewer((state) => state.activity?.at)
  const index = useViewer((state) => state.index)
  const title = useCards((state) => state.deck?.title)

  useEffect(() => {
    if (index) useCards.getState().choose(place)
  }, [place, index])
  useEffect(() => onPlainKey(onKey), [])
  // A click on the body must not open the text with the answer.
  useEffect(
    () =>
      useViewer.subscribe(({ selectedId, select }) => {
        if (selectedId) select(null)
      }),
    [],
  )

  return (
    <StageFrame label="Flashcards" title={title}>
      <CardsCard />
    </StageFrame>
  )
}
