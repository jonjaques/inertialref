import { describe, expect, it } from 'vitest'
import {
  SURFACE_LUMINANCE,
  type RenderBody,
  LIMB_CEILING_FALLOFFS,
  compressDistance,
  NEAR_LIMIT,
} from '@inertialref/rendering'
import { Quaternion, Vec, vec3 } from '@inertialref/spatial'
import {
  type BodyFrame,
  type BodyMaps,
  bodyUniforms,
  CALIBRATED_STAR_RADIANCE,
  starAsBody,
  tuningFor,
} from './bodyUniforms.ts'

/*
 * The mapping from a body to what its materials are told, in Node. The
 * materials themselves are compiled by `materials.gpu.test.ts`; this holds the
 * arithmetic that reaches them, which no GPU test can see.
 */

const FRAME: BodyFrame = {
  key: { position: vec3(1e9, 0, 0), distance: Math.hypot(1e9, 5e7) },
  keyColor: { r: 1, g: 0.9, b: 0.8 },
  visibility: false,
  renderTime: 3600,
  eye: vec3(0, 0, 5e7),
}

const NO_MAPS: BodyMaps = {
  normal: false,
  night: false,
  clouds: false,
  bake: false,
}

const WHITE = { r: 1, g: 1, b: 1 }

/** A rocky world with air, clouds and a sea: Earth's shape of record. */
function body(overrides: Partial<RenderBody> = {}): RenderBody {
  return {
    sunlight: 0.5,
    address: 'sol/3',
    name: 'Earth',
    kind: 'rocky',
    placement: {
      position: vec3(0, 0, 0),
      scale: 6.4e6,
      compression: 1,
      angularRadius: 0.1,
      distance: 5e7,
      compressed: false,
      tier: 'sphere',
    },
    orientation: Quaternion.fromAxisAngle(vec3(1, 0, 0), 0.4),
    hasAtmosphere: true,
    terminator: 0.05,
    atmosphereScale: 1.025,
    airTop: 1.016,
    airHeights: { rayleigh: 8.5 / 6400, aerosol: 1.2 / 6400 },
    limb: 0,
    limbFalloff: 0.04,
    trueRadius: 6.4e6,
    rotationPeriod: 86_164,
    flattening: 0.9966,
    figure: null,
    rings: null,
    appearance: {
      texture: 'earth',
      maps: [],
      relief: 0,
      geometricAlbedo: 0.43,
      roughness: 0.5,
      clouds: { altitude: 12_000, opacity: 0.8, rotationPeriod: 80_000 },
      rings: null,
      haze: {
        thickness: 0.6,
        color: { r: 0.4, g: 0.6, b: 1 },
        limb: { r: 1, g: 0.5, b: 0.3 },
      },
      color: { r: 0.3, g: 0.4, b: 0.6 },
      pigment: { r: 0.3, g: 0.4, b: 0.6 },
      liquid: null,
    } as unknown as RenderBody['appearance'],
    ...overrides,
  }
}

const FIGURE: RenderBody['figure'] = {
  model: null,
  irregularity: 0.2,
  semiAxes: [6.4e6, 6.0e6, 5.6e6],
}

describe('the direction a body is lit from', () => {
  /*
   * A red dwarf's planet from five thousand kilometers over it. The star is a
   * twentieth of an AU off and drawn at 2.4e7 m, the planet is drawn nearly
   * where it is, and the line between the two drawn places leaves the true one
   * by the angle this asks for.
   */
  it('is the star’s true one, not the line between two drawn places', () => {
    const eye = vec3(0, 0, 0)
    const radius = 6e6
    const planet = { center: vec3(0, 0, -1.1e7), distance: 1.1e7 }
    const star = { center: vec3(7e9, 0, -1.1e7), distance: 7e9 }
    const drawnAt = (center: typeof eye, size: number) => {
      const distance = Vec.length(center)
      const surface = distance - size
      const compressed =
        surface <= NEAR_LIMIT
          ? 1
          : (compressDistance(surface) + size) / distance
      return {
        position: Vec.scale(center, compressed),
        scale: size * compressed,
        compression: compressed,
        distance,
        angularRadius: Math.asin(size / distance),
        compressed: compressed !== 1,
        tier: 'sphere' as const,
      }
    }
    const placement = drawnAt(planet.center, radius)
    const key = drawnAt(star.center, 1e8)
    const uniforms = bodyUniforms(
      body({ placement }),
      { ...FRAME, eye, key },
      NO_MAPS,
      null,
    )
    const drawnLine = Vec.normalize(Vec.sub(key.position, placement.position))
    // The two lines leave each other by 4.7 degrees, a terminator's width.
    expect(Math.acos(drawnLine.x)).toBeGreaterThan(0.08)
    expect(Vec.distance(uniforms.sun!, vec3(1, 0, 0))).toBeLessThan(1e-9)
  })
})

describe('the figure branch', () => {
  it('flattens a spheroid and every shell around it by the same ratio', () => {
    const spheroid = body()
    const uniforms = bodyUniforms(spheroid, FRAME, NO_MAPS, null)
    expect(uniforms.figured).toBe(false)
    expect(uniforms.scale.y / uniforms.scale.x).toBeCloseTo(0.9966, 12)
    expect(uniforms.clouds!.scale.y / uniforms.clouds!.scale.x).toBeCloseTo(
      0.9966,
      12,
    )
    // The air over terrain is round whatever the sphere under it: the
    // terrain is spherical, and a walker's altitude is read against it.
    expect(uniforms.atmosphere!.scale.y).toBe(uniforms.atmosphere!.scale.x)
    expect(uniforms.atmosphere!.flattening).toBe(1)
  })

  it("flattens a giant's air with the giant", () => {
    const giant = body({ kind: 'gas-giant' })
    const air = bodyUniforms(giant, FRAME, NO_MAPS, null).atmosphere!
    expect(air.scale.y / air.scale.x).toBeCloseTo(0.9966, 12)
    expect(air.flattening).toBe(0.9966)
  })

  it('flattens nothing about a figured body: not the mesh, the clouds or the air', () => {
    const figured = body({ figure: FIGURE })
    const uniforms = bodyUniforms(figured, FRAME, NO_MAPS, null)
    expect(uniforms.figured).toBe(true)
    expect(uniforms.scale).toEqual({ x: 6.4e6, y: 6.4e6, z: 6.4e6 })
    const clouds = uniforms.clouds!
    expect(clouds.scale.y).toBe(clouds.scale.x)
    const air = uniforms.atmosphere!
    expect(air.scale.y).toBe(air.scale.x)
    expect(air.flattening).toBe(1)
  })

  it("measures a figured body's deck altitude against a round shell", () => {
    // The eye straight over the pole, in the body's own frame, one thousand
    // meters above the shell. Squashed, the shell's pole would sit lower and
    // the eye read higher.
    const figured = body({ figure: FIGURE })
    const shell = bodyUniforms(figured, FRAME, NO_MAPS, null).clouds!.scale.x
    const eye = Quaternion.rotate(figured.orientation, vec3(0, shell + 1000, 0))
    const clouds = bodyUniforms(
      figured,
      { ...FRAME, eye },
      NO_MAPS,
      null,
    ).clouds!
    expect(clouds.eyeAltitude).toBeCloseTo(1000, 3)
  })
})

describe('the sphere behind the streamed ground', () => {
  it('draws after the ground, which leaves none of it to shade', () => {
    // The patches, the rocks and the hulls stand at three's default, zero.
    const near = body()
    const placement = { ...near.placement, tier: 'surface' as const }
    expect(
      bodyUniforms({ ...near, placement }, FRAME, NO_MAPS, null).renderOrder,
    ).toBeGreaterThan(0)
    expect(bodyUniforms(near, FRAME, NO_MAPS, null).renderOrder).toBe(0)
  })
})

describe('the sea level the air is measured from, and the ground a ray stops at', () => {
  // A body flattened to 0.9: a giant's cloud tops are 10% inside the
  // equatorial sphere at the pole, and terrain is not.
  const flattened = { flattening: 0.9 }

  it('measures the air from the datum, over terrain and over a giant alike', () => {
    for (const spun of [
      body(flattened),
      body({ ...flattened, kind: 'gas-giant' }),
    ]) {
      const air = bodyUniforms(spun, FRAME, NO_MAPS, null).atmosphere!
      expect(air.seaLevel).toBe(spun.trueRadius * spun.placement.compression)
    }
  })

  it("stops a ray at the drawn sphere's polar radius under terrain, which is under the surface everywhere", () => {
    const rocky = body(flattened)
    const uniforms = bodyUniforms(rocky, FRAME, NO_MAPS, null)
    expect(uniforms.atmosphere!.innerRadius).toBeCloseTo(
      uniforms.scale.x * 0.9,
      3,
    )
  })

  it("stops a ray at a giant's spheroid, which its shell is stretched into a sphere with", () => {
    const giant = body({ ...flattened, kind: 'gas-giant' })
    const uniforms = bodyUniforms(giant, FRAME, NO_MAPS, null)
    expect(uniforms.atmosphere!.innerRadius).toBe(uniforms.scale.x)
    expect(uniforms.atmosphere!.flattening).toBe(0.9)
  })
})

describe('a mapped body', () => {
  const mapped = body()
  const maps: BodyMaps = {
    normal: true,
    night: true,
    clouds: true,
    bake: false,
  }

  it('takes the tuning for a rocky world under air', () => {
    const tuning = tuningFor(mapped)
    const planet = bodyUniforms(mapped, FRAME, maps, null).planet!
    expect(planet.lunarLambert).toBe(0.3)
    expect(planet.reliefScale).toBe(tuning.reliefScale)
    expect(planet.reliefScale).toBe(6)
    expect(planet.terminator).toBe(mapped.terminator)
    expect(planet.specularStrength).toBe(1)
    expect(planet.nightStrength).toBe(1)
    expect(planet.cloudShadow).toBe(0.55)
  })

  it('scales no relief, glint, lights or cloud shadow it has no image for', () => {
    const planet = bodyUniforms(mapped, FRAME, NO_MAPS, null).planet!
    expect(planet.reliefScale).toBe(0)
    expect(planet.specularStrength).toBe(0)
    expect(planet.nightStrength).toBe(0)
    expect(planet.cloudShadow).toBe(0)
  })

  it('scales relief from a bake where there is no normal map', () => {
    const planet = bodyUniforms(
      mapped,
      FRAME,
      { ...NO_MAPS, bake: true },
      null,
    ).planet!
    expect(planet.reliefScale).toBe(6)
    expect(planet.specularStrength).toBe(1)
  })

  it('tints a mapless deck and leaves a mapped one white', () => {
    expect(
      bodyUniforms(mapped, FRAME, NO_MAPS, null).clouds!.baseColor,
    ).toEqual(mapped.appearance.color)
    expect(bodyUniforms(mapped, FRAME, maps, null).clouds!.baseColor).toEqual(
      WHITE,
    )
  })

  it('carries its sunlight in the key color under calibrated staging only', () => {
    expect(bodyUniforms(mapped, FRAME, maps, null).sunColor).toEqual({
      r: 0.5,
      g: 0.45,
      b: 0.4,
    })
    expect(
      bodyUniforms(mapped, { ...FRAME, visibility: true }, maps, null).sunColor,
    ).toEqual(FRAME.keyColor)
  })

  it('drifts its deck by the difference of the two rates', () => {
    const clouds = bodyUniforms(mapped, FRAME, maps, null).clouds!
    expect(clouds.drift).toBeCloseTo(3600 / 80_000 - 3600 / 86_164, 15)
  })

  it("grows the shell to the limb's reach as the eye leaves the air, and keeps the march's top", () => {
    const inside = bodyUniforms(body({ limb: 0 }), FRAME, NO_MAPS, null)
    const outside = bodyUniforms(body({ limb: 1 }), FRAME, NO_MAPS, null)
    const top = inside.atmosphere!.outerRadius
    // Inside the air the mesh is the top of the air, within float rounding.
    expect(inside.atmosphere!.scale.x / top).toBeCloseTo(1, 9)
    // At the full lift it is the ring's ceiling over sea level,
    // `LIMB_CEILING_FALLOFFS` of its fall-offs out — and the shader's `top`
    // is still the air's.
    expect(outside.atmosphere!.scale.x).toBeCloseTo(
      outside.atmosphere!.seaLevel *
        (1 + LIMB_CEILING_FALLOFFS * outside.atmosphere!.limbFalloff),
      6,
    )
    expect(outside.atmosphere!.outerRadius).toBe(top)
    expect(outside.atmosphere!.limb).toBe(1)
    // Sized from the fall-off the shader is handed, not re-derived from the
    // eye: a fall-off the field carries draws its own ceiling at any
    // distance. A twentieth, so the ceiling clears the fixture's top.
    const handed = bodyUniforms(
      body({ limb: 1, limbFalloff: 0.05 }),
      FRAME,
      NO_MAPS,
      null,
    )
    expect(handed.atmosphere!.scale.x).toBeCloseTo(
      handed.atmosphere!.seaLevel * (1 + LIMB_CEILING_FALLOFFS * 0.05),
      6,
    )
    expect(handed.atmosphere!.limbFalloff).toBe(0.05)
    // Earth's own fall-off, three of its 8.5 km scale heights, ends two of
    // them under the air's top, so the mesh is the top and grows nothing:
    // the common case, where the ring is drawn inside the shell it has.
    const earthLike = bodyUniforms(
      body({ limb: 1, limbFalloff: 0.004 }),
      FRAME,
      NO_MAPS,
      null,
    )
    expect(earthLike.atmosphere!.scale.x).toBeCloseTo(
      earthLike.atmosphere!.outerRadius,
      6,
    )
  })

  it('draws no shell at a point', () => {
    const point = body({
      placement: { ...mapped.placement, tier: 'point' },
    })
    const uniforms = bodyUniforms(point, FRAME, maps, null)
    expect(uniforms.clouds).toBeNull()
    expect(uniforms.atmosphere).toBeNull()
  })
})

describe('a generated magma world', () => {
  /*
   * The sea sheet emits the liquid's glow over the sea and the ground's
   * painted water over the channels, and the sphere's ocean mask is the
   * bake's record of exactly that water. Without the glow here a lava world
   * is red at the gate and dark from orbit on its night side.
   */
  const MAGMA = {
    kind: 'magma',
    color: { r: 0.12, g: 0.03, b: 0.01 },
    absorption: { r: 6, g: 6, b: 6 },
    glow: { r: 2.9, g: 0.61, b: 0.067 },
  } as const
  const BLACK = { r: 0, g: 0, b: 0 }
  const lava = (texture: string | null = null) =>
    body({
      hasAtmosphere: false,
      appearance: {
        ...body().appearance,
        texture,
        clouds: null,
        haze: null,
        liquid: MAGMA,
      } as unknown as RenderBody['appearance'],
    })
  const BAKED: BodyMaps = { ...NO_MAPS, bake: true }

  it('glows with its liquid where its bake says sea', () => {
    const planet = bodyUniforms(lava(), FRAME, BAKED, null).planet!
    expect(planet.liquidGlow).toEqual(MAGMA.glow)
    expect(planet.oceanColor).toEqual(MAGMA.color)
  })

  it('glows nowhere before its bake, because there is no sea to glow from', () => {
    expect(
      bodyUniforms(lava(), FRAME, NO_MAPS, null).planet!.liquidGlow,
    ).toEqual(BLACK)
  })

  it('does not glow over a photograph, whose sea the ground does not paint', () => {
    // A mapped body's ground wears its map and paints no generated water, so
    // its normal map's ocean mask is a sea the ground never lights.
    const planet = bodyUniforms(
      lava('earth'),
      FRAME,
      { ...NO_MAPS, normal: true },
      null,
    ).planet!
    expect(planet.liquidGlow).toEqual(BLACK)
  })

  it('leaves a water world dark', () => {
    const water = body({
      appearance: {
        ...body().appearance,
        texture: null,
        liquid: { ...MAGMA, kind: 'water', glow: BLACK },
      } as unknown as RenderBody['appearance'],
    })
    expect(bodyUniforms(water, FRAME, BAKED, null).planet!.liquidGlow).toEqual(
      BLACK,
    )
  })
})

describe('the star as a body', () => {
  const star = {
    system: 'sol',
    name: 'Sun',
    luminance: SURFACE_LUMINANCE * 40,
    color: { r: 1, g: 0.95, b: 0.9 },
    placement: {
      position: vec3(1e9, 0, 0),
      scale: 7e8,
      compression: 1,
      distance: Math.hypot(1e9, 5e7),
      angularRadius: 0.06,
      tier: 'sphere',
    },
  } as unknown as Parameters<typeof starAsBody>[0]

  it('is a round, airless, unlit body under its own key', () => {
    const asBody = starAsBody(star, false)
    expect(asBody.address).toBe('star:sol')
    expect(asBody.figure).toBeNull()
    expect(asBody.sunlight).toBe(40)
    const uniforms = bodyUniforms(asBody, FRAME, NO_MAPS, star.color)
    expect(uniforms.planet).toBeNull()
    expect(uniforms.atmosphere).toBeNull()
    expect(uniforms.clouds).toBeNull()
    expect(uniforms.rings).toBeNull()
    expect(uniforms.star!.color).toBe(star.color)
    expect(uniforms.star!.exposure).toBe(40)
    // Sitting on its own key light: no direction, and no NaN.
    expect(uniforms.sun).toBeNull()
  })

  it('stops down as it fills the frame under Enhanced staging', () => {
    const asBody = starAsBody(star, true)
    const uniforms = bodyUniforms(
      asBody,
      { ...FRAME, visibility: true },
      NO_MAPS,
      star.color,
    )
    const filling = (0.06 - 0.015) / 0.085
    expect(uniforms.star!.exposure).toBeCloseTo(
      CALIBRATED_STAR_RADIANCE * (1 - filling * 0.9),
      12,
    )
  })
})
