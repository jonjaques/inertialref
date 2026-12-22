import type { Meters, Radians } from '@inertialref/shared'
import { Vec, type Vec3 } from '@inertialref/spatial'
import {
  type Body,
  type BodyFixedDirection,
  directionToGeodetic,
  drawnDivergence,
  drawnSurfaceRadius,
  geodeticDirection,
} from '@inertialref/universe'
import type { SunDisk, SunEclipser, SunRing } from './sunReach.ts'

/*
 * How much of the sun reaches a point, the slow way: rays.
 *
 * Every shadow this project draws is an approximation chosen for what it
 * costs a fragment, and each is wrong somewhere. This is what they are held
 * to. It samples the star's own sphere as the point sees it and walks each
 * ray past the bodies as ellipsoids, through the rings as a slab and over the
 * drawn ground a step at a time, in float64, with no small angle taken and no
 * two disks overlapped. Nothing here runs in a frame.
 */

/** What stands about a point, all in one unit about one center. */
export interface OracleScene {
  readonly star: SunDisk
  readonly eclipsers?: readonly SunEclipser[]
  readonly ring?: SunRing & {
    /** The strip, 0 to 1 across the ring. */
    readonly alphaAt: (across: number) => number
  }
  /** The solid ground of the body at the center, or none. */
  readonly ground?: OracleGround
}

export interface OracleGround {
  /** The drawn surface's radius along a unit direction. */
  readonly radiusAt: (direction: Vec3) => number
  /** No ground stands higher than this. */
  readonly highest: number
  /** The least a ray advances, and so the narrowest ridge it is sure to meet. */
  readonly step: number
}

/** Any two unit vectors square to a unit `n` and to each other. */
function squareTo(n: Vec3): readonly [Vec3, Vec3] {
  const across = Vec.normalize(
    Vec.cross(n, Math.abs(n.y) < 0.9 ? Vec.UNIT_Y : Vec.UNIT_X),
  )
  return [across, Vec.cross(n, across)]
}

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5))

/**
 * The share of the star that reaches `point`, by `rays` rays spread evenly
 * over the solid angle it fills: a sunflower's spiral, whose error over a
 * straight edge falls faster than the root of the count.
 */
export function oracleReach(
  point: Vec3,
  scene: OracleScene,
  rays = 4_096,
): number {
  const toStar = Vec.sub(scene.star.offset, point)
  const away = Vec.length(toStar)
  const middle = Vec.scale(toStar, 1 / away)
  const [u, v] = squareTo(middle)
  // One less the cosine of the star's angular radius, without the difference.
  const sine = Math.min(1, scene.star.radius / away)
  const cap = (sine * sine) / (1 + Math.sqrt(1 - sine * sine))
  let light = 0
  for (let i = 0; i < rays; i += 1) {
    const short = (cap * (i + 0.5)) / rays
    const off = Math.sqrt(short * (2 - short))
    const turn = i * GOLDEN_ANGLE
    const ray = Vec.add(
      Vec.scale(middle, 1 - short),
      Vec.add(
        Vec.scale(u, off * Math.cos(turn)),
        Vec.scale(v, off * Math.sin(turn)),
      ),
    )
    light += throughBodies(point, ray, away, scene)
  }
  return light / rays
}

function throughBodies(
  point: Vec3,
  ray: Vec3,
  away: number,
  scene: OracleScene,
): number {
  for (const body of scene.eclipsers ?? [])
    if (meetsSpheroid(point, ray, away, body)) return 0
  if (scene.ground !== undefined && meetsGround(point, ray, scene.ground))
    return 0
  return scene.ring === undefined ? 1 : throughRing(point, ray, scene.ring)
}

/** The spheroid as the unit sphere it is a stretch of, and the ray with it. */
function meetsSpheroid(
  point: Vec3,
  ray: Vec3,
  away: number,
  body: SunEclipser,
): boolean {
  const round = (v: Vec3): Vec3 =>
    Vec.scale(
      Vec.add(v, Vec.scale(body.axis, Vec.dot(v, body.axis) * body.stretch)),
      1 / body.radius,
    )
  const from = round(Vec.sub(point, body.offset))
  const along = round(ray)
  // |from + t·along| = 1, for the nearer root ahead of the point.
  const a = Vec.dot(along, along)
  const b = Vec.dot(from, along)
  const c = Vec.dot(from, from) - 1
  const inside = b * b - a * c
  if (inside <= 0) return false
  const near = (-b - Math.sqrt(inside)) / a
  return near > 0 && near < away
}

function throughRing(
  point: Vec3,
  ray: Vec3,
  ring: NonNullable<OracleScene['ring']>,
): number {
  const tilt = Vec.dot(ray, ring.axis)
  if (tilt === 0) return 1
  const along = -Vec.dot(point, ring.axis) / tilt
  if (along <= 0) return 1
  const radius = Vec.length(Vec.add(point, Vec.scale(ray, along)))
  if (radius < ring.inner || radius > ring.outer) return 1
  const across = (radius - ring.inner) / (ring.outer - ring.inner)
  return Math.exp((-ring.opticalDepth * ring.alphaAt(across)) / Math.abs(tilt))
}

/** Whether a ray runs into the ground before it is over every height there is. */
function meetsGround(point: Vec3, ray: Vec3, ground: OracleGround): boolean {
  let along = ground.step
  for (;;) {
    const at = Vec.add(point, Vec.scale(ray, along))
    const radius = Vec.length(at)
    const climbing = Vec.dot(at, ray) > 0
    if (radius > ground.highest && climbing) return false
    const clear =
      radius > ground.highest
        ? radius - ground.highest
        : radius - ground.radiusAt(Vec.scale(at, 1 / radius))
    if (clear < 0) return true
    // Half the clearance: ground steeper than two to one could hide in more.
    along += Math.max(ground.step, clear / 2)
  }
}

/** A horizon: how high the ground stands along each azimuth, from north by east. */
export interface Horizon {
  readonly azimuth: Radians
  /** Above the level at the point, so a summit's is under zero. */
  readonly elevation: Radians
  /** Along the ground to what makes it. */
  readonly distance: Meters
}

/**
 * The horizon of a place on a body's drawn ground, `height` meters over it.
 *
 * The highest thing along each azimuth, found by walking the great circle and
 * asking `drawnElevation` at every step. The step widens with distance, by a
 * thousandth of it, because what is asked is an angle; and the walk ends
 * where the highest ground the body has could no longer stand over what is
 * already found. This is what a horizon record is held to, in the degrees it
 * would be wrong by.
 */
export function oracleHorizon(
  body: Body,
  direction: BodyFixedDirection,
  azimuths: number,
  height: Meters = 0,
  step: Meters = 20,
): readonly Horizon[] {
  const up = Vec.normalize(direction)
  // East and north from the pole, the relief record's own frame.
  const north = Vec.normalize(
    Vec.sub(Vec.UNIT_Y, Vec.scale(up, Vec.dot(Vec.UNIT_Y, up))),
  )
  const east = Vec.cross(north, up)
  const standing = drawnSurfaceRadius(body, direction) + height
  const highest = highestGround(body)
  const found: Horizon[] = []
  for (let i = 0; i < azimuths; i += 1) {
    const azimuth = (2 * Math.PI * i) / azimuths
    const heading = Vec.add(
      Vec.scale(north, Math.cos(azimuth)),
      Vec.scale(east, Math.sin(azimuth)),
    )
    let best = -Math.PI / 2
    let distance = 0
    let run = step
    for (;;) {
      const turn = run / body.radius
      // The most any ground could stand at from here on; past the dip of the
      // highest there is, walking on only lowers it.
      if (turn > Math.PI / 2 || elevationOf(standing, highest, turn) < best)
        break
      const { latitude, longitude } = directionToGeodetic(
        Vec.add(
          Vec.scale(up, Math.cos(turn)),
          Vec.scale(heading, Math.sin(turn)),
        ),
      )
      const toward = geodeticDirection(latitude, longitude)
      const seen = elevationOf(standing, drawnSurfaceRadius(body, toward), turn)
      if (seen > best) {
        best = seen
        distance = run
      }
      run += Math.max(step, run * 1e-3)
    }
    found.push({ azimuth, elevation: best, distance })
  }
  return found
}

/** No drawn ground on a body stands above this, meters from its center. */
export const highestGround = (body: Body): Meters =>
  body.radius + body.surface.maxElevation + drawnDivergence(body.surface)

/** How high a radius stands, `turn` radians round the body from an eye at another. */
const elevationOf = (eye: Meters, radius: Meters, turn: Radians): Radians =>
  Math.atan2(radius * Math.cos(turn) - eye, radius * Math.sin(turn))
