import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  AEROSOL_ASYMMETRY,
  airHeights,
  atmosphereRecipe,
  densityColumn,
} from '@inertialref/rendering'
import {
  CLOUDS_AIR_BOTTOM,
  type CloudsAirProfile,
  cloudsAirDensity,
  cloudsAirKey,
  cloudsAirParameters,
} from './cloudsAir.ts'

/** Earth's authored haze and figure, as `solar/bodies.ts` and `buildScene` give them. */
const EARTH_HAZE = {
  color: { r: 0.28, g: 0.48, b: 0.95 },
  limb: { r: 0.92, g: 0.42, b: 0.2 },
  thickness: 1,
  aerosolAngstrom: 1.3,
  ozone: 300,
}
const EARTH_RADIUS = 6_378_137
const EARTH_TOP = (EARTH_RADIUS + 100_000) / EARTH_RADIUS
const EARTH_HEIGHTS = airHeights(EARTH_RADIUS, 100_000, 8_500, 1_200)

/** ∫ density dh from the ground to `top` meters, by the midpoint rule. */
function column(profile: CloudsAirProfile, top: number, steps = 20_000) {
  let sum = 0
  const dh = top / steps
  for (let k = 0; k < steps; k += 1)
    sum += cloudsAirDensity(profile, (k + 0.5) * dh)
  return sum * dh
}

const haze = fc.record({
  color: fc.record({
    r: fc.double({ min: 0.05, max: 1, noNaN: true }),
    g: fc.double({ min: 0.05, max: 1, noNaN: true }),
    b: fc.double({ min: 0.05, max: 1, noNaN: true }),
  }),
  limb: fc.record({
    r: fc.double({ min: 0.05, max: 1, noNaN: true }),
    g: fc.double({ min: 0.05, max: 1, noNaN: true }),
    b: fc.double({ min: 0.05, max: 1, noNaN: true }),
  }),
  thickness: fc.double({ min: 0.05, max: 4, noNaN: true }),
  aerosolAngstrom: fc.double({ min: 0, max: 2, noNaN: true }),
  ozone: fc.double({ min: 0, max: 600, noNaN: true }),
})

const figure = fc.record({
  radius: fc.double({ min: 1.5e6, max: 2e7, noNaN: true }),
  shell: fc.double({ min: 40_000, max: 400_000, noNaN: true }),
  gas: fc.double({ min: 4_000, max: 40_000, noNaN: true }),
  aerosol: fc.double({ min: 500, max: 4_000, noNaN: true }),
})

describe('cloudsAirParameters', () => {
  it('keeps each medium’s vertical optical depth, top and scale height in meters', () => {
    fc.assert(
      fc.property(haze, figure, (authored, body) => {
        const top = (body.radius + body.shell) / body.radius
        const heights = airHeights(
          body.radius,
          body.shell,
          body.gas,
          body.aerosol,
        )
        const recipe = atmosphereRecipe(authored, top, heights)
        const air = cloudsAirParameters(recipe, body.radius, AEROSOL_ASYMMETRY)
        const shell = air.topRadius - air.bottomRadius
        expect(air.bottomRadius).toBe(CLOUDS_AIR_BOTTOM)
        expect(shell).toBeCloseTo(body.shell, 3)

        // τ = β·∫ρ, in planet radii for the recipe and in meters here.
        const ceiling = top - 1
        const gas = column(air.rayleighDensity, shell)
        const dust = column(air.mieDensity, shell)
        const expected = (beta: number, scale: number) =>
          beta * densityColumn(scale, ceiling)
        for (const c of [0, 1, 2] as const) {
          const tauGas = air.rayleighScattering[c] * gas
          const tauDust = air.mieExtinction[c] * dust
          expect(tauGas).toBeCloseTo(
            expected(recipe.betaRayleigh[c], recipe.hRayleigh),
            4,
          )
          expect(tauDust).toBeCloseTo(
            expected(recipe.mieExtinction[c], recipe.hMie),
            4,
          )
        }
        // The ozone's tent holds the recipe's column inside the shell: a
        // tall gas puts some of it, or all, over the ceiling.
        const ozone = column(air.absorptionDensity, shell)
        const steps = 20_000
        let tent = 0
        for (let k = 0; k < steps; k += 1) {
          const h = ((k + 0.5) * ceiling) / steps
          const off = Math.abs(h - recipe.ozonePeak) / recipe.ozoneHalfWidth
          tent += Math.max(1 - off, 0)
        }
        tent *= ceiling / steps
        for (const c of [0, 1, 2] as const)
          expect(air.absorptionExtinction[c] * ozone).toBeCloseTo(
            recipe.ozone[c] * tent,
            6,
          )
      }),
      { numRuns: 60 },
    )
  })

  it('puts Earth within takram’s own Earth: the same media at measured heights', () => {
    const air = cloudsAirParameters(
      atmosphereRecipe(EARTH_HAZE, EARTH_TOP, EARTH_HEIGHTS),
      EARTH_RADIUS,
      AEROSOL_ASYMMETRY,
    )
    // takram's defaults: a 60 km shell, gas over 8 km, aerosol over 1.2 km,
    // and Bruneton's sea-level coefficients.
    expect(air.topRadius - air.bottomRadius).toBeCloseTo(100_000, 0)
    expect(-1 / air.rayleighDensity[1].expScale).toBeCloseTo(8_500, -1)
    expect(-1 / air.mieDensity[1].expScale).toBeCloseTo(1_200, -1)
    const takramRayleigh = [5.802e-6, 13.558e-6, 33.1e-6]
    air.rayleighScattering.forEach((beta, c) => {
      const ratio = beta / takramRayleigh[c]!
      expect(ratio).toBeGreaterThan(0.5)
      expect(ratio).toBeLessThan(2)
    })
    // Bluer than red, as a gas's sky is.
    expect(air.rayleighScattering[2]).toBeGreaterThan(air.rayleighScattering[0])
    const takramOzonePeak = 6.5e-7 + 1.881e-6 + 8.5e-8
    const ozone = air.absorptionExtinction.reduce((a, b) => a + b, 0)
    expect(ozone / takramOzonePeak).toBeGreaterThan(0.3)
    expect(ozone / takramOzonePeak).toBeLessThan(3)
  })

  it('keys two bodies of one air alike and two airs apart', () => {
    const recipe = atmosphereRecipe(EARTH_HAZE, EARTH_TOP, EARTH_HEIGHTS)
    const a = cloudsAirParameters(recipe, EARTH_RADIUS, AEROSOL_ASYMMETRY)
    const b = cloudsAirParameters(recipe, EARTH_RADIUS, AEROSOL_ASYMMETRY)
    const red = cloudsAirParameters(
      atmosphereRecipe(
        { ...EARTH_HAZE, color: { r: 0.9, g: 0.3, b: 0.2 } },
        EARTH_TOP,
        EARTH_HEIGHTS,
      ),
      EARTH_RADIUS,
      AEROSOL_ASYMMETRY,
    )
    expect(cloudsAirKey(a)).toBe(cloudsAirKey(b))
    expect(cloudsAirKey(red)).not.toBe(cloudsAirKey(a))
  })
})
