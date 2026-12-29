import { Color, Vector3 } from 'three'
import { mix, smoothstep } from './noise'

interface Mood {
  time: number
  top: string
  horizon: string
  sun: string
  sunPower: number
  fill: string
  ground: string
  fillPower: number
}

/** A late October day: sunrise just before the line opens, dark before it closes. */
const MOODS: Mood[] = [
  {
    time: 480,
    top: '#5d86ad',
    horizon: '#f6cfa4',
    sun: '#ffc286',
    sunPower: 2.6,
    fill: '#b9cfe8',
    ground: '#8a7455',
    fillPower: 1.1,
  },
  {
    time: 600,
    top: '#3a86c6',
    horizon: '#c5e0ec',
    sun: '#ffe9c9',
    sunPower: 3.3,
    fill: '#c9def0',
    ground: '#93855f',
    fillPower: 1.25,
  },
  {
    time: 780,
    top: '#2f86cc',
    horizon: '#bfe0f0',
    sun: '#fff3dd',
    sunPower: 3.5,
    fill: '#d2e4f2',
    ground: '#93855f',
    fillPower: 1.3,
  },
  {
    time: 930,
    top: '#4f86b8',
    horizon: '#f0d9b4',
    sun: '#ffdca4',
    sunPower: 3.3,
    fill: '#cbdcea',
    ground: '#93805a',
    fillPower: 1.15,
  },
  {
    time: 1020,
    top: '#4b6796',
    horizon: '#f7b27a',
    sun: '#ffa65c',
    sunPower: 3.1,
    fill: '#b0b9d6',
    ground: '#7d644f',
    fillPower: 1.25,
  },
  {
    time: 1065,
    top: '#34406f',
    horizon: '#e07b5c',
    sun: '#ff7a45',
    sunPower: 2.1,
    fill: '#8f93c2',
    ground: '#4f4552',
    fillPower: 1.6,
  },
  {
    time: 1100,
    top: '#141d3f',
    horizon: '#5a4a74',
    sun: '#8fa6dd',
    sunPower: 1.35,
    fill: '#6675ae',
    ground: '#262b45',
    fillPower: 1.75,
  },
  {
    time: 1140,
    top: '#0a1128',
    horizon: '#26335c',
    sun: '#92abe6',
    sunPower: 1.3,
    fill: '#51639c',
    ground: '#1b2038',
    fillPower: 1.6,
  },
]

const parsed = MOODS.map((mood) => ({
  ...mood,
  top: new Color(mood.top),
  horizon: new Color(mood.horizon),
  sun: new Color(mood.sun),
  fill: new Color(mood.fill),
  ground: new Color(mood.ground),
}))

/** The light at one moment. One object is reused, as it changes on every frame. */
export const light = {
  top: new Color(),
  horizon: new Color(),
  sun: new Color(),
  sunPower: 1,
  fill: new Color(),
  ground: new Color(),
  fillPower: 1,
  /** 0 by day, 1 once the lamps are lit. */
  night: 0,
  direction: new Vector3(),
}

export function setLight(time: number) {
  const next = Math.max(
    1,
    parsed.findIndex((mood) => mood.time >= time),
  )
  const [a, b] = [parsed[next - 1], parsed[next]]
  const t = Math.min(1, Math.max(0, (time - a.time) / (b.time - a.time)))
  light.top.lerpColors(a.top, b.top, t)
  light.horizon.lerpColors(a.horizon, b.horizon, t)
  light.sun.lerpColors(a.sun, b.sun, t)
  light.fill.lerpColors(a.fill, b.fill, t)
  light.ground.lerpColors(a.ground, b.ground, t)
  light.sunPower = mix(a.sunPower, b.sunPower, t)
  light.fillPower = mix(a.fillPower, b.fillPower, t)
  light.night = smoothstep(1035, 1092, time)

  // The sun goes round from the left to the right, low all day; the moon takes over at dusk.
  const day = Math.min(1, Math.max(0, (time - 440) / (1085 - 440)))
  const angle = mix(-1.25, 1.25, day)
  light.direction.set(Math.sin(angle), 0.24 + 0.72 * Math.cos(angle), 0.62)
  const moon = smoothstep(1075, 1100, time)
  light.direction.lerp(new Vector3(-0.45, 0.8, 0.4), moon).normalize()
}
