import { describe, expect, it } from 'vitest'
import { rootSeed } from '@inertialref/procedural'
import { Vec, type Vec3 } from '@inertialref/spatial'
import {
  type Body,
  catalogStub,
  directionToGeodetic,
  drawnSurfaceRadius,
  generateSystem,
  geodeticDirection,
  MILKY_WAY,
  TEST_CATALOG,
  walkBodies,
} from '@inertialref/universe'
import { highestGround, oracleHorizon, oracleReach } from './sunOracle.ts'

const DEGREE = Math.PI / 180
/** Between two samples of a walk, meters. */
const STEP = 2
/**
 * What a walk of that step can miss: a brow 165 m off stands a third of a
 * meter over its nearest samples at 5 m, 0.05° and more.
 */
const MISSED = 0.1 * DEGREE

const bodiesOf = (star: number): readonly Body[] => [
  ...walkBodies(
    generateSystem(
      rootSeed('inertialref'),
      MILKY_WAY,
      catalogStub(TEST_CATALOG.stars[star]!),
    ),
  ),
]
const luna = bodiesOf(0).find((body) => body.name === 'Luna')!
/** The generated body whose ground stands highest for its size. */
const rugged = TEST_CATALOG.stars
  .slice(1)
  .flatMap((_, i) => bodiesOf(i + 1))
  .filter((body) => body.surface.maxElevation > 0 && body.figure === null)
  .reduce((high, body) =>
    body.surface.maxElevation / body.radius >
    high.surface.maxElevation / high.radius
      ? body
      : high,
  )

const places = [
  { name: 'Tycho', body: luna, latitude: -43.3, longitude: -11.2 },
  { name: 'a generated body', body: rugged, latitude: 21, longitude: 64 },
]

/** The ground as the rays walk it. */
const groundOf = (body: Body) => ({
  radiusAt: (direction: Vec3): number => {
    const { latitude, longitude } = directionToGeodetic(direction)
    return drawnSurfaceRadius(body, geodeticDirection(latitude, longitude))
  },
  highest: highestGround(body),
  step: STEP,
})

describe('oracleHorizon', () => {
  /*
   * Two marches of one ground that share no step: the horizon walks the great
   * circle under each azimuth and takes the highest angle, and the rays are
   * fired at a star and walk by their clearance.
   */
  it.each(places)(
    'is where a star rises, by rays, at $name',
    ({ body, latitude, longitude }) => {
      const height = 10
      const direction = geodeticDirection(latitude * DEGREE, longitude * DEGREE)
      const up = Vec.normalize(direction)
      const north = Vec.normalize(
        Vec.sub(Vec.UNIT_Y, Vec.scale(up, Vec.dot(Vec.UNIT_Y, up))),
      )
      const east = Vec.cross(north, up)
      const point = Vec.scale(up, drawnSurfaceRadius(body, direction) + height)
      const ground = groundOf(body)
      const reachAt = (azimuth: number, elevation: number): number => {
        const heading = Vec.add(
          Vec.scale(north, Math.cos(azimuth)),
          Vec.scale(east, Math.sin(azimuth)),
        )
        const toward = Vec.add(
          Vec.scale(heading, Math.cos(elevation)),
          Vec.scale(up, Math.sin(elevation)),
        )
        const away = 1e12
        return oracleReach(
          point,
          {
            star: {
              offset: Vec.add(point, Vec.scale(toward, away)),
              radius: away * 1e-6,
            },
            ground,
          },
          4,
        )
      }
      for (const { azimuth, elevation } of oracleHorizon(
        body,
        direction,
        8,
        height,
        STEP,
      )) {
        expect(reachAt(azimuth, elevation + MISSED)).toBe(1)
        expect(reachAt(azimuth, elevation - MISSED)).toBe(0)
      }
    },
  )

  it('dips under a high eye by the ground it can see', () => {
    const eye = luna.radius + 200_000
    const direction = geodeticDirection(0.3, 1.1)
    const height = eye - drawnSurfaceRadius(luna, direction)
    const dip = (radius: number): number => -Math.acos(radius / eye)
    const highest = highestGround(luna)
    for (const { elevation } of oracleHorizon(luna, direction, 6, height)) {
      expect(elevation).toBeLessThanOrEqual(dip(highest))
      expect(elevation).toBeGreaterThan(dip(2 * luna.radius - highest))
    }
  })
})
