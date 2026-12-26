// The pages of the site. Home is at "/" and the 3D atlas at "/explore". Views shared before Home
// existed were written as "/#v=1&…", so a view in the address on Home opens the atlas. Any other
// address shows the "not found" page.

export const EXPLORE_PATH = '/explore'
export const STUDY_PATH = '/study'
export const LIBRARY_PATH = '/library'

/** Every page by its address, with the title of its browser tab. */
export const PAGES = {
  '/': { page: 'home', title: 'AnatomyOverview' },
  [EXPLORE_PATH]: { page: 'explore', title: 'Explore the body' },
  [STUDY_PATH]: { page: 'study', title: 'Study' },
  [LIBRARY_PATH]: { page: 'library', title: 'My library' },
  '/about': { page: 'about', title: 'About' },
  '/credits': { page: 'credits', title: 'Credits and licences' },
  '/privacy': { page: 'privacy', title: 'Privacy' },
  '/terms': { page: 'terms', title: 'Terms and medical disclaimer' },
}

/** Which page an address shows, and the address to switch to without a reload, if any. */
export function pageFor({ pathname, hash }) {
  const path = pathname.replace(/\/+$/, '') || '/'
  if (path === '/' && /^#v=/.test(hash)) {
    return { page: 'explore', redirect: `${EXPLORE_PATH}${hash}` }
  }
  return { page: PAGES[path]?.page ?? 'notFound', redirect: null }
}

/** The title of the browser tab for a page. */
export function titleFor(page) {
  const title = Object.values(PAGES).find((each) => each.page === page)?.title
  if (page === 'home') return title
  return `${title ?? 'Page not found'} · AnatomyOverview`
}
