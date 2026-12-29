import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import { ExtrudeGeometry, type Group, MeshStandardMaterial, Object3D, Path, Shape } from 'three'
import type { SimClock } from '../simClock'
import type { Train } from '../types'
import { groundAt, placeAt, type Route } from './route'
import { ball, box, enamel, glow, merge, paint, painted, rod, sweep } from './shapes'
import { light } from './sky'

const GAUGE = 0.36
/** Height of the top of the rails above the line's own level. */
export const RAIL_TOP = 0.13

/** Put a shape built at the origin, facing along +z, onto the line. */
function stand(distance: number, offset: number, turn = 0): Object3D {
  const { position, along } = placeAt(distance, offset)
  const place = new Object3D()
  place.position.copy(position)
  place.rotation.y = Math.atan2(along.x, along.z) + turn
  place.updateMatrix()
  return place
}

function layTrack(route: Route) {
  const parts = []
  const sleepers = []
  for (const side of [-1, 1]) {
    const offset = (d: number) => side * route.spread(d)
    parts.push(
      sweep(
        0,
        route.length,
        [
          [-1.02, -0.45],
          [-0.68, -0.02],
          [0.68, -0.02],
          [1.02, -0.45],
        ],
        '#a39a8c',
        offset,
      ),
    )
    for (const rail of [-GAUGE, GAUGE]) {
      parts.push(
        sweep(
          0,
          route.length,
          [
            [rail - 0.045, 0.02],
            [rail - 0.045, RAIL_TOP],
            [rail + 0.045, RAIL_TOP],
            [rail + 0.045, 0.02],
          ],
          '#6e5a4d',
          offset,
        ),
      )
    }
    for (let d = 0.2; d < route.length; d += 0.48) {
      if (side > 0 && route.spread(d) === 0) continue
      sleepers.push(
        box([1.12, 0.07, 0.2], [0, 0.02, 0], '#4d3d31').applyMatrix4(stand(d, offset(d)).matrix),
      )
    }
  }
  // Buffer stops at both ends.
  for (const [d, turn] of [
    [0.25, 0],
    [route.length - 0.25, Math.PI],
  ]) {
    sleepers.push(
      merge([
        box([0.8, 0.16, 0.12], [0, 0.42, 0], '#c23b32'),
        box([0.1, 0.5, 0.1], [-0.27, 0.2, 0], '#3b3b3b'),
        box([0.1, 0.5, 0.1], [0.27, 0.2, 0], '#3b3b3b'),
      ]).applyMatrix4(stand(d, 0, turn).matrix),
    )
  }
  return merge([...parts, ...sleepers])
}

/** Stone arches wherever the river takes the ground away from under the line. */
function buildViaduct(route: Route) {
  const span = 1.9
  const parts = []
  const shape = new Shape()
  shape.moveTo(-span / 2, 0)
  shape.lineTo(span / 2, 0)
  shape.lineTo(span / 2, -5.5)
  shape.lineTo(-span / 2, -5.5)
  const arch = new Path()
  arch.moveTo(-0.68, -5.4)
  arch.lineTo(-0.68, -1.2)
  arch.absarc(0, -1.2, 0.68, Math.PI, 0, true)
  arch.lineTo(0.68, -5.4)
  shape.holes.push(arch)
  for (let d = span; d < route.length - span; d += span) {
    const { position, across } = placeAt(d)
    const gap = Math.max(
      ...[-0.7, 0, 0.7].map(
        (x) => position.y - groundAt(position.x + across.x * x, position.z + across.z * x),
      ),
    )
    if (gap < 0.75) continue
    const { matrix } = stand(d, 0)
    parts.push(
      paint(new ExtrudeGeometry(shape, { depth: 2, bevelEnabled: false }), '#b3a48c')
        .translate(0, -0.28, -1)
        .rotateY(Math.PI / 2)
        .applyMatrix4(matrix),
      box([0.16, 0.42, span + 0.05], [-1.08, -0.02, 0], '#c4b59b').applyMatrix4(matrix),
      box([0.16, 0.42, span + 0.05], [1.08, -0.02, 0], '#c4b59b').applyMatrix4(matrix),
    )
  }
  return parts.length > 0 ? merge(parts) : null
}

const LOOP_PLATFORM = 2.2
const HALT_PLATFORM = 1.2

function buildStations(route: Route) {
  const solid = []
  const lit = []
  for (const station of route.stations) {
    const middle = route.distanceOf(station.km)
    const loop = station.tracks > 1
    const length = loop ? 9 : 4
    const offset = loop ? LOOP_PLATFORM : HALT_PLATFORM
    for (const side of loop ? [-1, 1] : [-1]) {
      const at = side * offset
      solid.push(
        sweep(
          middle - length / 2,
          middle + length / 2,
          [
            [at - 0.5, -0.9],
            [at - 0.5, 0.3],
            [at + 0.5, 0.3],
            [at + 0.5, -0.9],
          ],
          '#cbbfa8',
        ),
      )
      const lamps = loop ? [-3, -1, 1, 3] : [-1.2, 1.2]
      for (const along of lamps) {
        const { matrix } = stand(middle + along, side * (offset + 0.36))
        solid.push(
          rod([0.025, 0.035, 0.9], [0, 0.72, 0], '#22453b', 'y', 6).applyMatrix4(matrix),
          rod([0.02, 0.1, 0.09], [0, 1.28, 0], '#22453b', 'y', 6).applyMatrix4(matrix),
        )
        lit.push(ball(0.085, [0, 1.18, 0], '#ffffff').applyMatrix4(matrix))
      }
    }
    // The building stands behind the platform, away from the front of the model.
    const { matrix } = stand(middle, -(offset + (loop ? 1.05 : 0.25)))
    if (loop) {
      solid.push(
        box([0.95, 1.5, 3], [0, 0.55, 0], '#e8d9b8').applyMatrix4(matrix),
        box([1.02, 0.22, 3.06], [0, 0.2, 0], '#8f3b2f').applyMatrix4(matrix),
        rod([0.02, 0.86, 0.55], [0, 0, 0], '#5a616b', 'y', 4)
          .rotateY(Math.PI / 4)
          .scale(1.05, 1, 2.75)
          .translate(0, 1.56, 0)
          .applyMatrix4(matrix),
        box([0.62, 0.06, 2.6], [0.72, 1.14, 0], '#22453b').applyMatrix4(matrix),
        box([0.24, 0.75, 0.24], [0, 1.9, 0.9], '#8f4f3c').applyMatrix4(matrix),
        box([0.24, 0.75, 0.24], [0, 1.9, -0.9], '#8f4f3c').applyMatrix4(matrix),
      )
      for (const z of [-1.05, -0.35, 0.35, 1.05]) {
        lit.push(box([0.99, 0.42, 0.3], [0, 0.72, z], '#ffffff').applyMatrix4(matrix))
      }
    } else {
      solid.push(
        box([0.5, 0.8, 1.2], [0, 0.7, 0], '#22453b').applyMatrix4(matrix),
        box([0.72, 0.07, 1.4], [0.04, 1.13, 0], '#5a616b').applyMatrix4(matrix),
      )
      lit.push(box([0.53, 0.26, 0.7], [0, 0.78, 0], '#ffffff').applyMatrix4(matrix))
    }
  }
  return { solid: merge(solid), lit: merge(lit) }
}

const post = merge([
  rod([0.04, 0.055, 2.3], [0, 1.0, 0], '#f0ece0', 'y', 6),
  ball(0.075, [0, 2.2, 0], '#a83228'),
])
const arm = merge([
  box([0.72, 0.15, 0.04], [0.4, 0, 0], '#d23a2f'),
  box([0.09, 0.155, 0.045], [0.6, 0, 0], '#ffffff'),
])
const lampShape = ball(0.09, [0, 0, 0], '#ffffff')

interface SignalProps {
  route: Route
  clock: SimClock
  trains: Train[]
  station: string
  km: number
  /** 1 for trains towards the far end of the line, −1 for the other way. */
  way: 1 | -1
}

/** A semaphore at the end of a loop: it drops when a train may leave into the next section. */
function Signal({ route, clock, trains, station, km, way }: SignalProps) {
  const blade = useRef<Group>(null)
  const lamp = useMemo(() => new MeshStandardMaterial({ color: '#111111' }), [])
  const place = useMemo(
    () => stand(route.distanceOf(km) + way * 6.6, way * 1.85, way > 0 ? 0 : Math.PI),
    [route, km, way],
  )
  const departures = useMemo(() => {
    const at = (code: string) => route.stations.findIndex((s) => s.code === code)
    return trains
      .filter((train) => Math.sign(at(train.to) - at(train.from)) === way)
      .flatMap((train) => train.stops.filter((s) => s.station === station).map((s) => s.depart))
      .filter((time) => time !== null)
  }, [route, trains, station, way])

  useFrame((_, delta) => {
    const clear = departures.some((time) => clock.time > time - 0.8 && clock.time < time + 1.2)
    const target = clear ? -0.85 : 0
    blade.current!.rotation.z += (target - blade.current!.rotation.z) * Math.min(1, delta * 9)
    lamp.emissive.set(clear ? '#2bff88' : '#ff3524')
    lamp.emissiveIntensity = 0.7 + light.night * 3.2
  })
  return (
    <group position={place.position} rotation={place.rotation}>
      <mesh geometry={post} material={painted} castShadow />
      <group ref={blade} position={[0, 1.95, 0]}>
        <mesh geometry={arm} material={painted} castShadow />
      </group>
      <mesh geometry={lampShape} material={lamp} position={[-0.14, 1.95, 0]} />
    </group>
  )
}

export function Railway({
  route,
  clock,
  trains,
}: {
  route: Route
  clock: SimClock
  trains: Train[]
}) {
  const track = useMemo(() => layTrack(route), [route])
  const viaduct = useMemo(() => buildViaduct(route), [route])
  const stations = useMemo(() => buildStations(route), [route])
  const loops = route.stations.filter((s) => s.tracks > 1)
  const lamps = useRef<Group>(null)

  useFrame(() => {
    for (const lamp of lamps.current!.children) {
      ;(lamp as unknown as { intensity: number }).intensity = light.night * 38
    }
  })

  return (
    <group>
      <mesh geometry={track} material={painted} receiveShadow />
      {viaduct && <mesh geometry={viaduct} material={painted} castShadow receiveShadow />}
      <mesh geometry={stations.solid} material={enamel} castShadow receiveShadow />
      <mesh geometry={stations.lit} material={glow} />
      <group ref={lamps}>
        {loops.map(({ code, km }) => {
          const { position } = route.at(km, 0.4)
          return (
            <pointLight
              key={code}
              position={[position.x, position.y + 3, position.z]}
              color="#ffab55"
              distance={15}
              decay={1.7}
              intensity={0}
            />
          )
        })}
      </group>
      {loops.flatMap(({ code, km }, i) =>
        ([1, -1] as const)
          .filter((way) => (way > 0 ? i < loops.length - 1 : i > 0))
          .map((way) => (
            <Signal
              key={`${code}${way}`}
              route={route}
              clock={clock}
              trains={trains}
              station={code}
              km={km}
              way={way}
            />
          )),
      )}
    </group>
  )
}
