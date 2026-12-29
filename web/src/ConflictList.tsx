import { clock } from './time'
import type { Conflict, Fix } from './types'

interface Props {
  conflicts: Conflict[]
  active: string | null
  busy: boolean
  onActivate: (id: string) => void
  onShow: (id: string) => void
  onFix: (fix: Fix) => void
}

export function ConflictList({ conflicts, active, busy, onActivate, onShow, onFix }: Props) {
  if (conflicts.length === 0) {
    return (
      <p className="all-clear">
        <span aria-hidden="true">✓</span> Every train has a clear road.
      </p>
    )
  }
  return (
    <ul className="conflicts">
      {conflicts.map((conflict) => (
        <li
          key={conflict.id}
          className={conflict.id === active ? 'active' : undefined}
          onPointerEnter={() => onActivate(conflict.id)}
          onFocus={() => onActivate(conflict.id)}
        >
          <p>
            <span className="badge" aria-hidden="true">
              !
            </span>
            <button className="when" onClick={() => onShow(conflict.id)}>
              {clock(conflict.start)}
            </button>{' '}
            {conflict.message}
          </p>
          {conflict.fixes.map((fix) => (
            <button key={fix.trainId} disabled={busy} onClick={() => onFix(fix)}>
              {fix.label}
              <small>{fix.delay} min later</small>
            </button>
          ))}
          {conflict.fixes.length === 0 && (
            <p className="hint">No single delay fixes this. Move or change one of the trains.</p>
          )}
        </li>
      ))}
    </ul>
  )
}
