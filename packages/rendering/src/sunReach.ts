import { Vec, type Vec3 } from '@inertialref/spatial'
import type { RenderPlacement } from './placement.ts'

/*
 * How much of a star reaches a point, and from where (ADR-0084).
 *
 * Everything here is asked in true meters. A drawn scene is not in them: past
 * the near field a body is pulled in toward the eye and shrunk by one factor
 * (`placeAt`), each body by its own, so the difference of two drawn positions
 * is nowhere's direction. The star of a red dwarf system draws some 2.5e7 m
 * from the eye and the planet it lights a few thousand kilometers from it,
 * and the line between those two drawn places leaves the true one by degrees.
 * A direction *from the eye* is the one thing compression keeps, and the
 * placement carries the true distance beside it, so the true offset comes
 * back exactly from the pair.
 */

/**
 * Where a placed object truly is from the eye: render axes, meters. Null
 * where the eye stands on it and there is no direction to scale.
 */
export function trueOffset(
  placement: Pick<RenderPlacement, 'position' | 'distance'>,
  eye: Vec3,
): Vec3 | null {
  const offset = Vec.sub(placement.position, eye)
  const length = Vec.length(offset)
  return length === 0 ? null : Vec.scale(offset, placement.distance / length)
}

/**
 * The true direction from a placed body's center to a placed star, unit,
 * render axes; null where the two are one place.
 *
 * The one producer of the direction a surface is lit from: the sphere, its
 * deck, its rings, its air, the ground and the sea streamed in front of it
 * and the clouds over it all take this, or a descent crosses from one sun to
 * another at the relief gate.
 */
export function starDirection(
  body: Pick<RenderPlacement, 'position' | 'distance'>,
  star: Pick<RenderPlacement, 'position' | 'distance'>,
  eye: Vec3,
): Vec3 | null {
  const toStar = trueOffset(star, eye)
  if (toStar === null) return null
  const toBody = trueOffset(body, eye)
  const offset = toBody === null ? toStar : Vec.sub(toStar, toBody)
  return Vec.length(offset) === 0 ? null : Vec.normalize(offset)
}
