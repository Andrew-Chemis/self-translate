// Runs before the page paints. index.html carries the landing page as text, for readers without
// JavaScript; a returning learner, a password reset, a link to another language and any other path must not see it flash.
function readSaved(key) {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

;(() => {
  const asked = new URLSearchParams(location.search)
  const lang = asked.get('lang') ?? readSaved('self-translate.lang') ?? 'ja'
  if (
    readSaved('self-translate.started') !== null ||
    readSaved('self-translate.learn.v1') !== null ||
    location.pathname !== '/' ||
    asked.has('reset') ||
    lang !== 'ja'
  )
    document.documentElement.classList.add('skip-prerender')
})()
