import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { BodyWeather, RenderBody } from '@inertialref/rendering'
import {
  type Quat,
  Quaternion as Q,
  type Vec3,
  Vec,
} from '@inertialref/spatial'
import {
  bakeCoverRows,
  COVER_CENTER,
  COVER_HALF,
  COVER_SIZE,
  coverBasis,
  coverDirection,
  cubeToSphere,
  sphereToCube,
} from './cloudsCover.ts'
import { DECK_CEILING } from './cloudLevers.ts'
import {
  CLOUDS_ANCHOR_LONGITUDE,
  CLOUDS_ANCHOR_REACH,
  cloudsAnchor,
  cloudsPlacement,
} from './cloudsFrame.ts'

function bodyAt(orientation: Quat, radius: number): RenderBody {
  return {
    address: 'b:test',
    orientation,
    trueRadius: radius,
    placement: { position: { x: 0, y: 0, z: 0 }, compression: 1 },
  } as unknown as RenderBody
}

const unit = fc
  .tuple(
    fc.double({ min: -1, max: 1, noNaN: true }),
    fc.double({ min: -1, max: 1, noNaN: true }),
    fc.double({ min: -1, max: 1, noNaN: true }),
  )
  .filter(([x, y, z]) => Math.hypot(x, y, z) > 0.2)
  .map(([x, y, z]) => Vec.normalize({ x, y, z }))

const turn = fc
  .tuple(unit, fc.double({ min: -Math.PI, max: Math.PI, noNaN: true }))
  .map(([axis, angle]) => Q.fromAxisAngle(axis, angle))

const texel = fc.integer({ min: 0, max: COVER_SIZE - 1 })

describe('the cover window', () => {
  it('holds the deck’s ceiling where the ground’s horizon meets the window’s nearest edge, the anchor’s reach behind', () => {
    // The window's boundary walked in the port's own mapping, not the
    // face-middle approximation: the arc to its nearest point.
    const anchor = cubeToSphere(COVER_CENTER, 0)
    let nearest = Infinity
    const steps = 4_000
    for (let i = 0; i <= steps; i++) {
      const t = -1 + (2 * i) / steps
      for (const [a, b] of [
        [COVER_CENTER + COVER_HALF * t, COVER_HALF],
        [COVER_CENTER + COVER_HALF * t, -COVER_HALF],
        [COVER_CENTER - COVER_HALF, COVER_HALF * t],
        [COVER_CENTER + COVER_HALF, COVER_HALF * t],
      ] as const) {
        const edge = cubeToSphere(a, b)
        nearest = Math.min(
          nearest,
          Math.acos(Math.min(Vec.dot(anchor, edge), 1)),
        )
      }
    }
    const R = 6_378_137
    // 1,989 km of arc, less the 20 km the anchor may stand behind the eye.
    expect(nearest * R).toBeGreaterThan(1_988_000)
    expect(nearest * R).toBeLessThan(1_990_000)
    const arc = nearest - CLOUDS_ANCHOR_REACH / R
    const ceiling = R * (1 / Math.cos(arc) - 1)
    // At or under it, by the hundred meters the constant is rounded down to.
    expect(DECK_CEILING).toBeLessThanOrEqual(ceiling)
    expect(ceiling - DECK_CEILING).toBeLessThan(100)
  })

  it('inverts the port’s cube-sphere relaxation on the +X face', () => {
    fc.assert(
      fc.property(
        fc.double({ min: -0.95, max: 0.95, noNaN: true }),
        fc.double({ min: -0.95, max: 0.95, noNaN: true }),
        (a, b) => {
          const s = cubeToSphere(a, b)
          expect(Math.hypot(s.x, s.y, s.z)).toBeCloseTo(1, 12)
          const [a2, b2] = sphereToCube(s)
          // The relaxation's inverse subtracts two terms near 1.5 at the
          // face's middle, which costs it √ε of float64: 1e-8.
          expect(Math.abs(a2 - a)).toBeLessThan(1e-6)
          expect(Math.abs(b2 - b)).toBeLessThan(1e-6)
        },
      ),
    )
  })

  it('stands each texel over the ground `cloudsPlacement` puts its cloud above', () => {
    fc.assert(
      fc.property(
        unit,
        turn,
        fc.double({ min: 1.5e6, max: 1.2e7, noNaN: true }),
        texel,
        texel,
        (under, orientation, radius, column, row) => {
          const body = bodyAt(orientation, radius)
          // The anchor under an eye over `under` (body-fixed), in render space.
          const eye = Vec.scale(Q.rotate(orientation, under), radius + 100)
          const anchor = cloudsAnchor(body, eye)
          const basis = coverBasis(anchor.point)
          const direction = coverDirection(basis, column, row)
          // The cloud the texel holds, at the port's sphere, in render space:
          // its point on the ray over `direction`, where the placement maps
          // it back to the port's sphere.
          const a =
            COVER_CENTER + COVER_HALF * (((column + 0.5) / COVER_SIZE) * 2 - 1)
          const b = COVER_HALF * (((row + 0.5) / COVER_SIZE) * 2 - 1)
          // The texel's ECEF direction in the anchor's own frame.
          const spun = cubeToSphere(a, b)
          const c = Math.cos(-CLOUDS_ANCHOR_LONGITUDE)
          const sn = Math.sin(-CLOUDS_ANCHOR_LONGITUDE)
          const s = {
            x: c * spun.x - sn * spun.y,
            y: sn * spun.x + c * spun.y,
            z: spun.z,
          }
          const R = 6_378_137
          const offset = Vec.add(
            Vec.add(
              Vec.scale(basis.east, R * s.y),
              Vec.scale(basis.north, R * s.z),
            ),
            Vec.scale(basis.up, R * (s.x - 1)),
          )
          const cloud = Q.rotate(orientation, Vec.add(anchor.point, offset))
          const placed = cloudsPlacement(body, anchor, cloud, {
            x: 0,
            y: 1,
            z: 0,
          })
          const [a2, b2] = sphereToCube(placed.eye)
          // Float64 through radii of 12,000 km rounds the round trip by up
          // to 3e-8, 13 cm; a texel is 2·COVER_HALF/COVER_SIZE, 0.0071.
          expect(Math.abs(a2 - a)).toBeLessThan(1e-6)
          expect(Math.abs(b2 - b)).toBeLessThan(1e-6)
          // And the direction is that point's, unturned.
          const fixed = Vec.normalize(Q.rotate(Q.conjugate(orientation), cloud))
          expect(Vec.distance(fixed, direction)).toBeLessThan(1e-9)
        },
      ),
      { numRuns: 200 },
    )
  })

  it('bakes each level’s cover from the climate at each texel’s direction', () => {
    const seen: Vec3[] = []
    const weather = {
      climate: {
        sample(direction: Vec3) {
          seen.push(direction)
          return {
            cover: [direction.x * 0.5 + 0.5, 0.25, direction.z * 0.5 + 0.5],
            convective: [0, 0, 0],
            ice: 0,
            deep: 0,
          }
        },
      },
    } as unknown as BodyWeather
    const basis = coverBasis({ x: 0, y: 0, z: 3e6 })
    const into = new Float32Array(COVER_SIZE * COVER_SIZE * 4)
    bakeCoverRows(into, weather, basis, { x: 1, y: 0, z: 0 }, 0, 3, 5)
    expect(seen).toHaveLength(2 * COVER_SIZE)
    const at = (3 * COVER_SIZE + 7) * 4
    const direction = coverDirection(basis, 7, 3)
    expect(into[at]).toBeCloseTo(direction.x * 0.5 + 0.5, 6)
    expect(into[at + 1]).toBeCloseTo(0.25, 6)
    expect(into[at + 2]).toBeCloseTo(direction.z * 0.5 + 0.5, 6)
    expect(into[at + 3]).toBe(1)
    // Rows outside the span are untouched.
    expect(into[0]).toBe(0)
  })
})
