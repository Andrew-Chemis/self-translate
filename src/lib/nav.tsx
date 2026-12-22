import { createContext, useContext } from 'react'

/** Opens the Today screen; null where Today is already the screen shown. */
const TodayLink = createContext<(() => void) | null>(null)

export const TodayLinkProvider = TodayLink.Provider
export const useOpenToday = () => useContext(TodayLink)
