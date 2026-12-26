// The photo of a Google account, or the first letter of the name when there is none.
import { useState } from 'react'

export default function Avatar({ account, className = 'size-7' }) {
  const [failed, setFailed] = useState(false)
  if (account.photo && !failed) {
    return (
      <img
        src={account.photo}
        alt=""
        referrerPolicy="no-referrer"
        className={`${className} shrink-0 rounded-full bg-panel-2 object-cover`}
        onError={() => setFailed(true)}
      />
    )
  }
  const [letter = '?'] = account.name || account.email
  return (
    <span
      aria-hidden="true"
      className={`${className} grid shrink-0 place-items-center rounded-full bg-accent-soft font-medium text-accent`}
    >
      {letter.toUpperCase()}
    </span>
  )
}
