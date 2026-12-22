/** The AudioContext constructor, with Safari's prefixed name as a fallback. */
export function audioContextCtor(): typeof AudioContext | undefined {
  return (
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  )
}
