import { Quaternion as Q, type Vec3, Vec } from '@inertialref/spatial'
import type {
  RenderBody,
  RenderPlacement,
  RenderScene,
} from '@inertialref/rendering'

/*
 * Where a frame of ours stands in the takram port's world, on the CPU in
 * float64 and with no Three in reach.
 *
 * The port draws clouds over an Earth ellipsoid in ECEF, and takes the scene
 * through one matrix, world to ECEF. Ours is a body of any radius about a
 * floating origin. This maps the one onto the other without touching the
 * port: a point of the body's datum, the anchor, stands on Earth's equator at
 * `CLOUDS_ANCHOR_LONGITUDE`, with up, east and north the ECEF axes turned
 * there about Z, and the eye keeps its true height, heading and offset from
 * that point.
 *
 * The anchor is fixed in the body's own axes, so the cloud field turns with
 * the ground and a camera that moves moves through it. It is a tangent-plane
 * fit: the two spheres' curvatures differ, so the fit drifts by the square of
 * the distance over twice each radius, and `cloudsPlacement` reports the
 * distance for the caller to re-anchor on. A second anchor is another place
 * in the port's weather tile, so a re-anchor is a cut.
 *
 * The matrix is rigid and exact at the eye: a rotation, and the translation
 * that puts the eye on its true offset from the anchor. Near geometry is
 * true meters about the eye (a body in the near field is uncompressed), which
 * is where the port's depth test against the scene is meaningful. A
 * compressed body's depth is not metric, and nothing here corrects it.
 */

/** Meters: WGS84's equatorial radius, the ellipsoid the port ships. */
export const WGS84_EQUATORIAL_RADIUS = 6_378_137

/**
 * Radians east of ECEF's +X the anchor stands at, on the equator: where the
 * port's +X face has the cube coordinate (0.5, 0).
 *
 * The port finds a sample's weather by the cube-sphere coordinate of its
 * point (`getCubeSphereUv`), whose east coordinate is the square root of a
 * difference of two terms near 1.5. In float32 that difference is ε, and its
 * root √ε, along the face's middle meridian: the coordinate snaps in steps of
 * 3e-4, 1.4 km of weather at the port's repeat, on a north–south line. An
 * anchor at the face's middle stood every eye on that line, and a cumulus
 * over it stood with straight sides and a square corner at G1. At 0.5 the
 * cover window round the anchor (`cloudsCover.ts`, ±0.454) stays clear of
 * the middle meridian and of the face's edges, and the ellipsoid, the only
 * other thing the port reads of the frame, is the same under a turn about Z.
 */
export const CLOUDS_ANCHOR_LONGITUDE = Math.atan2(
  0.5 * Math.sqrt(0.5),
  Math.sqrt(1 - 0.125),
)

const SPIN_COS = Math.cos(CLOUDS_ANCHOR_LONGITUDE)
const SPIN_SIN = Math.sin(CLOUDS_ANCHOR_LONGITUDE)

/** `v` turned about ECEF's Z by the anchor's longitude. */
const spin = (v: Vec3): Vec3 => ({
  x: SPIN_COS * v.x - SPIN_SIN * v.y,
  y: SPIN_SIN * v.x + SPIN_COS * v.y,
  z: v.z,
})

/** Meters along the ground past which a placement asks for a new anchor. */
export const CLOUDS_ANCHOR_REACH = 20_000

const POLE: Vec3 = { x: 0, y: 1, z: 0 }
const PRIME: Vec3 = { x: 1, y: 0, z: 0 }

export interface CloudsAnchor {
  readonly address: string
  /** Body-fixed, true meters from the center: the datum point under the eye when it was taken. */
  readonly point: Vec3
}

export interface CloudsPlacement {
  /** Render space to the port's ECEF, row-major, as `Matrix4.set` takes it. */
  readonly worldToEcef: readonly number[]
  /** The eye in the port's ECEF, meters. */
  readonly eye: Vec3
  /** Unit, ECEF: the key star's direction (`cloudsSun`). */
  readonly sun: Vec3
  /** The eye's true height over the body's datum, meters. */
  readonly altitude: number
  /** Meters along the ground from the anchor to the eye's foot. */
  readonly drift: number
}

/** The eye in a body's own axes, true meters from its center. */
function bodyFixedEye(body: RenderBody, eye: Vec3): Vec3 {
  const fromCenter = Vec.scale(
    Vec.sub(eye, body.placement.position),
    1 / body.placement.compression,
  )
  return Q.rotate(Q.conjugate(body.orientation), fromCenter)
}

/** The datum point under `eye`, a render-space point, as an anchor. */
export function cloudsAnchor(body: RenderBody, eye: Vec3): CloudsAnchor {
  const fixed = bodyFixedEye(body, eye)
  const length = Vec.length(fixed)
  return {
    address: body.address,
    point:
      length === 0
        ? Vec.scale(POLE, body.trueRadius)
        : Vec.scale(fixed, body.trueRadius / length),
  }
}

/** `v` less its part along the unit `axis`. */
const tangent = (v: Vec3, axis: Vec3): Vec3 =>
  Vec.sub(v, Vec.scale(axis, Vec.dot(v, axis)))

/**
 * The frame's placement: `eye` and `sun` in render axes, the sun a true
 * direction from the body's center.
 */
export function cloudsPlacement(
  body: RenderBody,
  anchor: CloudsAnchor,
  eye: Vec3,
  sun: Vec3,
): CloudsPlacement {
  const fixed = bodyFixedEye(body, eye)
  // The anchor's horizon in render axes this frame: up, then north toward
  // the body's pole, then east, right-handed as east × north = up.
  const up = Q.rotate(body.orientation, Vec.normalize(anchor.point))
  const pole = Q.rotate(body.orientation, POLE)
  const toPole = tangent(pole, up)
  // On the pole itself north has no direction, and any tangent serves.
  const north = Vec.normalize(
    Vec.length(toPole) > 1e-9
      ? toPole
      : tangent(Q.rotate(body.orientation, PRIME), up),
  )
  const east = Vec.cross(north, up)
  // The eye from the anchor, true meters, render axes.
  const offset = Q.rotate(body.orientation, Vec.sub(fixed, anchor.point))
  const placed: Vec3 = {
    x: WGS84_EQUATORIAL_RADIUS + Vec.dot(offset, up),
    y: Vec.dot(offset, east),
    z: Vec.dot(offset, north),
  }
  // The rows of the anchor's own frame, then turned to the anchor's longitude.
  const local = [
    [up.x, up.y, up.z, placed.x - Vec.dot(up, eye)],
    [east.x, east.y, east.z, placed.y - Vec.dot(east, eye)],
    [north.x, north.y, north.z, placed.z - Vec.dot(north, eye)],
  ] as const
  const turned = (k: number): Vec3 =>
    spin({ x: local[0][k]!, y: local[1][k]!, z: local[2][k]! })
  const columns = [turned(0), turned(1), turned(2), turned(3)]
  const row = (axis: 'x' | 'y' | 'z'): readonly number[] =>
    columns.map((column) => column[axis])
  return {
    worldToEcef: [...row('x'), ...row('y'), ...row('z'), 0, 0, 0, 1],
    eye: spin(placed),
    sun: spin({
      x: Vec.dot(sun, up),
      y: Vec.dot(sun, east),
      z: Vec.dot(sun, north),
    }),
    altitude: Vec.length(fixed) - body.trueRadius,
    drift: Math.hypot(placed.y, placed.z),
  }
}

/**
 * What a frame composites of the body it serves: the composite's strength,
 * and the body a deck yields to. Nothing while the air's tables are still
 * baking, so a deck stays whole until the volume over it draws; then the
 * whole layer when a lever names the body, and the volume's share of it
 * otherwise (`volumeShare`, handed in), which fades a decked body out by its
 * ceiling.
 */
export function cloudsComposite(
  address: string,
  ready: boolean,
  forced: boolean,
  share: number,
): { readonly shown: number; readonly composited: string | null } {
  if (!ready) return { shown: 0, composited: null }
  return { shown: forced ? 1 : share, composited: address }
}

/* ------------------------------------------------------------------------- */
/* The body and its sun                                                       */
/* ------------------------------------------------------------------------- */

/**
 * The body the clouds are drawn on: the wet one whose air the eye is inside,
 * else the largest wet one by angular radius; `forced` wins, and one not in
 * the scene serves nothing.
 */
export function cloudsBody(
  bodies: readonly RenderBody[],
  eye: Vec3,
  wet: (body: RenderBody) => boolean,
  forced: string | null,
): RenderBody | null {
  if (forced !== null)
    return bodies.find((body) => body.address === forced) ?? null
  let inside: RenderBody | null = null
  let deepest = 1
  let largest: RenderBody | null = null
  for (const body of bodies) {
    if (!wet(body)) continue
    const distance =
      Vec.distance(eye, body.placement.position) / body.placement.compression
    const depth = distance / (body.airTop * body.trueRadius)
    if (depth < deepest) {
      inside = body
      deepest = depth
    }
    if (
      largest === null ||
      body.placement.angularRadius > largest.placement.angularRadius
    )
      largest = body
  }
  return inside ?? largest
}

/** Where a placed object truly is from the eye, render axes, meters. */
function trueOffset(placement: RenderPlacement, eye: Vec3): Vec3 | null {
  const offset = Vec.sub(placement.position, eye)
  const length = Vec.length(offset)
  return length === 0 ? null : Vec.scale(offset, placement.distance / length)
}

/**
 * The key star's true direction from the body's center, render axes: the
 * difference of the two true offsets from the eye, never of the two render
 * positions, which carry compression's parallax.
 *
 * A scene with no star, or a body on its star, has no sun to face, and the
 * body's pole stands in. The
 * port's sun starts as the zero vector, which its own setup inspection
 * reports as `direction.invalid`, so a direction is written on every frame.
 */
export function cloudsSun(body: RenderBody, scene: RenderScene): Vec3 {
  const pole = (): Vec3 => Q.rotate(body.orientation, POLE)
  const key = scene.stars[0]
  if (key === undefined) return pole()
  const eye = scene.camera.position
  const star = trueOffset(key.placement, eye)
  if (star === null) return pole()
  const center = trueOffset(body.placement, eye)
  const toStar = center === null ? star : Vec.sub(star, center)
  return Vec.length(toStar) === 0 ? pole() : Vec.normalize(toStar)
}
