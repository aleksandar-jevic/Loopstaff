import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import { clock, kmAt, pathOf, signed } from './time'
import type { SimClock } from './simClock'
import type { Conflict, Timetable, Train } from './types'

const MIN_HEIGHT = 180
const PAD = { top: 42, right: 16, bottom: 26, left: 116 }
const MIN_WIDTH = 720
const KEY_DELAY_MS = 600

interface Props {
  timetable: Timetable
  /** The moment the 3D view shows, drawn here as a cursor. */
  time: SimClock
  range: [number, number]
  selectedId: string | null
  activeConflict: string | null
  busy: boolean
  onSelect: (id: string) => void
  onConflict: (id: string) => void
  onMove: (train: Train, depart: number) => void
}

/** A train being moved: where it was grabbed, and how far it has gone. */
interface Move {
  id: string
  grabbedAt: number | null
  delta: number
}

export function TrainGraph(props: Props) {
  const {
    timetable,
    time: now,
    range,
    selectedId,
    activeConflict,
    busy,
    onSelect,
    onConflict,
    onMove,
  } = props
  const { stations, opens, closes } = timetable.line
  const box = useRef<HTMLDivElement>(null)
  const keyTimer = useRef<number | undefined>(undefined)
  const cursor = useRef<SVGGElement>(null)
  const scrubbing = useRef(false)
  const [{ width, height }, setSize] = useState({ width: 960, height: 240 })
  const [move, setMove] = useState<Move | null>(null)
  const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null)
  const [hovered, setHovered] = useState<string | null>(null)

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) =>
      setSize({
        width: Math.max(MIN_WIDTH, Math.floor(entry.contentRect.width)),
        height: Math.max(MIN_HEIGHT, Math.floor(entry.contentRect.height)),
      }),
    )
    observer.observe(box.current!)
    return () => observer.disconnect()
  }, [])

  useEffect(() => () => window.clearTimeout(keyTimer.current), [])

  const [start, end] = range
  const plot = { right: width - PAD.right, bottom: height - PAD.bottom }
  const perMinute = (plot.right - PAD.left) / (end - start)
  const length = stations[stations.length - 1].km
  const x = (time: number) => PAD.left + (time - start) * perMinute
  const y = (km: number) => PAD.top + (km / length) * (plot.bottom - PAD.top)
  const kmOf = (code: string) => stations.find((s) => s.code === code)!.km

  // Move the cursor on every frame without rendering the graph again.
  useEffect(() => {
    let frame = requestAnimationFrame(function draw() {
      const at = PAD.left + (now.time - start) * perMinute
      const shown = now.time >= start && now.time <= end
      cursor.current!.setAttribute('transform', `translate(${at} 0)`)
      cursor.current!.style.display = shown ? '' : 'none'
      frame = requestAnimationFrame(draw)
    })
    return () => cancelAnimationFrame(frame)
  }, [now, start, end, perMinute])

  /** Trains stop the event, so this is a press on the empty graph: go to that time. */
  const scrub = (event: PointerEvent<SVGSVGElement>) => {
    const at = event.clientX - event.currentTarget.getBoundingClientRect().left
    now.seek(Math.min(end, Math.max(start, start + (at - PAD.left) / perMinute)))
  }

  const clamp = (train: Train, delta: number) =>
    Math.min(closes - train.arrive, Math.max(opens - train.depart, delta))

  const commit = (train: Train, delta: number) => {
    setMove(null)
    if (delta !== 0) onMove(train, train.depart + delta)
  }

  const grab = (event: PointerEvent, train: Train) => {
    event.stopPropagation()
    if (event.button !== 0 || busy) return
    window.clearTimeout(keyTimer.current)
    event.currentTarget.setPointerCapture(event.pointerId)
    setMove({ id: train.id, grabbedAt: event.clientX, delta: 0 })
    onSelect(train.id)
  }

  const drag = (event: PointerEvent, train: Train) => {
    if (move?.id !== train.id || move.grabbedAt === null) return
    const delta = clamp(train, Math.round((event.clientX - move.grabbedAt) / perMinute))
    if (delta !== move.delta) setMove({ ...move, delta })
  }

  const drop = (train: Train) => {
    if (move?.id === train.id && move.grabbedAt !== null) commit(train, move.delta)
  }

  const nudge = (event: KeyboardEvent, train: Train) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      onSelect(train.id)
    } else if (event.key === 'Escape') {
      window.clearTimeout(keyTimer.current)
      setMove(null)
    } else if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && !busy) {
      event.preventDefault()
      const step = (event.key === 'ArrowLeft' ? -1 : 1) * (event.shiftKey ? 5 : 1)
      const delta = clamp(train, (move?.id === train.id ? move.delta : 0) + step)
      setMove({ id: train.id, grabbedAt: null, delta })
      // Send one change when the keys have settled, not one per press.
      window.clearTimeout(keyTimer.current)
      keyTimer.current = window.setTimeout(() => commit(train, delta), KEY_DELAY_MS)
    }
  }

  const track = (event: PointerEvent<SVGSVGElement>) => {
    if (scrubbing.current) scrub(event)
    const { left, top } = event.currentTarget.getBoundingClientRect()
    const at = { x: event.clientX - left, y: event.clientY - top }
    setPointer(at.x >= PAD.left && at.x <= plot.right ? at : null)
  }

  const step = end - start > 360 ? 60 : 30
  const ticks = Array.from(
    { length: Math.floor((end - start) / step) + 1 },
    (_, i) => start + i * step,
  )
  const visible = timetable.trains.filter((t) => t.arrive >= start && t.depart <= end)
  const tip = move ? null : visible.find((t) => t.id === hovered)
  const pointed = pointer ? Math.round(start + (pointer.x - PAD.left) / perMinute) : null

  return (
    <div className="graph" ref={box}>
      <svg
        width={width}
        height={height}
        role="group"
        aria-label="Train graph: time runs left to right, the line runs top to bottom"
        onPointerDown={(event) => {
          if (event.button !== 0) return
          scrubbing.current = true
          event.currentTarget.setPointerCapture(event.pointerId)
          scrub(event)
        }}
        onPointerUp={() => (scrubbing.current = false)}
        onPointerCancel={() => (scrubbing.current = false)}
        onPointerMove={track}
        onPointerLeave={() => setPointer(null)}
      >
        <defs>
          <clipPath id="plot">
            <rect
              x={PAD.left}
              y={PAD.top - 18}
              width={plot.right - PAD.left}
              height={plot.bottom - PAD.top + 38}
            />
          </clipPath>
        </defs>

        {ticks.map((time) => (
          <g key={time}>
            <line className="grid" x1={x(time)} x2={x(time)} y1={PAD.top} y2={plot.bottom} />
            {!(pointer && Math.abs(pointer.x - x(time)) < 42) && (
              <text className="tick" x={x(time)} y={16} textAnchor="middle">
                {clock(time)}
              </text>
            )}
          </g>
        ))}

        {stations.map((s) => {
          const loop = s.tracks > 1
          return (
            <g key={s.code}>
              {/* A passing loop is drawn as two rails; a halt is a thin dashed line. */}
              {(loop ? [-1.5, 1.5] : [0]).map((offset) => (
                <line
                  key={offset}
                  className={loop ? 'station loop' : 'station'}
                  x1={PAD.left}
                  x2={plot.right}
                  y1={y(s.km) + offset}
                  y2={y(s.km) + offset}
                />
              ))}
              <text
                className={loop ? 'station-name loop' : 'station-name'}
                x={PAD.left - 12}
                y={y(s.km) + 4}
                textAnchor="end"
              >
                {s.name}
              </text>
              {loop && height > 330 && (
                <text className="tracks" x={PAD.left - 12} y={y(s.km) + 17} textAnchor="end">
                  {s.tracks} tracks
                </text>
              )}
            </g>
          )
        })}

        {pointer && pointed !== null && !move && (
          <g className="crosshair" aria-hidden="true">
            <line x1={pointer.x} x2={pointer.x} y1={22} y2={plot.bottom} />
            <rect x={pointer.x - 24} y={2} width={48} height={19} />
            <text x={pointer.x} y={16} textAnchor="middle">
              {clock(pointed)}
            </text>
          </g>
        )}

        <g clipPath="url(#plot)">
          {timetable.conflicts.map((conflict) => (
            <ConflictMark
              part="zone"
              key={conflict.id}
              conflict={conflict}
              active={conflict.id === activeConflict}
              box={boxOf(conflict)}
              onClick={() => onConflict(conflict.id)}
            />
          ))}

          {/* Keep this order fixed: moving a train's element mid-drag would lose the pointer. */}
          {visible.map((train) => {
            const path = pathOf(train, stations)
            const points = path.map(([time, km]) => `${x(time)},${y(km)}`).join(' ')
            const moving = move?.id === train.id && move.delta !== 0
            const from = Math.max(train.depart, start)
            const goingDown = path[path.length - 1][1] > path[0][1]
            const classes = ['train', train.kind]
            if (train.id === selectedId) classes.push('selected')
            else if (train.id === hovered) classes.push('hovered')
            if (moving) classes.push('moving')
            return (
              <g
                key={train.id}
                className={classes.join(' ')}
                role="button"
                tabIndex={0}
                aria-pressed={train.id === selectedId}
                aria-label={`${train.code} ${train.name}, ${train.kind}, leaves ${clock(train.depart)}, arrives ${clock(train.arrive)}. Left and right arrows move it.`}
                onPointerDown={(e) => grab(e, train)}
                onPointerMove={(e) => drag(e, train)}
                onPointerUp={() => drop(train)}
                onPointerCancel={() => setMove(null)}
                onPointerEnter={() => setHovered(train.id)}
                onPointerLeave={() => setHovered(null)}
                onKeyDown={(e) => nudge(e, train)}
              >
                <polyline className="hit" points={points} />
                <polyline className="run" points={points} />
                {moving && (
                  <g transform={`translate(${move.delta * perMinute} 0)`}>
                    <polyline className="ghost" points={points} />
                  </g>
                )}
                <text
                  className="code"
                  x={x(from) + 3}
                  y={y(kmAt(path, from)) + (goingDown ? -7 : 16)}
                >
                  {train.code}
                </text>
              </g>
            )
          })}

          {/* Badges go over the lines that cross at them. */}
          {timetable.conflicts.map((conflict) => (
            <ConflictMark
              part="badge"
              key={conflict.id}
              conflict={conflict}
              active={conflict.id === activeConflict}
              box={boxOf(conflict)}
              onClick={() => onConflict(conflict.id)}
            />
          ))}
        </g>

        <g className="cursor" ref={cursor}>
          <line y1={22} y2={plot.bottom} />
          <path d="M-7 20 h14 v6 l-7 7 l-7 -7 z" />
        </g>

        {move && move.delta !== 0 && moveLabel(move)}
      </svg>

      {tip && pointer && pointed !== null && (
        <div
          className="tip"
          style={{
            left: Math.min(pointer.x + 14, width - 220),
            top: Math.min(pointer.y + 14, height - 96),
          }}
        >
          <strong>
            {clock(tip.depart)} – {clock(tip.arrive)}
          </strong>
          <span>
            <i className={`key ${tip.kind}`} />
            {tip.code} {tip.name}
          </span>
          <span>{tip.engine}</span>
          <span>{whereabouts(tip, pointed)}</span>
        </div>
      )}
    </div>
  )

  function boxOf({ between, start: from, end: to }: Conflict) {
    const [top, bottom] = between.map((code) => y(kmOf(code)))
    const wide = Math.max(12, (to - from) * perMinute)
    const middle = x((from + to) / 2)
    return top === bottom
      ? { x: middle - wide / 2, y: top - 9, width: wide, height: 18 }
      : { x: middle - wide / 2, y: top, width: wide, height: bottom - top }
  }

  function moveLabel({ id, delta }: Move) {
    const train = timetable.trains.find((t) => t.id === id)
    if (!train) return null
    const at = Math.min(plot.right - 60, Math.max(PAD.left + 60, x(train.depart + delta)))
    return (
      <g className="move-label" aria-live="polite">
        <rect x={at - 60} y={1} width={120} height={22} rx={4} />
        <text x={at} y={16} textAnchor="middle">
          {clock(train.depart + delta)} ({signed(delta)})
        </text>
      </g>
    )
  }

  function whereabouts(train: Train, time: number): string {
    const name = (code: string) => stations.find((s) => s.code === code)!.name
    if (time <= train.depart) return `At ${name(train.from)}`
    for (const [i, stop] of train.stops.entries()) {
      if (stop.arrive === null) continue
      if (time < stop.arrive) {
        return `${clock(time)} between ${name(train.stops[i - 1].station)} and ${name(stop.station)}`
      }
      if (stop.depart === null || time <= stop.depart)
        return `${clock(time)} at ${name(stop.station)}`
    }
    return `At ${name(train.to)}`
  }
}

interface MarkProps {
  part: 'zone' | 'badge'
  conflict: Conflict
  active: boolean
  box: { x: number; y: number; width: number; height: number }
  onClick: () => void
}

function ConflictMark({ part, conflict, active, box, onClick }: MarkProps) {
  const cx = box.x + box.width / 2
  const cy = box.y + box.height / 2
  return (
    <g
      className={active ? 'conflict active' : 'conflict'}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={onClick}
    >
      <title>{conflict.message}</title>
      {part === 'zone' ? (
        <rect className="zone" {...box} rx={4} />
      ) : (
        <>
          <circle cx={cx} cy={cy} r={9} />
          <text x={cx} y={cy + 4.5} textAnchor="middle">
            !
          </text>
        </>
      )}
    </g>
  )
}
