import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { RenderBody, RenderScene } from '@inertialref/rendering'
import {
  type Quat,
  Quaternion as Q,
  type Vec3,
  Vec,
} from '@inertialref/spatial'
import { sphereToCube } from './cloudsCover.ts'
import {
  ANCHOR_TO_ECEF,
  CLOUDS_ANCHOR_LONGITUDE,
  type CloudsPlacement,
  cloudsAnchor,
  cloudsPlacement,
  cloudsSun,
  WGS84_EQUATORIAL_RADIUS,
  cloudsComposite,
} from './cloudsFrame.ts'

/** A body as the placement reads it: where it is, how it is turned, how large. */
function bodyAt(center: Vec3, orientation: Quat, radius: number): RenderBody {
  return {
    address: 'b:test',
    orientation,
    trueRadius: radius,
    placement: { position: center, compression: 1 },
  } as unknown as RenderBody
}

/** `v` turned back about ECEF's Z from the anchor's longitude: the anchor's own frame. */
const unspin = (v: Vec3): Vec3 => {
  const c = Math.cos(-CLOUDS_ANCHOR_LONGITUDE)
  const s = Math.sin(-CLOUDS_ANCHOR_LONGITUDE)
  return { x: c * v.x - s * v.y, y: s * v.x + c * v.y, z: v.z }
}

/** A placement in the anchor's own frame: up +X, east +Y, north +Z. */
function local(placed: CloudsPlacement): CloudsPlacement {
  const m = placed.worldToEcef
  const column = (k: number) => unspin({ x: m[k]!, y: m[4 + k]!, z: m[8 + k]! })
  const columns = [column(0), column(1), column(2), column(3)]
  const row = (axis: 'x' | 'y' | 'z') => columns.map((one) => one[axis])
  return {
    ...placed,
    worldToEcef: [...row('x'), ...row('y'), ...row('z'), 0, 0, 0, 1],
    eye: unspin(placed.eye),
    sun: unspin(placed.sun),
  }
}

/** A row-major 4×4 on a point. */
const through = (m: readonly number[], p: Vec3): Vec3 => ({
  x: m[0]! * p.x + m[1]! * p.y + m[2]! * p.z + m[3]!,
  y: m[4]! * p.x + m[5]! * p.y + m[6]! * p.z + m[7]!,
  z: m[8]! * p.x + m[9]! * p.y + m[10]! * p.z + m[11]!,
})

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

/** A world, an eye over it and a sun, with the eye well off the body's pole. */
const stance = fc
  .record({
    orientation: turn,
    radius: fc.double({ min: 1e6, max: 2e7, noNaN: true }),
    height: fc.double({ min: 1, max: 20_000, noNaN: true }),
    // Body-fixed, held off the poles, where north has no direction.
    over: unit.filter((v) => Math.abs(v.y) < 0.9),
    sun: unit,
  })
  .map(({ orientation, radius, height, over, sun }) => {
    const up = Q.rotate(orientation, over)
    // The eye near the render origin, as the floating origin keeps it.
    const eye: Vec3 = { x: 12, y: -7, z: 30 }
    const center = Vec.sub(eye, Vec.scale(up, radius + height))
    return { body: bodyAt(center, orientation, radius), eye, up, height, sun }
  })

describe('cloudsPlacement', () => {
  it('stands the anchor off the port’s face-middle meridian, at cube coordinate (0.5, 0)', () => {
    fc.assert(
      fc.property(stance, ({ body, eye, sun }) => {
        const placed = cloudsPlacement(body, cloudsAnchor(body, eye), eye, sun)
        const [a, b] = sphereToCube(placed.eye)
        // The eye stands over the anchor to the float64 of a body's radius.
        expect(a).toBeCloseTo(0.5, 6)
        expect(b).toBeCloseTo(0, 6)
      }),
    )
  })

  it('stands the eye over Earth’s equator at its own height, with up along +X', () => {
    fc.assert(
      fc.property(stance, ({ body, eye, up, height, sun }) => {
        const anchor = cloudsAnchor(body, eye)
        const placed = local(cloudsPlacement(body, anchor, eye, sun))
        // A meter in 2e7 is float64's rounding through the body's radius.
        expect(placed.altitude).toBeCloseTo(height, 5)
        expect(placed.drift).toBeLessThan(1e-5)
        expect(placed.eye.x).toBeCloseTo(WGS84_EQUATORIAL_RADIUS + height, 5)
        const at = through(placed.worldToEcef, eye)
        expect(Vec.distance(at, placed.eye)).toBeLessThan(1e-6)
        const above = through(
          placed.worldToEcef,
          Vec.add(eye, Vec.scale(up, 1000)),
        )
        expect(
          Vec.distance(above, Vec.add(at, { x: 1000, y: 0, z: 0 })),
        ).toBeLessThan(1e-6)
      }),
    )
  })

  it('is rigid and right-handed: lengths hold, and east × north is up', () => {
    fc.assert(
      fc.property(stance, unit, ({ body, eye, sun }, away) => {
        const placed = cloudsPlacement(body, cloudsAnchor(body, eye), eye, sun)
        const m = placed.worldToEcef
        const point = Vec.add(eye, Vec.scale(away, 5000))
        const moved = Vec.sub(through(m, point), through(m, eye))
        expect(Vec.length(moved)).toBeCloseTo(5000, 6)
        const east: Vec3 = { x: m[4]!, y: m[5]!, z: m[6]! }
        const north: Vec3 = { x: m[8]!, y: m[9]!, z: m[10]! }
        const upward: Vec3 = { x: m[0]!, y: m[1]!, z: m[2]! }
        expect(Vec.distance(Vec.cross(east, north), upward)).toBeLessThan(1e-12)
      }),
    )
  })

  it('points +Z at the body’s pole and carries the sun’s height over the horizon', () => {
    fc.assert(
      fc.property(stance, ({ body, eye, up, sun }) => {
        const placed = local(
          cloudsPlacement(body, cloudsAnchor(body, eye), eye, sun),
        )
        const pole = Q.rotate(body.orientation, { x: 0, y: 1, z: 0 })
        const toward = through(placed.worldToEcef, Vec.add(eye, pole))
        // The pole's own height over the horizon goes to +X, the rest to +Z.
        expect(toward.z - placed.eye.z).toBeGreaterThan(0)
        // Turned to the anchor's longitude and back, through 6.4e6 m: 1e-9.
        expect(Math.abs(toward.y - placed.eye.y)).toBeLessThan(1e-8)
        expect(placed.sun.x).toBeCloseTo(Vec.dot(sun, up), 12)
        expect(Vec.length(placed.sun)).toBeCloseTo(1, 12)
      }),
    )
  })

  it('moves the eye through the field when it moves over the ground, about a held anchor', () => {
    fc.assert(
      fc.property(
        stance,
        fc.double({ min: -5000, max: 5000, noNaN: true }),
        ({ body, eye, up, sun }, step) => {
          const anchor = cloudsAnchor(body, eye)
          const first = local(cloudsPlacement(body, anchor, eye, sun))
          // East in render axes, from the matrix's own second row.
          const east: Vec3 = {
            x: first.worldToEcef[4]!,
            y: first.worldToEcef[5]!,
            z: first.worldToEcef[6]!,
          }
          expect(Math.abs(Vec.dot(east, up))).toBeLessThan(1e-12)
          const moved = Vec.add(eye, Vec.scale(east, step))
          const second = local(cloudsPlacement(body, anchor, moved, sun))
          expect(second.eye.y - first.eye.y).toBeCloseTo(step, 5)
          expect(second.eye.z - first.eye.z).toBeCloseTo(0, 5)
          expect(second.drift).toBeCloseTo(Math.abs(step), 5)
        },
      ),
    )
  })
})

/** Row-major 4×4 `a` after `b`. */
const after = (a: readonly number[], b: readonly number[]): number[] =>
  Array.from({ length: 16 }, (_, k) => {
    const row = k >> 2
    const column = k & 3
    let sum = 0
    for (let j = 0; j < 4; j += 1) sum += a[row * 4 + j]! * b[j * 4 + column]!
    return sum
  })

describe('the anchor’s frame', () => {
  it('is the port’s ECEF less a constant: the anchor at the origin, and ANCHOR_TO_ECEF from there', () => {
    fc.assert(
      fc.property(stance, unit, ({ body, eye, sun }, away) => {
        const anchor = cloudsAnchor(body, eye)
        const placed = cloudsPlacement(body, anchor, eye, sun)
        // The anchor's datum point, in render space.
        const foot = Vec.add(
          body.placement.position,
          Q.rotate(body.orientation, anchor.point),
        )
        // Float64 through a body's radius of 2e7 m: a nanometer's worth, a few times over.
        expect(Vec.length(through(placed.worldToAnchor, foot))).toBeLessThan(
          1e-6,
        )
        const composed = after(ANCHOR_TO_ECEF, placed.worldToAnchor)
        const point = Vec.add(eye, Vec.scale(away, 5000))
        expect(
          Vec.distance(
            through(composed, point),
            through(placed.worldToEcef, point),
          ),
        ).toBeLessThan(1e-6)
      }),
    )
  })

  it('holds a point of the body still while render space moves under it', () => {
    fc.assert(
      fc.property(
        stance,
        turn,
        unit,
        fc.double({ min: 0, max: 1e5, noNaN: true }),
        unit,
        fc.double({ min: 0, max: 50_000, noNaN: true }),
        ({ body, eye, sun }, turned, along, moved, toward, reach) => {
          const center = body.placement.position
          const anchor = cloudsAnchor(body, eye)
          // The eye and a point of the body, fixed in the body's own axes.
          const fixed = (p: Vec3): Vec3 =>
            Q.rotate(Q.conjugate(body.orientation), Vec.sub(p, center))
          const stood = fixed(eye)
          const cloud = Vec.add(stood, Vec.scale(toward, reach))
          // Another instant: the body somewhere else in render space, as its
          // orbit and a snapped origin leave it, and turned.
          const later = bodyAt(
            Vec.add(center, Vec.scale(along, moved)),
            Q.multiply(turned, body.orientation),
            body.trueRadius,
          )
          const rendered = (in_: RenderBody, p: Vec3): Vec3 =>
            Vec.add(in_.placement.position, Q.rotate(in_.orientation, p))
          const first = cloudsPlacement(body, anchor, eye, sun)
          const second = cloudsPlacement(
            later,
            anchor,
            rendered(later, stood),
            sun,
          )
          // Float64 through a body's radius of 2e7 m and a 1e5 m move.
          for (const point of [stood, cloud])
            expect(
              Vec.distance(
                through(first.worldToAnchor, rendered(body, point)),
                through(second.worldToAnchor, rendered(later, point)),
              ),
            ).toBeLessThan(1e-6)
        },
      ),
    )
  })
})

/** A placed object as the sun reads it: a render position and a true distance. */
const placedAt = (position: Vec3, distance: number) => ({ position, distance })

/** A scene as the sun reads it: the eye, and the key star or none. */
const sceneOf = (eye: Vec3, star: ReturnType<typeof placedAt> | null) =>
  ({
    camera: { position: eye },
    stars: star === null ? [] : [{ placement: star }],
  }) as unknown as RenderScene

describe('cloudsSun', () => {
  const eye: Vec3 = { x: 12, y: -7, z: 30 }

  it('is the star’s true direction from the body’s center, whatever compression draws them at', () => {
    fc.assert(
      fc.property(
        unit,
        unit,
        fc.double({ min: 1e10, max: 1e12, noNaN: true }),
        fc.double({ min: 1e7, max: 1e9, noNaN: true }),
        // The share of its true distance each is drawn at.
        fc.double({ min: 1e-6, max: 1, noNaN: true }),
        fc.double({ min: 1e-3, max: 1, noNaN: true }),
        (toStar, toBody, starAway, bodyAway, starDrawn, bodyDrawn) => {
          const star = placedAt(
            Vec.add(eye, Vec.scale(toStar, starAway * starDrawn)),
            starAway,
          )
          const body = {
            orientation: Q.IDENTITY,
            placement: placedAt(
              Vec.add(eye, Vec.scale(toBody, bodyAway * bodyDrawn)),
              bodyAway,
            ),
          } as unknown as RenderBody
          const truly = Vec.normalize(
            Vec.sub(Vec.scale(toStar, starAway), Vec.scale(toBody, bodyAway)),
          )
          // Each render offset is 1e4 m at the least, taken off a position
          // float64 holds to 1e-10 m: 1e-14 of a radian. Nothing after it
          // cancels, the star standing ten times farther than the body.
          expect(
            Vec.distance(cloudsSun(body, sceneOf(eye, star)), truly),
          ).toBeLessThan(1e-12)
        },
      ),
    )
  })

  it('faces the body’s pole where there is no star to face, and never nowhere', () => {
    fc.assert(
      fc.property(turn, unit, (orientation, toBody) => {
        const body = {
          orientation,
          placement: placedAt(Vec.add(eye, Vec.scale(toBody, 1e7)), 1e7),
        } as unknown as RenderBody
        const pole = Q.rotate(orientation, { x: 0, y: 1, z: 0 })
        // No star in the scene, and a star the eye stands on.
        expect(cloudsSun(body, sceneOf(eye, null))).toEqual(pole)
        expect(cloudsSun(body, sceneOf(eye, placedAt(eye, 0)))).toEqual(pole)
      }),
    )
  })
})

describe('cloudsComposite', () => {
  it('composites nothing, and leaves every deck whole, while the tables bake', () => {
    fc.assert(
      fc.property(
        fc.boolean(),
        fc.double({ min: 0, max: 1 }),
        (forced, share) => {
          expect(cloudsComposite('b:earth', false, forced, share)).toEqual({
            shown: 0,
            composited: null,
          })
        },
      ),
    )
  })

  it('draws a named body whole, and one served unasked at the volume’s share', () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 1, noNaN: true }), (share) => {
        expect(cloudsComposite('b:earth', true, true, share)).toEqual({
          shown: 1,
          composited: 'b:earth',
        })
        expect(cloudsComposite('b:earth', true, false, share)).toEqual({
          shown: share,
          composited: 'b:earth',
        })
      }),
    )
  })
})
