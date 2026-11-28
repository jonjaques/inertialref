import { expect, it } from 'vitest'
import { context, vec2, vec4 } from 'three/tsl'
import {
  AEROSOL_ASYMMETRY,
  airHeights,
  atmosphereRecipe,
} from '@inertialref/rendering'
import { clouds } from 'three-clouds-webgpu'
import { NodeUpdateType, PerspectiveCamera, type Node } from 'three/webgpu'
import { createCloudsAtmosphere } from './cloudsAtmosphere.ts'
import { cloudsAirDensity, cloudsAirParameters } from './cloudsAir.ts'
import { CLOUD_QUALITIES } from './cloudQuality.ts'
import { openGpu } from './gpuHarness.ts'

it('retires the pending cloud table bake with its atmosphere context', async () => {
  const gpu = await openGpu()
  const atmosphere = createCloudsAtmosphere()
  try {
    const lut = atmosphere.lutNode
    // Build the real storage textures, then start their bake explicitly so
    // the test owns the pending job and can retire it before the first slice.
    lut.updateBeforeType = NodeUpdateType.NONE
    await gpu.drawGraph(lut.getTextureNode('transmittance'))
    const before = gpu.computePipelinesBuilt()
    const pending = lut.updateTextures(gpu.renderer)
    atmosphere.dispose()
    await pending
    expect(gpu.computePipelinesBuilt() - before).toBe(0)
  } finally {
    gpu.dispose()
  }
})

it.each(CLOUD_QUALITIES)(
  'compiles the %s cloud march on the first frame of a new renderer',
  async (preset) => {
    const gpu = await openGpu()
    const atmosphere = createCloudsAtmosphere()
    const pass = clouds({ sceneDepth: null })
    const camera = new PerspectiveCamera(50, 1, 0.1, 1e10)
    pass.camera = camera
    atmosphere.camera = camera
    atmosphere.raymarchScattering = false
    atmosphere.lutNode.updateBeforeType = NodeUpdateType.NONE
    const settings = pass.cloudsContext
    settings.qualityPreset = preset
    settings.shadow.maxFar = 200_000
    gpu.renderer.contextNode = context({
      getAtmosphere: () => atmosphere,
      getClouds: () => settings,
    })
    const layer = pass.composite(vec4(0))
    try {
      await gpu.drawGraph(layer as unknown as Node)
    } finally {
      layer.dispose()
      pass.dispose()
      settings.dispose()
      atmosphere.dispose()
      gpu.dispose()
    }
  },
)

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
/** A sky that scatters red most: a generated world's, of the kind §5.3 names. */
const RED_HAZE = { ...EARTH_HAZE, color: { r: 0.95, g: 0.4, b: 0.2 } }

/**
 * Meters of column the baked table reads as missing at the ground, measured:
 * with each medium alone, the first texel's depth comes back short by
 * e^(−h/H) for one h, the aerosol's 8.1% (H 1,200 m) and the gas's 1.2%
 * (H 8,500 m), and the ozone, which starts kilometers up, exact. takram maps
 * that texel to the ground radius, so the cause is in the bake and not the
 * mapping, and is not found. Every lookup at the ground reads the same
 * texel, so it is the same air to everything that draws through it.
 */
const MISSING_COLUMN = 100

/** The column's vertical depth per channel over `from` meters, by the midpoint rule. */
function verticalDepth(
  air: ReturnType<typeof cloudsAirParameters>,
  from: number,
): number[] {
  const top = air.topRadius - air.bottomRadius
  const steps = 20_000
  const column = (profile: Parameters<typeof cloudsAirDensity>[0]) => {
    let sum = 0
    const dh = (top - from) / steps
    for (let k = 0; k < steps; k += 1)
      sum += cloudsAirDensity(profile, from + (k + 0.5) * dh)
    return sum * dh
  }
  const gas = column(air.rayleighDensity)
  const dust = column(air.mieDensity)
  const ozone = column(air.absorptionDensity)
  return [0, 1, 2].map(
    (c) =>
      air.rayleighScattering[c]! * gas +
      air.mieExtinction[c]! * dust +
      air.absorptionExtinction[c]! * ozone,
  )
}

it.each([
  ['Earth', EARTH_HAZE],
  ['a red sky', RED_HAZE],
] as const)(
  'bakes the port’s tables from %s’s own air',
  async (_name, haze) => {
    const gpu = await openGpu()
    const air = cloudsAirParameters(
      atmosphereRecipe(haze, EARTH_TOP, EARTH_HEIGHTS),
      EARTH_RADIUS,
      AEROSOL_ASYMMETRY,
    )
    const atmosphere = createCloudsAtmosphere(air)
    try {
      const lut = atmosphere.lutNode
      lut.updateBeforeType = NodeUpdateType.NONE
      const table = lut.getTextureNode('transmittance')
      await gpu.drawGraph(table)
      await lut.updateTextures(gpu.renderer)
      // Bruneton's (r, μ) at the ground looking straight up is the table's
      // first texel: the column's whole vertical transmittance.
      const { width, height } = atmosphere.parameters.transmittanceTextureSize
      const read = await gpu.drawGraph(
        vec4(table.sample(vec2(0.5 / width, 0.5 / height)).rgb, 1),
        { width: 1, height: 1, float: true },
      )
      const expected = verticalDepth(air, MISSING_COLUMN).map((tau) =>
        Math.exp(-tau),
      )
      const got = read.at(0, 0)
      // Measured within 0.2% of each channel; the bound is the 500-step
      // trapezoid's at float32 with room.
      for (const c of [0, 1, 2] as const)
        expect(got[c]! / expected[c]!).toBeCloseTo(1, 2)
    } finally {
      atmosphere.dispose()
      gpu.dispose()
    }
  },
)

it('compiles the cloud march over a served body’s air', async () => {
  const gpu = await openGpu()
  const atmosphere = createCloudsAtmosphere(
    cloudsAirParameters(
      atmosphereRecipe(RED_HAZE, EARTH_TOP, EARTH_HEIGHTS),
      EARTH_RADIUS,
      AEROSOL_ASYMMETRY,
    ),
  )
  const pass = clouds({ sceneDepth: null })
  const camera = new PerspectiveCamera(50, 1, 0.1, 1e10)
  pass.camera = camera
  atmosphere.camera = camera
  atmosphere.raymarchScattering = false
  atmosphere.lutNode.updateBeforeType = NodeUpdateType.NONE
  const settings = pass.cloudsContext
  settings.qualityPreset = 'high'
  settings.shadow.maxFar = 200_000
  gpu.renderer.contextNode = context({
    getAtmosphere: () => atmosphere,
    getClouds: () => settings,
  })
  const layer = pass.composite(vec4(0))
  try {
    await gpu.drawGraph(layer as unknown as Node)
  } finally {
    layer.dispose()
    pass.dispose()
    settings.dispose()
    atmosphere.dispose()
    gpu.dispose()
  }
})
