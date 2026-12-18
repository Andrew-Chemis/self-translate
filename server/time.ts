/** The UTC calendar day of an epoch-millisecond time, as `yyyy-mm-dd`. */
export function utcDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10)
}
