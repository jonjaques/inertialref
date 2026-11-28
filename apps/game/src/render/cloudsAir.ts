import { type AtmosphereRecipe, densityColumn } from '@inertialref/rendering'

/*
 * Our air, in the terms takram's atmosphere is precomputed from.
 *
 * takram's atmosphere is Bruneton's: a planet of `bottomRadius`, a shell to
 * `topRadius`, and three media, each a scattering or extinction coefficient
 * at its densest times a density profile in height. Our recipe has the same
 * three media (`atmosphereRecipe`, ADR-0056) in planet radii, with the
 * ground at 1. So the mapping is a change of unit: a coefficient per planet
 * radius is that over the body's radius in meters, and a height in planet
 * radii is that times it.
 *
 * One shape differs. Our gas and aerosol fade to nothing at the ceiling,
 * `e^(−h/H)·(1 − h/C)` (`densityColumn`), and takram's layer is a sum of an
 * exponential and a line, which cannot carry that product. So the shell here
 * is the plain exponential, and its coefficient is scaled to hold the
 * recipe's vertical optical depth, which is the measured quantity
 * (ADR-0056): the sun's color through the column is ours, and the density at
 * the ground sits under ours by the fade's share of the column, 8% of
 * Earth's gas and 1% of its aerosol.
 *
 * The planet stays takram's Earth. The port draws on an Earth ellipsoid and
 * `cloudsFrame.ts` stands the eye on it, so the shell keeps the port's ground
 * and takes our heights over it: a column's vertical optical depth, its scale
 * heights and its top are the body's, and only the curvature that a grazing
 * ray crosses is Earth's.
 *
 * Two parts of our recipe have no slot here, and the air drops them:
 *
 * - **The forward color.** Our aerosol turns from its sideways color to the
 *   limb's along its lobe (`mieForward`); takram's has one color, and takes
 *   the sideways one, which is what a cloud seen across the haze is lit by.
 * - **The detached layer.** takram has two density profiles that a tent can
 *   use, and the ozone's is one of them. Titan's and Mars's thin high hazes
 *   are left out, and with them their rings over the limb, which is not a
 *   picture a cloud is in.
 *
 * The sun is takram's own. Its irradiance is the reference the port's light
 * is relative to (`sceneUnitsPerLuminance` in `clouds.ts`), and the key
 * star's color reaches the clouds as the composite's gain.
 */

/** takram's ground radius, meters: the planet the shell stands on. */
export const CLOUDS_AIR_BOTTOM = 6_360_000

/** One of takram's density layers: `exp·e^(scale·h) + linear·h + constant`, clamped to 0..1, below `width`. */
export interface CloudsAirLayer {
  readonly width: number
  readonly expTerm: number
  readonly expScale: number
  readonly linearTerm: number
  readonly constantTerm: number
}

/** A density profile: the layer below `layers[0].width`, then the one above it. */
export type CloudsAirProfile = readonly [CloudsAirLayer, CloudsAirLayer]

type Rgb = readonly [number, number, number]

/** The fields of takram's `AtmosphereParameters` our air sets, in meters. */
export interface CloudsAirParameters {
  readonly bottomRadius: number
  readonly topRadius: number
  readonly rayleighDensity: CloudsAirProfile
  readonly rayleighScattering: Rgb
  readonly mieDensity: CloudsAirProfile
  readonly mieScattering: Rgb
  readonly mieExtinction: Rgb
  readonly miePhaseFunctionG: number
  readonly absorptionDensity: CloudsAirProfile
  readonly absorptionExtinction: Rgb
}

const NONE: CloudsAirLayer = {
  width: 0,
  expTerm: 0,
  expScale: 0,
  linearTerm: 0,
  constantTerm: 0,
}

/** An exponential falling off over `height` meters, from 1 at the ground. */
function exponential(height: number): CloudsAirProfile {
  return [NONE, { ...NONE, expTerm: 1, expScale: -1 / height }]
}

/**
 * A tent from 0 at `peak − halfWidth` to 1 at `peak` and back to 0 at
 * `peak + halfWidth`, meters over the ground: takram's ozone, and ours.
 */
function tent(peak: number, halfWidth: number): CloudsAirProfile {
  return [
    {
      ...NONE,
      width: peak,
      linearTerm: 1 / halfWidth,
      constantTerm: 1 - peak / halfWidth,
    },
    { ...NONE, linearTerm: -1 / halfWidth, constantTerm: 1 + peak / halfWidth },
  ]
}

const per = (coefficient: Rgb, radius: number, scale = 1): Rgb => [
  (coefficient[0] * scale) / radius,
  (coefficient[1] * scale) / radius,
  (coefficient[2] * scale) / radius,
]

/**
 * What a coefficient of ours is multiplied by to hold its column under a
 * plain exponential: our column over the exponential's, both to `ceiling`,
 * in planet radii.
 */
function columnShare(scaleHeight: number, ceiling: number): number {
  const plain = scaleHeight * (1 - Math.exp(-ceiling / scaleHeight))
  return densityColumn(scaleHeight, ceiling) / plain
}

/**
 * takram's parameters for a body's air: `recipe` as `atmosphereRecipe`
 * derives it for the ground and the sky, on a datum `radius` meters across.
 */
export function cloudsAirParameters(
  recipe: AtmosphereRecipe,
  radius: number,
  asymmetry: number,
): CloudsAirParameters {
  const ceiling = recipe.topRatio - 1
  const gas = columnShare(recipe.hRayleigh, ceiling)
  const dust = columnShare(recipe.hMie, ceiling)
  return {
    bottomRadius: CLOUDS_AIR_BOTTOM,
    topRadius: CLOUDS_AIR_BOTTOM + ceiling * radius,
    rayleighDensity: exponential(recipe.hRayleigh * radius),
    rayleighScattering: per(recipe.betaRayleigh, radius, gas),
    mieDensity: exponential(recipe.hMie * radius),
    mieScattering: per(recipe.mieScatter, radius, dust),
    mieExtinction: per(recipe.mieExtinction, radius, dust),
    miePhaseFunctionG: asymmetry,
    absorptionDensity: tent(
      recipe.ozonePeak * radius,
      recipe.ozoneHalfWidth * radius,
    ),
    absorptionExtinction: per(recipe.ozone, radius),
  }
}

/** One string per distinct air: two bodies that share it share a chain. */
export function cloudsAirKey(parameters: CloudsAirParameters): string {
  return JSON.stringify(parameters)
}

/** takram's density at `height` meters through `profile`, as its shader evaluates it. */
export function cloudsAirDensity(
  profile: CloudsAirProfile,
  height: number,
): number {
  const layer = height < profile[0].width ? profile[0] : profile[1]
  const density =
    layer.expTerm * Math.exp(layer.expScale * height) +
    layer.linearTerm * height +
    layer.constantTerm
  return Math.min(Math.max(density, 0), 1)
}
