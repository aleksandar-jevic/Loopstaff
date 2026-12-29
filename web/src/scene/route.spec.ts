import { describe, expect, it } from 'vitest'
import type { Station } from '../types'
import { groundAt, placeAt, Route } from './route'

const stations: Station[] = [
  { code: 'A', name: 'First', km: 0, tracks: 3 },
  { code: 'B', name: 'Halt', km: 5, tracks: 1 },
  { code: 'C', name: 'Loop', km: 10, tracks: 2 },
  { code: 'D', name: 'Last', km: 17.5, tracks: 2 },
]
const route = new Route(stations)

describe('Route', () => {
  it('keeps distances on the model in proportion to the real line', () => {
    const [a, b, c] = [0, 5, 10].map((km) => route.distanceOf(km))
    expect(b - a).toBeCloseTo(c - b)
    // Room beyond the last station for the rest of the train.
    expect(route.distanceOf(17.5)).toBeLessThan(route.length - 6)
  })

  it('has two tracks at a loop and one everywhere else', () => {
    expect(route.spread(route.distanceOf(10))).toBeGreaterThan(0.9)
    expect(route.spread(route.distanceOf(5))).toBe(0)
    expect(route.spread(route.distanceOf(7.5))).toBe(0)
  })

  it('never lets a hillside bury the rails', () => {
    for (let d = 0; d <= route.length; d += 0.5) {
      for (const offset of [-1, 0, 1]) {
        const { position } = placeAt(d, offset)
        expect(groundAt(position.x, position.z)).toBeLessThan(position.y - 0.1)
      }
    }
  })
})
