import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { AU } from '@inertialref/shared'
import {
  createRenderOrigin,
  toRenderSpace,
  UV,
  Vec,
  type Vec3,
} from '@inertialref/spatial'
import { placeAt } from './placement.ts'
import { starDirection, trueOffset } from './sunReach.ts'

/** A direction, uniform enough: the cube's corners are a third denser. */
const unit = fc
  .tuple(
    fc.double({ min: -1, max: 1, noNaN: true }),
    fc.double({ min: -1, max: 1, noNaN: true }),
    fc.double({ min: -1, max: 1, noNaN: true }),
  )
  .filter(([x, y, z]) => Math.hypot(x, y, z) > 0.1)
  .map(([x, y, z]): Vec3 => Vec.normalize({ x, y, z }))

/** Meters over a span of decades. */
const decades = (from: number, to: number) =>
  fc
    .double({ min: Math.log10(from), max: Math.log10(to), noNaN: true })
    .map((power) => 10 ** power)

describe('starDirection', () => {
  it('is the true direction, through the origin, the eye and the compression', () => {
    fc.assert(
      fc.property(
        unit,
        unit,
        unit,
        decades(1e9, 100 * AU),
        decades(1e3, 1e8),
        decades(1.0001, 1e4),
        (toStar, toBody, lag, starAway, radius, radii) => {
          const camera = UV.fromMeters(3 * AU, -0.2 * AU, 1e7)
          // The origin lags the camera by up to a rebase, as it does in flight.
          const origin = createRenderOrigin(
            UV.translate(camera, Vec.scale(lag, 4000)),
          )
          const eye = toRenderSpace(origin, camera)
          const body = UV.translate(camera, Vec.scale(toBody, radius * radii))
          const star = UV.translate(body, Vec.scale(toStar, starAway))
          const drawnBody = placeAt(origin, body, radius, eye)
          const drawnStar = placeAt(origin, star, 7e8, eye)
          const truly = Vec.normalize(UV.difference(star, body))
          /*
           * The eye's own place in render space is held to float64's step at
           * 8 km, 1e-12 m, and the shortest drawn offset is a kilometer: 1e-15
           * of a radian. The true offsets carry `UV`'s quarter-millimeter
           * grid over the star's 1e9 m at the nearest.
           */
          expect(
            Vec.distance(starDirection(drawnBody, drawnStar, eye)!, truly),
          ).toBeLessThan(1e-11)
        },
      ),
    )
  })

  it('has none for a body on its star', () => {
    const there = { position: { x: 1, y: 2, z: 3 }, distance: 5 }
    expect(starDirection(there, there, Vec.ZERO)).toBeNull()
    expect(trueOffset(there, there.position)).toBeNull()
  })
})
