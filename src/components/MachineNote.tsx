export const MACHINE_NOTE = 'Machine translation, not checked by a person.'

export function MachineNote() {
  return <p className="muted small machine-note">{MACHINE_NOTE}</p>
}
