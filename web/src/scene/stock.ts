import type { BufferGeometry } from 'three'
import { ExtrudeGeometry, Shape } from 'three'
import type { TrainKind } from '../types'
import { hash } from './noise'
import { ball, box, merge, paint, rod } from './shapes'

/** Rolling stock: each vehicle faces +z and stands on the rails at y = 0. */
export interface Vehicle {
  length: number
  body: BufferGeometry
  lit: BufferGeometry | null
}

/** The same colours as the lines on the graph. */
export const LIVERY: Record<TrainKind, string> = {
  steam: '#2f7fdd',
  diesel: '#ee6c2c',
  goods: '#12ab8a',
}

const BLACK = '#25272b'
const STEEL = '#6b6f75'
const CREAM = '#f3e6c8'
const BRASS = '#d8ab3f'

function wheels(radius: number, positions: number[], color = BLACK) {
  return positions.flatMap((z) =>
    [-0.27, 0.27].flatMap((x) => [
      rod([radius, radius, 0.07], [x, radius, z], color, 'x', 16),
      rod([radius * 0.35, radius * 0.35, 0.09], [x, radius, z], STEEL, 'x', 8),
    ]),
  )
}

/** A rough pile of lumps, `reach` long either way. */
const heap = (y: number, reach: number, color: string) =>
  Array.from({ length: 16 }, (_, i) => {
    const [x, z] = [hash(i, 1) - 0.5, hash(i, 2) - 0.5]
    const peak = 1 - Math.hypot(x, z)
    return ball(0.1 + hash(i, 3) * 0.07, [x * 0.46, y + peak * 0.12, z * 2 * reach], color, 0)
  })

const buffers = (z: number) =>
  [-0.22, 0.22].map((x) => rod([0.055, 0.055, 0.14], [x, 0.36, z], STEEL, 'z', 8))

function steamEngine(color: string): Vehicle {
  return {
    length: 2.3,
    body: merge([
      box([0.5, 0.12, 2.15], [0, 0.32, 0], BLACK),
      ...wheels(0.25, [-0.55, -0.02, 0.51]),
      ...wheels(0.14, [0.92]),
      // Coupling rods and cylinders.
      box([0.03, 0.05, 1.15], [0.34, 0.24, -0.02], STEEL),
      box([0.03, 0.05, 1.15], [-0.34, 0.24, -0.02], STEEL),
      rod([0.11, 0.11, 0.36], [0.31, 0.32, 0.86], color, 'z', 12),
      rod([0.11, 0.11, 0.36], [-0.31, 0.32, 0.86], color, 'z', 12),
      box([0.76, 0.05, 1.7], [0, 0.52, 0.25], BLACK),
      box([0.78, 0.04, 1.72], [0, 0.49, 0.25], '#b5382c'),
      rod([0.29, 0.31, 1.25], [0, 0.82, 0.25], color, 'z', 22),
      rod([0.3, 0.3, 0.32], [0, 0.82, 0.98], BLACK, 'z', 22),
      rod([0.25, 0.25, 0.04], [0, 0.82, 1.15], '#3a3d42', 'z', 22),
      ...[-0.15, 0.25, 0.65].map((z) => rod([0.318, 0.318, 0.035], [0, 0.82, z], BRASS, 'z', 22)),
      rod([0.12, 0.085, 0.32], [0, 1.22, 0.98], BLACK),
      rod([0.13, 0.13, 0.05], [0, 1.37, 0.98], BRASS),
      ball(0.13, [0, 1.13, 0.42], BRASS, 2),
      rod([0.06, 0.06, 0.18], [0, 1.16, 0.02], BRASS),
      box([0.72, 0.72, 0.56], [0, 0.88, -0.68], color),
      box([0.82, 0.06, 0.78], [0, 1.27, -0.72], BLACK),
      box([0.72, 0.15, 0.07], [0, 0.36, 1.08], '#b5382c'),
      ...buffers(1.17),
    ]),
    lit: merge([
      box([0.735, 0.24, 0.26], [0, 1.04, -0.64], '#ffffff'),
      ball(0.075, [0, 0.55, 1.12], '#ffffff', 1),
    ]),
  }
}

function tender(color: string): Vehicle {
  return {
    length: 1.15,
    body: merge([
      box([0.5, 0.1, 1.05], [0, 0.32, 0], BLACK),
      ...wheels(0.18, [-0.32, 0.32]),
      box([0.7, 0.48, 1.02], [0, 0.62, 0], color),
      box([0.72, 0.045, 1.04], [0, 0.82, 0], BRASS),
      ...heap(0.84, 0.36, '#232327'),
    ]),
    lit: null,
  }
}

function coach(color: string): Vehicle {
  return {
    length: 2.35,
    body: merge([
      box([0.5, 0.12, 2.15], [0, 0.3, 0], BLACK),
      ...wheels(0.14, [-0.85, -0.55, 0.55, 0.85]),
      box([0.72, 0.34, 2.2], [0, 0.52, 0], color),
      box([0.71, 0.36, 2.2], [0, 0.86, 0], CREAM),
      box([0.735, 0.03, 2.21], [0, 0.69, 0], BRASS),
      rod([0.4, 0.4, 2.24], [0, 0, 0], '#4a4f57', 'z', 20)
        .scale(0.94, 0.42, 1)
        .translate(0, 1.03, 0),
    ]),
    lit: merge(
      [-0.88, -0.53, -0.18, 0.18, 0.53, 0.88].map((z) =>
        box([0.725, 0.2, 0.24], [0, 0.87, z], '#ffffff'),
      ),
    ),
  }
}

function dieselEngine(color: string): Vehicle {
  const side = new Shape()
  side.moveTo(-1.2, 0.3)
  side.lineTo(1.2, 0.3)
  side.lineTo(1.24, 0.74)
  side.lineTo(1, 1.16)
  side.lineTo(-1, 1.16)
  side.lineTo(-1.24, 0.74)
  const hull = paint(
    new ExtrudeGeometry(side, { depth: 0.62, bevelSize: 0.06, bevelThickness: 0.06 }),
    color,
  )
  return {
    length: 2.6,
    body: merge([
      hull.translate(0, 0, -0.31).rotateY(-Math.PI / 2),
      ...wheels(0.17, [-0.85, -0.45, 0.45, 0.85]),
      box([0.4, 0.2, 0.55], [0, 0.22, 0], BLACK),
      box([0.755, 0.1, 2.3], [0, 0.62, 0], CREAM),
      box([0.5, 0.07, 1.6], [0, 1.22, 0], '#4a4f57'),
      ...[-0.45, 0, 0.45].map((z) => rod([0.14, 0.14, 0.06], [0, 1.27, z], BLACK)),
      box([0.6, 0.12, 0.05], [0, 0.4, 1.28], '#f2c230'),
      box([0.6, 0.12, 0.05], [0, 0.4, -1.28], '#f2c230'),
    ]),
    lit: merge([
      ...[1, -1].map((end) =>
        box([0.56, 0.26, 0.04], [0, 0, 0], '#ffffff')
          .rotateX(end * -0.52)
          .translate(0, 0.98, end * 1.19),
      ),
      ...[-0.72, 0.72].map((z) => box([0.752, 0.18, 0.24], [0, 0.95, z], '#ffffff')),
      ball(0.06, [-0.22, 0.62, 1.27], '#ffffff'),
      ball(0.06, [0.22, 0.62, 1.27], '#ffffff'),
    ]),
  }
}

function wagon(color: string, load: string): Vehicle {
  return {
    length: 1.45,
    body: merge([
      box([0.5, 0.1, 1.3], [0, 0.3, 0], BLACK),
      ...wheels(0.15, [-0.4, 0.4]),
      box([0.72, 0.42, 1.3], [0, 0.56, 0], color),
      ...[-0.45, 0, 0.45].map((z) => box([0.75, 0.42, 0.06], [0, 0.56, z], BLACK)),
      ...heap(0.76, 0.48, load),
    ]),
    lit: null,
  }
}

const built = new Map<TrainKind, Vehicle[]>()

/** The vehicles of a train, front first. */
export function consist(kind: TrainKind): Vehicle[] {
  let vehicles = built.get(kind)
  if (!vehicles) {
    const color = LIVERY[kind]
    if (kind === 'steam') {
      const carriage = coach(color)
      vehicles = [steamEngine(color), tender(color), carriage, carriage]
    } else if (kind === 'diesel') {
      const carriage = coach(color)
      vehicles = [dieselEngine(color), carriage, carriage]
    } else {
      const [stone, slate] = [wagon('#8b5a3c', '#a8a49a'), wagon('#6d747c', '#4d5560')]
      vehicles = [dieselEngine(color), stone, slate, stone, slate]
    }
    built.set(kind, vehicles)
  }
  return vehicles
}
