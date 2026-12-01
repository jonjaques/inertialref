import { describe, expect, it } from 'vitest'
import {
  Matrix4,
  PerspectiveCamera,
  Vector3,
  WebGLCoordinateSystem,
  WebGPUCoordinateSystem,
} from 'three/webgpu'
import type { RenderBody } from '@inertialref/rendering'
import {
  type Quat,
  Quaternion as Q,
  type Vec3,
  Vec,
} from '@inertialref/spatial'
import { createCloudsCamera } from './cloudsCamera.ts'
import { cloudsAnchor, cloudsPlacement } from './cloudsFrame.ts'

/*
 * The camera the port is handed, on a body that moves through render space:
 * Earth's own figures, an eye standing on it, and a frame of its orbit, its
 * turn and a snapped origin between two render calls.
 */

const EARTH_RADIUS = 6_378_137
/** Meters a frame at 60 Hz: Earth's velocity round the sun as the rig measured it at a standing eye. */
const ORBIT_A_FRAME = 485
/**
 * Meters: how far out along an axis the eye goes before the origin is taken
 * again (`REBASE_THRESHOLD`), which is about what render space then moves
 * by; the rig measured 3.6 km.
 */
const ORIGIN_SNAP = 4096
/** Radians a frame at 60 Hz: one turn a sidereal day. */
const TURN_A_FRAME = (2 * Math.PI) / 86_164 / 60

function bodyAt(center: Vec3, orientation: Quat): RenderBody {
  return {
    address: 'b:test',
    orientation,
    trueRadius: EARTH_RADIUS,
    placement: { position: center, compression: 1 },
  } as unknown as RenderBody
}

/** Where the eye stands and how it is turned, in the body's own axes. */
const STOOD: Vec3 = Vec.scale(
  Vec.normalize({ x: 0.3, y: 0.62, z: -0.72 }),
  EARTH_RADIUS + 58,
)
const FACING = Q.fromAxisAngle({ x: 0.2, y: 1, z: -0.4 }, 0.9)
const SUN = Vec.normalize({ x: 1, y: 0.3, z: 0.2 })

/** The scene's camera for an eye fixed in `body`, as render space holds it. */
function sceneCamera(body: RenderBody): PerspectiveCamera {
  const camera = new PerspectiveCamera(50, 16 / 9, 0.05, 1e10)
  const eye = Vec.add(
    body.placement.position,
    Q.rotate(body.orientation, STOOD),
  )
  const facing = Q.multiply(body.orientation, FACING)
  camera.position.set(eye.x, eye.y, eye.z)
  camera.quaternion.set(facing.x, facing.y, facing.z, facing.w)
  camera.updateMatrixWorld(true)
  return camera
}

/** A frame: the body somewhere in render space, the scene's camera on it, and its placement. */
function frame(center: Vec3, orientation: Quat) {
  const body = bodyAt(center, orientation)
  const camera = sceneCamera(body)
  const eye: Vec3 = { ...camera.position }
  return { body, camera, eye }
}

// The eye at render space's origin, as a floating origin keeps it.
const START = frame(Vec.scale(STOOD, -1), Q.IDENTITY)
/** A frame on: the orbit's travel, the origin taken again, and the body's turn. */
const NEXT = frame(
  Vec.add(START.body.placement.position, {
    x: ORBIT_A_FRAME - ORIGIN_SNAP,
    y: 30,
    z: -120,
  }),
  Q.fromAxisAngle({ x: 0, y: 1, z: 0 }, TURN_A_FRAME),
)
const ANCHOR = cloudsAnchor(START.body, START.eye)

/** A frame's placement about the held anchor, as the chain hands it on: a matrix. */
const carried = ({ body, eye }: ReturnType<typeof frame>): Matrix4 =>
  // Row-major into a matrix whose `fromArray` reads columns.
  new Matrix4()
    .fromArray(cloudsPlacement(body, ANCHOR, eye, SUN).worldToAnchor)
    .transpose()

/** The largest difference between two matrices' elements. */
const apart = (a: Matrix4, b: Matrix4): number =>
  Math.max(...a.elements.map((value, k) => Math.abs(value - b.elements[k]!)))

describe('the port’s camera', () => {
  it('stands still on a body that orbits and turns under a snapped origin', () => {
    const port = createCloudsCamera()
    const stood: Matrix4[] = []
    for (const at of [START, NEXT]) {
      port.follow(at.camera, carried(at))
      stood.push(port.camera.matrixWorld.clone())
    }
    // The scene's own camera went with render space: the orbit less the snap.
    expect(
      START.camera.position.distanceTo(NEXT.camera.position),
    ).toBeGreaterThan(ORIGIN_SNAP - ORBIT_A_FRAME - 200)
    // A micrometer: float64 steps a nanometer at Earth's radius, and the
    // product is a few dozen of them.
    expect(apart(stood[0]!, stood[1]!)).toBeLessThan(1e-6)
  })

  it('sees what the scene’s camera sees: a render-space point at the same place in view space', () => {
    const port = createCloudsCamera()
    const { camera } = NEXT
    const toAnchor = carried(NEXT)
    port.follow(camera, toAnchor)
    for (const offset of [
      new Vector3(120, 4000, -900),
      new Vector3(-30_000, 800, 50_000),
    ]) {
      const point = camera.position.clone().add(offset)
      const seen = point.clone().applyMatrix4(camera.matrixWorldInverse)
      const ported = point
        .clone()
        .applyMatrix4(toAnchor)
        .applyMatrix4(port.camera.matrixWorldInverse)
      // A micrometer, the same bound: the carry goes through Earth's radius.
      expect(seen.distanceTo(ported)).toBeLessThan(1e-6)
    }
  })

  it('holds the scene camera’s projection, its clip planes and its depth convention', () => {
    const port = createCloudsCamera()
    // What a new camera holds, and what three's WebGPU renderer leaves the
    // scene's with: the other clip space, and depth reversed.
    expect(port.camera.coordinateSystem).toBe(WebGLCoordinateSystem)
    expect(port.camera.reversedDepth).toBe(false)
    const camera = sceneCamera(START.body)
    camera.coordinateSystem = WebGPUCoordinateSystem
    ;(camera as unknown as { _reversedDepth: boolean })._reversedDepth = true
    camera.updateProjectionMatrix()
    // A jittered projection, as the upscaler leaves it.
    camera.projectionMatrix.elements[8] = 0.00125
    camera.projectionMatrix.elements[9] = -0.0007
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
    port.follow(camera, carried(START))
    expect(port.camera.projectionMatrix.equals(camera.projectionMatrix)).toBe(
      true,
    )
    expect(
      port.camera.projectionMatrixInverse.equals(
        camera.projectionMatrixInverse,
      ),
    ).toBe(true)
    expect(port.camera.near).toBe(camera.near)
    expect(port.camera.far).toBe(camera.far)
    expect(port.camera.reversedDepth).toBe(true)
    expect(port.camera.coordinateSystem).toBe(WebGPUCoordinateSystem)
  })

  it('answers its world position and its view from the matrix it was carried to', () => {
    const port = createCloudsCamera()
    port.follow(NEXT.camera, carried(NEXT))
    const before = port.camera.matrixWorld.clone()
    // The port reads `getWorldPosition`, which recomposes a camera that updates itself.
    const at = port.camera.getWorldPosition(new Vector3())
    expect(port.camera.matrixWorld.equals(before)).toBe(true)
    expect(at.distanceTo(new Vector3().setFromMatrixPosition(before))).toBe(0)
    const inverse = before.clone().invert()
    expect(apart(port.camera.matrixWorldInverse, inverse)).toBeLessThan(1e-12)
    // A scene graph's pass leaves it where it was carried, too.
    port.camera.updateMatrixWorld(true)
    expect(port.camera.matrixWorld.equals(before)).toBe(true)
  })
})
