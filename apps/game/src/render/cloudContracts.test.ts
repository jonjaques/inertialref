import { describe, expect, it } from 'vitest'
import {
  bakeSkyMoments,
  BLUE_NOISE,
  CLOUD_OCTAVE_BOUND,
  CLOUD_OCTAVES,
  cloudOctavesPass,
  CUMULUS_REFERENCE,
  type CumulusFixturePlace,
  cumulusFixture,
  decodeIceTable,
  fieldClock,
  ICE_AGGREGATE,
  iceAggregate,
  iceRowIndex,
  ISCCP_ZONAL,
  isccpZonal,
  regimeWeather,
  SKY_BLOCK_COLUMNS,
  SKY_BLOCK_GUARD,
  SKY_BLOCKS,
  SKY_GROUND_ALBEDO,
  SKY_TABLE_HEIGHT,
  SKY_TABLE_WIDTH,
  SLAB_REFERENCE,
  SLAB_VIEW_SOURCE,
} from '@inertialref/rendering'
import { MemorySaveStore } from '@inertialref/persistence'
import type { Body } from '@inertialref/universe'
import { createInlineWorker, createTaskRegistry } from '@inertialref/workers'
import { GameEngine } from '../engine/GameEngine.ts'
import { createCloudFrontHandle } from './cloudFront.ts'
import type {
  CloudChainFactory,
  CloudChainSystem,
  CloudSystemDeps,
} from './cloudSystem.ts'

/*
 * The contracts held to their shapes: the names a reader takes from a
 * generated table, the kind of thing each is, and the layout a table
 * declares; and the front handle the engine holds for the clouds. Shapes
 * only. No value of a generated table is asserted, because a table's values
 * are its generator's, and a test of them here would be rewritten by every
 * package that fills one.
 */

describe('the generated tables’ stand-ins', () => {
  it('each name a format and a version, and hold what their own layout declares', () => {
    for (const table of [
      SLAB_VIEW_SOURCE,
      SLAB_REFERENCE,
      BLUE_NOISE,
      ICE_AGGREGATE,
      CUMULUS_REFERENCE,
      ISCCP_ZONAL,
    ]) {
      expect(table.format).toMatch(/^inertialref\//)
      expect(table.version).toBe(1)
    }
    // The source: four coefficients of the bearing at every node of two
    // depths and a sun, in a slab for each view cosine of each hemisphere.
    // Its texels are a module of their own, which no index exports.
    expect(SLAB_VIEW_SOURCE.texelCount).toBe(
      2 *
        SLAB_VIEW_SOURCE.cosines.length *
        SLAB_VIEW_SOURCE.suns *
        SLAB_VIEW_SOURCE.nodes *
        SLAB_VIEW_SOURCE.nodes *
        4,
    )
    // The reference's flux: one value a depth a sun.
    expect(SLAB_REFERENCE.flux).toHaveLength(
      SLAB_REFERENCE.sunMus.length * SLAB_REFERENCE.depths.length,
    )
    // The mask: one byte a texel, in base64.
    const texels = BLUE_NOISE.width * BLUE_NOISE.height * BLUE_NOISE.slices
    expect(BLUE_NOISE.bytes.replace(/=+$/, '')).toHaveLength(
      Math.ceil((texels * 4) / 3),
    )
    expect(Array.isArray(CUMULUS_REFERENCE.probes)).toBe(true)
    expect(Array.isArray(CUMULUS_REFERENCE.curves)).toBe(true)
    expect(Array.isArray(CUMULUS_REFERENCE.voxels)).toBe(true)
  })

  it('decode an ice table on the droplets’ layout, a row an effective diameter', () => {
    const table = iceAggregate()
    expect(table.phase).toHaveLength(table.diameters * table.angles * 3)
    expect(table.bulk).toHaveLength(table.diameters)
    expect(table.bands).toHaveLength(3)
    // Ice maps a radius to a row linearly in diameter: the first row's
    // radius is half its diameter.
    expect(iceRowIndex(table, table.diameterMin / 2)).toBe(0)
    expect(
      iceRowIndex(table, (table.diameterMin + table.diameterStep) / 2),
    ).toBe(1)
    expect(() => decodeIceTable({ ...ICE_AGGREGATE, diameters: 3 })).toThrow()
    expect(() =>
      decodeIceTable({
        ...ICE_AGGREGATE,
        format: 'inertialref/mie' as 'inertialref/ice',
      }),
    ).toThrow()
  })

  it('read ISCCP’s zonal table through a reader that answers null where it holds nothing', () => {
    const zonal = isccpZonal()
    expect(zonal.bands * zonal.bandDegrees).toBe(180)
    expect(zonal.cover('total', zonal.months, 0)).toBeNull()
    expect(zonal.cover('low', 0, zonal.bands)).toBeNull()
    expect(zonal.cover('high', 0.5, 0)).toBeNull()
    expect(zonal.type('no such type')).toBeNull()
  })

  it('hold the octave fits as a list, and pass only on a fit inside the bound', () => {
    expect(Array.isArray(CLOUD_OCTAVES)).toBe(true)
    expect(cloudOctavesPass()).toBe(
      CLOUD_OCTAVES.some((fit) => fit.heldOutError <= CLOUD_OCTAVE_BOUND),
    )
    const fit = { count: 3, a: 0.5, b: 0.4, c: 0.5 } as const
    expect(cloudOctavesPass([{ ...fit, heldOutError: 0.2 }])).toBe(false)
    expect(cloudOctavesPass([{ ...fit, heldOutError: 0.04 }])).toBe(true)
  })

  it('lay the sky table out as three guarded blocks over the sun’s cosine, by height', () => {
    expect(SKY_TABLE_WIDTH).toBe(
      SKY_BLOCKS * (SKY_BLOCK_COLUMNS + 2 * SKY_BLOCK_GUARD),
    )
    expect([SKY_TABLE_WIDTH, SKY_TABLE_HEIGHT]).toEqual([102, 16])
    expect(SKY_GROUND_ALBEDO).toBeGreaterThan(0)
    expect(SKY_GROUND_ALBEDO).toBeLessThan(1)
    const lut = { width: 1, height: 1, data: new Float32Array(4) }
    const sky = bakeSkyMoments({} as never, lut, lut)
    expect([sky.width, sky.height]).toEqual([SKY_TABLE_WIDTH, SKY_TABLE_HEIGHT])
    expect(sky.data).toHaveLength(SKY_TABLE_WIDTH * SKY_TABLE_HEIGHT * 4)
  })

  // 3.7 s in the root suite on this Mac mini (Apple M6), four workers;
  // CI's hosted runner is 2.1 to 3.9 times slower, up to 14 s. Five times that.
  it('cut a cumulus fixture from the field on a place’s voxels', () => {
    const body = {
      radius: 6_371_000,
      surface: { seed: { hi: 0, lo: 0 } },
    } as unknown as Body
    const weather = regimeWeather(body, 'fair-cumulus')
    const place: CumulusFixturePlace = {
      corner: { x: 0, y: body.radius, z: 0 },
      east: { x: 1, y: 0, z: 0 },
      north: { x: 0, y: 0, z: 1 },
      size: [3, 2, 4],
      voxel: 100,
      base: 1000,
    }
    const fixture = cumulusFixture(
      weather,
      fieldClock(weather, 0),
      { x: 0, y: 1, z: 0 },
      place,
    )
    expect(fixture.size).toEqual([3, 2, 4])
    expect(fixture.sigma).toHaveLength(24)
    expect(fixture.radius).toHaveLength(24)
    expect(fixture.sigma.every((value) => value >= 0)).toBe(true)
  }, 80_000)
})

describe('the front handle', () => {
  it('holds no knots until a system points it at some, and keeps its uniforms for its life', () => {
    const handle = createCloudFrontHandle()
    expect(handle.textures()).toBeNull()
    const { traceSize, dayColor } = handle.screen
    const outputs = { knotDepth: {}, knotLight: {} } as never
    handle.follow(() => outputs)
    expect(handle.textures()).toBe(outputs)
    handle.follow(null)
    expect(handle.textures()).toBeNull()
    expect(handle.screen.traceSize).toBe(traceSize)
    expect(handle.screen.dayColor).toBe(dayColor)
  })

  it('is made one a call', () => {
    const one = createCloudFrontHandle()
    const other = createCloudFrontHandle()
    expect(one).not.toBe(other)
    expect(one.screen.traceSize).not.toBe(other.screen.traceSize)
  })

  it('is the engine’s once the cloud chunk arrives, and every system the engine’s factory builds is handed it', () => {
    const engine = new GameEngine({
      seed: 'inertialref',
      workers: () => createInlineWorker(createTaskRegistry()),
      store: new MemorySaveStore(),
      now: () => 0,
    })
    try {
      // The canvas has yet to publish a cloud factory.
      expect(engine.cloudFront).toBeNull()
      expect(engine.cloudsAvailable).toBe(false)
      const built: (CloudSystemDeps['front'] | undefined)[] = []
      const chunk: CloudChainFactory = Object.assign(
        (deps: CloudSystemDeps) => {
          built.push(deps.front)
          return {} as CloudChainSystem
        },
        { createFront: createCloudFrontHandle, appliesWeather: true },
      )
      engine.cloudSystemFactory = chunk
      const handle = engine.cloudFront
      expect(handle).not.toBeNull()
      expect(engine.cloudsAvailable).toBe(true)
      // One function for the page's life: the sensor's effect depends on it.
      const factory = engine.cloudSystemFactory!
      expect(engine.cloudSystemFactory).toBe(factory)
      expect(factory.appliesWeather).toBe(true)
      // Two chains, as a picture change builds a second: one handle for both.
      factory({} as CloudSystemDeps)
      factory({} as CloudSystemDeps)
      expect(built).toEqual([handle, handle])
      expect(engine.cloudFront).toBe(handle)
      engine.cloudSystemFactory = null
      expect(engine.cloudFront).toBeNull()
      expect(engine.cloudsAvailable).toBe(false)
    } finally {
      engine.dispose()
    }
  })
})
