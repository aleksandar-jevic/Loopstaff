import { useCallback, useEffect, useRef, useState } from 'react'
import { API_BASE, api } from './api'
import type { Timetable, TrainFields } from './types'

export interface Notice {
  tone: 'info' | 'error'
  text: string
  undo?: { id: string; change: Partial<TrainFields> }
}

/** The shared timetable: kept live by server-sent events, changed through the API. */
export function useTimetable() {
  const [timetable, setTimetable] = useState<Timetable | null>(null)
  const [live, setLive] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)
  const latest = useRef<Timetable | null>(null)
  const working = useRef(false)

  const accept = useCallback((next: Timetable) => {
    latest.current = next
    setTimetable(next)
  }, [])

  useEffect(() => {
    const events = new EventSource(`${API_BASE}/api/timetable/events`)
    // After a reconnect the server may have restarted, and its revisions with it.
    let fresh = true
    events.onopen = () => {
      fresh = true
      setLive(true)
    }
    events.onerror = () => setLive(false)
    events.addEventListener('timetable', (event) => {
      const next = JSON.parse(event.data) as Timetable
      const known = latest.current
      if (!fresh && known && next.revision <= known.revision) return
      if (!fresh && !working.current) {
        setNotice({ tone: 'info', text: 'Another planner changed the timetable.' })
      }
      fresh = false
      accept(next)
    })
    return () => events.close()
  }, [accept])

  // Good news clears itself; an error waits to be read.
  useEffect(() => {
    if (notice?.tone !== 'info') return
    const timer = window.setTimeout(() => setNotice(null), 9000)
    return () => window.clearTimeout(timer)
  }, [notice])

  /** Run one change at a time; returns whether it went through. */
  const run = useCallback(
    async (change: () => Promise<Timetable>, done: Notice | null): Promise<boolean> => {
      if (working.current) return false
      working.current = true
      setBusy(true)
      try {
        const next = await change()
        if (!latest.current || next.revision >= latest.current.revision) accept(next)
        setNotice(done)
        return true
      } catch (error) {
        setNotice({ tone: 'error', text: (error as Error).message })
        return false
      } finally {
        working.current = false
        setBusy(false)
      }
    },
    [accept],
  )

  const update = useCallback(
    (id: string, version: number, change: Partial<TrainFields>, text: string) => {
      const before = latest.current?.trains.find((t) => t.id === id)
      const keys = Object.keys(change) as (keyof TrainFields)[]
      const undo = before && {
        id,
        change: Object.fromEntries(keys.map((k) => [k, before[k]])) as Partial<TrainFields>,
      }
      return run(() => api.update(id, version, change), { tone: 'info', text, undo })
    },
    [run],
  )

  const undo = useCallback(() => {
    const step = notice?.undo
    const train = latest.current?.trains.find((t) => t.id === step?.id)
    if (!step || !train) return
    void run(() => api.update(train.id, train.version, step.change), {
      tone: 'info',
      text: `Put ${train.code} back.`,
    })
  }, [notice, run])

  return {
    timetable,
    live,
    busy,
    notice,
    dismiss: useCallback(() => setNotice(null), []),
    undo,
    update,
    create: (train: TrainFields) =>
      run(() => api.create(train), { tone: 'info', text: `Added ${train.code}.` }),
    remove: (id: string, version: number, code: string) =>
      run(() => api.remove(id, version), { tone: 'info', text: `Removed ${code}.` }),
    publish: () => run(api.publish, { tone: 'info', text: 'Published the new edition.' }),
  }
}
