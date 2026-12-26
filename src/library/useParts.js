// Names of saved parts for the Library page: read from the list of the man and, for parts only
// she has, from the woman's.
import { useEffect, useState } from 'react'
import { fetchIndex } from '../viewer/data.js'

/** Until the lists are there, and for parts that are gone, the id is written as words. */
const wordsOf = (id) => {
  const text = id.replaceAll('-', ' ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** @returns {(id: string) => { id, name, latin, side, layer, body }} */
export function useParts(ids) {
  const [lists, setLists] = useState({})
  const lacks = (body) => !lists[body]
  const wanted = ids.length > 0
  const gaps = Boolean(lists.man) && ids.some((id) => !lists.man.byId.has(id))
  const next = wanted && lacks('man') ? 'man' : gaps && lacks('woman') ? 'woman' : null

  useEffect(() => {
    if (!next) return
    let current = true
    fetchIndex(next).then(
      (index) => current && setLists((before) => ({ ...before, [next]: index })),
      () => {},
    )
    return () => {
      current = false
    }
  }, [next])

  return (id) => {
    const body =
      !lists.man || lists.man.byId.has(id) || !lists.woman?.byId.has(id) ? 'man' : 'woman'
    const part = lists[body]?.byId.get(id)
    return {
      id,
      name: part?.name ?? wordsOf(id),
      latin: part?.latin ?? null,
      side: part?.side ?? null,
      layer: lists[body]?.layers.get(id) ?? null,
      body,
    }
  }
}
