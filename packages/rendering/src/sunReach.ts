import { Quaternion as Q, Vec, type Vec3 } from '@inertialref/spatial'
import type { RenderPlacement } from './placement.ts'
import type { RenderBody, RenderScene } from './scene.ts'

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

/* ------------------------------------------------------------------------- */
/* Two disks                                                                  */
/* ------------------------------------------------------------------------- */

/** Under this, `segment` is its series: the closed form is a difference of two near-equals. */
const SEGMENT_SERIES = 0.3

/**
 * The area a chord cuts off a unit disk, for a chord of half-length `s`, on
 * the side away from the center. `asin(s) − s√(1 − s²)`, by its series where
 * the chord is short: for a planet's limb across the sun `s` is the sun's
 * radius over the planet's, a few thousandths, and the two terms of the
 * closed form agree to the last digits float32 holds.
 */
function segment(s: number): number {
  if (s >= SEGMENT_SERIES) return Math.asin(s) - s * Math.sqrt(1 - s * s)
  const q = s * s
  return s * q * (2 / 3 + q * (1 / 5 + q * (3 / 28 + (q * 5) / 72)))
}

/**
 * The share of a star's disk left showing beside a body's: `ratio` is the
 * body's angular radius over the star's, and `gap` how far its limb stands
 * short of the star's center, in the star's angular radii. 1 in the clear, 0
 * behind a larger body, `1 − ratio²` with a smaller one wholly in front.
 *
 * The overlap of two circles, as CosmoScout VR's `eclipseShadows.glsl` takes
 * it (MIT, © German Aerospace Center; `NOTICE`), arranged for float32 because
 * a fragment runs the same lines (`render/sunReach.ts`). It is asked of the
 * gap and not of the two centers' separation: a limb a radian across is two
 * hundred of the Sun's radii at Earth and a thousand at Jupiter, and the
 * difference of two such numbers, squared, has lost the star's own width. The
 * larger disk's segment is a series for the same reason.
 *
 * The disk is of one brightness. A star's darkens toward its limb, which
 * makes a penumbra's outer edge fainter than this by a few percent.
 */
export function overlapShare(ratio: number, gap: number): number {
  if (ratio <= 0) return 1
  const large = Math.max(ratio, 1)
  const small = Math.min(ratio, 1)
  const apart = Math.max(ratio + gap, 1e-6)
  // The common chord, from the smaller disk's center. The clamp is the two
  // ends: 1 where the disks stand clear and −1 where one holds the other.
  const cosine = Math.min(
    1,
    Math.max(
      -1,
      ((ratio - large + gap) * (apart + large) + small * small) /
        (2 * apart * small),
    ),
  )
  const sine = Math.sqrt(1 - cosine * cosine)
  const lens =
    small * small * (Math.acos(cosine) - sine * cosine) +
    large * large * segment(Math.min(1, (small * sine) / large))
  return Math.min(1, Math.max(0, 1 - lens / Math.PI))
}

/**
 * The same of three angles: the star's radius, the body's, and how far apart
 * their centers stand.
 */
export const diskShare = (sun: number, body: number, apart: number): number =>
  sun <= 0 ? 1 : overlapShare(body / sun, (apart - body) / sun)

/* ------------------------------------------------------------------------- */
/* What stands between a body and its star                                    */
/* ------------------------------------------------------------------------- */

/** A star as a receiver has it: where, and how large. */
export interface SunDisk {
  /** To the star's center from the receiver's, render axes. */
  readonly offset: Vec3
  readonly radius: number
}

/** A body that can stand in front of a star: a spheroid about its spin axis. */
export interface SunEclipser {
  readonly address: string
  /** To its center from the receiver's, render axes. */
  readonly offset: Vec3
  /** Equatorial. */
  readonly radius: number
  /** Unit, render axes. */
  readonly axis: Vec3
  /** `equatorial / polar − 1`: what it is stretched by along the axis to be a sphere. */
  readonly stretch: number
}

/** `v` stretched along a unit `axis` by `1 + stretch`. */
const stretched = (v: Vec3, axis: Vec3, stretch: number): Vec3 =>
  Vec.add(v, Vec.scale(axis, Vec.dot(v, axis) * stretch))

/**
 * The share of the star's disk one body leaves showing at `point`.
 *
 * `point`, the star and the body are about one center in one unit. An oblate
 * body is a sphere in the space stretched along its axis, and the star's
 * disk there is an ellipse. What a limb across it cuts off is decided by the
 * ellipse's half-width toward the limb: stretching keeps the ratio of two
 * areas, so against a limb much larger than the star the answer is the
 * circle's, exactly.
 */
export function eclipseAt(
  point: Vec3,
  star: SunDisk,
  body: SunEclipser,
): number {
  const toStar = Vec.sub(star.offset, point)
  const starAway = Vec.length(toStar)
  if (starAway === 0) return 1
  const sun = Vec.scale(toStar, 1 / starAway)
  const toBody = stretched(Vec.sub(body.offset, point), body.axis, body.stretch)
  const bodyAway = Vec.length(toBody)
  // Beyond the star nothing is in front of it.
  if (bodyAway === 0 || bodyAway > starAway) return 1
  const across = stretched(sun, body.axis, body.stretch)
  const grown = Vec.length(across)
  const facing = Vec.scale(across, 1 / grown)
  const seen = Vec.scale(toBody, 1 / bodyAway)
  // Toward the body's center on the sky, from the star's.
  const aside = Vec.sub(seen, Vec.scale(facing, Vec.dot(seen, facing)))
  const off = Vec.length(aside)
  const toward = Vec.scale(aside, 1 / Math.max(off, 1e-7))
  const back = stretched(toward, body.axis, body.stretch)
  const width =
    // Straight at the body's center there is no side to be toward.
    off < 1e-6
      ? 1
      : Vec.length(Vec.sub(back, Vec.scale(sun, Vec.dot(sun, back)))) / grown
  /*
   * The body's angular radius off the angle between the centers, by the sine
   * and cosine of the difference. Two arc sines would do on a CPU, and WGSL
   * promises one no nearer than 7e-5 of a radian, a fourteenth of the Sun's
   * radius at Jupiter; an arc tangent of the pair is right to its own size.
   */
  const sine = Math.min(1, body.radius / bodyAway)
  const cosine =
    Math.sqrt(
      Math.max(0, (bodyAway - body.radius) * (bodyAway + body.radius)),
    ) / bodyAway
  const between = Vec.dot(seen, facing)
  const gap = Math.atan2(
    off * cosine - between * sine,
    between * cosine + off * sine,
  )
  const radius = Math.asin(Math.min(1, star.radius / starAway)) * width
  return radius <= 0
    ? 1
    : overlapShare(Math.atan2(sine, cosine) / radius, gap / radius)
}

/** Eclipsers a surface carries at most: what each material has slots for. */
export const SUN_ECLIPSERS = 4

/**
 * The least share of a star worth a slot. A body smaller than a sixteenth of
 * the star's own width across hides under this of it, which is half of one
 * step of an eight-bit display.
 */
const LEAST_HIDDEN = 1 / 256

/**
 * The most a body can hide of the star from anywhere within `reach` of the
 * receiver's center: 0 where its penumbra misses that ball.
 *
 * The penumbra is a cone about the line from the star through the body,
 * wider with distance behind it by the sum of the two radii over their
 * separation. The ball is a bound on the receiver and the cone is taken at
 * the ball's far side, so this can pass a body that shadows nothing and
 * never drops one that shadows something.
 */
export function eclipseBound(
  star: SunDisk,
  body: Pick<SunEclipser, 'offset' | 'radius'>,
  reach: number,
): number {
  const away = Vec.length(body.offset)
  const starAway = Vec.length(star.offset)
  const nearest = Math.max(away - reach, 0)
  // The ratio of the two disks as the nearest point of the ball sees them.
  const ratio =
    nearest <= body.radius
      ? Infinity
      : (body.radius * (starAway + reach)) / (nearest * star.radius)
  const hidden = Math.min(1, ratio * ratio)
  if (hidden < LEAST_HIDDEN) return 0
  const fromStar = Vec.sub(body.offset, star.offset)
  const separation = Vec.length(fromStar)
  if (separation === 0) return 0
  const shade = Vec.scale(fromStar, 1 / separation)
  // The receiver's center, along the shadow behind the body and off its line.
  const behind = -Vec.dot(body.offset, shade)
  if (behind < -(reach + body.radius)) return 0
  const off = Vec.length(Vec.add(body.offset, Vec.scale(shade, behind)))
  const spread = (star.radius + body.radius) / separation
  // The cone touches the body a little sunward of its middle, so abreast of it
  // the cone is the wider of the two by the secant of the slope: 70 m on
  // Earth, which is every height a landed ship is at.
  const slope = Math.sqrt(1 + spread * spread)
  const penumbra =
    (body.radius + Math.max(behind + reach, 0) * spread + reach) * slope
  return off > penumbra ? 0 : hidden
}

/* ------------------------------------------------------------------------- */
/* The rings                                                                  */
/* ------------------------------------------------------------------------- */

/** A ring system in its body's own plane, in the receiver's unit. */
export interface SunRing {
  /** The plane's normal, unit, render axes. */
  readonly axis: Vec3
  readonly inner: number
  readonly outer: number
  /** Optical depth face on, where the strip's alpha is 1. */
  readonly opticalDepth: number
}

/**
 * Where a ray through the star's disk is taken, across the disk, and how much
 * of the disk's light crosses there: Gauss's quadrature for the chord of a
 * circle, five points, exact for a strip that is a ninth-degree polynomial
 * over the penumbra.
 */
export const RING_TAPS: readonly (readonly [at: number, weight: number])[] = [
  [-Math.sqrt(3) / 2, 1 / 12],
  [-1 / 2, 1 / 4],
  [0, 1 / 3],
  [1 / 2, 1 / 4],
  [Math.sqrt(3) / 2, 1 / 12],
]

/**
 * How much of the strip one of those reads covers, as a share of the
 * penumbra's half-width. A third, which is a little under what they stand
 * apart by: it is the optical depth that is smoothed and not the light it
 * lets through, so a read as wide as the penumbra finds a gap in the rings
 * half closed. Held against rays through a strip of hard bands, a giant
 * lit as Saturn or Jupiter is reads within 0.037 at worst, where a read as
 * wide as the half-width itself is out by 0.14.
 */
export const RING_TAP_SPAN = 0.35

/**
 * The share of the star's light a body's rings let through to `point`, which
 * is about the body's center in the ring's own unit.
 *
 * The ray toward the star crosses the ring's plane once, and what stands in
 * it there is the ring's optical depth over the cosine of the crossing: a
 * ring under a low sun is as dark as one many times thicker. The disk's other
 * rays cross to either side, so the strip is read over the radii the star's
 * width spans at that distance, `width` below, each read weighed by the chord
 * of the disk that crosses there. Radial width is all there is to take: a
 * ring is the same all the way round.
 *
 * `alphaAt` is the strip, 0 to 1 across the ring, over a span of it; the
 * shader reads a texture there and `footprint` is what its pixel covers.
 */
export function ringReachAt(
  point: Vec3,
  star: SunDisk,
  ring: SunRing,
  alphaAt: (across: number, span: number) => number,
  footprint = 0,
): number {
  const toStar = Vec.sub(star.offset, point)
  const away = Vec.length(toStar)
  if (away === 0) return 1
  const sun = Vec.scale(toStar, 1 / away)
  const angular = star.radius / away
  const tilt = Vec.dot(sun, ring.axis)
  // The star straddles the plane inside its own half-width, and its mean ray
  // still crosses it at two fifths of that.
  const cosine = Math.max(Math.abs(tilt), angular * 0.42, 1e-6)
  const along = -Vec.dot(point, ring.axis) / (tilt < 0 ? -cosine : cosine)
  if (along <= 0) return 1
  const crossing = Vec.add(point, Vec.scale(sun, along))
  const radius = Vec.length(crossing)
  const lean = Vec.dot(sun, crossing) / Math.max(radius, 1e-12) / cosine
  const width = Math.max(
    along * angular * Math.sqrt(1 + lean * lean),
    footprint / 2,
    (ring.outer - ring.inner) * 1e-4,
  )
  // Never under a pixel, which would alias the strip the mip is chosen to read.
  const span = Math.max(width * RING_TAP_SPAN, footprint / 2)
  let through = 0
  for (const [at, weight] of RING_TAPS) {
    const radial = radius + at * width
    // Each edge is a ramp as wide as a read, so no read steps across it.
    const inside =
      clamp01((radial - ring.inner) / span + 0.5) *
      clamp01((ring.outer - radial) / span + 0.5)
    const across = clamp01((radial - ring.inner) / (ring.outer - ring.inner))
    const depth =
      ring.opticalDepth *
      inside *
      alphaAt(across, span / (ring.outer - ring.inner))
    through += weight * Math.exp(-depth / cosine)
  }
  return through
}

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x))

/* ------------------------------------------------------------------------- */
/* A frame's bodies, as shadows                                               */
/* ------------------------------------------------------------------------- */

/** What one receiver is told: true meters about its center, render axes. */
export interface SunReach {
  readonly star: SunDisk
  /** The bodies that can hide some of the star from it, most first. */
  readonly eclipsers: readonly SunEclipser[]
  readonly ring: SunRing | null
}

/** One body of the scene, where it truly is from the eye. */
interface Caster extends SunEclipser {
  /**
   * The stretch a point beside it takes. A solid body's streamed ground is
   * round about the datum whatever its flattening (`bodyUniforms`), so a hull
   * at Earth's pole stands on the ground there and not 21 km over an oblate
   * one, in the sun for four and a half degrees past its setting.
   */
  readonly beside: number
}

/** The shadows of one frame's scene. */
export interface SunField {
  /**
   * What the surface of the body at `address` is told, or null with no star.
   * `rings` asks for its ring instead, which its own body eclipses.
   */
  over(address: string, rings?: boolean): SunReach | null
  /**
   * The share the other bodies leave of the star over the body at `address`,
   * at a point about its center: what a thing told one number for a whole sky
   * is told, the clouds over a place. The body's own bulk and its rings are
   * not in it.
   */
  above(address: string, point: Vec3): number
  /** The share of the star left at a place given by its true offset from the eye. */
  at(offset: Vec3): number
}

const GIANTS: ReadonlySet<string> = new Set(['gas-giant', 'ice-giant'])

function casterOf(body: RenderBody, eye: Vec3): Caster {
  const figure = body.figure
  // A figure's equator is an ellipse and turns under the star; the spheroid
  // of the same equatorial area is what its shadow averages to.
  const radius =
    figure === null
      ? body.trueRadius
      : Math.sqrt(figure.semiAxes[0] * figure.semiAxes[1])
  const polar =
    figure === null ? body.trueRadius * body.flattening : figure.semiAxes[2]
  const stretch = radius / polar - 1
  return {
    address: body.address,
    offset: trueOffset(body.placement, eye) ?? Vec.ZERO,
    radius,
    axis: Q.rotate(body.orientation, Vec.UNIT_Y),
    stretch,
    beside: figure !== null || GIANTS.has(body.kind) ? stretch : 0,
  }
}

const fields = new WeakMap<RenderScene, SunField>()

/**
 * The scene's shadows, formed once a frame from true offsets in float64 and
 * read by everything that asks how much of the star reaches it: each body's
 * materials, the ground and the sea, the flare, the clouds and the hulls.
 * Keyed on the scene, which is a new object every frame.
 *
 * Every body in the scene is a candidate for every other, and no table of
 * parents and moons is kept: a hundred and thirty bodies against each other
 * is 17,000 rejections by one ratio.
 */
export function sunField(scene: RenderScene): SunField {
  const known = fields.get(scene)
  if (known !== undefined) return known
  const eye = scene.camera.position
  const key = scene.stars[0]
  const fromEye = key === undefined ? null : trueOffset(key.placement, eye)
  const starRadius =
    key === undefined ? 0 : key.placement.scale / key.placement.compression
  const casters = scene.bodies.map((body) => casterOf(body, eye))
  const asked = new Map<string, SunReach | null>()

  const reachOver = (address: string, rings: boolean): SunReach | null => {
    const at = casters.findIndex((one) => one.address === address)
    if (at < 0 || fromEye === null) return null
    const self = casters[at]!
    const body = scene.bodies[at]!
    const star: SunDisk = {
      offset: Vec.sub(fromEye, self.offset),
      radius: starRadius,
    }
    if (Vec.length(star.offset) === 0) return null
    // Ring radii are multiples of the drawn sphere, which is sunk.
    const drawn = body.placement.scale / body.placement.compression
    const ring: SunRing | null =
      body.rings === null
        ? null
        : {
            axis: self.axis,
            inner: body.rings.innerScale * drawn,
            outer: body.rings.outerScale * drawn,
            opticalDepth: body.rings.opticalDepth,
          }
    const reach = rings && ring !== null ? ring.outer : self.radius
    const found: { readonly hidden: number; readonly body: SunEclipser }[] = []
    for (const caster of casters) {
      if (caster === self && !rings) continue
      const offset = Vec.sub(caster.offset, self.offset)
      const hidden = eclipseBound(
        star,
        { offset, radius: caster.radius },
        reach,
      )
      if (hidden > 0) found.push({ hidden, body: { ...caster, offset } })
    }
    found.sort(
      (a, b) =>
        b.hidden - a.hidden || (a.body.address < b.body.address ? -1 : 1),
    )
    return {
      star,
      eclipsers: found.slice(0, SUN_ECLIPSERS).map((one) => one.body),
      ring,
    }
  }

  const field: SunField = {
    over(address, rings = false) {
      const name = rings ? `${address} rings` : address
      let reach = asked.get(name)
      if (reach === undefined) {
        reach = reachOver(address, rings)
        asked.set(name, reach)
      }
      return reach
    },
    above(address, point) {
      const reach = field.over(address)
      if (reach === null) return 1
      return reach.eclipsers.reduce(
        (share, body) => share * eclipseAt(point, reach.star, body),
        1,
      )
    },
    at(offset) {
      if (fromEye === null) return 1
      const star: SunDisk = { offset: fromEye, radius: starRadius }
      const here: SunDisk = { ...star, offset: Vec.sub(fromEye, offset) }
      let share = 1
      for (const caster of casters) {
        const beside = Vec.sub(caster.offset, offset)
        const hidden = eclipseBound(
          here,
          { offset: beside, radius: caster.radius },
          0,
        )
        if (hidden > 0)
          share *= eclipseAt(offset, star, {
            ...caster,
            stretch: caster.beside,
          })
      }
      return share
    },
  }
  fields.set(scene, field)
  return field
}
