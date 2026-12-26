// Gives someone their library and progress as a file.
import { useProgress, plainProgress } from '../study/progress.js'
import { writeLibraryFile } from './library.js'
import { plainLibrary, useLibrary } from './store.js'

const NAME = 'anatomyoverview-library.json'

/** Downloads everything and returns the name of the file. */
export function downloadLibrary() {
  const progress = plainProgress(useProgress.getState())
  const text = writeLibraryFile(plainLibrary(useLibrary.getState()), progress)
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = NAME
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return NAME
}
