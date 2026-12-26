import { SideFrame } from '../Frames.jsx'
import CardsCard from './CardsCard.jsx'
import { useCards } from './cardsState.js'

/** The flashcards in the details column. Phones have them on the 3D view (see CardsStage.jsx). */
export default function CardsSide() {
  const title = useCards((state) => state.deck?.title)
  return (
    <SideFrame label="Flashcards" title={title ?? 'Choose a deck'}>
      <CardsCard />
    </SideFrame>
  )
}
