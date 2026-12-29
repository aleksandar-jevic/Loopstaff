import { CameraControls, CameraControlsImpl, PerformanceMonitor } from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import {
  Bloom,
  EffectComposer,
  N8AO,
  SMAA,
  TiltShift2,
  ToneMapping,
  Vignette,
} from '@react-three/postprocessing'
import { ToneMappingMode } from 'postprocessing'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  type DirectionalLight,
  type HemisphereLight,
  type PerspectiveCamera,
  PCFShadowMap,
  Vector3,
} from 'three'
import type { SimClock } from '../simClock'
import { kmAt, pathOf } from '../time'
import type { Conflict, Station, Train } from '../types'
import type { Anchors } from './anchors'
import { Landscape, Sky } from './Landscape'
import { Railway } from './Railway'
import { BOARD, Route } from './route'
import { glow } from './shapes'
import { light, setLight } from './sky'
import { Threads } from './Threads'
import { Trains } from './Trains'

/** Where the camera looks. The number makes asking twice for the same view a new request. */
export type View =
  | { kind: 'line'; n: number }
  | { kind: 'station'; code: string; n: number }
  | { kind: 'conflict'; id: string; n: number }
  | { kind: 'train'; id: string; n: number }

export interface SceneProps {
  stations: Station[]
  trains: Train[]
  conflicts: Conflict[]
  clock: SimClock
  selectedId: string | null
  activeConflict: string | null
  showThreads: boolean
  anchors: Anchors
  view: View
  /** Pixels at the right and the bottom that panels cover. */
  covered: { right: number; bottom: number }
  onSelect: (id: string) => void
}

const SHADOW = 82

function Daylight({ clock }: { clock: SimClock }) {
  const sun = useRef<DirectionalLight>(null)
  const fill = useRef<HemisphereLight>(null)
  useFrame(() => {
    setLight(clock.time)
    sun.current!.position.copy(light.direction).multiplyScalar(120)
    sun.current!.color.copy(light.sun)
    sun.current!.intensity = light.sunPower
    fill.current!.color.copy(light.fill)
    fill.current!.groundColor.copy(light.ground)
    fill.current!.intensity = light.fillPower
    glow.emissiveIntensity = light.night * 3.6
  }, -1)
  return (
    <>
      <hemisphereLight ref={fill} />
      <directionalLight
        ref={sun}
        castShadow
        shadow-mapSize={[4096, 4096]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.06}
        shadow-camera-left={-SHADOW}
        shadow-camera-right={SHADOW}
        shadow-camera-top={50}
        shadow-camera-bottom={-50}
        shadow-camera-near={20}
        shadow-camera-far={230}
      />
    </>
  )
}

const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Flies to whatever was asked for, and otherwise leaves the camera to the visitor. */
function Camera(props: SceneProps & { route: Route }) {
  const { view, trains, conflicts, clock, route, covered } = props
  const controls = useRef<CameraControls>(null)
  const camera = useThree((state) => state.camera) as PerspectiveCamera
  const size = useThree((state) => state.size)
  const target = useMemo(() => new Vector3(), [])

  // Centre the picture in the part of the window that no panel covers.
  useEffect(() => {
    camera.setViewOffset(
      size.width,
      size.height,
      covered.right / 2,
      covered.bottom / 2,
      size.width,
      size.height,
    )
  }, [camera, size, covered.right, covered.bottom])

  const free = {
    width: Math.max(260, size.width - covered.right),
    height: Math.max(200, size.height - covered.bottom),
  }
  const wide = (units: number) => {
    const perUnit = 2 * Math.tan((camera.fov * Math.PI) / 360)
    return Math.max(
      units / (perUnit * (free.width / size.height)),
      (units * 0.5) / (perUnit * (free.height / size.height)),
    )
  }

  const look = (at: Vector3, distance: number, turn: number, tilt: number, smooth = !calm) => {
    const x = at.x + distance * Math.sin(turn) * Math.cos(tilt)
    const y = at.y + distance * Math.sin(tilt)
    const z = at.z + distance * Math.cos(turn) * Math.cos(tilt)
    void controls.current?.setLookAt(x, y, z, at.x, at.y, at.z, smooth)
  }

  const placed = useRef(false)
  useEffect(() => {
    const at = (code: string) => route.at(route.stations.find((s) => s.code === code)!.km).position
    if (view.kind === 'line') {
      const centre = new Vector3(0, 9, 0)
      if (!placed.current) look(centre, wide(BOARD.width) * 2, 0.75, 0.62, false)
      // On a tall screen, look along the model rather than across it.
      if (free.width < free.height) look(centre, wide(BOARD.width * 1.2), -0.85, 0.5)
      else look(centre, wide(BOARD.width * 1.3), -0.2, 0.4)
    } else if (view.kind === 'station') {
      look(at(view.code), 30, -0.45, 0.42)
    } else if (view.kind === 'conflict') {
      const conflict = conflicts.find((c) => c.id === view.id)
      if (conflict) {
        const [a, b] = conflict.between.map(at)
        look(a.clone().lerp(b, 0.5), Math.max(34, wide(a.distanceTo(b) * 1.75)), -0.2, 0.4)
      }
    }
    placed.current = true
    // Only a new request moves the camera, not a changed timetable or window.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view])

  const followed = view.kind === 'train' ? trains.find((t) => t.id === view.id) : undefined
  const path = useMemo(() => followed && pathOf(followed, route.stations), [followed, route])
  const chasing = useRef<number>(0)
  useFrame(() => {
    if (!path || !controls.current) {
      chasing.current = 0
      return
    }
    target.copy(route.at(kmAt(path, clock.time)).position)
    target.y += 0.8
    if (chasing.current !== view.n) {
      chasing.current = view.n
      look(target, 29, path[path.length - 1][1] > path[0][1] ? 0.5 : -0.5, 0.3)
    }
    void controls.current.moveTo(target.x, target.y, target.z, !calm)
  })

  return (
    <CameraControls
      ref={controls}
      makeDefault
      minDistance={8}
      maxDistance={420}
      minPolarAngle={0.25}
      maxPolarAngle={1.5}
      smoothTime={0.55}
      draggingSmoothTime={0.14}
      mouseButtons-right={CameraControlsImpl.ACTION.TRUCK}
      mouseButtons-wheel={CameraControlsImpl.ACTION.DOLLY}
    />
  )
}

/** Moves the page's labels to where their subjects now are. */
function LabelPlacer({ route, anchors }: { route: Route; anchors: Anchors }) {
  useEffect(() => {
    for (const { code, km } of route.stations) {
      const { position } = route.at(km, 3)
      anchors.point(code).set(position.x, position.y, position.z)
    }
  }, [route, anchors])
  const seen = useMemo(() => new Vector3(), [])
  useFrame(({ camera, size }) =>
    anchors.place((point) => seen.copy(point).project(camera), size.width, size.height),
  )
  return null
}

export default function Scene(props: SceneProps) {
  const { stations, trains, conflicts, clock, selectedId, activeConflict, showThreads } = props
  const names = stations.map((s) => `${s.code} ${s.name} ${s.km} ${s.tracks}`).join()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const route = useMemo(() => new Route(stations), [names])
  // Start at full quality, step down if the frame rate can't keep up, and back when it can.
  const [quality, setQuality] = useState(2)

  return (
    <Canvas
      shadows={{ type: PCFShadowMap }}
      dpr={quality === 2 ? [1, 2] : 1}
      camera={{ fov: 30, near: 1, far: 1000, position: [120, 110, 150] }}
      gl={{ antialias: false, powerPreference: 'high-performance' }}
    >
      <PerformanceMonitor
        bounds={() => [25, 55]}
        onDecline={() => setQuality((q) => Math.max(0, q - 1))}
        onIncline={() => setQuality((q) => Math.min(2, q + 1))}
        flipflops={6}
      />
      <Daylight clock={clock} />
      <Sky />
      <Landscape route={route} />
      <Railway route={route} clock={clock} trains={trains} />
      <Trains
        trains={trains}
        route={route}
        clock={clock}
        anchors={props.anchors}
        onSelect={props.onSelect}
      />
      {showThreads && (
        <Threads
          trains={trains}
          conflicts={conflicts}
          route={route}
          clock={clock}
          selectedId={selectedId}
          activeConflict={activeConflict}
          anchors={props.anchors}
        />
      )}
      <Camera {...props} route={route} />
      <LabelPlacer route={route} anchors={props.anchors} />
      {quality > 0 ? (
        <EffectComposer multisampling={0}>
          <N8AO aoRadius={2.2} intensity={2.4} distanceFalloff={0.6} halfRes quality="medium" />
          <Bloom mipmapBlur luminanceThreshold={1.05} intensity={0.75} />
          <TiltShift2 blur={0.06} />
          <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
          <Vignette offset={0.28} darkness={0.42} />
          <SMAA />
        </EffectComposer>
      ) : null}
    </Canvas>
  )
}
