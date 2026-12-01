import { type Matrix4, PerspectiveCamera } from 'three/webgpu'

/*
 * The camera the port is handed: the scene's, carried into the anchor's frame.
 *
 * The port's world is the anchor's frame (`cloudsFrame.ts`), where a cloud
 * keeps its place from one frame to the next, and not render space, where an
 * eye standing on a body moves at the body's velocity and jumps when the
 * origin is taken again. The scene's camera stands in render space, so the
 * port gets one of its own: the same pose through `worldToAnchor`, and the
 * same projection, clip planes and depth convention. The two cameras put a
 * point at one place in view space, to the float64 of the product, so a
 * depth the scene wrote is the depth the port reads it as.
 *
 * It is a camera of no scene, and it does not update itself: the port reads
 * `getWorldPosition`, which recomposes a self-updating camera's world matrix
 * from a position and a quaternion nobody set.
 *
 * It is a perspective camera because the scene's is: the port picks its
 * depth decoder and fits its cascades by the kind, and an orthographic
 * scene camera carried into this one would be read as the wrong kind.
 */

export interface CloudsCamera {
  /** What the port's pass, its shadow and its air read as their camera. */
  readonly camera: PerspectiveCamera
  /**
   * Stands the port's camera where `scene` stands this frame, through the
   * placement's `worldToAnchor`. `scene`'s world matrix and projection are
   * read as they are, so call it once they are the ones the frame draws with.
   */
  follow(scene: PerspectiveCamera, worldToAnchor: Matrix4): void
}

export function createCloudsCamera(): CloudsCamera {
  const camera = new PerspectiveCamera()
  camera.name = 'clouds camera'
  camera.matrixAutoUpdate = false
  camera.matrixWorldAutoUpdate = false
  return {
    camera,
    follow(scene, worldToAnchor) {
      camera.matrixWorld.multiplyMatrices(worldToAnchor, scene.matrixWorld)
      camera.matrix.copy(camera.matrixWorld)
      camera.matrix.decompose(camera.position, camera.quaternion, camera.scale)
      camera.matrixWorldInverse.copy(camera.matrixWorld).invert()
      camera.projectionMatrix.copy(scene.projectionMatrix)
      camera.projectionMatrixInverse.copy(scene.projectionMatrixInverse)
      // three's renderer writes the flag into a private, and the port's
      // cascades read the getter over it.
      ;(camera as unknown as { _reversedDepth: boolean })._reversedDepth =
        scene.reversedDepth
      camera.coordinateSystem = scene.coordinateSystem
      camera.near = scene.near
      camera.far = scene.far
    },
  }
}
