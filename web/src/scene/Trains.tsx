import { type ThreeEvent, useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { type Group, IcosahedronGeometry, type InstancedMesh, Object3D, Vector3 } from 'three'
import { type SimClock, useClock } from '../simClock'
import { inPlatform, kmAt, pathOf } from '../time'
import type { Train } from '../types'
import type { Anchors } from './anchors'
import { RAIL_TOP } from './Railway'
import { placeAt, type Route } from './route'
import { enamel, glow } from './shapes'
import { consist } from './stock'

/** Trains are a little larger than life, to read well across the whole model. */
const SCALE = 1.34

interface Chimney {
  position: Vector3
  working: boolean
  steam: boolean
}

interface TrainProps {
  train: Train
  route: Route
  clock: SimClock
  chimneys: Map<string, Chimney>
  anchors: Anchors
  onSelect: (id: string) => void
}

function RunningTrain({ train, route, clock, chimneys, anchors, onSelect }: TrainProps) {
  const vehicles = consist(train.kind)
  const path = useMemo(() => pathOf(train, route.stations), [train, route])
  const way = path[path.length - 1][1] > path[0][1] ? 1 : -1
  const cars = useRef<(Group | null)[]>([])
  const chimney = useMemo<Chimney>(
    () => ({ position: new Vector3(), working: false, steam: train.kind === 'steam' }),
    [train.kind],
  )

  useEffect(() => {
    chimneys.set(train.id, chimney)
    return () => {
      chimneys.delete(train.id)
      anchors.forget(train.id)
    }
  }, [chimneys, chimney, anchors, train.id])

  useFrame(() => {
    const middle = route.distanceOf(kmAt(path, clock.time))
    const total = vehicles.reduce((sum, v) => sum + v.length, 0) * SCALE
    let front = total / 2
    vehicles.forEach((vehicle, i) => {
      const car = cars.current[i]
      if (!car) return
      const distance = middle + way * (front - (vehicle.length * SCALE) / 2)
      front -= vehicle.length * SCALE
      // Left-hand running at the loops, so passing trains take a track each.
      const { position, along } = placeAt(distance, -way * route.spread(distance))
      car.position.copy(position)
      car.position.y += RAIL_TOP
      car.lookAt(position.addScaledVector(along, way).setY(car.position.y + along.y * way))
    })
    const engine = cars.current[0]
    if (engine) {
      chimney.position.set(0, 1.42, train.kind === 'steam' ? 0.98 : 0).applyMatrix4(engine.matrix)
      const { x, y, z } = engine.position
      anchors.point(train.id).set(x, y + 3.2, z)
    }
    chimney.working =
      clock.playing && clock.time > train.depart - 0.5 && clock.time < train.arrive + 0.2
  })

  const select = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation()
    onSelect(train.id)
  }
  return (
    <group
      onClick={select}
      onPointerOver={() => (document.body.style.cursor = 'pointer')}
      onPointerOut={() => (document.body.style.cursor = '')}
    >
      {vehicles.map((vehicle, i) => (
        <group
          key={i}
          scale={SCALE}
          ref={(group) => {
            cars.current[i] = group
          }}
        >
          <mesh geometry={vehicle.body} material={enamel} castShadow receiveShadow />
          {vehicle.lit && <mesh geometry={vehicle.lit} material={glow} />}
          {/* A generous target: the engines are small when seen from afar. */}
          <mesh visible={false} position={[0, 0.8, 0]}>
            <boxGeometry args={[2.4, 2.2, vehicle.length]} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

const PUFFS = 150
const puffShape = new IcosahedronGeometry(1, 1)

/** Smoke lives in real time, not railway time, so it still drifts away when the clock stops. */
function Smoke({ chimneys }: { chimneys: Map<string, Chimney> }) {
  const mesh = useRef<InstancedMesh>(null)
  const puffs = useMemo(
    () =>
      Array.from({ length: PUFFS }, () => ({
        position: new Vector3(),
        drift: new Vector3(),
        age: 1,
        life: 1,
        size: 0,
      })),
    [],
  )
  const place = useMemo(() => new Object3D(), [])
  const state = useRef({ next: 0, due: 0 })

  useFrame((_, elapsed) => {
    const delta = Math.min(elapsed, 0.05)
    state.current.due -= delta
    if (state.current.due <= 0) {
      state.current.due = 0.085
      for (const { position, working, steam } of chimneys.values()) {
        if (!working) continue
        const puff = puffs[state.current.next++ % PUFFS]
        puff.position.copy(position)
        puff.drift.set(0.35 + Math.random() * 0.3, steam ? 1.5 : 0.9, (Math.random() - 0.5) * 0.35)
        puff.age = 0
        puff.life = steam ? 2.4 : 0.9
        puff.size = steam ? 0.55 + Math.random() * 0.3 : 0.2
      }
    }
    puffs.forEach((puff, i) => {
      puff.age += delta / puff.life
      puff.position.addScaledVector(puff.drift, delta)
      puff.drift.y *= 1 - delta * 0.55
      const size = puff.age >= 1 ? 0 : puff.size * Math.sin(Math.PI * Math.sqrt(puff.age))
      place.position.copy(puff.position)
      place.scale.setScalar(Math.max(size, 0.0001))
      place.updateMatrix()
      mesh.current!.setMatrixAt(i, place.matrix)
    })
    mesh.current!.instanceMatrix.needsUpdate = true
  })
  return (
    <instancedMesh ref={mesh} args={[puffShape, undefined, PUFFS]} frustumCulled={false} castShadow>
      <meshStandardMaterial color="#f4f1ec" roughness={1} transparent opacity={0.82} />
    </instancedMesh>
  )
}

interface Props {
  trains: Train[]
  route: Route
  clock: SimClock
  anchors: Anchors
  onSelect: (id: string) => void
}

export function Trains({ trains, route, clock, anchors, onSelect }: Props) {
  const { minute } = useClock(clock)
  const chimneys = useMemo(() => new Map<string, Chimney>(), [])
  return (
    <>
      {trains
        .filter((train) => inPlatform(train, minute))
        .map((train) => (
          <RunningTrain
            key={train.id}
            train={train}
            route={route}
            clock={clock}
            chimneys={chimneys}
            anchors={anchors}
            onSelect={onSelect}
          />
        ))}
      <Smoke chimneys={chimneys} />
    </>
  )
}
