import { expect, it } from 'vitest'
import { float, texture, vec2 } from 'three/tsl'
import {
  DataTexture,
  type Node,
  LinearFilter,
  RGBAFormat,
  UnsignedByteType,
} from 'three/webgpu'
import { clouds } from 'three-clouds-webgpu'
import type { BodyWeather } from '@inertialref/rendering'
import { coverBasis } from './cloudsCover.ts'
import { createCloudsWeather, TIE, WEATHER_QUANTILES } from './cloudsWeather.ts'
import { openGpu } from './gpuHarness.ts'

/*
 * The weather read the port's march and shadow take through the patched
 * seam, on the GPU: each lane's value in that lane's own slot, read from the
 * channel its layer names and shifted by its own cover. Two lanes on one
 * channel, as the port's cloud types put them, draw their own covers.
 */

/** The map's one texel, 8-bit as the stock map's are. */
const TEXEL = [128, 40, 64, 200] as const
/** Each level's cover, constant over the window. */
const COVERS = [0.2, 0.7, 0.5] as const

function oneTexel(): DataTexture {
  const map = new DataTexture(
    new Uint8Array(TEXEL),
    1,
    1,
    RGBAFormat,
    UnsignedByteType,
  )
  map.minFilter = LinearFilter
  map.magFilter = LinearFilter
  map.generateMipmaps = false
  map.needsUpdate = true
  return map
}

/** A lane's quantile from the table, linear between knots, as the GPU reads it. */
function quantile(table: number, p: number): number {
  const knots = WEATHER_QUANTILES[table]!
  const at = Math.min(Math.max(p, 0), 1) * (knots.length - 1)
  const below = Math.floor(at)
  const above = Math.min(below + 1, knots.length - 1)
  return knots[below]! + (knots[above]! - knots[below]!) * (at - below)
}

it('answers each lane in its own slot, so two lanes on one channel draw their own covers', async () => {
  const gpu = await openGpu()
  const pass = clouds({ sceneDepth: null })
  const context = pass.cloudsContext
  const weather = createCloudsWeather()
  try {
    const layers = context.cloudLayers
    layers[0]!.channel = 'r'
    layers[1]!.channel = 'r'
    layers[2]!.channel = 'b'
    layers[3]!.channel = 'a'
    context.coverage = 0.4
    const body = {
      levels: [
        { base: 500, top: 1_500 },
        { base: 2_000, top: 4_000 },
        { base: 6_000, top: 7_000 },
      ],
      turn: [0, 0, 0],
      drift: 0,
      climate: {
        sample: () => ({
          cover: [...COVERS],
          convective: [0, 0, 0],
          ice: 0,
          deep: 0,
        }),
      },
    } as unknown as BodyWeather
    weather.update(
      context,
      {
        weather: body,
        basis: coverBasis({ x: 0, y: 0, z: 4e6 }),
        sun: { x: 1, y: 0, z: 0 },
        time: 0,
        key: 'one',
      },
      () => false,
    )
    // Both lanes on R hold thickness: neither is the other's.
    expect(layers[0]!.height).toBe(1_000)
    expect(layers[1]!.height).toBe(2_000)

    const read = weather.samplerFor(context)(
      texture(oneTexel()),
    ) as unknown as (
      at: Node<'vec2'>,
      level: Node<'float'>,
    ) => Parameters<typeof gpu.drawGraph>[0]
    const drawn = await gpu.drawGraph(read(vec2(0.3, 0.4), float(0)), {
      width: 1,
      height: 1,
      float: true,
    })
    const out = drawn.at(0, 0)

    const [r, , b, a] = TEXEL.map((v) => v / 255) as [
      number,
      number,
      number,
      number,
    ]
    const expected = [0, 1, 2].map((lane) => {
      const layer = layers[lane]!
      const f = Math.min(layer.coverageFilterWidth, 0.999)
      const t =
        Math.max((1 - context.coverage - f) / (1 - f), 0) **
        (1 / Math.max(layer.weatherExponent, 1e-3))
      // R's tie is B, and B's is R; the table is the channel's.
      const [own, tie, table] = lane < 2 ? [r, b, 0] : [b, r, 2]
      const shifted = own + TIE * tie + t - quantile(table, 1 - COVERS[lane]!)
      return Math.min(Math.max(shifted, 0), 1)
    })
    // The cover is baked to 8 bits and the table read at half float: a
    // knot's slope times 1/255 of cover, under 0.01 of potential.
    expect(Math.abs(out[0]! - expected[0]!)).toBeLessThan(0.01)
    expect(Math.abs(out[1]! - expected[1]!)).toBeLessThan(0.01)
    expect(Math.abs(out[2]! - expected[2]!)).toBeLessThan(0.01)
    // The fourth lane reads its channel as the map holds it.
    expect(out[3]!).toBeCloseTo(a, 2)
    // The two lanes on R are apart by their covers, not one value.
    expect(Math.abs(out[1]! - out[0]!)).toBeGreaterThan(0.1)
  } finally {
    pass.dispose()
    context.dispose()
    gpu.dispose()
  }
})
