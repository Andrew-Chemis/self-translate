import { renderToString } from 'react-dom/server'
import { App } from './App.tsx'

/**
 * The first visit's page as HTML, in Japanese, for index.html: search engines, link previews and
 * readers without JavaScript get the text, and everyone gets it before the script has loaded.
 */
export function prerender(): string {
  const scope = globalThis as { window?: unknown }
  const had = scope.window
  scope.window = { location: { pathname: '/', search: '' } }
  try {
    return renderToString(<App />)
  } finally {
    scope.window = had
  }
}
