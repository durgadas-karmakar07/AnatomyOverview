// Home at "/" and the 3D atlas at "/explore". Views shared before Home existed
// were written as "/#v=1&…", so a view in the address on any other page opens the atlas.
// Any other address shows the "not found" page.

export const EXPLORE_PATH = '/explore'

/** Which page an address shows, and the address to switch to without a reload, if any. */
export function pageFor({ pathname, hash }) {
  const path = pathname.replace(/\/+$/, '') || '/'
  if (path === EXPLORE_PATH) return { page: 'explore', redirect: null }
  if (/^#v=/.test(hash)) return { page: 'explore', redirect: `${EXPLORE_PATH}${hash}` }
  return { page: path === '/' ? 'home' : 'notFound', redirect: null }
}
