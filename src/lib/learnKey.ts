/** The localStorage entry a visitor's progress is kept in; read on its own so boot can tell whether any exists. */
export const LEARN_KEY = 'self-translate.learn.v1'

/** A visitor's own sentence is kept in the deck under this prefix and its text. */
export const OWN_KEY_PREFIX = 'own:'
export const ownPhraseKey = (natural: string): string => `${OWN_KEY_PREFIX}${natural}`
