import { expect, it } from 'vitest'
import { clock, kmAt, parseClock, signed } from './time'

it('reads and writes times of day', () => {
  expect(clock(8 * 60 + 5)).toBe('08:05')
  expect(parseClock('14:05')).toBe(845)
  expect(parseClock('')).toBeNull()
  expect(signed(-3)).toBe('−3 min')
})

it('finds a train between stations, waiting, and before and after its run', () => {
  const path: [number, number][] = [
    [600, 0],
    [610, 6],
    [615, 6],
    [620, 9],
  ]
  expect([590, 605, 612, 615, 618, 700].map((t) => kmAt(path, t))).toEqual([0, 3, 6, 6, 7.8, 9])
})
