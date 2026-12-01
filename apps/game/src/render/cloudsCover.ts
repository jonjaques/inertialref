import { type Vec3, Vec } from '@inertialref/spatial'
import type { BodyWeather } from '@inertialref/rendering'
import { CLOUDS_ANCHOR_LONGITUDE } from './cloudsFrame.ts'

/*
 * Our weather's cover where the port reads its weather map, on the CPU.
 *
 * The port finds a sample's weather by the cube-sphere coordinate of its
 * point in its own ECEF (`getCubeSphereUv`, upstream's `globeUv.ts`), times a
 * repeat and plus an offset. `cloudsFrame.ts` always stands our anchor on the
 * equator at the +X face's cube coordinate (0.5, 0), its east and north the
 * ECEF axes turned there about Z. So a window of that face round that point
 * is the ground round the anchor, and
 * this bakes each level's cover over it from the body's climate, at the
 * body-fixed direction each texel stands over.
 *
 * The map from a texel to that direction undoes the port's and then ours. A
 * texel is a cube coordinate (a, b) on the +X face, and the cube-sphere
 * relaxation (the inverse of the one the port's shader takes) gives the ECEF
 * direction over it, which turned back from the anchor's longitude is s in
 * the anchor's own frame. A cloud there stands at R·s on the port's sphere, and
 * `cloudsPlacement` is rigid about the anchor, an ECEF point (R + up, east,
 * north) for a render offset from it: so the cloud's offset from the anchor
 * is R·(s_x − 1) up, R·s_y east and R·s_z north, and the body-fixed direction
 * of that point in the body's own horizon is the ground it stands over. Our
 * body curves away faster than the port's Earth, so far out the cloud stands
 * higher over our ground than over the port's, and over the ground radially
 * under it.
 */

/** Meters: WGS84's equatorial radius, the ellipsoid `cloudsFrame.ts` stands the eye on. */
const R = 6_378_137

/** Texels a side of the cover window. Cover is synoptic: a texel is 32 km. */
export const COVER_SIZE = 128

/**
 * The window's middle as a +X face cube coordinate: the anchor's, off the
 * face's middle meridian (`CLOUDS_ANCHOR_LONGITUDE`).
 */
export const COVER_CENTER = 0.5

/**
 * The window's half-width as a cube coordinate on the +X face. Near the
 * face's middle a cube coordinate is √2 times the arc in radians, so 0.454
 * is about 2,000 km either way: near the horizon from 400 km, where the disk
 * ends 2,290 km out. From the middle at 0.5 it spans 0.046 to 0.954, inside
 * the face and clear of its middle meridian.
 */
export const COVER_HALF = 0.454

const POLE: Vec3 = { x: 0, y: 1, z: 0 }

/** An ECEF direction turned back from the anchor's longitude: the anchor's frame. */
function unspin(v: Vec3): Vec3 {
  const c = Math.cos(-CLOUDS_ANCHOR_LONGITUDE)
  const s = Math.sin(-CLOUDS_ANCHOR_LONGITUDE)
  return { x: c * v.x - s * v.y, y: s * v.x + c * v.y, z: v.z }
}
const PRIME: Vec3 = { x: 1, y: 0, z: 0 }

/**
 * The ECEF direction over the +X face's cube coordinate (a, b), each in
 * [−1, 1]: the cube-sphere relaxation whose inverse the port's shader takes.
 * http://mathproofs.blogspot.com/2005/07/mapping-cube-to-sphere.html
 */
export function cubeToSphere(a: number, b: number): Vec3 {
  const a2 = a * a
  const b2 = b * b
  return {
    x: Math.sqrt(Math.max(0, 1 - a2 / 2 - b2 / 2 + (a2 * b2) / 3)),
    y: a * Math.sqrt(Math.max(0, 1 - b2 / 2 - 1 / 2 + b2 / 3)),
    z: b * Math.sqrt(Math.max(0, 1 - a2 / 2 - 1 / 2 + a2 / 3)),
  }
}

/**
 * The port's +X face coordinate of an ECEF direction, its shader's
 * relaxation, on the CPU: `cubeToSphere`'s inverse. The test's yardstick.
 */
export function sphereToCube(n: Vec3): readonly [number, number] {
  const length = Math.hypot(n.x, n.y, n.z)
  const mx = n.y / length
  const my = n.z / length
  const mx2 = mx * mx
  const my2 = my * my
  const q = -2 * mx2 + 2 * my2 - 3
  const a =
    Math.sqrt(
      Math.max(
        0,
        1.5 + mx2 - my2 - 0.5 * Math.sqrt(Math.max(0, -24 * mx2 + q * q)),
      ),
    ) * Math.sign(mx)
  const b = Math.sqrt(Math.max(0, 6 / (3 - a * a))) * my
  return [a, b]
}

/** The anchor's horizon in the body's own axes: up, east and north. */
export interface CoverBasis {
  readonly up: Vec3
  readonly east: Vec3
  readonly north: Vec3
  /** The datum point under the anchor, body-fixed, true meters. */
  readonly point: Vec3
}

/** `cloudsPlacement`'s horizon, without the body's turn: body-fixed. */
export function coverBasis(point: Vec3): CoverBasis {
  const up = Vec.normalize(point)
  const toPole = Vec.sub(POLE, Vec.scale(up, Vec.dot(POLE, up)))
  const north = Vec.normalize(
    Vec.length(toPole) > 1e-9
      ? toPole
      : Vec.sub(PRIME, Vec.scale(up, Vec.dot(PRIME, up))),
  )
  return { up, east: Vec.cross(north, up), north, point }
}

/** The body-fixed unit direction under the cloud a texel's center holds. */
export function coverDirection(
  basis: CoverBasis,
  column: number,
  row: number,
): Vec3 {
  const a = COVER_CENTER + COVER_HALF * (((column + 0.5) / COVER_SIZE) * 2 - 1)
  const b = COVER_HALF * (((row + 0.5) / COVER_SIZE) * 2 - 1)
  const s = unspin(cubeToSphere(a, b))
  const offset = Vec.add(
    Vec.add(Vec.scale(basis.east, R * s.y), Vec.scale(basis.north, R * s.z)),
    Vec.scale(basis.up, R * (s.x - 1)),
  )
  return Vec.normalize(Vec.add(basis.point, offset))
}

/**
 * Rows `from` to `to` of the cover, RGBA a texel: each level's cover in
 * R, G and B, and 1 in A. `into` holds the whole window.
 */
export function bakeCoverRows(
  into: Float32Array,
  weather: BodyWeather,
  basis: CoverBasis,
  sun: Vec3,
  time: number,
  from: number,
  to: number,
): void {
  for (let row = from; row < to; row += 1)
    for (let column = 0; column < COVER_SIZE; column += 1) {
      const { cover } = weather.climate.sample(
        coverDirection(basis, column, row),
        sun,
        time,
      )
      const at = (row * COVER_SIZE + column) * 4
      into[at] = cover[0]
      into[at + 1] = cover[1]
      into[at + 2] = cover[2]
      into[at + 3] = 1
    }
}
