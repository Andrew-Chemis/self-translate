function local(): Storage | null {
  try {
    return localStorage
  } catch {
    return null
  }
}

/** A saved value that `guard` accepts, else `fallback`; unavailable storage reads as empty. */
export function loadEnum<T extends string>(
  key: string,
  guard: (value: unknown) => value is T,
  fallback: T,
  storage: Pick<Storage, 'getItem'> | null = local(),
): T {
  try {
    const saved = storage?.getItem(key)
    return guard(saved) ? saved : fallback
  } catch {
    return fallback
  }
}

/** Remembers a value on this device; storage can be unavailable in private mode. */
export function saveItem(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    // unavailable storage only means the choice is not remembered
  }
}
