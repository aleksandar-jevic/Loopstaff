import { useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { API_BASE } from './api'
import { ConflictList } from './ConflictList'
import { Anchors } from './scene/anchors'
import type { View } from './scene/Scene'
import { SimClock, useClock, useTicking } from './simClock'
import { Stage } from './Stage'
import { StageLabels } from './StageLabels'
import { clock as clockText } from './time'
import { TimetableTables } from './TimetableTables'
import { TrainForm } from './TrainForm'
import { TrainGraph } from './TrainGraph'
import { Transport } from './Transport'
import type { Fix, Timetable } from './types'
import { useTimetable } from './useTimetable'

const RANGES: { label: string; range: [number, number] | null }[] = [
  { label: 'All day', range: null },
  { label: 'Morning', range: [8 * 60, 12 * 60] },
  { label: 'Midday', range: [11 * 60, 15 * 60] },
  { label: 'Afternoon', range: [14 * 60, 19 * 60] },
]

/** The example day opens just before two trains are due to meet. */
const OPENING_TIME = 12 * 60 + 4

type Desk = ReturnType<typeof useTimetable>

export default function App() {
  const desk = useTimetable()
  const [clock] = useState(() => new SimClock(OPENING_TIME))
  useTicking(clock)

  if (!desk.timetable) {
    return (
      <div className="waiting">
        <h1>Loopstaff</h1>
        <p>
          Waiting for the API at <code>{API_BASE}</code>. Start it with{' '}
          <code>npm run start:dev --prefix api</code>.
        </p>
      </div>
    )
  }
  return <Planner desk={desk} timetable={desk.timetable} clock={clock} />
}

function Planner({
  desk,
  timetable,
  clock,
}: {
  desk: Desk
  timetable: Timetable
  clock: SimClock
}) {
  const { live, busy, notice } = desk
  const { line, trains, conflicts, publication } = timetable
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [activeConflict, setActiveConflict] = useState<string | null>(null)
  const [rangeIndex, setRangeIndex] = useState(0)
  const [tab, setTab] = useState<'graph' | 'table'>('graph')
  const [showPublished, setShowPublished] = useState(false)
  const [showThreads, setShowThreads] = useState(true)
  const [view, setView] = useState<View>({ kind: 'line', n: 0 })
  const [anchors] = useState(() => new Anchors())
  const { held } = useClock(clock)
  const side = useRef<HTMLElement>(null)
  const dock = useRef<HTMLElement>(null)
  const covered = useCovered(side, dock)

  const selected = trains.find((t) => t.id === selectedId) ?? null
  const following = view.kind === 'train' && view.id === selectedId
  const range = RANGES[rangeIndex].range ?? [line.opens, line.closes]
  const waitingAt = held === null ? undefined : conflicts.find((c) => c.start === held)

  useEffect(() => {
    clock.setHours(line.opens, line.closes)
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) clock.play()
  }, [clock, line.opens, line.closes])

  useEffect(() => {
    clock.setStops(conflicts.map((c) => c.start))
    // The clock stopped for a conflict that is now gone, so the trains can go on.
    if (clock.held !== null && !conflicts.some((c) => c.start === clock.held)) clock.play()
  }, [clock, conflicts])

  const waitingId = waitingAt?.id
  useEffect(() => {
    if (!waitingId) return
    setActiveConflict(waitingId)
    setView((v) => ({ kind: 'conflict', id: waitingId, n: v.n + 1 }))
  }, [waitingId])

  const select = (id: string) => {
    setSelectedId(id)
    setAdding(false)
  }
  const showConflict = (id: string) => {
    const conflict = conflicts.find((c) => c.id === id)
    if (!conflict) return
    setActiveConflict(id)
    clock.pause()
    clock.seek(conflict.start)
    setView({ kind: 'conflict', id, n: view.n + 1 })
  }
  const fixIt = (fix: Fix) => {
    const train = trains.find((t) => t.id === fix.trainId)!
    void desk.update(train.id, train.version, fix.change, `${fix.label}: done.`)
  }

  return (
    <div className="app">
      <div className="stage">
        <Stage
          stations={line.stations}
          trains={trains}
          conflicts={conflicts}
          clock={clock}
          selectedId={selectedId}
          activeConflict={activeConflict}
          showThreads={showThreads}
          view={view}
          covered={covered}
          anchors={anchors}
          onSelect={select}
        />
        <StageLabels
          anchors={anchors}
          clock={clock}
          stations={line.stations}
          trains={trains}
          conflicts={conflicts}
          selectedId={selectedId}
          activeConflict={activeConflict}
          showThreads={showThreads}
          onSelect={select}
          onConflict={showConflict}
          onStation={(code) => setView({ kind: 'station', code, n: view.n + 1 })}
        />
        <header className="nameplate">
          <h1>Loopstaff</h1>
          <p>
            {line.stations[0].name} to {line.stations[line.stations.length - 1].name}, single track
          </p>
        </header>

        {waitingAt && (
          <div className="held" role="status">
            <p>
              <strong>Stopped at {clockText(waitingAt.start)}.</strong> {waitingAt.message}.
            </p>
            <div>
              {waitingAt.fixes[0] && (
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() => fixIt(waitingAt.fixes[0])}
                >
                  {waitingAt.fixes[0].label}
                </button>
              )}
              <button onClick={() => clock.play()}>Run on anyway</button>
            </div>
          </div>
        )}

        <div className="stage-tools">
          <button
            aria-pressed={view.kind === 'line'}
            onClick={() => setView({ kind: 'line', n: view.n + 1 })}
          >
            Whole line
          </button>
          {selected && (
            <button
              aria-pressed={following}
              onClick={() => {
                const { depart, arrive } = selected
                if (clock.time < depart || clock.time > arrive) clock.seek(depart)
                setView({ kind: 'train', id: selected.id, n: view.n + 1 })
                clock.play()
              }}
            >
              Follow {selected.code}
            </button>
          )}
          <button aria-pressed={showThreads} onClick={() => setShowThreads(!showThreads)}>
            Time threads
          </button>
          {showThreads && (
            <p>Height is time to come. A train is where its thread meets the rails.</p>
          )}
        </div>
      </div>

      <aside className="side" ref={side}>
        <section className="panel publish">
          <p>
            <span className={live ? 'live' : 'live off'}>{live ? 'Live' : 'Reconnecting…'}</span>
            <span>{editionText(timetable)}</span>
          </p>
          <button
            className="primary"
            disabled={
              busy ||
              conflicts.length > 0 ||
              (publication !== null && timetable.unpublished.length === 0)
            }
            onClick={() => void desk.publish()}
          >
            Publish edition {(publication?.edition ?? 0) + 1}
          </button>
        </section>

        <section className="panel" aria-labelledby="conflicts-title">
          <h2 id="conflicts-title">
            {conflicts.length === 0
              ? 'No conflicts'
              : `${conflicts.length} conflict${conflicts.length === 1 ? '' : 's'}`}
          </h2>
          <ConflictList
            conflicts={conflicts}
            active={activeConflict}
            busy={busy}
            onActivate={setActiveConflict}
            onShow={showConflict}
            onFix={fixIt}
          />
        </section>

        <section className="panel">
          {adding || selected ? (
            <TrainForm
              key={adding ? 'new' : `${selected!.id}:${selected!.version}`}
              train={adding ? null : selected}
              stations={line.stations}
              busy={busy}
              onClose={() => {
                setAdding(false)
                setSelectedId(null)
              }}
              onSave={(fields) => {
                if (!adding) {
                  void desk.update(selected!.id, selected!.version, fields, `Saved ${fields.code}.`)
                  return
                }
                void desk.create(fields).then((ok) => {
                  if (ok) setAdding(false)
                })
              }}
              onRemove={
                adding
                  ? undefined
                  : () => void desk.remove(selected!.id, selected!.version, selected!.code)
              }
            />
          ) : (
            <div className="empty">
              <p>Select a train to edit or follow it.</p>
              <button onClick={() => setAdding(true)}>Add a train</button>
            </div>
          )}
        </section>
      </aside>

      <section className="dock" ref={dock} aria-label="Timetable">
        <div className="dock-head">
          <Transport clock={clock} />
          <div className="ranges" role="group" aria-label="Timetable shown as">
            <button aria-pressed={tab === 'graph'} onClick={() => setTab('graph')}>
              Graph
            </button>
            <button aria-pressed={tab === 'table'} onClick={() => setTab('table')}>
              Table
            </button>
          </div>
          {tab === 'graph' ? (
            <div className="ranges" role="group" aria-label="Hours shown">
              {RANGES.map(({ label }, i) => (
                <button
                  key={label}
                  aria-pressed={i === rangeIndex}
                  onClick={() => setRangeIndex(i)}
                >
                  {label}
                </button>
              ))}
            </div>
          ) : (
            publication && (
              <div className="ranges" role="group" aria-label="Version shown">
                <button aria-pressed={!showPublished} onClick={() => setShowPublished(false)}>
                  Draft
                </button>
                <button aria-pressed={showPublished} onClick={() => setShowPublished(true)}>
                  Edition {publication.edition}
                </button>
              </div>
            )
          )}
          <ul className="legend">
            <li>
              <i className="key steam" /> Steam
            </li>
            <li>
              <i className="key diesel" /> Diesel
            </li>
            <li>
              <i className="key goods" /> Goods
            </li>
          </ul>
        </div>
        {tab === 'graph' ? (
          <TrainGraph
            timetable={timetable}
            time={clock}
            range={range}
            selectedId={selectedId}
            activeConflict={activeConflict}
            busy={busy}
            onSelect={select}
            onConflict={showConflict}
            onMove={(train, depart) =>
              void desk.update(
                train.id,
                train.version,
                { depart },
                `${train.code} now leaves at ${clockText(depart)}.`,
              )
            }
          />
        ) : (
          <div className="table-view">
            <TimetableTables
              trains={showPublished && publication ? publication.trains : trains}
              stations={line.stations}
              selectedId={selectedId}
              onSelect={select}
            />
          </div>
        )}
      </section>

      <div className="notices" role="status">
        {notice && (
          <div className={`notice ${notice.tone}`}>
            <span>{notice.text}</span>
            {notice.undo && (
              <button disabled={busy} onClick={desk.undo}>
                Undo
              </button>
            )}
            <button onClick={desk.dismiss}>Dismiss</button>
          </div>
        )}
      </div>
    </div>
  )
}

/** How much of the 3D view the panels lie over; nothing on a small screen, where they stack. */
function useCovered(side: RefObject<HTMLElement | null>, dock: RefObject<HTMLElement | null>) {
  const [covered, setCovered] = useState({ right: 0, bottom: 0 })
  useEffect(() => {
    const measure = () => {
      const over = getComputedStyle(side.current!).position === 'absolute'
      const right = over ? side.current!.offsetWidth + 14 : 0
      const bottom = over ? dock.current!.offsetHeight + 14 : 0
      setCovered((old) => (old.right === right && old.bottom === bottom ? old : { right, bottom }))
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [side, dock])
  return covered
}

function editionText({ publication, unpublished }: Timetable): string {
  if (!publication) return 'Nothing published yet'
  const edition = `Edition ${publication.edition} is out`
  if (unpublished.length === 0) return edition
  const changes = unpublished.length === 1 ? '1 train' : `${unpublished.length} trains`
  return `${edition}; ${changes} changed since`
}
