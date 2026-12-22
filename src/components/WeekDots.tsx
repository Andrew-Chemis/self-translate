const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/** The last seven days, oldest first, with a dot filled on each day a session was finished. */
export function WeekDots({ days, today }: { days: readonly boolean[]; today: Date }) {
  return (
    <ul className="week" aria-label="Days you finished a session in the last 7 days">
      {days.map((finished, i) => {
        const day = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (6 - i))
        return (
          <li key={DAY_NAMES[day.getDay()]} className={finished ? 'dot on' : 'dot'}>
            <span className="dot-mark" aria-hidden="true" />
            <span className="small muted">{DAY_NAMES[day.getDay()]}</span>
            <span className="sr-only">{finished ? ' finished' : ' not finished'}</span>
          </li>
        )
      })}
    </ul>
  )
}
