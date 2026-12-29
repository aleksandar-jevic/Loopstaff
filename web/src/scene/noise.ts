/** Small deterministic helpers: the same railway grows out of the same numbers every time. */

export function random(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function hash(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return s - Math.floor(s)
}

function noise(x: number, y: number): number {
  const [xi, yi] = [Math.floor(x), Math.floor(y)]
  const [xf, yf] = [x - xi, y - yi]
  const u = xf * xf * (3 - 2 * xf)
  const v = yf * yf * (3 - 2 * yf)
  const top = hash(xi, yi) * (1 - u) + hash(xi + 1, yi) * u
  const bottom = hash(xi, yi + 1) * (1 - u) + hash(xi + 1, yi + 1) * u
  return top * (1 - v) + bottom * v
}

/** Layered noise between 0 and 1. */
export function fbm(x: number, y: number): number {
  return (
    noise(x, y) * 0.53 +
    noise(x * 2.1 + 9, y * 2.1 + 4) * 0.27 +
    noise(x * 4.3 + 2, y * 4.3 + 7) * 0.13 +
    noise(x * 8.7 + 5, y * 8.7 + 1) * 0.07
  )
}

export const mix = (a: number, b: number, t: number) => a + (b - a) * t

export function smoothstep(from: number, to: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)))
  return t * t * (3 - 2 * t)
}
