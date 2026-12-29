import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { BufferAttribute, BufferGeometry, Color, DoubleSide, ShaderMaterial, Vector3 } from 'three'
import { type SimClock, useClock } from '../simClock'
import { HORIZON, inSight, pathOf } from '../time'
import type { Conflict, Train } from '../types'
import type { Anchors } from './anchors'
import { placeAt, RISE, type Route } from './route'
import { LIVERY } from './stock'

/**
 * The timetable in space and time. Each train's whole journey hangs above the line as a thread,
 * where height is time still to come. As the clock runs the threads sink, and a train is always
 * where its thread meets the rails. Two threads that cross between loops are two trains that
 * would meet.
 */
const LIFT = 0.55
const SIDES = 6

const sinking = /* glsl */ `
  attribute float time;
  uniform float now;
  varying float ahead;
  vec3 sink(vec3 p, float t) {
    ahead = t - now;
    return p + vec3(0.0, ahead * ${RISE.toFixed(3)}, 0.0);
  }`

const threadMaterial = (color: string) =>
  new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      now: { value: 0 },
      morph: { value: 1 },
      radius: { value: 0.09 },
      color: { value: new Color(color) },
      strength: { value: 1 },
    },
    vertexShader: /* glsl */ `
      ${sinking}
      attribute vec3 ring;
      attribute float before;
      uniform float morph, radius;
      varying float shade;
      void main() {
        vec3 p = sink(position, mix(before, time, morph));
        // Seen from afar, a thread keeps its width on the screen.
        p += ring * radius * clamp(distance(cameraPosition, p) / 60.0, 1.0, 5.0);
        shade = 0.82 + 0.18 * ring.y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 color;
      uniform float strength;
      varying float ahead, shade;
      void main() {
        if (ahead < 0.0) discard;
        float fade = 1.0 - smoothstep(${(HORIZON * 0.45).toFixed(1)}, ${HORIZON.toFixed(1)}, ahead);
        float near = exp(-ahead * 0.35);
        gl_FragColor = vec4(color * shade * (1.45 + near * 2.2), fade * strength);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })

/** A tube along the journey, with each point's time kept apart so the shader can move it. */
function weave(train: Train, route: Route) {
  const path = pathOf(train, route.stations)
  const points: { at: Vector3; time: number }[] = []
  const add = (km: number, time: number) => {
    const { position } = route.at(km)
    points.push({ at: position.setY(position.y + LIFT), time })
  }
  add(path[0][1], path[0][0])
  for (let i = 1; i < path.length; i++) {
    const [t0, km0] = path[i - 1]
    const [t1, km1] = path[i]
    const steps = Math.max(1, Math.ceil(Math.abs(km1 - km0) / 0.16))
    for (let n = 1; n <= steps; n++) {
      add(km0 + ((km1 - km0) * n) / steps, t0 + ((t1 - t0) * n) / steps)
    }
  }

  const raised = points.map(({ at, time }) => at.clone().setY(at.y + time * RISE))
  const positions: number[] = []
  const rings: number[] = []
  const times: number[] = []
  const index: number[] = []
  const tangent = new Vector3()
  points.forEach(({ at, time }, i) => {
    tangent
      .subVectors(raised[Math.min(i + 1, raised.length - 1)], raised[Math.max(i - 1, 0)])
      .normalize()
    const side = new Vector3().crossVectors(tangent, new Vector3(0, 1, 0))
    if (side.lengthSq() < 0.001) side.copy(placeAt(0).across)
    side.normalize()
    const up = new Vector3().crossVectors(side, tangent)
    for (let s = 0; s < SIDES; s++) {
      const angle = (s / SIDES) * Math.PI * 2
      positions.push(at.x, at.y, at.z)
      rings.push(
        ...side.clone().multiplyScalar(Math.cos(angle)).addScaledVector(up, Math.sin(angle)),
      )
      times.push(time)
      if (i > 0) {
        const [a, b] = [(i - 1) * SIDES + s, (i - 1) * SIDES + ((s + 1) % SIDES)]
        index.push(a, b, a + SIDES, b, b + SIDES, a + SIDES)
      }
    }
  })
  return { positions, rings, times, index }
}

interface ThreadProps {
  train: Train
  route: Route
  clock: SimClock
  emphasis: 'none' | 'selected' | 'other'
}

function Thread({ train, route, clock, emphasis }: ThreadProps) {
  const previous = useRef<number[] | null>(null)
  const geometry = useMemo(() => {
    const { positions, rings, times, index } = weave(train, route)
    const made = new BufferGeometry()
    made.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
    made.setAttribute('ring', new BufferAttribute(new Float32Array(rings), 3))
    made.setAttribute('time', new BufferAttribute(new Float32Array(times), 1))
    // A retimed train's thread slides from its old times to its new ones.
    const old = previous.current?.length === times.length ? previous.current : times
    made.setAttribute('before', new BufferAttribute(new Float32Array(old), 1))
    made.setIndex(index)
    return made
  }, [train, route])
  const material = useMemo(() => threadMaterial(LIVERY[train.kind]), [train.kind])

  useEffect(() => {
    previous.current = Array.from(geometry.getAttribute('time').array)
    material.uniforms.morph.value = 0
    return () => geometry.dispose()
  }, [geometry, material])

  useFrame((_, delta) => {
    const { now, morph, radius, strength } = material.uniforms
    const ease = Math.min(1, delta * 5)
    now.value = clock.time
    morph.value += (1 - morph.value) * ease
    radius.value += ((emphasis === 'selected' ? 0.17 : 0.1) - radius.value) * ease
    strength.value += ((emphasis === 'other' ? 0.4 : 0.95) - strength.value) * ease
  })
  return <mesh geometry={geometry} material={material} frustumCulled={false} renderOrder={3} />
}

const wallMaterial = () =>
  new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    uniforms: { now: { value: 0 }, alert: { value: 0 }, beat: { value: 0 } },
    vertexShader: /* glsl */ `
      ${sinking}
      attribute vec2 spot;
      varying vec2 at;
      void main() {
        at = spot;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(sink(position, time), 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float alert, beat;
      varying float ahead;
      varying vec2 at;
      void main() {
        if (ahead < 0.0) discard;
        float stripe = smoothstep(0.44, 0.5, abs(fract((at.x + at.y * 1.4) * 0.55) - 0.5) + 0.22);
        float fade = 1.0 - smoothstep(${(HORIZON * 0.6).toFixed(1)}, ${HORIZON.toFixed(1)}, ahead);
        float alpha = (0.3 + 0.3 * stripe + alert * (0.14 + 0.12 * sin(beat * 4.0))) * fade;
        gl_FragColor = vec4(vec3(1.0, 0.13, 0.11) * (1.05 + alert * 0.8), alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })

interface WallProps {
  conflict: Conflict
  route: Route
  clock: SimClock
  active: boolean
  anchors: Anchors
}

/** The stretch of line, and of time, that two trains can't share. */
function ConflictWall({ conflict, route, clock, active, anchors }: WallProps) {
  const material = useMemo(wallMaterial, [])
  const { geometry, middle } = useMemo(() => {
    const [from, to] = conflict.between.map((code) =>
      route.distanceOf(route.stations.find((s) => s.code === code)!.km),
    )
    // At a station the trouble is the station itself.
    const [start, end] = from === to ? [from - 3, to + 3] : [from, to]
    const steps = Math.ceil((end - start) / 0.5)
    const positions: number[] = []
    const times: number[] = []
    const spots: number[] = []
    const index: number[] = []
    for (let i = 0; i <= steps; i++) {
      const distance = start + ((end - start) * i) / steps
      const { position } = placeAt(distance)
      for (const time of [conflict.start, Math.max(conflict.end, conflict.start + 3)]) {
        positions.push(position.x, position.y + LIFT, position.z)
        times.push(time)
        spots.push(distance, (time - conflict.start) * RISE)
      }
      if (i > 0) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2)
    }
    const made = new BufferGeometry()
    made.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
    made.setAttribute('time', new BufferAttribute(new Float32Array(times), 1))
    made.setAttribute('spot', new BufferAttribute(new Float32Array(spots), 2))
    made.setIndex(index)
    return { geometry: made, middle: placeAt((start + end) / 2).position }
  }, [conflict, route])

  useEffect(() => () => geometry.dispose(), [geometry])
  useEffect(() => () => anchors.forget(conflict.id), [anchors, conflict.id])

  useFrame((_, delta) => {
    material.uniforms.now.value = clock.time
    material.uniforms.beat.value += delta
    material.uniforms.alert.value = active ? 1 : 0
    const height = Math.max(0, (conflict.start + conflict.end) / 2 - clock.time) * RISE
    anchors.point(conflict.id).set(middle.x, middle.y + LIFT + height, middle.z)
  })
  return (
    <>
      <mesh geometry={geometry} material={material} frustumCulled={false} renderOrder={2} />
    </>
  )
}

interface Props {
  trains: Train[]
  conflicts: Conflict[]
  route: Route
  clock: SimClock
  selectedId: string | null
  activeConflict: string | null
  anchors: Anchors
}

export function Threads(props: Props) {
  const { trains, conflicts, route, clock, selectedId, activeConflict, anchors } = props
  const { minute } = useClock(clock)
  const shown = trains.filter((train) => inSight(train.depart, train.arrive, minute))
  const chosen = shown.some((train) => train.id === selectedId)
  return (
    <>
      {shown.map((train) => (
        <Thread
          key={train.id}
          train={train}
          route={route}
          clock={clock}
          emphasis={!chosen ? 'none' : train.id === selectedId ? 'selected' : 'other'}
        />
      ))}
      {conflicts
        .filter((conflict) => inSight(conflict.start, conflict.end, minute))
        .map((conflict) => (
          <ConflictWall
            key={conflict.id}
            conflict={conflict}
            route={route}
            clock={clock}
            active={conflict.id === activeConflict}
            anchors={anchors}
          />
        ))}
    </>
  )
}
