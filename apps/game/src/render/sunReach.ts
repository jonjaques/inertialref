import type { Node } from 'three/webgpu'
import { float, uniform, vec3 } from 'three/tsl'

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
  const eclipse = factors.eclipse ?? whole
  const rings = factors.rings ?? whole
  const deck = factors.deck ?? whole
  const clouds = factors.clouds ?? whole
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
      return drawn.equal(0).select(color, vec3(view.mul(light)))
    },
  }
}
