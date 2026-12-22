import { Mesh, type Object3D, type Vector3Like } from 'three/webgpu'
import { positionWorld, uniform } from 'three/tsl'
import { type RenderScene, sunField } from '@inertialref/rendering'
import { Vec } from '@inertialref/spatial'
import { cloudSunlight } from './cloudsSunlight.ts'

/*
 * What the sun's reach is to a hull: a ship, a station, a structure, a suit
 * (ADR-0084).
 *
 * A hull is lit by three's own lights and not by a graph of ours, so the
 * reach enters where three has a place for it. A light's `shadow.shadowNode`
 * multiplies its color in every material whose mesh receives shadows, and
 * three renders no shadow map for a light that brings one. Only the key light
 * carries it: the fill and the ambient are staged light, and no planet stands
 * in front of them.
 *
 * What other bodies leave is one number a hull. A penumbra at a station's
 * height over Earth is 20 km wide and the station 109 m long, so its center
 * answers for all of it, from the CPU's float64. The clouds' shadow is asked
 * per fragment, because a pad and the ship on it are on two sides of a
 * cumulus's edge more often than either is on one.
 */

/** One hull's share of the star, held by every mesh of it. */
interface HullSun {
  reach: number
}

/*
 * Beside the meshes rather than on their `userData`: `Object3D.clone` copies
 * that through JSON, and a clone's meshes would each hold a dead copy of the
 * template's record.
 */
const worn = new WeakMap<Object3D, HullSun>()

/**
 * Makes every mesh under `root` one hull, dimmed together by `lightHull`.
 *
 * Asked before anything compiles it, since `receiveShadow` is part of a
 * pipeline's key, and again of each `clone`, which copies the flag and not the
 * record.
 */
export function wearSun(root: Object3D): void {
  const sun: HullSun = { reach: 1 }
  worn.set(root, sun)
  root.traverse((object) => {
    if (!(object instanceof Mesh)) return
    object.receiveShadow = true
    worn.set(object, sun)
  })
}

/** Gives the hull at `position`, render space, its share of `scene`'s star. */
export function lightHull(
  root: Object3D,
  scene: RenderScene,
  position: Vector3Like,
): void {
  const sun = worn.get(root)
  // A hull is drawn in true meters, so its drawn offset is its true one.
  if (sun !== undefined)
    sun.reach = sunField(scene).at(Vec.sub(position, scene.camera.position))
}

/** What the key light's color is multiplied by on a hull: its `shadow.shadowNode`. */
export const hullSunlight = /*@__PURE__*/ uniform(1)
  .onObjectUpdate(({ object }) =>
    object === null ? 1 : (worn.get(object)?.reach ?? 1),
  )
  .mul(cloudSunlight(positionWorld))
