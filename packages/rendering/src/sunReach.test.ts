import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { AU } from '@inertialref/shared'
import { snapshot, World } from '@inertialref/simulation'
import {
  createRenderOrigin,
  Quaternion as Q,
  toRenderSpace,
  UV,
  Vec,
  type Vec3,
} from '@inertialref/spatial'
import {
  bodyFixedFrameId,
  systemFrameId,
  systemId,
} from '@inertialref/universe'
import { placeAt } from './placement.ts'
import { buildScene, type RenderScene } from './scene.ts'
import { oracleReach } from './sunOracle.ts'
import {
  diskShare,
  eclipseAt,
  eclipseBound,
  ringReachAt,
  starDirection,
  type SunDisk,
  type SunEclipser,
  sunField,
  trueOffset,
} from './sunReach.ts'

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

/** The lens of two flat disks by strips across it: slow, and nothing like the closed form. */
function shareByStrips(body: number, apart: number, strips = 20_000): number {
  let hidden = 0
  for (let i = 0; i < strips; i += 1) {
    const x = -1 + (2 * (i + 0.5)) / strips
    const half = Math.sqrt(1 - x * x)
    const under = body * body - (x - apart) * (x - apart)
    if (under > 0) hidden += 2 * Math.min(half, Math.sqrt(under))
  }
  return 1 - (hidden * 2) / strips / Math.PI
}

describe('diskShare', () => {
  it('is the overlap of two circles', () => {
    fc.assert(
      fc.property(
        decades(1e-4, 0.1),
        decades(0.05, 200),
        fc.double({ min: -1.2, max: 1.2, noNaN: true }),
        (sun, ratio, across) => {
          // Contact at 1, through to the far side at −1 of the smaller.
          const apart = Math.max(ratio + across, 0)
          expect(diskShare(sun, sun * ratio, sun * apart)).toBeCloseTo(
            shareByStrips(ratio, apart),
            4,
          )
        },
      ),
      { numRuns: 200 },
    )
  })

  it('reads 1 − (body / sun)² for an annular eclipse, 0 for a total one and 1 in the clear', () => {
    fc.assert(
      fc.property(
        decades(1e-5, 0.2),
        fc.double({ min: 0.01, max: 0.99, noNaN: true }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (sun, ratio, within) => {
          const inside = (1 - ratio) * within * 0.999
          expect(diskShare(sun, sun * ratio, sun * inside)).toBeCloseTo(
            1 - ratio * ratio,
            9,
          )
          expect(
            diskShare(sun, sun / ratio, sun * (1 / ratio - 1) * within),
          ).toBeCloseTo(0, 9)
          expect(
            diskShare(sun, sun * ratio, sun * (1 + ratio) * 1.0001 + within),
          ).toBe(1)
        },
      ),
    )
  })

  it('never brightens as the disks close', () => {
    fc.assert(
      fc.property(
        decades(0.02, 300),
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.double({ min: 0, max: 0.2, noNaN: true }),
        (ratio, at, nearer) => {
          const apart = (ratio + 1) * at
          const closed = Math.max(0, apart - nearer)
          expect(diskShare(1, ratio, closed)).toBeLessThanOrEqual(
            diskShare(1, ratio, apart) + 1e-9,
          )
        },
      ),
    )
  })

  it('has nothing to hide behind a body of no size', () => {
    expect(diskShare(0.005, 0, 0)).toBe(1)
  })
})

/** A star and a body in front of it, near enough to touching to be worth asking. */
const eclipse = fc
  .record({
    toStar: unit,
    toward: unit,
    axis: unit,
    /** The star's own angular radius. */
    sun: decades(2e-4, 0.03),
    /** The body's, seen from the point. */
    body: decades(1e-4, 1.2),
    /** Where across the two disks' contact the point stands, −1 to 1. */
    across: fc.double({ min: -1.1, max: 1.1, noNaN: true }),
    polar: fc.double({ min: 0.85, max: 1, noNaN: true }),
  })
  // A body has to stand to some side of the star.
  .filter(({ toStar, toward }) => Vec.length(Vec.cross(toStar, toward)) > 0.05)
  .map(({ toStar, toward, axis, sun, body, across, polar }) => {
    const away = 1e4
    const star: SunDisk = {
      offset: Vec.scale(toStar, away),
      radius: away * Math.sin(sun),
    }
    const apart = Math.max(body + sun * across, 0)
    const aside = Vec.normalize(
      Vec.sub(toward, Vec.scale(toStar, Vec.dot(toward, toStar))),
    )
    const facing = Vec.add(
      Vec.scale(toStar, Math.cos(apart)),
      Vec.scale(aside, Math.sin(apart)),
    )
    const eclipser: SunEclipser = {
      address: 'b:1',
      offset: Vec.scale(facing, 10),
      radius: 10 * Math.sin(body),
      axis,
      stretch: 1 / polar - 1,
    }
    return { star, eclipser, sun, body }
  })

describe('eclipseAt', () => {
  /*
   * Measured over 4,000 configurations a row, the worst is 0.0021 past a
   * sphere and 0.0031 past a body a tenth flatter than round, and the
   * oracle's own 4,096 rays are 0.0017 from its 65,536. So the bound is the
   * oracle's noise twice over, and no error of the overlap's shows in it.
   *
   * The oblate case is asked of a body eight times the star's width and more.
   * Against one of the star's own size the ellipse is taken for a circle and
   * the answer is out by up to 0.16 at a tenth of flattening; a giant is
   * never that small from anything it shadows, and what is that small is
   * a moon, and round.
   */
  it('is what rays past a sphere say', () => {
    fc.assert(
      fc.property(eclipse, ({ star, eclipser }) => {
        const round = { ...eclipser, stretch: 0 }
        expect(
          Math.abs(
            eclipseAt(Vec.ZERO, star, round) -
              oracleReach(Vec.ZERO, { star, eclipsers: [round] }),
          ),
        ).toBeLessThan(0.004)
      }),
      { numRuns: 300 },
    )
  })

  it('is what rays past an oblate body say', () => {
    fc.assert(
      fc.property(
        eclipse.filter(({ body, sun }) => body > 8 * sun),
        ({ star, eclipser }) => {
          expect(
            Math.abs(
              eclipseAt(Vec.ZERO, star, eclipser) -
                oracleReach(Vec.ZERO, { star, eclipsers: [eclipser] }),
            ),
          ).toBeLessThan(0.004)
        },
      ),
      { numRuns: 300 },
    )
  })

  it('takes nothing for a body behind the point or beyond the star', () => {
    const star: SunDisk = { offset: { x: 1000, y: 0, z: 0 }, radius: 5 }
    const body = {
      address: 'b:1',
      radius: 1,
      axis: Vec.UNIT_Y,
      stretch: 0,
    }
    expect(
      eclipseAt(Vec.ZERO, star, { ...body, offset: { x: -10, y: 0, z: 0 } }),
    ).toBe(1)
    expect(
      eclipseAt(Vec.ZERO, star, { ...body, offset: { x: 2000, y: 0, z: 0 } }),
    ).toBe(1)
  })
})

describe('eclipseBound', () => {
  it('never drops a body that hides anything from anywhere on the receiver', () => {
    fc.assert(
      fc.property(eclipse, unit, decades(1e-3, 5), (made, at, reach) => {
        // The receiver's center is put so the asking point is on its ball.
        const center = Vec.scale(at, -reach)
        const from = (v: Vec3) => Vec.sub(v, center)
        const star = { ...made.star, offset: from(made.star.offset) }
        const eclipser = {
          ...made.eclipser,
          stretch: 0,
          offset: from(made.eclipser.offset),
        }
        const hidden = 1 - eclipseAt(from(Vec.ZERO), star, eclipser)
        const bound = eclipseBound(star, eclipser, reach)
        if (hidden > 1 / 256) expect(bound).toBeGreaterThan(0)
        if (bound > 0) expect(hidden).toBeLessThanOrEqual(bound + 1e-6)
      }),
      { numRuns: 1000 },
    )
  })

  it('leaves a body to the side of the light alone', () => {
    const star: SunDisk = { offset: { x: 23_500, y: 0, z: 0 }, radius: 109 }
    // The Moon at a quarter, in Earth radii.
    expect(
      eclipseBound(star, { offset: { x: 0, y: 0, z: 60 }, radius: 0.27 }, 1),
    ).toBe(0)
    // And new, on the line.
    expect(
      eclipseBound(star, { offset: { x: 60, y: 0, z: 0.5 }, radius: 0.27 }, 1),
    ).toBeGreaterThan(0.9)
  })
})

describe('ringReachAt', () => {
  /** Two bands and a gap, with edges a mip would soften and a ray does not. */
  const strip = (across: number): number =>
    across < 0.45 ? 0.5 : across < 0.55 ? 0 : 1
  const softened = (across: number, span: number): number => {
    let sum = 0
    for (let i = 0; i < 9; i += 1)
      sum += strip(Math.min(1, Math.max(0, across + (span * (i - 4)) / 8)))
    return sum / 9
  }

  /*
   * The worst of 2,500 places each: 0.037 under a star as wide as the Sun is
   * from Jupiter to Saturn, 0.103 up to a hundredth of a radian. What is
   * left is the smoothing: a read averages the depth across a hard edge and
   * rays average the light.
   */
  it.each([
    ['from a giant of the Sun’s', 4e-4, 1e-3, 0.05],
    ['from ten times nearer', 1e-3, 1e-2, 0.13],
  ])('is what rays through the slab say, %s', (_, least, most, bound) => {
    fc.assert(
      fc.property(
        fc.double({ min: 0.06, max: 1.3, noNaN: true }),
        fc.double({ min: -1.4, max: 1.4, noNaN: true }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        decades(least, most),
        fc.double({ min: 0.1, max: 2, noNaN: true }),
        (season, latitude, turn, sun, opticalDepth) => {
          const star: SunDisk = {
            offset: {
              x: 1e4 * Math.cos(season),
              y: 1e4 * Math.sin(season),
              z: 0,
            },
            radius: 1e4 * Math.sin(sun),
          }
          const longitude = (turn - 0.5) * Math.PI
          const point = {
            x: Math.cos(latitude) * Math.cos(longitude),
            y: Math.sin(latitude),
            z: Math.cos(latitude) * Math.sin(longitude),
          }
          const ring = {
            axis: Vec.UNIT_Y,
            inner: 1.3,
            outer: 2.2,
            opticalDepth,
          }
          const truly = oracleReach(
            point,
            { star, ring: { ...ring, alphaAt: strip } },
            1_024,
          )
          expect(
            Math.abs(ringReachAt(point, star, ring, softened) - truly),
          ).toBeLessThan(bound)
        },
      ),
      { numRuns: 300 },
    )
  })

  it('deepens as the light comes in along the plane', () => {
    const ring = { axis: Vec.UNIT_Y, inner: 0, outer: 100, opticalDepth: 0.5 }
    const through = (elevation: number) =>
      ringReachAt(
        { x: 50, y: -1, z: 0 },
        {
          offset: {
            x: 1e5 * Math.cos(elevation),
            y: 1e5 * Math.sin(elevation),
            z: 0,
          },
          radius: 10,
        },
        ring,
        () => 1,
      )
    // The point stands 50 off the axis of a star 1e5 away: 5e-4 of slant.
    expect(through(Math.PI / 2)).toBeCloseTo(Math.exp(-0.5), 3)
    expect(through(Math.PI / 6)).toBeCloseTo(Math.exp(-1), 3)
  })
})

describe('sunField', () => {
  const world = new World({ seed: 'inertialref' })
  const sol = world.loadSystem(systemId('SOL'))
  const earth = sol.planets.find((body) => body.name === 'Earth')!
  const EARTH = 'g:milky-way/s:SOL/b:2'

  /** The frame at `time` from an eye `away` meters off the station's side. */
  const frameAt = (
    time: number,
    away = 300,
  ): { scene: RenderScene; offset: Vec3 } => {
    const shot = snapshot(world, 0, time)
    const station = shot.stations[0]!
    const eye = {
      position: UV.translate(station.position, { x: away, y: 0, z: 0 }),
      orientation: station.orientation,
    }
    const scene = buildScene(shot, createRenderOrigin(eye.position), null, eye)
    return { scene, offset: UV.difference(station.position, eye.position) }
  }
  const shareAt = (time: number, away?: number): number => {
    const { scene, offset } = frameAt(time, away)
    return sunField(scene).at(offset)
  }

  /** When the station first loses any of the sun. */
  const entry = (() => {
    let time = 0
    while (shareAt(time) < 1) time += 10
    while (shareAt(time) === 1) time += 1
    return time - 1
  })()

  it('sets the sun on a station over the seconds its disk takes', () => {
    const { position: star } = world.frames.pose(systemFrameId(sol.id), entry)
    let last = 1
    let dimmed = 0
    for (let time = entry; time < entry + 15; time += 0.5) {
      const share = shareAt(time)
      expect(share).toBeLessThanOrEqual(last)
      last = share
      if (share > 0 && share < 1) dimmed += 0.5
      // The Earth's own center, from the frames and not from the drawn scene.
      const pose = world.frames.pose(bodyFixedFrameId(earth.address), time)
      const station = snapshot(world, 0, time).stations[0]!
      const rays = oracleReach(
        UV.difference(station.position, pose.position),
        {
          star: {
            offset: UV.difference(star, pose.position),
            radius: sol.star.radius,
          },
          eclipsers: [
            {
              address: EARTH,
              offset: Vec.ZERO,
              radius: earth.radius,
              axis: Q.rotate(pose.orientation, Vec.UNIT_Y),
              stretch: 0,
            },
          ],
        },
        1_024,
      )
      expect(Math.abs(share - rays)).toBeLessThan(0.02)
    }
    expect(last).toBe(0)
    // Half a degree of sun at the four degrees a minute an orbit turns.
    expect(dimmed).toBeGreaterThan(8)
    expect(dimmed).toBeLessThan(11)
  })

  it('answers the same from any eye, however the frame is compressed', () => {
    for (const time of [entry + 3, entry + 5, entry + 7])
      for (const away of [2e6, 4e8, 3e10])
        expect(shareAt(time, away)).toBeCloseTo(shareAt(time), 4)
  })

  it('tells a surface what stands in its light, and not itself', () => {
    const { scene } = frameAt(entry)
    const field = sunField(scene)
    expect(sunField(scene)).toBe(field)
    for (const body of scene.bodies) {
      const reach = field.over(body.address)
      if (reach === null) continue
      const names = reach.eclipsers.map((one) => one.address)
      expect(names).not.toContain(body.address)
      if (body.rings !== null)
        expect(
          field.over(body.address, true)!.eclipsers.map((one) => one.address),
        ).toContain(body.address)
    }
  })
})
