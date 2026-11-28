import type { CloudGenus } from './weatherScenario.ts'

/*
 * The genus table and the arithmetic it is written in: what a cloud genus
 * is, apart from where a weather puts it (`weatherGenus.ts` has the rest).
 *
 * Apart from its readers' droplet tables, so a module that needs a genus's
 * class, water or cell — the climate's `sample`, the port's weather — reaches
 * no Mie table: those are 190 kB gzipped, and a static edge to them from the
 * page's graph takes them into every page (`check-chunks.mjs`).
 */

/** What scatters: the droplets' Mie rows of the phase atlas, or the ice rows. */
export type GenusClass = 'droplets' | 'ice'

/**
 * How a genus's water grows over its base: adiabatically, adiabatically to
 * its mean and flat above, or not at all.
 */
export type GenusWater = 'adiabatic' | 'capped' | 'flat'

export interface GenusSpec {
  readonly class: GenusClass
  readonly water: GenusWater
  /** A level of this genus is cumuliform: its climate's convective share is 1. */
  readonly cumuliform: boolean
  /** Mean in-cloud extinction over a layer of it, unscaled, 1/m. */
  readonly sigma: number
  /** Effective radius at the layer's mean water, µm. */
  readonly radius: number
  /** The least and greatest thickness a regime may give a layer of it, meters. */
  readonly thickness: readonly [least: number, greatest: number]
  /** One Worley cell of the base noise, meters. */
  readonly cell: number
  /** How far the detail noise eats the edge, 0..1. */
  readonly erosion: number
}

/* ------------------------------------------------------------------------- */
/* Water                                                                      */
/* ------------------------------------------------------------------------- */

/**
 * The adiabatic water's growth with height over the base, kg/m³ per meter:
 * 2 g m⁻³ km⁻¹ (Wood 2009, plan §5.1).
 */
export const ADIABATIC_GROWTH = 2e-6
/** `z₀` of the sub-adiabatic factor `f_ad = z₀/(z₀ + z)`, meters (Wood 2009). */
export const ADIABATIC_SCALE = 500
/**
 * Droplets a cubic meter: the marine 74 cm⁻³ on every body (Wood 2000). The
 * continental 288 needs a land mask in the maps, which is phase 3's.
 */
export const DROPLET_NUMBER = 74e6
/** The droplet distribution's breadth `k`: 0.80 for marine stratocumulus, 0.67 polluted (Wood 2000). */
export const DROPLET_BREADTH = 0.8
/** kg/m³. */
const WATER_DENSITY = 1000
/**
 * The diffraction share `f_δ` of ice: crystals far larger than the
 * wavelength have `Q_ext` → 2, so half their extinction is the forward
 * peak. The ice rows' own table replaces it when it lands.
 */
export const ICE_DIFFRACTION_SHARE = 0.5

/**
 * Liquid water at `z` meters over the base, kg/m³:
 * `LWC = s·f_ad(z)·Γ_ad·z`, `s` the sub-adiabatic share.
 */
export function adiabaticWater(z: number, share = 1): number {
  if (!(z > 0)) return 0
  return (
    (share * ADIABATIC_GROWTH * z * ADIABATIC_SCALE) / (ADIABATIC_SCALE + z)
  )
}

/** The effective radius of `water` kg/m³ held by the marine droplets, µm: `(3·LWC/(4π·ρ_w·k·N))^⅓`. */
export function effectiveRadius(water: number): number {
  const volume =
    (3 * Math.max(0, water)) /
    (4 * Math.PI * WATER_DENSITY * DROPLET_BREADTH * DROPLET_NUMBER)
  return 1e6 * Math.cbrt(volume)
}

/** Extinction of `water` kg/m³ at its own effective radius, 1/m: `σ = 3·LWC/(2·ρ_w·r_e)`. */
export function waterExtinction(water: number): number {
  const radius = effectiveRadius(water) * 1e-6
  return radius > 0 ? (3 * water) / (2 * WATER_DENSITY * radius) : 0
}

/** The water whose extinction is `sigma`, kg/m³: `waterExtinction`'s inverse, since σ goes as LWC^⅔. */
function waterOf(sigma: number): number {
  const unit = waterExtinction(1e-3)
  return 1e-3 * Math.pow(Math.max(0, sigma) / unit, 1.5)
}

/** The droplets' effective radius in a cloud whose mean extinction is `sigma`, µm. */
function dropletRadius(sigma: number): number {
  return effectiveRadius(waterOf(sigma))
}

/* ------------------------------------------------------------------------- */
/* The table                                                                  */
/* ------------------------------------------------------------------------- */

const droplets = (
  water: GenusWater,
  cumuliform: boolean,
  sigma: number,
  thickness: readonly [number, number],
  cell: number,
  erosion: number,
): GenusSpec => ({
  class: 'droplets',
  water,
  cumuliform,
  sigma,
  radius: dropletRadius(sigma),
  thickness,
  cell,
  erosion,
})

/*
 * Each figure's source. σ is plan §5.1's, km⁻¹ over 1000, the marine figure
 * where the plan gives two (the droplets are marine on every body), and the
 * middle of a range where it gives one. The thickness ranges are the
 * design's §5.2 table. The cells and erosions are the placeholder regimes'
 * (`WEATHER_SCENARIOS`), which phase 0's measurements priced: altostratus,
 * which no regime holds, takes stratus's. A droplet genus's radius is not
 * an input: it is the marine droplets' radius at the water that gives the
 * genus's σ, so a genus whose σ moves keeps its droplets consistent.
 */
export const GENUS_TABLE: Readonly<Record<CloudGenus, GenusSpec>> =
  /*@__PURE__*/ Object.freeze({
    stratus: droplets('capped', false, 0.04, [200, 700], 3000, 0.2),
    stratocumulus: droplets('adiabatic', false, 0.035, [200, 500], 1800, 0.4),
    cumulus: droplets('adiabatic', true, 0.052, [200, 1500], 1200, 0.6),
    // 20–40 km⁻¹ in the plan.
    altostratus: droplets('flat', false, 0.03, [300, 1500], 3000, 0.2),
    // 20–40 km⁻¹ in the plan.
    altocumulus: droplets('adiabatic', false, 0.03, [100, 400], 1000, 0.5),
    // "To the level's top": the anvil regime's 14 km column is the one a
    // regime draws, from a 1 km base to a tropical tropopause near 15 km.
    cumulonimbus: droplets('adiabatic', true, 0.093, [14000, 14000], 8000, 0.4),
    // "To the ground": the fog regime's 150 m.
    fog: droplets('flat', false, 0.0081, [150, 150], 500, 0.2),
    cirrus: {
      class: 'ice',
      water: 'flat',
      cumuliform: false,
      // 0.05–0.5 km⁻¹ in the plan: the cirrus-over-cumulus regime's 0.2.
      sigma: 0.0002,
      // The regime's 32 µm, under the plan's 34–92 µm for ice r_e; the ice
      // rows' own table sets it when it lands.
      radius: 32,
      thickness: [500, 2000],
      cell: 5000,
      erosion: 0.3,
    },
  } satisfies Record<CloudGenus, GenusSpec>)
