import type { Station, Train } from './types'

/** 615 → "10:15" */
export function clock(minutes: number): string {
  const hours = Math.floor(minutes / 60)
  return `${String(hours).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
}

/** "10:15" → 615, or null for an empty or half-typed time. */
export function parseClock(text: string): number | null {
  const match = /^(\d{2}):(\d{2})/.exec(text)
  return match ? Number(match[1]) * 60 + Number(match[2]) : null
}

export function signed(minutes: number): string {
  return `${minutes < 0 ? '−' : '+'}${Math.abs(minutes)} min`
}

/** Every bend in the train's line on the graph, as [minutes, km]. */
export function pathOf(train: Train, stations: Station[]): [number, number][] {
  const km = new Map(stations.map((s) => [s.code, s.km]))
  return train.stops.flatMap((stop) =>
    [stop.arrive, stop.depart]
      .filter((time) => time !== null)
      .map((time): [number, number] => [time, km.get(stop.station)!]),
  )
}

/** How far along the line a train is at a given time. */
export function kmAt(path: [number, number][], time: number): number {
  if (time <= path[0][0]) return path[0][1]
  for (let i = 1; i < path.length; i++) {
    const [t0, km0] = path[i - 1]
    const [t1, km1] = path[i]
    if (time <= t1) return t1 === t0 ? km1 : km0 + ((km1 - km0) * (time - t0)) / (t1 - t0)
  }
  return path[path.length - 1][1]
}

/** Minutes a train waits in the platform before it leaves and after it arrives. */
const STANDING = 5

/** Whether a train is on the line, or standing at either end of its journey. */
export const inPlatform = (train: Train, time: number) =>
  time >= train.depart - STANDING && time <= train.arrive + STANDING

/** How far ahead the 3D view shows, in minutes. */
export const HORIZON = 80

export const inSight = (from: number, to: number, time: number) =>
  to >= time && from <= time + HORIZON
