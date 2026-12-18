import { useRef } from 'react'
import { arrowTarget } from '../lib/keys.ts'

export interface SegmentOption<T extends string> {
  value: T
  label: string
  /** Language tag of the label, when it is not the page language. */
  lang?: string
  /** Spoken name when the label alone is unclear. */
  name?: string
}

/**
 * A radio group drawn as joined buttons. `onSelect` also fires for the active segment, so a
 * caller can treat a second tap as "again". Arrow keys move and select, like native radios.
 * With `icon`, every segment keeps a 14 px icon slot, so the icon changing never moves the label.
 * A state change here is colour only: weight and borders never change, so no segment resizes.
 */
export function Segmented<T extends string>(props: {
  label: string
  value: T
  options: ReadonlyArray<SegmentOption<T>>
  onSelect: (value: T) => void
  className?: string
  icon?: (value: T, active: boolean) => React.ReactNode
}) {
  const { label, value, options, onSelect, className, icon } = props
  const refs = useRef<Array<HTMLButtonElement | null>>([])
  return (
    <div role="radiogroup" aria-label={label} className={`segmented ${className ?? ''}`.trim()}>
      {options.map((o, i) => (
        <button
          key={o.value}
          ref={(el) => {
            refs.current[i] = el
          }}
          type="button"
          // A native radio cannot hold the icon slot, and a second tap on the active segment must fire.
          // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
          role="radio"
          aria-checked={value === o.value}
          aria-label={o.name}
          lang={o.lang}
          tabIndex={value === o.value ? 0 : -1}
          className={value === o.value ? 'seg active' : 'seg'}
          onClick={() => onSelect(o.value)}
          onKeyDown={(e) => {
            const to = arrowTarget(e.key, i, options.length)
            if (to === null) return
            e.preventDefault()
            refs.current[to]?.focus()
            onSelect((options[to] as SegmentOption<T>).value)
          }}
        >
          {icon && (
            <span className="seg-icon" aria-hidden="true">
              {icon(o.value, value === o.value)}
            </span>
          )}
          {o.label}
        </button>
      ))}
    </div>
  )
}
