// Runs before the page paints. index.html carries the landing page as text, for readers without
// JavaScript; a returning learner, a link to another language and any other path must not see it flash.
function readSaved(key) {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

;(() => {
  const lang =
    new URLSearchParams(location.search).get('lang') ?? readSaved('self-translate.lang') ?? 'ja'
  if (
    readSaved('self-translate.started') !== null ||
    readSaved('self-translate.learn.v1') !== null ||
    location.pathname !== '/' ||
    lang !== 'ja'
  )
    document.documentElement.classList.add('skip-prerender')
})()
