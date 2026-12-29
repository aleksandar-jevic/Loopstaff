import { useEffect, useSyncExternalStore } from 'react'

export const SPEEDS = [30, 60, 240]

/**
 * The time of day being shown. The 3D scene and the graph's cursor read `time` on every frame;
 * React components subscribe to whole minutes only, so a running clock doesn't re-render the page
 * sixty times a second.
 */
export class SimClock {
  time: number
  playing = false
  /** Simulated seconds per real second. */
  speed = 60
  /** The stop the clock is waiting at, if it paused by itself. */
  held: number | null = null
  private opens = 0
  private closes = 24 * 60
  private stops: number[] = []
  private snapshot = ''
  private readonly listeners = new Set<() => void>()

  constructor(time: number) {
    this.time = time
  }

  setHours(opens: number, closes: number) {
    this.opens = opens
    this.closes = closes
    this.seek(this.time)
  }

  /** Moments at which a running clock pauses by itself: the start of each conflict. */
  setStops(stops: number[]) {
    this.stops = [...stops].sort((a, b) => a - b)
  }

  seek(time: number) {
    this.time = Math.min(this.closes, Math.max(this.opens, time))
    this.held = null
    this.emit()
  }

  setSpeed(speed: number) {
    this.speed = speed
    this.emit()
  }

  play() {
    if (this.time >= this.closes) this.time = this.opens
    this.playing = true
    this.held = null
    this.emit()
  }

  pause() {
    this.playing = false
    this.emit()
  }

  /** Move on by some real seconds. */
  tick(seconds: number) {
    if (!this.playing) return
    const next = Math.min(this.closes, this.time + (seconds * this.speed) / 60)
    // A stop at the current time has already been made, so playing on goes past it.
    const stop = this.stops.find((time) => time > this.time && time <= next)
    this.time = stop ?? next
    this.held = stop ?? null
    if (stop !== undefined || next >= this.closes) this.playing = false
    this.emit()
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  getSnapshot = () => this.snapshot

  private emit() {
    const next = `${Math.floor(this.time)} ${this.playing} ${this.speed} ${this.held}`
    if (next === this.snapshot) return
    this.snapshot = next
    this.listeners.forEach((listener) => listener())
  }
}

/** Keep the clock running. Used once, at the top, so time passes even without the 3D view. */
export function useTicking(clock: SimClock) {
  useEffect(() => {
    let last = performance.now()
    let frame = requestAnimationFrame(function run(now) {
      // A background tab gets no frames; don't leap ahead when it comes back.
      clock.tick(Math.min(0.1, (now - last) / 1000))
      last = now
      frame = requestAnimationFrame(run)
    })
    return () => cancelAnimationFrame(frame)
  }, [clock])
}

export function useClock(clock: SimClock) {
  useSyncExternalStore(clock.subscribe, clock.getSnapshot)
  return {
    minute: Math.floor(clock.time),
    playing: clock.playing,
    speed: clock.speed,
    held: clock.held,
  }
}
