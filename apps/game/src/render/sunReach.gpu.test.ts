import {
  eclipseAt,
  type SunEclipser,
  type SunReach as BodyReach,
  ringReachAt,
} from '@inertialref/rendering'
import { Vec, vec3 as v3, type Vec3 } from '@inertialref/spatial'
import {
  DataTexture,
  FloatType,
  LinearFilter,
  type Node,
  RGBAFormat,
  Vector3,
} from 'three/webgpu'
import { float, uniform, uv, vec3, vec4 } from 'three/tsl'
import { afterEach, describe, expect, it } from 'vitest'
import { type GpuSession, openGpu } from './gpuHarness.ts'
import {
  createReachUniforms,
  eclipseReach,
  REACH_VIEWS,
  ringReach,
  setReachView,
  sunReach,
} from './sunReach.ts'

/** One texel of a graph, as floats. */
const TEXEL = { width: 1, height: 1, float: true } as const

afterEach(() => setReachView('off'))

describe('the product', () => {
  const factors = {
    horizon: float(0.5),
    eclipse: float(0.8),
    rings: float(0.7),
    deck: float(0.6),
    clouds: float(0.9),
  }

  it('dims the sky by what stands past the air, and the beam by all of it', async () => {
    const gpu = await openGpu()
    try {
      const reach = sunReach(factors)
      const read = await gpu.drawGraph(
        vec4(reach.above, reach.beam, 0, 1),
        TEXEL,
      )
      const [above, beam] = read.at(0, 0)
      expect(above).toBeCloseTo(0.8 * 0.7, 5)
      expect(beam).toBeCloseTo(0.8 * 0.7 * 0.6 * 0.9, 5)
    } finally {
      gpu.dispose()
    }
  })

  it('draws the picture, or a white world by one factor, from one program', async () => {
    const gpu = await openGpu()
    try {
      const graph = vec4(
        sunReach(factors).shown(vec3(0.1, 0.2, 0.3), float(2)),
        1,
      )
      const expected = {
        off: 0.1,
        whole: 2 * 0.5 * 0.8 * 0.7 * 0.6 * 0.9,
        horizon: 2 * 0.5,
        eclipse: 2 * 0.8,
        rings: 2 * 0.7,
        deck: 2 * 0.6,
        clouds: 2 * 0.9,
      }
      for (const view of REACH_VIEWS) {
        setReachView(view)
        const [r] = (await gpu.drawGraph(graph, TEXEL)).at(0, 0)
        expect(r, view).toBeCloseTo(expected[view], 5)
      }
    } finally {
      gpu.dispose()
    }
  })
})

/* ------------------------------------------------------------------------- */

const WIDE = 128
const TALL = 8

const lerpAcross = (from: Vec3, along: Vec3, up: Vec3, x: number, y: number) =>
  Vec.add(
    from,
    Vec.add(
      Vec.scale(along, (x + 0.5) / WIDE),
      Vec.scale(up, 1 - (y + 0.5) / TALL),
    ),
  )

/** A patch of points, in the receiver's radii: a corner and two edges. */
interface Patch {
  readonly from: Vec3
  readonly along: Vec3
  readonly up: Vec3
}

const at = (v: Vec3) => uniform(new Vector3(v.x, v.y, v.z))

/** The node over a patch, beside the CPU's reading of the same points. */
async function worst(
  gpu: GpuSession,
  patch: Patch,
  graph: (point: Node<'vec3'>) => Node<'float'>,
  twin: (point: Vec3) => number,
): Promise<{ readonly off: number; readonly spread: number }> {
  const point = vec3(
    at(patch.from).add(
      at(patch.along).mul(uv().x).add(at(patch.up).mul(uv().y)),
    ),
  )
  const read = await gpu.drawGraph(vec4(graph(point), 0, 0, 1), {
    width: WIDE,
    height: TALL,
    float: true,
  })
  let off = 0
  let least = Infinity
  let most = -Infinity
  for (let y = 0; y < TALL; y++)
    for (let x = 0; x < WIDE; x++) {
      const [seen] = read.at(x, y)
      const held = twin(lerpAcross(patch.from, patch.along, patch.up, x, y))
      off = Math.max(off, Math.abs(seen - held))
      least = Math.min(least, seen)
      most = Math.max(most, seen)
    }
  return { off, spread: most - least }
}

const SUN = 6.957e8
const AU = 1.495978707e11

/** A receiver, its star and one body between them, in the receiver's radii. */
interface Case {
  readonly name: string
  readonly unit: number
  readonly star: { readonly away: number; readonly radius: number }
  readonly body: {
    readonly away: number
    readonly radius: number
    readonly stretch?: number
    readonly axis?: Vec3
  }
}

/** The sun along +x and the body in front of it, a little off the line. */
const CASES: readonly Case[] = [
  {
    name: 'Luna over Earth, total',
    unit: 6.3781e6,
    star: { away: AU, radius: SUN },
    body: { away: 3.63e8, radius: 1.7374e6 },
  },
  {
    name: 'Luna over Earth, annular',
    unit: 6.3781e6,
    star: { away: 0.983 * AU, radius: SUN },
    body: { away: 4.055e8, radius: 1.7374e6 },
  },
  {
    name: 'Earth over Luna',
    unit: 1.7374e6,
    star: { away: AU, radius: SUN },
    body: { away: 3.844e8, radius: 6.3781e6, stretch: 1 / 297.25 },
  },
  {
    name: 'Mars over Phobos',
    unit: 1.11e4,
    star: { away: 1.52 * AU, radius: SUN },
    body: { away: 9.376e6, radius: 3.3962e6, stretch: 1 / 168.8 },
  },
  {
    name: 'Io over Jupiter',
    unit: 7.1492e7,
    star: { away: 5.2 * AU, radius: SUN },
    body: { away: 4.217e8, radius: 1.8216e6 },
  },
  {
    name: 'Saturn over Titan, tilted',
    unit: 2.5747e6,
    star: { away: 9.58 * AU, radius: SUN },
    body: {
      away: 1.22187e9,
      radius: 6.0268e7,
      stretch: 60_268 / 54_364 - 1,
      axis: Vec.normalize(v3(0.3, 0.8, 0.5)),
    },
  },
  {
    name: 'a giant over its moon, under a red dwarf',
    unit: 2e6,
    star: { away: 0.05 * AU, radius: 0.3 * SUN },
    body: { away: 6e8, radius: 5e7, stretch: 0.06 },
  },
]

const reachOf = ({ star, body }: Case): BodyReach => ({
  star: { offset: v3(star.away, 0, 0), radius: star.radius },
  eclipsers: [
    {
      address: 'between',
      offset: v3(body.away, 0, 0),
      radius: body.radius,
      axis: body.axis ?? v3(0, 1, 0),
      stretch: body.stretch ?? 0,
    },
  ],
  ring: null,
})

const scaled = (body: SunEclipser, unit: number): SunEclipser => ({
  ...body,
  offset: Vec.scale(body.offset, 1 / unit),
  radius: body.radius / unit,
})

describe('the eclipse node', () => {
  /*
   * An Apple GPU reads within 1.7e-5 of float64 at worst, over Phobos and
   * Titan. The bound leaves the rest to WGSL's own floor: it promises an arc
   * cosine no nearer than 6.7e-5 of a radian, and the overlap spends one.
   */
  it('is the function in packages/rendering, across each limb', async () => {
    const gpu = await openGpu()
    try {
      const u = createReachUniforms()
      for (const one of CASES) {
        const reach = reachOf(one)
        u.set(reach, one.unit)
        const star = {
          offset: Vec.scale(reach.star.offset, 1 / one.unit),
          radius: reach.star.radius / one.unit,
        }
        const body = scaled(reach.eclipsers[0]!, one.unit)
        // The penumbra's own two edges at the receiver, off the shadow's axis.
        const cone = one.body.away / (one.star.away - one.body.away)
        const outer =
          one.body.radius + (one.star.radius + one.body.radius) * cone
        const inner = Math.max(
          0,
          one.body.radius - (one.star.radius - one.body.radius) * cone,
        )
        const polar = 1 / (1 + (one.body.stretch ?? 0))
        const patch: Patch = {
          from: v3(0, 0, (inner * polar * 0.98) / one.unit),
          along: v3(0, 0, (outer * 1.02 - inner * polar * 0.98) / one.unit),
          up: v3(0.4, (0.3 * outer) / one.unit, 0),
        }
        const { off, spread } = await worst(
          gpu,
          patch,
          (point) => eclipseReach(u, point),
          (point) => eclipseAt(point, star, body),
        )
        expect(off, one.name).toBeLessThan(1e-4)
        // The patch is worth reading: it runs from shade to clear.
        expect(spread, one.name).toBeGreaterThan(0.35)
      }
    } finally {
      gpu.dispose()
    }
  })

  it('leaves 1 − (r / R)² of the star round a body wholly in front of it', async () => {
    const gpu = await openGpu()
    try {
      const one = CASES[1]!
      const u = createReachUniforms()
      u.set(reachOf(one), one.unit)
      const ratio =
        one.body.radius / one.body.away / (one.star.radius / one.star.away)
      expect(ratio).toBeLessThan(1)
      const read = await gpu.drawGraph(
        vec4(eclipseReach(u, vec3(0, 0, 0)), 0, 0, 1),
        TEXEL,
      )
      expect(read.at(0, 0)[0]).toBeCloseTo(1 - ratio * ratio, 4)
    } finally {
      gpu.dispose()
    }
  })

  it('takes each body in a slot, and none past the count', async () => {
    const gpu = await openGpu()
    try {
      const one = CASES[1]!
      const reach = reachOf(one)
      const u = createReachUniforms()
      const graph = vec4(eclipseReach(u, vec3(0, 0, 0)), 0, 0, 1)
      u.set(reach, one.unit)
      const each = (await gpu.drawGraph(graph, TEXEL)).at(0, 0)[0]
      for (const count of [4, 3, 2, 1, 0]) {
        u.set(
          { ...reach, eclipsers: Array(count).fill(reach.eclipsers[0]) },
          one.unit,
        )
        const [seen] = (await gpu.drawGraph(graph, TEXEL)).at(0, 0)
        expect(seen, `${count}`).toBeCloseTo(each ** count, 5)
      }
      u.set(null, one.unit)
      expect((await gpu.drawGraph(graph, TEXEL)).at(0, 0)[0]).toBe(1)
    } finally {
      gpu.dispose()
    }
  })
})

describe('the ring node', () => {
  const TEXELS = 512
  /** Bands as a published strip has them, without a step a texel cannot hold. */
  const bandsAt = (across: number): number =>
    0.5 + 0.45 * Math.sin(across * 40) * Math.cos(across * 7)

  function strip(): DataTexture {
    const data = new Float32Array(TEXELS * 4)
    for (let i = 0; i < TEXELS; i++)
      data.fill(bandsAt((i + 0.5) / TEXELS), i * 4, i * 4 + 4)
    const map = new DataTexture(data, TEXELS, 1, RGBAFormat, FloatType)
    map.magFilter = LinearFilter
    map.minFilter = LinearFilter
    map.needsUpdate = true
    return map
  }

  it('is the function in packages/rendering, over the ball the rings shade', async () => {
    const gpu = await openGpu()
    const map = strip()
    try {
      const u = createReachUniforms()
      const unit = 6.0268e7
      for (const [name, tilt, radius] of [
        ['Saturn at solstice', 0.45, SUN],
        ['Saturn near equinox', 0.02, SUN],
        ['a giant close to a red dwarf', -0.3, 60 * SUN],
      ] as const) {
        const away = 9.58 * AU
        const star = {
          offset: v3(away * Math.sqrt(1 - tilt * tilt), away * tilt, 0),
          radius,
        }
        const ring = {
          axis: v3(0, 1, 0),
          inner: 1.24 * unit,
          outer: 2.27 * unit,
          opticalDepth: 1.1,
        }
        u.set({ star, eclipsers: [], ring }, unit, null, map)
        const near = {
          star: {
            offset: Vec.scale(star.offset, 1 / unit),
            radius: star.radius / unit,
          },
          ring: { ...ring, inner: 1.24, outer: 2.27 },
        }
        const side = tilt < 0 ? 1 : -1
        const { off, spread } = await worst(
          gpu,
          {
            from: v3(0.35, side * 0.02, -0.3),
            along: v3(0.1, side * 0.9, 0),
            up: v3(0, 0, 0.6),
          },
          (point) => ringReach(u, point, float(0)),
          (point) =>
            ringReachAt(point, near.star, near.ring, (across) =>
              bandsAt(
                Math.min(1 - 0.5 / TEXELS, Math.max(0.5 / TEXELS, across)),
              ),
            ),
        )
        // 5.5e-4 as measured, which is the strip's bilinear read of a band
        // and an eighth of one step of an eight-bit display.
        expect(off, name).toBeLessThan(1e-3)
        expect(spread, name).toBeGreaterThan(0.2)
      }
    } finally {
      map.dispose()
      gpu.dispose()
    }
  })
})
