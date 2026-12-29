import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  IcosahedronGeometry,
  MeshStandardMaterial,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { placeAt } from './route'

/** Most of the model is a few merged, vertex-coloured shapes sharing these materials. */
export const painted = new MeshStandardMaterial({
  vertexColors: true,
  flatShading: true,
  roughness: 0.85,
})
export const enamel = new MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.38,
  metalness: 0.15,
})
/** Windows and lamps: dark glass by day, lit after dusk. */
export const glow = new MeshStandardMaterial({
  color: '#2c3a40',
  emissive: '#ffb65c',
  emissiveIntensity: 0,
  roughness: 0.25,
})

export function paint(geometry: BufferGeometry, color: string): BufferGeometry {
  const plain = geometry.index ? geometry.toNonIndexed() : geometry
  plain.deleteAttribute('uv')
  const { r, g, b } = new Color(color)
  const count = plain.getAttribute('position').count
  const colors = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) colors.set([r, g, b], i * 3)
  plain.setAttribute('color', new BufferAttribute(colors, 3))
  return plain
}

type Triple = [number, number, number]

export const box = (size: Triple, at: Triple, color: string) =>
  paint(new BoxGeometry(...size), color).translate(...at)

export const ball = (radius: number, at: Triple, color: string, detail = 1) =>
  paint(new IcosahedronGeometry(radius, detail), color).translate(...at)

/** A cylinder standing up, or lying along the given axis. */
export function rod(
  [top, bottom, height]: Triple,
  at: Triple,
  color: string,
  axis: 'x' | 'y' | 'z' = 'y',
  sides = 14,
) {
  const geometry = paint(new CylinderGeometry(top, bottom, height, sides), color)
  if (axis === 'x') geometry.rotateZ(-Math.PI / 2)
  if (axis === 'z') geometry.rotateX(Math.PI / 2)
  return geometry.translate(...at)
}

export function merge(parts: BufferGeometry[]): BufferGeometry {
  return mergeGeometries(parts)
}

/** Build a geometry from loose triangles, one colour each. */
export class Triangles {
  private readonly points: number[] = []
  private readonly colors: number[] = []

  add(a: Triple, b: Triple, c: Triple, color: Color) {
    this.points.push(...a, ...b, ...c)
    for (let i = 0; i < 3; i++) this.colors.push(color.r, color.g, color.b)
  }

  quad(a: Triple, b: Triple, c: Triple, d: Triple, color: Color) {
    this.add(a, b, c, color)
    this.add(b, d, c, color)
  }

  build(): BufferGeometry {
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(this.points), 3))
    geometry.setAttribute('color', new BufferAttribute(new Float32Array(this.colors), 3))
    geometry.computeVertexNormals()
    return geometry
  }
}

/** Pull a cross-section, given as [across, up] points, along the line. */
export function sweep(
  from: number,
  to: number,
  profile: [number, number][],
  color: string,
  offset: (distance: number) => number = () => 0,
): BufferGeometry {
  const steps = Math.max(1, Math.ceil((to - from) / 0.5))
  const tint = new Color(color)
  const triangles = new Triangles()
  let previous: Triple[] | null = null
  for (let i = 0; i <= steps; i++) {
    const distance = from + ((to - from) * i) / steps
    const { position, across } = placeAt(distance, offset(distance))
    const row = profile.map(([x, y]): Triple => [
      position.x + across.x * x,
      position.y + y,
      position.z + across.z * x,
    ])
    for (let j = 1; previous && j < row.length; j++) {
      triangles.quad(previous[j - 1], previous[j], row[j - 1], row[j], tint)
    }
    previous = row
  }
  return triangles.build()
}
