import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { type Anchors, PRIORITY } from './scene/anchors'
import { type SimClock, useClock } from './simClock'
import { clock as clockText, inPlatform, inSight } from './time'
import type { Conflict, Station, Train } from './types'

interface LabelProps {
  id: string
  anchors: Anchors
  priority: number
  className: string
  title?: string
  onClick: () => void
  children: ReactNode
}

function Label({ id, anchors, priority, className, title, onClick, children }: LabelProps) {
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => anchors.label(id, priority, button.current!), [anchors, id, priority])
  return (
    <button ref={button} className={`label ${className}`} title={title} onClick={onClick}>
      {children}
    </button>
  )
}

interface Props {
  anchors: Anchors
  clock: SimClock
  stations: Station[]
  trains: Train[]
  conflicts: Conflict[]
  selectedId: string | null
  activeConflict: string | null
  showThreads: boolean
  onSelect: (id: string) => void
  onConflict: (id: string) => void
  onStation: (code: string) => void
}

/** The names in the 3D view. They are real buttons, so they work with a keyboard too. */
export function StageLabels(props: Props) {
  const { anchors, clock, stations, trains, conflicts, selectedId, activeConflict } = props
  const { minute } = useClock(clock)
  return (
    <div className="labels">
      {stations.map(({ code, name, tracks }) => (
        <Label
          key={code}
          id={code}
          anchors={anchors}
          priority={tracks > 1 ? PRIORITY.loop : PRIORITY.halt}
          className={tracks > 1 ? 'sign' : 'sign halt'}
          onClick={() => props.onStation(code)}
        >
          {name}
        </Label>
      ))}
      {trains
        .filter((train) => inPlatform(train, minute))
        .map((train) => (
          <Label
            key={train.id}
            id={train.id}
            anchors={anchors}
            priority={PRIORITY.train}
            className={`tag ${train.kind}${train.id === selectedId ? ' selected' : ''}`}
            title={`${train.name}, ${train.engine}`}
            onClick={() => props.onSelect(train.id)}
          >
            {train.code}
          </Label>
        ))}
      {props.showThreads &&
        conflicts
          .filter((conflict) => inSight(conflict.start, conflict.end, minute))
          .map((conflict) => (
            <Label
              key={conflict.id}
              id={conflict.id}
              anchors={anchors}
              priority={PRIORITY.alarm}
              className={conflict.id === activeConflict ? 'alarm active' : 'alarm'}
              title={conflict.message}
              onClick={() => props.onConflict(conflict.id)}
            >
              <span aria-hidden="true">!</span> {clockText(conflict.start)}
            </Label>
          ))}
    </div>
  )
}
