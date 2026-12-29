import { describe, expect, it } from 'vitest'
import { SimClock } from './simClock'

const at = (time: number, stops: number[] = []) => {
  const clock = new SimClock(time)
  clock.setHours(480, 1140)
  clock.setStops(stops)
  return clock
}

describe('SimClock', () => {
  it('runs a minute a second at 60×, and only while playing', () => {
    const clock = at(600)
    clock.tick(5)
    expect(clock.time).toBe(600)
    clock.play()
    clock.tick(5)
    expect(clock.time).toBe(605)
    clock.setSpeed(240)
    clock.tick(5)
    expect(clock.time).toBe(625)
  })

  it('stops exactly at a conflict, once, and then goes past it', () => {
    const clock = at(734, [860, 735])
    clock.play()
    clock.tick(3)
    expect(clock).toMatchObject({ time: 735, playing: false, held: 735 })
    clock.play()
    expect(clock.held).toBeNull()
    clock.tick(3)
    expect(clock).toMatchObject({ time: 738, playing: true })
  })

  it('does not stop when somebody drags it past a conflict', () => {
    const clock = at(700, [735])
    clock.seek(800)
    expect(clock).toMatchObject({ time: 800, held: null })
  })

  it('stays inside opening hours and starts the day again from the end', () => {
    const clock = at(100)
    expect(clock.time).toBe(480)
    clock.seek(2000)
    expect(clock.time).toBe(1140)
    clock.play()
    expect(clock.time).toBe(480)
  })

  it('tells React about whole minutes, not every frame', () => {
    const clock = at(600)
    let renders = 0
    clock.play()
    clock.subscribe(() => renders++)
    for (let i = 0; i < 60; i++) clock.tick(1 / 60 + 1e-9)
    expect(renders).toBe(1)
  })
})
