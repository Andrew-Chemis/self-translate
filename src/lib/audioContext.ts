type OfflineCtor = new (channels: number, length: number, rate: number) => OfflineAudioContext

/** The AudioContext constructor, with Safari's prefixed name as a fallback. */
export function audioContextCtor(): typeof AudioContext | undefined {
  return (
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  )
}

export function offlineContextCtor(): OfflineCtor | undefined {
  return (
    window.OfflineAudioContext ??
    (window as unknown as { webkitOfflineAudioContext?: OfflineCtor }).webkitOfflineAudioContext
  )
}
