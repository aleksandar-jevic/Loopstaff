import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import {
  BoxGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  type BufferGeometry,
  type Group,
  type InstancedMesh,
  type Material,
  Object3D,
  ShaderMaterial,
  SRGBColorSpace,
} from 'three'
import { fbm, hash, random, smoothstep } from './noise'
import { BOARD, groundAt, nearestTrack, type Route, WATER } from './route'
import { ball, box, glow, merge, paint, painted, rod, Triangles } from './shapes'
import { light } from './sky'

const CELLS = { x: 190, z: 100 }

interface Spot {
  position: [number, number, number]
  scale: number
  turn: number
  color?: string
}

/** Everything that doesn't move: laid out once from the route. */
function survey(route: Route) {
  const { width, depth, base } = BOARD
  const heights: number[][] = []
  for (let i = 0; i <= CELLS.x; i++) {
    heights.push([])
    for (let j = 0; j <= CELLS.z; j++) {
      heights[i].push(groundAt((i / CELLS.x - 0.5) * width, (j / CELLS.z - 0.5) * depth))
    }
  }
  const px = (i: number) => (i / CELLS.x - 0.5) * width
  const pz = (j: number) => (j / CELLS.z - 0.5) * depth
  const point = (i: number, j: number): [number, number, number] => [px(i), heights[i][j], pz(j)]

  const land = new Triangles()
  for (let i = 0; i < CELLS.x; i++) {
    for (let j = 0; j < CELLS.z; j++) {
      const [a, b, c, d] = [point(i, j), point(i, j + 1), point(i + 1, j), point(i + 1, j + 1)]
      const steep = Math.max(a[1], b[1], c[1], d[1]) - Math.min(a[1], b[1], c[1], d[1])
      land.add(a, b, c, groundColor(a, b, c, steep))
      land.add(b, d, c, groundColor(b, d, c, steep))
    }
  }

  // The cut edge of the model: turf, soil, then rock.
  const layers: [number, Color][] = [
    [0, new Color('#6d5136')],
    [0.9, new Color('#54402f')],
    [2.6, new Color('#5d5852')],
  ]
  const edge = (from: [number, number, number], to: [number, number, number]) => {
    layers.forEach(([down, color], n) => {
      const next = layers[n + 1]?.[0]
      const y = (top: number, by: number | undefined) =>
        by === undefined ? base : Math.max(base, top - by)
      land.quad(
        [from[0], y(from[1], down), from[2]],
        [from[0], y(from[1], next), from[2]],
        [to[0], y(to[1], down), to[2]],
        [to[0], y(to[1], next), to[2]],
        color,
      )
    })
  }
  for (let i = 0; i < CELLS.x; i++) {
    edge(point(i, CELLS.z), point(i + 1, CELLS.z))
    edge(point(i + 1, 0), point(i, 0))
  }
  for (let j = 0; j < CELLS.z; j++) {
    edge(point(CELLS.x, j + 1), point(CELLS.x, j))
    edge(point(0, j), point(0, j + 1))
  }

  const dice = random(1846)
  const conifers: Spot[] = []
  const broadleaves: Spot[] = []
  const rocks: Spot[] = []
  const sheep: Spot[] = []
  const houses: Spot[] = []

  for (const station of route.stations) {
    const { position } = route.at(station.km)
    const wanted = station.tracks > 1 ? 9 : 3
    let found = 0
    for (let tries = 0; tries < 400 && found < wanted; tries++) {
      const angle = dice() * Math.PI * 2
      const away = 5.2 + dice() * 5.5
      const x = position.x + Math.cos(angle) * away
      const z = position.z + Math.sin(angle) * away
      if (Math.abs(x) > width / 2 - 2 || Math.abs(z) > depth / 2 - 2) continue
      const y = groundAt(x, z)
      const slope = Math.abs(groundAt(x + 1, z) - y) + Math.abs(groundAt(x, z + 1) - y)
      if (y < 0.7 || slope > 1.1 || nearestTrack(x, z).distance < 4.4) continue
      if (houses.some((h) => Math.hypot(h.position[0] - x, h.position[2] - z) < 2.1)) continue
      houses.push({
        position: [x, y - 0.12, z],
        scale: 0.85 + dice() * 0.35,
        turn: Math.round(dice() * 3) * 0.6 + dice() * 0.2,
        color: ['#f1e8d6', '#d9cdb8', '#c9bda9', '#e9dcc0'][Math.floor(dice() * 4)],
      })
      found++
    }
  }

  for (let n = 0; n < 9500; n++) {
    const x = (dice() - 0.5) * (width - 1.5)
    const z = (dice() - 0.5) * (depth - 1.5)
    const [roll, size, turn] = [dice(), dice(), dice() * Math.PI * 2]
    const y = groundAt(x, z)
    if (y < 0.55 || y > 17) continue
    const track = nearestTrack(x, z).distance
    if (track < 3.1) continue
    if (houses.some((h) => Math.hypot(h.position[0] - x, h.position[2] - z) < 1.7)) continue
    const slope = Math.abs(groundAt(x + 0.7, z) - y) + Math.abs(groundAt(x, z + 0.7) - y)
    const wood = fbm(x * 0.085 + 50, z * 0.085 + 13)
    const spot: Spot = { position: [x, y, z], scale: 0.6 + size * 0.7, turn }

    if (slope > 1.9) {
      if (roll < 0.16) rocks.push({ ...spot, scale: 0.25 + size * 0.5, color: '#8d8a83' })
    } else if (wood > (z > 0 ? 0.56 : 0.52) && track > 4) {
      const evergreen = fbm(x * 0.05 + 7, z * 0.05 + 90) + y * 0.018 > 0.56
      if (evergreen) {
        conifers.push({ ...spot, color: ['#2d5140', '#39614a', '#28483f'][n % 3] })
      } else {
        const autumn = ['#c9612a', '#dd9a2e', '#a8431f', '#e3b440', '#8a8b3a', '#bd7526']
        broadleaves.push({ ...spot, color: autumn[Math.floor(hash(x, z) * autumn.length)] })
      }
    } else if (roll < 0.05) {
      broadleaves.push({
        ...spot,
        scale: spot.scale * 0.85,
        color: roll < 0.025 ? '#d18a2c' : '#7f8a3c',
      })
    } else if (roll > 0.965 && slope < 0.5 && y < 9 && sheep.length < 90) {
      sheep.push({ ...spot, scale: 0.8 + size * 0.3 })
    }
  }
  return { land: land.build(), conifers, broadleaves, rocks, sheep, houses }
}

const GRASS = ['#86a04b', '#789544', '#93a955', '#a3ad5a', '#6d8c43'].map((c) => new Color(c))
const BRACKEN = new Color('#b0713a')
const HEATHER = new Color('#86586f')
const MOOR = new Color('#a08f52')
const ROCK = new Color('#8f8b84')
const SCREE = new Color('#a9a49b')
const SHORE = new Color('#c9b48a')

function groundColor(
  a: [number, number, number],
  b: [number, number, number],
  c: [number, number, number],
  steep: number,
): Color {
  const x = (a[0] + b[0] + c[0]) / 3
  const y = (a[1] + b[1] + c[1]) / 3
  const z = (a[2] + b[2] + c[2]) / 3
  const grain = hash(a[0] + c[0] * 0.7, a[2] + b[2] * 1.3)
  const color = new Color()

  if (y < 0.4) return color.copy(SHORE).lerp(ROCK, grain * 0.4 + smoothstep(0, -1.5, y) * 0.6)
  // Low, gentle ground is a patchwork of fields.
  const field = hash(Math.floor((x * 0.93 + z * 0.36) / 6.5), Math.floor((z * 0.93 - x * 0.36) / 5))
  color.copy(GRASS[Math.floor(field * GRASS.length)])
  const wild = smoothstep(4.5, 9, y + (fbm(x * 0.1, z * 0.1) - 0.5) * 7)
  const patch = fbm(x * 0.16 + 70, z * 0.16 + 31)
  const moor = patch > 0.56 ? HEATHER : patch > 0.44 ? BRACKEN : MOOR
  color.lerp(moor, wild * 0.9)
  color.lerp(steep > 1.25 ? ROCK : color, smoothstep(0.9, 1.7, steep))
  color.lerp(SCREE, smoothstep(13, 19, y + (patch - 0.5) * 6))
  return color.multiplyScalar(0.93 + grain * 0.14)
}

const conifer = merge([
  rod([0.07, 0.1, 0.5], [0, 0.2, 0], '#6b5140', 'y', 5),
  ...[
    [0.62, 0.95, 0.75],
    [0.48, 0.85, 1.25],
    [0.32, 0.8, 1.75],
  ].map(([r, h, y], i) =>
    paint(new ConeGeometry(r, h, 7), ['#d6d6d6', '#ebebeb', '#ffffff'][i]).translate(0, y, 0),
  ),
])
const broadleaf = merge([
  rod([0.06, 0.11, 0.7], [0, 0.3, 0], '#5d4a3b', 'y', 5),
  ball(0.52, [0, 1.02, 0], '#ffffff'),
  ball(0.36, [0.33, 0.82, 0.14], '#e2e2e2'),
  ball(0.33, [-0.3, 0.85, -0.16], '#d4d4d4'),
])
const sheepShape = merge([
  ball(0.17, [0, 0.22, 0], '#f3efe4').scale(0.85, 0.9, 1.25),
  ball(0.075, [0, 0.25, 0.25], '#35302d'),
])
const houseShape = (() => {
  const roof = new Triangles()
  const slate = new Color('#5c6470')
  const [x, y, z, top] = [0.6, 0.86, 0.82, 1.4]
  roof.quad([-x, y, -z], [-x, y, z], [0, top, -z], [0, top, z], slate)
  roof.quad([x, y, z], [x, y, -z], [0, top, z], [0, top, -z], slate)
  const gable = new Color('#efefef')
  roof.add([-x + 0.1, y, z - 0.08], [x - 0.1, y, z - 0.08], [0, top - 0.08, z - 0.08], gable)
  roof.add([x - 0.1, y, -z + 0.08], [-x + 0.1, y, -z + 0.08], [0, top - 0.08, -z + 0.08], gable)
  return merge([
    box([1, 1.1, 1.45], [0, 0.33, 0], '#ffffff'),
    roof.build(),
    box([0.2, 0.5, 0.2], [0.22, 1.3, 0.4], '#8a5a48'),
  ])
})()
const houseWindows = merge(
  [-0.36, 0.36].flatMap((z) =>
    [0.3, 0.64].flatMap((y) => [
      paint(new BoxGeometry(1.03, 0.17, 0.2), '#ffffff').translate(0, y, z),
    ]),
  ),
)
const rock = ball(0.6, [0, 0.1, 0], '#ffffff', 0)

function Scatter({
  shape,
  material,
  spots,
  shadows = true,
}: {
  shape: BufferGeometry
  material: Material
  spots: Spot[]
  shadows?: boolean
}) {
  const mesh = useRef<InstancedMesh>(null)
  useLayoutEffect(() => {
    const place = new Object3D()
    const color = new Color()
    spots.forEach((spot, i) => {
      place.position.set(...spot.position)
      place.rotation.set(0, spot.turn, 0)
      place.scale.setScalar(spot.scale)
      place.updateMatrix()
      mesh.current!.setMatrixAt(i, place.matrix)
      if (spot.color) mesh.current!.setColorAt(i, color.set(spot.color))
    })
    mesh.current!.instanceMatrix.needsUpdate = true
    if (mesh.current!.instanceColor) mesh.current!.instanceColor.needsUpdate = true
  }, [spots])
  return (
    <instancedMesh
      ref={mesh}
      args={[shape, material, spots.length]}
      castShadow={shadows}
      receiveShadow={shadows}
      frustumCulled={false}
    />
  )
}

const waterMaterial = new ShaderMaterial({
  transparent: true,
  uniforms: {
    time: { value: 0 },
    deep: { value: new Color('#1d5a66') },
    sky: { value: light.top },
    horizon: { value: light.horizon },
    sun: { value: light.sun },
    direction: { value: light.direction },
    brightness: { value: 1 },
  },
  vertexShader: /* glsl */ `
    varying vec3 world;
    varying float top;
    void main() {
      top = normal.y;
      vec4 p = modelMatrix * vec4(position, 1.0);
      world = p.xyz;
      gl_Position = projectionMatrix * viewMatrix * p;
    }`,
  fragmentShader: /* glsl */ `
    uniform float time, brightness;
    uniform vec3 deep, sky, horizon, sun, direction;
    varying vec3 world;
    varying float top;
    void main() {
      vec2 p = world.xz;
      vec3 normal = normalize(vec3(
        sin(p.x * 2.3 + time * 1.1) * 0.05 + sin((p.x + p.y) * 5.1 - time * 1.7) * 0.035,
        1.0,
        cos(p.y * 2.9 - time * 0.9) * 0.05 + sin((p.y - p.x * 0.6) * 6.3 + time * 1.4) * 0.035));
      vec3 view = normalize(cameraPosition - world);
      float fresnel = 0.14 + 0.86 * pow(1.0 - max(dot(view, normal), 0.0), 3.0);
      vec3 reflected = mix(horizon, sky, clamp(reflect(-view, normal).y * 1.4, 0.0, 1.0));
      vec3 color = mix(deep * brightness, reflected, fresnel);
      float glint = pow(max(dot(reflect(-direction, normal), view), 0.0), 160.0);
      if (top < 0.5) {
        // The cut edge of the lake: still water, seen from the side.
        color = deep * brightness * (1.5 + world.y * 0.3);
        glint = 0.0;
      }
      gl_FragColor = vec4(color + sun * glint * 2.2 * brightness, mix(0.82, 0.97, fresnel));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
})

function Water() {
  useFrame((_, delta) => {
    waterMaterial.uniforms.time.value += Math.min(delta, 0.1)
    waterMaterial.uniforms.brightness.value =
      0.12 + 0.88 * Math.min(1, light.sunPower / 3) * (1 - light.night * 0.7)
  })
  // A thin slab rather than a plane, so the water also shows in the model's cut edge.
  return (
    <mesh position={[0, WATER - 1.6, 0]} material={waterMaterial}>
      <boxGeometry args={[BOARD.width - 0.06, 3.2, BOARD.depth - 0.06]} />
    </mesh>
  )
}

const cloudShape = merge([
  ball(2.1, [0, 0, 0], '#ffffff', 2),
  ball(1.6, [2.1, -0.3, 0.3], '#ffffff', 2),
  ball(1.4, [-2, -0.4, -0.2], '#ffffff', 2),
  ball(1.1, [3.5, -0.6, 0], '#ffffff', 2),
  ball(1, [0.9, 0.9, -0.7], '#ffffff', 2),
]).scale(1, 0.55, 1)

function Clouds() {
  const group = useRef<Group>(null)
  useFrame((_, delta) => {
    for (const cloud of group.current!.children) {
      cloud.position.x += delta * 0.35
      if (cloud.position.x > 78) cloud.position.x = -78
      // Shrink at the ends of the model rather than pop out of sight.
      cloud.scale.setScalar(
        cloud.userData.size * smoothstep(78, 62, Math.abs(cloud.position.x)) + 0.001,
      )
    }
  })
  return (
    <group ref={group}>
      {[-58, -31, -4, 22, 47, 70].map((x, i) => (
        <mesh
          key={x}
          geometry={cloudShape}
          material={painted}
          position={[x, 21 + (i % 3) * 2.2, -31 + (i % 2) * 5]}
          userData={{ size: 0.9 + (i % 4) * 0.22 }}
          castShadow
        />
      ))}
    </group>
  )
}

/** The wooden plinth, with the railway's name on a brass plate. */
function Plinth({ route }: { route: Route }) {
  const { width, depth, base } = BOARD
  const plate = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 2048
    canvas.height = 160
    const texture = new CanvasTexture(canvas)
    texture.colorSpace = SRGBColorSpace
    texture.anisotropy = 8
    const first = route.stations[0].name
    const last = route.stations[route.stations.length - 1].name
    const draw = () => {
      const pen = canvas.getContext('2d')!
      pen.fillStyle = '#c9a03c'
      pen.fillRect(0, 0, canvas.width, canvas.height)
      pen.strokeStyle = '#5d4510'
      pen.lineWidth = 5
      pen.strokeRect(14, 14, canvas.width - 28, canvas.height - 28)
      pen.fillStyle = '#2e2208'
      pen.font = '600 88px "Barlow Condensed", "Arial Narrow", sans-serif'
      pen.letterSpacing = '14px'
      pen.textAlign = 'center'
      pen.textBaseline = 'middle'
      pen.fillText(`${first} & ${last} Railway`.toUpperCase(), canvas.width / 2, 86)
      texture.needsUpdate = true
    }
    draw()
    void document.fonts.load('600 88px "Barlow Condensed"').then(draw)
    return texture
  }, [route])
  return (
    <group>
      <mesh position={[0, base - 1.4, 0]} receiveShadow castShadow>
        <boxGeometry args={[width + 2.4, 2.8, depth + 2.4]} />
        <meshStandardMaterial color="#4a2f20" roughness={0.45} />
      </mesh>
      <mesh position={[0, base - 1.4, depth / 2 + 1.22]}>
        <planeGeometry args={[25.6, 2]} />
        <meshStandardMaterial map={plate} roughness={0.35} metalness={0.35} />
      </mesh>
    </group>
  )
}

const skyMaterial = new ShaderMaterial({
  depthWrite: false,
  side: 1,
  uniforms: {
    top: { value: light.top },
    horizon: { value: light.horizon },
    sun: { value: light.sun },
    direction: { value: light.direction },
    night: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec3 ray;
    void main() {
      ray = position;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 top, horizon, sun, direction;
    uniform float night;
    varying vec3 ray;
    float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
    void main() {
      vec3 d = normalize(ray);
      vec3 color = mix(horizon, top, smoothstep(-0.55, 0.0, d.y));
      color = mix(color, horizon * 0.8, smoothstep(-0.45, -0.95, d.y));
      vec3 cell = floor(d * 120.0);
      float dot = 1.0 - smoothstep(0.05, 0.22, length(fract(d * 120.0) - 0.5));
      float star = step(0.993, hash(cell)) * dot * smoothstep(-0.35, 0.1, d.y);
      color += star * night * (0.7 + 1.2 * hash(cell + 3.0));
      gl_FragColor = vec4(color, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
})

export function Sky() {
  useFrame(() => {
    skyMaterial.uniforms.night.value = light.night
  })
  return (
    <mesh material={skyMaterial} frustumCulled={false} renderOrder={-1}>
      <sphereGeometry args={[480, 32, 24]} />
    </mesh>
  )
}

export function Landscape({ route }: { route: Route }) {
  const model = useMemo(() => survey(route), [route])
  return (
    <group>
      <mesh geometry={model.land} material={painted} receiveShadow castShadow />
      <Scatter shape={conifer} material={painted} spots={model.conifers} />
      <Scatter shape={broadleaf} material={painted} spots={model.broadleaves} />
      <Scatter shape={rock} material={painted} spots={model.rocks} />
      <Scatter shape={sheepShape} material={painted} spots={model.sheep} />
      <Scatter shape={houseShape} material={painted} spots={model.houses} />
      <Scatter
        shape={houseWindows}
        material={glow}
        spots={model.houses.map((h) => ({ ...h, color: undefined }))}
        shadows={false}
      />
      <Water />
      <Clouds />
      <Plinth route={route} />
    </group>
  )
}
