import { Component, lazy, Suspense } from 'react'
import type { ReactNode } from 'react'
import type { SceneProps } from './scene/Scene'

// Three.js is most of the download, so the page shows up without waiting for it.
const Scene = lazy(() => import('./scene/Scene'))

const canDraw = (() => {
  try {
    return document.createElement('canvas').getContext('webgl2') !== null
  } catch {
    return false
  }
})()

class Guard extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

/** The 3D view. The timetable can be planned without it, so failing here is never fatal. */
export function Stage(props: SceneProps) {
  const flat = (
    <p className="stage-note">
      This browser can't show the 3D railway. The graph below does everything it does.
    </p>
  )
  if (!canDraw) return flat
  return (
    <Guard fallback={flat}>
      <Suspense fallback={<p className="stage-note">Laying the track…</p>}>
        <Scene {...props} />
      </Suspense>
    </Guard>
  )
}
