import { Dock } from './Dock.tsx'
import { MicIcon } from './Icons.tsx'
import { StatusLine } from './StatusLine.tsx'

/**
 * The record bar, one status line and a slot for the transcript. All three are always
 * mounted, so recording, finishing and grading never move the button or what is under it.
 */
export function Recorder({
  label,
  ariaLabel,
  recording,
  disabled,
  onClick,
  status,
  aside,
  dock = false,
  dockOff = false,
  statusClass = 'center',
  fieldFirst = false,
  children,
}: {
  label: string
  ariaLabel?: string | undefined
  recording: boolean
  disabled: boolean
  onClick: () => void
  status: React.ReactNode
  /** Sits beside the button, such as a Hint. */
  aside?: React.ReactNode
  /** Docks the button and status above the tab bar on phones. */
  dock?: boolean
  /** Takes the dock away, such as while a text field is open. */
  dockOff?: boolean
  /** Classes of the status line; centered by default. */
  statusClass?: string
  /** Puts the slot above the button, in reading and focus order too. */
  fieldFirst?: boolean
  /** The transcript slot. */
  children: React.ReactNode
}) {
  const controls = (
    <>
      <div className="recorder-row">
        <button
          className={recording ? 'record tone tone-record live' : 'record tone tone-record'}
          disabled={disabled}
          onClick={onClick}
          aria-label={ariaLabel}
        >
          <span className="record-icon">
            <MicIcon />
          </span>
          {label}
        </button>
        {aside}
      </div>
      <StatusLine className={statusClass}>{status}</StatusLine>
    </>
  )
  return (
    <div className="recorder">
      {fieldFirst && children}
      <Dock label="Record" docked={dock} off={dockOff}>
        {controls}
      </Dock>
      {!fieldFirst && children}
    </div>
  )
}

/** A fixed-height box: what is being heard, then what was heard. It never changes size. */
export function TranscriptSlot({
  label,
  text,
  placeholder,
  lang,
  children,
}: {
  label?: string | undefined
  text: string
  placeholder: string
  lang?: string
  /** Replaces the text, for a field the learner types in. */
  children?: React.ReactNode
}) {
  return (
    <div className="slot">
      {children ?? (
        <p className={text ? '' : 'muted'} lang={text ? lang : undefined}>
          {text ? (
            <>
              {label && <span className="muted">{label}: </span>}
              {text}
            </>
          ) : (
            placeholder
          )}
        </p>
      )}
    </div>
  )
}
