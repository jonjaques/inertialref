import {
  RING_TAP_SPAN,
  RING_TAPS,
  SUN_ECLIPSERS,
  type SunEclipser,
  type SunReach as BodyReach,
} from '@inertialref/rendering'
import { type Quat, Quaternion as Q, type Vec3 } from '@inertialref/spatial'
import {
  DataTexture,
  LinearFilter,
  type Node,
  RGBAFormat,
  type Texture,
  Vector3,
  Vector4,
} from 'three/webgpu'
import {
  abs,
  acos,
  asin,
  atan,
  clamp,
  dot,
  exp,
  float,
  Fn,
  fwidth,
  If,
  int,
  length,
  log2,
  Loop,
  max,
  min,
  oneMinus,
  saturate,
  sqrt,
  texture,
  textureSize,
  uniform,
  uniformArray,
  vec2,
  vec3,
} from 'three/tsl'

/*
 * How much of the sun reaches a point of a surface: one product, and the view
 * that shows it a factor at a time (ADR-0084).
 *
 * A surface's light is its star's, less whatever stands between the two, and
 * every one of those is a factor under one: another body, the rings, a cloud
 * deck, the clouds' own shadow. The sphere, the ground and the sea form the
 * product here and nowhere else, so a term lands on the three of them in one
 * change, and a descent across the relief gate finds the same shadow on both
 * sides of it (rule 59).
 *
 * The factors come in two kinds, by where they stand. What is past the air
 * dims the star before the air has it: the beam, and the sky the beam lights.
 * What is in the air dims the beam alone, since the sky round it is still
 * lit. `horizon`, the body's own bulk, is in neither product: each surface
 * takes its terminator with its photometry, and the view shows it beside the
 * rest.
 */

/** The factors of the sun's reach, by the name the instrument draws each under. */
export interface ReachFactors {
  /** The body's own terminator, which the surface applies for itself. */
  readonly horizon: Node<'float'>
  /** Other bodies in front of the star. */
  readonly eclipse?: Node<'float'>
  /** The body's rings. */
  readonly rings?: Node<'float'>
  /** The published cloud deck, on its own shell. */
  readonly deck?: Node<'float'>
  /** The volumetric clouds (`cloudSunlight`). */
  readonly clouds?: Node<'float'>
}

/** What the instrument can draw a white world by. */
export const REACH_VIEWS = Object.freeze([
  'off',
  'whole',
  'horizon',
  'eclipse',
  'rings',
  'deck',
  'clouds',
] as const)
export type ReachView = (typeof REACH_VIEWS)[number]
export const isReachView = (value: unknown): value is ReachView =>
  (REACH_VIEWS as readonly unknown[]).includes(value)

/**
 * Which of them every surface draws, as an index into `REACH_VIEWS`. One
 * uniform for the page, as the sky over the eye is (`radiance.ts`): the view
 * is of the frame, and a switch that rebuilt a program would show a frame
 * nobody plays.
 */
const drawn = uniform(0, 'int')

export const reachView = (): ReachView => REACH_VIEWS[drawn.value]!
export const setReachView = (view: ReachView): void => {
  drawn.value = REACH_VIEWS.indexOf(view)
}

/** One while the frame is a picture, zero while it is the instrument's. */
export const pictured: Node<'float'> = drawn.equal(0).select(float(1), float(0))

export interface SunReach {
  /** What reaches the top of the air: the star's light, wherever it goes next. */
  readonly above: Node<'float'>
  /** What reaches the surface of that, less the air's own extinction. */
  readonly beam: Node<'float'>
  /**
   * `color`, or a white surface lit by the factor on view and nothing else.
   * `light` is the star's intensity, so a photographic exposure meets the
   * same day either way.
   */
  shown(color: Node<'vec3'>, light: Node<'float'>): Node<'vec3'>
}

export function sunReach(factors: ReachFactors): SunReach {
  const whole = float(1)
  /*
   * Variables, so a factor is formed once. The view is a branch, and a node
   * first met inside one is built there and again in the next: the eclipse
   * stood in every surface's program three times over. So a material
   * calls this inside its `Fn`: outside one there is no order to keep them in.
   */
  const eclipse = (factors.eclipse ?? whole).toVar()
  const rings = (factors.rings ?? whole).toVar()
  const deck = (factors.deck ?? whole).toVar()
  const clouds = (factors.clouds ?? whole).toVar()
  const above = eclipse.mul(rings)
  const beam = above.mul(deck).mul(clouds)
  const views: Record<Exclude<ReachView, 'off'>, Node<'float'>> = {
    whole: factors.horizon.mul(beam),
    horizon: factors.horizon,
    eclipse,
    rings,
    deck,
    clouds,
  }
  return {
    above,
    beam,
    shown(color, light) {
      let view: Node<'float'> = whole
      for (const name of REACH_VIEWS)
        if (name !== 'off')
          view = drawn
            .equal(REACH_VIEWS.indexOf(name))
            .select(views[name], view)
      // Formed before the branch: met inside it, a whole surface is built in
      // there and what its bake shares is built again outside, 0.30 ms of a
      // 2880×1800 ground for a view that is off.
      const picture = color.toVar()
      return drawn.equal(0).select(picture, vec3(view.mul(light)))
    },
  }
}

/* ------------------------------------------------------------------------- */
/* What a body's surfaces are told                                            */
/* ------------------------------------------------------------------------- */

/*
 * The strip's stand-in, white for a ring that has none: a uniform slab, whose
 * depth is `opticalDepth` alone. Its own object, never another node's white
 * (rule 57), and filtered as a strip is (rule 56).
 */
function whiteStrip(): DataTexture {
  const map = new DataTexture(
    new Uint8Array([255, 255, 255, 255]),
    1,
    1,
    RGBAFormat,
  )
  map.magFilter = LinearFilter
  map.minFilter = LinearFilter
  map.needsUpdate = true
  return map
}
const STRIP_WHITE = /*@__PURE__*/ whiteStrip()

/** A uniform array as a graph reads it. */
interface SlotArray {
  element(index: Node<'int'>): Node<'vec4'>
}

/**
 * One body's sun and what stands in it, as the uniforms its materials read.
 *
 * Everything is in the body's own radii about its center, which is a unit
 * that survives distance compression and keeps float32 whole: a moon is some
 * sixty of them away and its star some tens of thousands, and each offset is
 * formed in float64 (`sunField`) and rounded once. The axes are the asking
 * material's: render space for the sphere, its rings, its deck and its air,
 * body-fixed for the ground and the sea, whose points are.
 *
 * The slots are an array, which is one more buffer of the twelve a stage has,
 * and it is what lets the eclipse be a loop. Written out once a slot it is
 * four copies of a branch nothing takes, and the ground pays 0.14 ms at
 * 2880×1800 to step over them where the loop is under what a read resolves.
 */
export function createReachUniforms() {
  /** The star's center, and its radius in `w`. */
  const star = uniform(new Vector4(0, 1, 0, 0))
  const count = uniform(0, 'int')
  /**
   * Two a body: its center, with its equatorial radius in `w`, then its pole,
   * with `SunEclipser.stretch` in `w`.
   */
  const slots = Array.from({ length: 2 * SUN_ECLIPSERS }, () => new Vector4())
  const ringAxis = uniform(new Vector3(0, 1, 0))
  /** Inner and outer radius and optical depth; a depth of zero is no ring. */
  const ring = uniform(new Vector3(0, 1, 0))
  const strip = texture(STRIP_WHITE)

  const put = (
    into: Vector3 | Vector4,
    v: Vec3,
    scale: number,
    turn: Quat | null,
  ): void => {
    const turned = turn === null ? v : Q.rotate(turn, v)
    into.x = turned.x * scale
    into.y = turned.y * scale
    into.z = turned.z * scale
  }

  return {
    star,
    count,
    slots: uniformArray(slots, 'vec4') as unknown as SlotArray,
    ringAxis,
    ring,
    strip,
    /**
     * Point the uniforms at one body's frame. `unit` is its radius in meters
     * and `turn` takes render axes to the material's, null where they are the
     * same. A null `reach` is a body with no star to stand in front of.
     */
    set(
      reach: BodyReach | null,
      unit: number,
      turn: Quat | null = null,
      ringStrip: Texture | null = null,
    ): void {
      const scale = 1 / unit
      const eclipsers = reach?.eclipsers ?? []
      count.value = eclipsers.length
      ring.value.z = reach?.ring?.opticalDepth ?? 0
      if (reach === null) return
      put(star.value, reach.star.offset, scale, turn)
      star.value.w = reach.star.radius * scale
      eclipsers.forEach((body: SunEclipser, i) => {
        const at = slots[2 * i]!
        const pole = slots[2 * i + 1]!
        put(at, body.offset, scale, turn)
        at.w = body.radius * scale
        put(pole, body.axis, 1, turn)
        pole.w = body.stretch
      })
      if (reach.ring === null) return
      put(ringAxis.value, reach.ring.axis, 1, turn)
      ring.value.x = reach.ring.inner * scale
      ring.value.y = reach.ring.outer * scale
      const map = ringStrip ?? STRIP_WHITE
      if (strip.value !== map) strip.value = map
    },
  }
}

export type ReachUniforms = ReturnType<typeof createReachUniforms>

/* ------------------------------------------------------------------------- */
/* The eclipse                                                                */
/* ------------------------------------------------------------------------- */

/** `segment` of `sunReach.ts` in `packages/rendering`, term for term. */
const segment = (s: Node<'float'>): Node<'float'> => {
  const q = s.mul(s)
  const series = s.mul(q).mul(
    q
      .mul(5 / 72)
      .add(3 / 28)
      .mul(q)
      .add(1 / 5)
      .mul(q)
      .add(2 / 3),
  )
  const closed = asin(s).sub(s.mul(sqrt(max(oneMinus(q), 0))))
  return s.lessThan(0.3).select(series, closed)
}

/**
 * `overlapShare` of `packages/rendering`, line for line: the overlap of two
 * circles as CosmoScout VR takes it (`eclipseShadows.glsl`, MIT, © German
 * Aerospace Center; `NOTICE`), of the limb's gap from the star's center.
 */
const overlapShare = (
  ratio: Node<'float'>,
  gap: Node<'float'>,
): Node<'float'> => {
  const large = max(ratio, 1).toVar()
  const small = min(ratio, 1).toVar()
  const apart = max(ratio.add(gap), 1e-6).toVar()
  const cosine = clamp(
    ratio
      .sub(large)
      .add(gap)
      .mul(apart.add(large))
      .add(small.mul(small))
      .div(apart.mul(small).mul(2)),
    -1,
    1,
  ).toVar()
  const sine = sqrt(oneMinus(cosine.mul(cosine))).toVar()
  const lens = small
    .mul(small)
    .mul(acos(cosine).sub(sine.mul(cosine)))
    .add(
      large.mul(large).mul(segment(min(small.mul(sine).div(large), 1).toVar())),
    )
  return saturate(oneMinus(lens.div(Math.PI)))
}

/** `eclipseAt` of `packages/rendering`, for one slot. */
const eclipseBy = (
  at: Node<'vec4'>,
  axis: Node<'vec4'>,
  point: Node<'vec3'>,
  sun: Node<'vec3'>,
  starAway: Node<'float'>,
  angular: Node<'float'>,
): Node<'float'> => {
  const pole = axis.xyz
  const stretched = (v: Node<'vec3'>): Node<'vec3'> =>
    v.add(pole.mul(dot(v, pole).mul(axis.w)))
  const toBody = stretched(at.xyz.sub(point)).toVar()
  const bodyAway = length(toBody).toVar()
  const across = stretched(sun).toVar()
  const grown = length(across).toVar()
  const facing = across.div(grown).toVar()
  const seen = toBody.div(bodyAway).toVar()
  const between = dot(seen, facing).toVar()
  const aside = seen.sub(facing.mul(between)).toVar()
  const off = length(aside).toVar()
  const back = stretched(aside.div(max(off, 1e-7))).toVar()
  const width = off
    .lessThan(1e-6)
    .select(float(1), length(back.sub(sun.mul(dot(sun, back)))).div(grown))
  const sine = min(at.w.div(bodyAway), 1).toVar()
  const cosine = sqrt(max(bodyAway.sub(at.w).mul(bodyAway.add(at.w)), 0))
    .div(bodyAway)
    .toVar()
  const gap = atan(
    off.mul(cosine).sub(between.mul(sine)),
    between.mul(cosine).add(off.mul(sine)),
  )
  const radius = angular.mul(width).toVar()
  return bodyAway
    .greaterThan(starAway)
    .select(
      float(1),
      overlapShare(atan(sine, cosine).div(radius), gap.div(radius)),
    )
}

/**
 * The share of the star that the bodies in the slots leave to `point`, which
 * is about the body's center in its own radii and the uniforms' axes. One
 * branch not taken where nothing stands in the light, which is nearly always.
 */
export const eclipseReach = (
  reach: ReachUniforms,
  point: Node<'vec3'>,
): Node<'float'> =>
  Fn(() => {
    const share = float(1).toVar()
    If(reach.count.greaterThan(0), () => {
      const toStar = reach.star.xyz.sub(point).toVar()
      const starAway = length(toStar).toVar()
      const sun = toStar.div(starAway).toVar()
      const sine = min(reach.star.w.div(starAway), 1).toVar()
      const angular = atan(sine, sqrt(oneMinus(sine.mul(sine)))).toVar()
      Loop(reach.count, ({ i }) => {
        const slot = (i as unknown as Node<'int'>).mul(2).toVar()
        const at = reach.slots.element(slot).toVar()
        const axis = reach.slots.element(slot.add(1)).toVar()
        share.mulAssign(eclipseBy(at, axis, point, sun, starAway, angular))
      })
    })
    return share
  })()

/* ------------------------------------------------------------------------- */
/* The rings                                                                  */
/* ------------------------------------------------------------------------- */

/**
 * The share of the star that the body's own rings let through to `point`:
 * `ringReachAt` of `packages/rendering`, reading the strip the rings are
 * drawn from, so the bands in the shadow are the bands that cast them.
 *
 * `footprint` is what a pixel covers along the ring's radius, the crossing's
 * own screen derivative unless a caller knows it. From orbit it is the wider
 * of the two, and each read takes its mip by it; under the rings the
 * penumbra is, and a derivative that jumps where the plane passes behind the
 * eye changes nothing.
 */
export const ringReach = (
  reach: ReachUniforms,
  point: Node<'vec3'>,
  footprint?: Node<'float'>,
): Node<'float'> =>
  Fn(() => {
    const share = float(1).toVar()
    const inner = reach.ring.x
    const outer = reach.ring.y
    // On a uniform alone, so the derivative inside it is asked everywhere.
    If(reach.ring.z.greaterThan(0), () => {
      const toStar = reach.star.xyz.sub(point).toVar()
      const starAway = length(toStar).toVar()
      const sun = toStar.div(starAway).toVar()
      const angular = reach.star.w.div(starAway).toVar()
      const tilt = dot(sun, reach.ringAxis).toVar()
      const cosine = max(max(abs(tilt), angular.mul(0.42)), 1e-6).toVar()
      const along = dot(point, reach.ringAxis)
        .negate()
        .div(tilt.lessThan(0).select(cosine.negate(), cosine))
        .toVar()
      const crossing = point.add(sun.mul(along)).toVar()
      const radius = length(crossing).toVar()
      const pixel = (footprint ?? fwidth(radius)).mul(0.5).toVar()
      If(along.greaterThan(0), () => {
        const lean = dot(sun, crossing).div(max(radius, 1e-12)).div(cosine)
        const extent = outer.sub(inner)
        const width = max(
          along.mul(angular).mul(sqrt(lean.mul(lean).add(1))),
          max(pixel, extent.mul(1e-4)),
        ).toVar()
        const span = max(width.mul(RING_TAP_SPAN), pixel).toVar()
        const size = textureSize(
          reach.strip,
          int(0),
        ) as unknown as Node<'uvec2'>
        const texels = float(size.x)
        const level = log2(max(span.div(extent).mul(texels), 1)).toVar()
        const through = float(0).toVar()
        for (const [at, weight] of RING_TAPS) {
          const radial = radius.add(width.mul(at)).toVar()
          const inside = saturate(radial.sub(inner).div(span).add(0.5)).mul(
            saturate(outer.sub(radial).div(span).add(0.5)),
          )
          const band = reach.strip
            .sample(vec2(saturate(radial.sub(inner).div(extent)), 0.5))
            .level(level)
          through.addAssign(
            exp(reach.ring.z.mul(inside).mul(band.a).div(cosine).negate()).mul(
              weight,
            ),
          )
        }
        share.assign(through)
      })
    })
    return share
  })()
