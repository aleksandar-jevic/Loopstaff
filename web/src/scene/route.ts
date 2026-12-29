import { CatmullRomCurve3, Vector3 } from 'three'
import type { Station } from '../types'
import { fbm, mix, smoothstep } from './noise'

/** The model's board, in scene units. */
export const BOARD = { width: 136, depth: 72, base: -5 }
export const WATER = 0
/** Scene units a minute takes on the time threads that hang over the line. */
export const RISE = 0.42

/** Track beyond the first and last stations, so a whole train fits. */
const OVERRUN = 8
const LOOP_HALF = 9
const LOOP_TAPER = 4
const TRACK_GAP = 1.02

const plan = new CatmullRomCurve3(
  [
    [-63, 15],
    [-54, 17],
    [-43, 14],
    [-32, 5],
    [-20, -4],
    [-6, -5],
    [6, 3],
    [17, 12],
    [30, 13],
    [40, 5],
    [49, -5],
    [63, -9],
  ].map(([x, z]) => new Vector3(x, 0, z)),
  false,
  'centripetal',
)
plan.arcLengthDivisions = 1200
const TRACK_LENGTH = plan.getLength()

const altitude = (u: number) => 2.2 + 7 * smoothstep(-0.25, 1.15, u) - 0.4

const river: [number, number][] = [
  [-11, -40],
  [-15, -28],
  [-24, -17],
  [-25, -7],
  [-31, 4],
  [-37, 17],
  [-41, 30],
  [-43, 40],
]

function distanceToRiver(x: number, z: number): number {
  let best = Infinity
  for (let i = 1; i < river.length; i++) {
    const [ax, az] = river[i - 1]
    const [bx, bz] = river[i]
    const [dx, dz] = [bx - ax, bz - az]
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)))
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t))
  }
  return best
}

export interface Place {
  position: Vector3
  /** Unit vector along the line, towards the far end. */
  along: Vector3
  /** Unit vector across the line. */
  across: Vector3
}

/** A stretch of track by distance in scene units, where 0 is the start of the rails. */
export function placeAt(distance: number, offset = 0): Place {
  const u = Math.min(1, Math.max(0, distance / TRACK_LENGTH))
  const flat = plan.getPointAt(u)
  const along = plan.getTangentAt(u)
  along.y = ((altitude(u + 0.002) - altitude(u - 0.002)) / (0.004 * TRACK_LENGTH)) as number
  along.normalize()
  const across = new Vector3(-along.z, 0, along.x).normalize()
  flat.y = altitude(u)
  return { position: flat.addScaledVector(across, offset), along, across }
}

/** Samples of the centre line, for measuring distances from it. */
const samples = Array.from({ length: 500 }, (_, i) => {
  const { position } = placeAt((i / 499) * TRACK_LENGTH)
  return position
})

export function nearestTrack(x: number, z: number): { distance: number; height: number } {
  let best = Infinity
  let height = 0
  for (const p of samples) {
    const d = (p.x - x) ** 2 + (p.z - z) ** 2
    if (d < best) {
      best = d
      height = p.y
    }
  }
  return { distance: Math.sqrt(best), height }
}

/** The ground: fells rising to the back and the right, a lake at the left, a river between. */
export function groundAt(x: number, z: number): number {
  const rolling = fbm(x * 0.055 + 20, z * 0.055 + 11)
  const crags = 1 - Math.abs(fbm(x * 0.075 + 3, z * 0.075 + 40) * 2 - 1)
  const back = smoothstep(-4, -36, z) * mix(0.35, 1, smoothstep(-62, -12, x))
  const right = smoothstep(18, 66, x) * smoothstep(30, -12, z)
  let ground =
    1.2 +
    5.4 * smoothstep(-60, 60, x) +
    4.6 * (rolling - 0.45) +
    back * (4 + 17 * crags * crags) +
    right * 6 * crags -
    2.4 * smoothstep(14, 38, z)

  const lake = Math.hypot((x + 52) / 19, (z - 33) / 13)
  ground = mix(-2.2, ground, smoothstep(0.55, 1.15, lake))

  // Lay the trackbed: an embankment or a cutting that eases into the hillside.
  const track = nearestTrack(x, z)
  ground = mix(track.height - 0.32, ground, smoothstep(1.9, 8, track.distance))

  // The river cuts through everything, embankment included; a viaduct spans the gap.
  return Math.min(ground, -1.1 + 11 * smoothstep(1.2, 9.5, distanceToRiver(x, z)))
}

/** Where the timetable's kilometres are on the model. */
export class Route {
  readonly length = TRACK_LENGTH
  readonly stations: Station[]
  private readonly unitsPerKm: number

  constructor(stations: Station[]) {
    this.stations = stations
    this.unitsPerKm = (TRACK_LENGTH - 2 * OVERRUN) / stations[stations.length - 1].km
  }

  distanceOf(km: number): number {
    return OVERRUN + km * this.unitsPerKm
  }

  /** How far each of the two tracks lies from the centre: together, except at a loop. */
  spread(distance: number): number {
    let spread = 0
    for (const station of this.stations) {
      if (station.tracks < 2) continue
      const away = Math.abs(distance - this.distanceOf(station.km))
      spread = Math.max(spread, 1 - smoothstep(LOOP_HALF - LOOP_TAPER, LOOP_HALF, away))
    }
    return spread * TRACK_GAP
  }

  at(km: number, offset = 0): Place {
    return placeAt(this.distanceOf(km), offset)
  }
}
