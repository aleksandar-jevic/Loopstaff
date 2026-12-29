// Nothing here may import Three.js: the page loads this at once, and the 3D view later.

interface Position {
  x: number
  y: number
  z: number
}

class Point implements Position {
  x = 0
  y = 0
  z = 0

  set(x: number, y: number, z: number) {
    this.x = x
    this.y = y
    this.z = z
  }
}

/** Labels that matter more win when two would overlap. */
export const PRIORITY = { alarm: 3, train: 2, loop: 1, halt: 0 }

interface Label {
  element: HTMLElement
  priority: number
}

/**
 * Ties ordinary buttons in the page to moving points in the 3D scene. The scene says where each
 * thing is, the page says which button names it, and `place` brings them together every frame
 * without going through React.
 */
export class Anchors {
  private readonly points = new Map<string, Point>()
  private readonly labels = new Map<string, Label>()

  point(id: string): Point {
    let point = this.points.get(id)
    if (!point) this.points.set(id, (point = new Point()))
    return point
  }

  forget(id: string) {
    this.points.delete(id)
  }

  label(id: string, priority: number, element: HTMLElement) {
    this.labels.set(id, { element, priority })
    return () => {
      this.labels.delete(id)
    }
  }

  /** `project` turns a point in the scene into −1…1 across the screen, as a camera sees it. */
  place(project: (point: Position) => Position, width: number, height: number) {
    const taken: { x: number; y: number; w: number; h: number }[] = []
    const ordered = [...this.labels].sort(([, a], [, b]) => b.priority - a.priority)
    for (const [id, { element, priority }] of ordered) {
      const point = this.points.get(id)
      let shown = false
      if (point) {
        const { x, y, z } = project(point)
        const box = {
          x: ((x + 1) / 2) * width,
          y: ((1 - y) / 2) * height,
          w: element.offsetWidth,
          h: element.offsetHeight,
        }
        const clear = () =>
          !taken.some(
            (other) =>
              Math.abs(other.x - box.x) < (other.w + box.w) / 2 + 2 &&
              Math.abs(other.y - box.y) < (other.h + box.h) / 2 + 2,
          )
        shown = z < 1
        if (priority < PRIORITY.train) {
          shown &&= clear()
        } else {
          // Trains and conflicts always show, stacked if need be; the names of places give way.
          for (let tries = 0; shown && tries < 4 && !clear(); tries++) box.y -= box.h + 3
        }
        if (shown) {
          taken.push(box)
          element.style.transform = `translate(${box.x}px, ${box.y}px) translate(-50%, -50%)`
        }
      }
      const visibility = shown ? 'visible' : 'hidden'
      if (element.style.visibility !== visibility) element.style.visibility = visibility
    }
  }
}
