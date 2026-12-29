import { PerspectiveCamera, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { Anchors, PRIORITY } from './anchors'

const label = () =>
  ({ offsetWidth: 60, offsetHeight: 20, style: {} }) as unknown as HTMLElement & {
    style: { visibility: string; transform: string }
  }

it('puts labels over their subjects and lets the important one win', () => {
  const camera = new PerspectiveCamera(50, 2, 1, 100)
  camera.position.set(0, 0, 10)
  camera.updateMatrixWorld()
  const anchors = new Anchors()
  const [station, train, behind, unknown] = [label(), label(), label(), label()]
  anchors.label('station', PRIORITY.loop, station)
  anchors.label('train', PRIORITY.train, train)
  anchors.label('behind', PRIORITY.alarm, behind)
  anchors.label('unknown', PRIORITY.alarm, unknown)
  anchors.point('station').set(0, 0, 0)
  anchors.point('train').set(0.1, 0, 0)
  anchors.point('behind').set(0, 0, 50)

  anchors.place((point) => new Vector3().copy(point).project(camera), 800, 400)
  expect(train.style.visibility).toBe('visible')
  expect(station.style.visibility).toBe('hidden')
  expect(behind.style.visibility).toBe('hidden')
  expect(unknown.style.visibility).toBe('hidden')

  anchors.point('train').set(4, 0, 0)
  anchors.place((point) => new Vector3().copy(point).project(camera), 800, 400)
  expect(station.style.visibility).toBe('visible')
  expect(station.style.transform).toContain('translate(400px, 200px)')
})
