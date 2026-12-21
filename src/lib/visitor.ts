import { LEARN_KEY } from './learnKey.ts'

/** Set once a visitor opens a phrase or signs in; from then on the address opens the app itself. */
export const STARTED_KEY = 'self-translate.started'

/** Whether a visitor has progress on this device; without any, the learning code is not loaded. */
export function hasLocalLearning(): boolean {
  try {
    return localStorage.getItem(LEARN_KEY) !== null
  } catch {
    return false
  }
}

/** Someone who has not used the app in this browser sees the landing page. */
export function isNewVisitor(): boolean {
  try {
    return localStorage.getItem(STARTED_KEY) === null && !hasLocalLearning()
  } catch {
    return true
  }
}
