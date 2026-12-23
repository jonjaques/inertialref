import {
  ATMOSPHERE_GAIN,
  STAR_VISIBILITY,
  STELLAR_V_ZERO_ILLUMINANCE,
  SURFACE_LUMINANCE,
} from '@inertialref/rendering'
import {
  createAirUniforms,
  LIMB_SAMPLES,
  limbReachOf,
  marchAir,
  marchLimb,
  throughLimb,
} from './air.ts'
import { integratedSkyGain, sensorRadiance } from './radiance.ts'
import type { StarProjection } from './starProjection.ts'
import {
  createReachUniforms,
  eclipseReach,
  pictured,
  type ReachUniforms,
  ringReach,
  sunReach,
} from './sunReach.ts'
import {
  AddEquation,
  BackSide,
  Color,
  CustomBlending,
  InstancedBufferAttribute,
  MeshBasicNodeMaterial,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PointsNodeMaterial,
  SrcAlphaFactor,
  type Texture,
  type Node,
  Vector3,
  ZeroFactor,
} from 'three/webgpu'
import {
  abs,
  cameraPosition,
  cross,
  dot,
  float,
  Fn,
  instancedBufferAttribute,
  length,
  log2,
  max,
  mix,
  mx_fractal_noise_float,
  mx_worley_noise_float,
  normalize,
  normalWorld,
  oneMinus,
  positionLocal,
  positionPrevious,
  positionWorld,
  pow,
  smoothstep,
  sqrt,
  step,
  uniform,
  varying,
  uv,
  vec3,
  vec4,
} from 'three/tsl'
import type { AtmosphereRecipe } from '@inertialref/rendering'

/*
 * Every material the scene draws, as node graphs.
 *
 * Built imperatively and handed to meshes through the `material` prop rather
 * than declared as JSX. R3F reconciles node materials perfectly well once they
 * are `extend()`ed, but the scene here is already mutated imperatively for the
 * reason `SceneView.tsx` gives at the top, and a material constructed in one
 * place is a material whose uniforms can be written from the frame loop without
 * a second lookup.
 *
 * The three materials that carry real TSL — star, atmosphere, star field — are
 * each a self-contained function returning its own uniforms and reaching into
 * nothing else. That shape is deliberate: `docs/design/technical.md` § The path
 * names terrain, atmosphere and the star field as the three places a
 * hand-written pipeline might eventually be worth it, and asks that they stay
 * expressible as standalone passes so that decision stays available.
 */

/** Scene-linear radiance of a star's disk, in multiples of diffuse white. */
const STAR_RADIANCE = 1

/**
 * Solar limb darkening, visual band. 0.6 is a G star, which is what the default
 * seed puts the player in front of.
 */
const LIMB_DARKENING = 0.6

export interface StarMaterial {
  readonly material: MeshBasicNodeMaterial
  readonly color: { value: Color }
  /** Presentation seconds; the granulation churns against it. */
  readonly time: { value: number }
  /**
   * Multiplier on the disk's radiance, 1 from afar.
   *
   * The camera's stop-down when a star fills the frame. At the authored
   * radiance the whole disk clips to the tone curve's ceiling and every
   * surface feature vanishes into one white circle; a real photograph of a
   * near sun is exposed *for the sun*, which is when the granulation and the
   * limb become the picture. Driven from the star's angular radius by the
   * host — the nearest thing this renderer yet has to eye adaptation.
   */
  readonly exposure: { value: number }
}

/**
 * A star's disk: unlit, above white, limb-darkened — and alive.
 *
 * This is the material the HDR path exists for. `docs/design/art.md` makes the
 * star the scene's reference white — everything else sits below it — so its
 * radiance is authored well above 1 and the tone curve decides what a given
 * display can do with that. On the sRGB path the disk saturates, which is what
 * a star does; on the extended path it is the one thing in the frame brighter
 * than the HUD.
 *
 * Limb darkening rather than a flat disk because `I(mu)/I(1) = 1 − u(1 − mu)`
 * costs one dot product and is the difference between a light source and a hole
 * cut in the sky.
 *
 * The surface itself is two octaves of cellular convection. Worley noise *is*
 * what granulation looks like — bright cell centers draining into dark
 * intergranular lanes — and a fractal octave underneath stands in for
 * supergranulation and mottling. Drawn at a scale the eye can read rather than
 * the Sun's true one (a real granule is a thousandth of the radius, sub-pixel
 * from any orbit), and drifted slowly with presentation time so a star held in
 * frame at time warp visibly simmers. Near the limb the lanes warm toward the
 * chromosphere's orange — the same reason eclipse photographs ring the disk in
 * red — keyed to `mu` so it costs nothing at disk center.
 */
export function createStarMaterial(): StarMaterial {
  const color = uniform(new Color(1, 1, 1))
  const time = uniform(0)
  const exposure = uniform(1)

  // `abs` because a sphere seen from inside — which happens for exactly one
  // frame if the origin rebases while a star fills the view — otherwise flips
  // `mu` negative and turns the disk black.
  const mu = abs(
    dot(normalize(normalWorld), normalize(cameraPosition.sub(positionWorld))),
  )
  const limb = oneMinus(float(LIMB_DARKENING).mul(oneMinus(mu)))

  // The unit sphere's own surface as the noise domain, so the pattern rides
  // the star at every drawn size and never swims when the mesh rescales.
  const surface = normalize(positionLocal)
  const churn = time.mul(0.003)
  const granulation = oneMinus(
    mx_worley_noise_float(surface.mul(48).add(vec3(churn, churn, 0))).mul(0.34),
  )
  const mottling = mx_fractal_noise_float(
    surface.mul(7).add(vec3(0, churn.mul(0.4), 0)),
  ).mul(0.05)

  const chromosphere = mix(
    vec3(1),
    vec3(1.12, 0.74, 0.52),
    pow(oneMinus(mu), 3).mul(0.55),
  )

  const material = sensorRadiance(new MeshBasicNodeMaterial(), false, false, 1)
  material.colorNode = color
    .mul(limb)
    .mul(granulation.add(mottling))
    .mul(chromosphere)
    .mul(float(STAR_RADIANCE).mul(exposure))
  return { material, color, time, exposure }
}

export interface AtmosphereMaterial {
  readonly material: MeshBasicNodeMaterial
  /** Body center in render space. Written every frame — the planet is orbiting. */
  readonly center: { value: Vector3 }
  /** Render-space radius of the shell, and of the drawn sphere a ray stops at. */
  readonly outerRadius: { value: number }
  readonly innerRadius: { value: number }
  /**
   * Render-space radius of sea level — the datum, which the drawn sphere is
   * sunk under. The air is measured from it, and it is the unit the tables
   * are baked in.
   */
  readonly seaLevel: { value: number }
  /** Unit vector from the body toward its star, in render space. */
  readonly sunDirection: { value: Vector3 }
  /** The key light's color; the sky is scattered starlight. */
  readonly sunColor: { value: Color }
  /** The body's spin axis in render space; the oblateness is along it. */
  readonly spinAxis: { value: Vector3 }
  /** Polar radius over equatorial, 1 for a sphere. See the stretch note. */
  readonly flattening: { value: number }
  /** What stands between the air and its star, as the ground is told it. */
  readonly shade: ReachUniforms
  /**
   * Point the shell at one body's precomputed scattering: the recipe's
   * coefficients and the two tables baked from it. Idempotent and cheap, so
   * the host writes it every frame like every other uniform.
   */
  setScattering(
    recipe: AtmosphereRecipe,
    transmittance: Texture,
    multiScatter: Texture,
  ): void
  /**
   * How far the eye stands outside the air, 0 to 1 (`RenderBody.limb`),
   * and the ring's fall-off for that eye (`RenderBody.limbFalloff`): what
   * Enhanced's limb is drawn at. The mesh is sized to `limbReach` of them
   * and the air's top by `bodyUniforms`; the shader derives the same reach
   * from the same three (`limbReachOf`).
   */
  setLimb(lift: number, falloff: number): void
}

/** March samples through the shell. See the budget note in the doc comment. */
const ATMOSPHERE_SAMPLES = 12

/**
 * The atmosphere, as the length of air a view ray actually crosses.
 *
 * The shell is a back-side sphere, so the fragment is always on its far wall and
 * the opaque planet has already depth-killed anything inside its silhouette.
 * What is left is the segment of the view ray that is inside the air, and that
 * is a ray–sphere intersection with the near end clamped to the camera:
 *
 *     near = max(t꜀ − √(Rₐ² − b²), 0)
 *     far  = the ground if the ray meets it in front, otherwise the far wall
 *
 * Clamping the near end is what makes one expression serve both cases. From
 * orbit the camera is outside and `near` is where the ray entered the air; from
 * the ground the camera is *inside* and `near` is zero, so the sky is the air
 * between the player and space rather than a whole chord they are standing in
 * the middle of. A symmetric chord — which is what this was first — reports a
 * ground observer's zenith as twice the air that is actually above them.
 *
 * **This is the LUT path the placeholder always named.** Spike 2 measured a
 * 256-sample single-scattering raymarch at **7.27 ms on an M5** against a
 * 3.0 ms budget for atmosphere *and* post, which is why the first shell was
 * analytic. What makes a march affordable now is precomputation: 12 samples,
 * each one exponential-density evaluation plus two table reads — sun
 * transmittance T(r, μs) and Hillaire's multiple-scattering Ψ(r, μs), baked
 * per body in `@inertialref/rendering` where the physics is testable in Node.
 * Twelve samples against the measured 256 is ~0.35 ms of march on the same
 * hardware, inside the budget with the post untouched.
 *
 * What the tables buy over the analytic blend is that nothing here asserts a
 * color any more: the sunset ring is the transmittance table reddening
 * low-sun light, twilight is Ψ carrying second-order light past the
 * terminator, Mars's butterscotch and its blue dusk both fall out of its
 * authored haze — the same inputs, now interpreted as physics instead of
 * paint.
 *
 * The shell composites as L + T·background — real extinction, not alpha art
 * — via premultiplied custom blending; the alpha written is the mean
 * extinction, so the night side's dark air still dims the stars behind it,
 * which a photograph agrees with.
 */
export function createAtmosphereMaterial(): AtmosphereMaterial {
  const center = uniform(new Vector3())
  const outerRadius = uniform(1)
  const innerRadius = uniform(1)
  const seaLevel = uniform(1)
  const sunDirection = uniform(new Vector3(0, 1, 0))
  const sunColor = uniform(new Color(1, 1, 1))
  const spinAxis = uniform(new Vector3(0, 1, 0))
  const flattening = uniform(1)
  const shade = createReachUniforms()

  // The recipe and its tables, as the uniforms every material that marches
  // this body's air shares; see `air.ts`.
  const air = createAirUniforms()

  /*
   * The intersection math below assumes spheres, and a giant is not one:
   * Saturn's air follows a surface 9.8% flatter than its equator. Drawn
   * spherical anyway, the shell floats a tenth of a radius above each pole —
   * and worse, the analytic "ground" is a sphere of the *equatorial* radius,
   * so the polar sky is drawn as air over ground the oblate planet never
   * fills: a detached gray gasket around the whole limb, unmissable on
   * Jupiter and Saturn. So both endpoints are mapped into a space stretched
   * 1/flattening along the spin axis, where the ellipsoid *is* the sphere the
   * math assumes, and the mesh itself is scaled oblate to match. Path
   * lengths in stretched space run up to `flattening` short along the axis —
   * a bounded few percent, spent on air over a pole, against a shell that
   * visibly detaches from the planet.
   */
  /*
   * The whole march lives inside one `Fn`, and that is not style. `Loop` and
   * `toVar` accumulators emit *statements*, and statements only exist inside
   * a shader function's stack — built at material scope they dangle off the
   * graph, the loop is never emitted, and the accumulators stay at their
   * initial zeros. That failure compiles cleanly, logs nothing, and renders
   * a vacuum: the limb still *looked* atmospheric from orbit because the
   * surface material's aerial veil was doing all the work, and the first
   * unmistakable symptom was a black noon sky from the ground.
   */
  const sky = Fn(() => {
    const axis = normalize(spinAxis)
    const stretchGain = float(1)
      .div(max(flattening, float(1e-3)))
      .sub(1)
    // Both relative to the center already, so `center` drops out below.
    const eyeRelative = cameraPosition.sub(center)
    const eye = eyeRelative.add(
      axis.mul(dot(eyeRelative, axis).mul(stretchGain)),
    )
    const wallRelative = positionWorld.sub(center)
    const wall = wallRelative.add(
      axis.mul(dot(wallRelative, axis).mul(stretchGain)),
    )

    /*
     * Sea-level units from here down: the datum is 1, the shell top is `top`,
     * and the drawn sphere — sunk under the datum so the terrain covers it,
     * 9.9 km on Earth — is `ground`, under 1. Both render radii are rescaled
     * together whenever the LOD tier moves, so the ratios survive distance
     * compression, and the tables are baked in this unit, so a LUT coordinate
     * is just an altitude fraction and a cosine.
     *
     * The air is measured from sea level and a ray is stopped at the drawn
     * sphere, and the two are kept apart on purpose. Marched with the drawn
     * sphere as its sea level, an observer on a beach stood 10 km up in the
     * air: half of it over their head, a slate-gray zenith, and a setting
     * sun that did not redden because the column that reddens it was below
     * them. And a ray the shell meets the ground with is a short, dense,
     * sunless path, far darker than the sky beside it, so the ground's
     * horizon has to lie under every drawn surface — which sea level does
     * not. A sea can sit under its datum, the far shore's by 211 m, and from
     * 80 m over that water a shell that stopped at sea level stood its
     * horizon 0.36° above the sea's: a black band five pixels tall between
     * the water and the sky. The sunk sphere's horizon is under the terrain
     * and the sea everywhere, so the rays it stops are rays they cover.
     */
    const eyeUnits = eye.div(seaLevel)
    const wallUnits = wall.div(seaLevel)
    const top = outerRadius.div(seaLevel)
    const ground = innerRadius.div(seaLevel)

    const rayDirection = normalize(wallUnits.sub(eyeUnits))
    const toCenter = eyeUnits.negate()

    // Closest approach along the ray, and the impact parameter squared.
    // `|d × c|` with d a unit vector gives the perpendicular distance directly
    // and, unlike solving the quadratic, cannot go imaginary on a grazing ray
    // — which is every ray that matters here.
    const closest = dot(toCenter, rayDirection)
    const impactSquared = max(length(cross(rayDirection, toCenter)).pow(2), 0)

    const halfOuter = sqrt(max(top.mul(top).sub(impactSquared), 0))
    const halfInner = sqrt(max(ground.mul(ground).sub(impactSquared), 0))

    // Clamped at 0 so a camera already inside the air starts counting from
    // itself.
    const near = max(closest.sub(halfOuter), 0)
    // 1 when the ray passes inside the planet **ahead of the camera** — then
    // the air stops at the ground instead of continuing to the far wall. The
    // second step is load-bearing: without it, looking up from the ground
    // counts as "meets ground" because the backwards extension of the ray
    // does, and the zenith sky computes zero air.
    const meetsGround = step(impactSquared, ground.mul(ground)).mul(
      step(float(0), closest),
    )
    const far = mix(
      closest.add(halfOuter),
      max(closest.sub(halfInner), near),
      meetsGround,
    )

    const sun = normalize(sunDirection)
    const physical = marchAir(
      air,
      eyeUnits,
      rayDirection,
      near,
      far,
      sun,
      ATMOSPHERE_SAMPLES,
    )

    /*
     * Enhanced's limb from orbit: the same recipe stretched three of its
     * own scale heights tall (`marchLimb`, and `LIMB_STRETCH` for why a
     * stretch and not a glow), marched along the same ray through its own,
     * taller sphere — the mesh grows to it under the lift — and stopped at
     * the drawn ground where the physics is. This is the only place the
     * ring is drawn; the disk behind the silhouette takes the physics'
     * light alone (`airToward`). Composed beside the physics
     * (`throughLimb`), and the stars behind the ring are not dimmed by it:
     * a stretched gas takes a share of the Milky Way at its foot, and a
     * backlit Earth wears a dark halo against the galaxy wherever the
     * ring's own light is under a count. The ring adds, and takes nothing
     * from what is behind it.
     */
    const reach = limbReachOf(air)
    const halfReach = sqrt(max(reach.mul(reach).sub(impactSquared), 0))
    const nearLimb = max(closest.sub(halfReach), 0)
    const farLimb = mix(
      closest.add(halfReach),
      max(closest.sub(halfInner), nearLimb),
      meetsGround,
    )
    const ring = marchLimb(
      air,
      eyeUnits,
      rayDirection,
      nearLimb,
      farLimb,
      sun,
      LIMB_SAMPLES,
    )
    const { inscatter, transmittance: survives } = throughLimb(physical, ring)
    /*
     * Less what stands in front of the star, asked once for the ray and not
     * per sample: at its lowest point ahead of the eye, where nearly all of
     * its air is. That is the limb a ray from orbit grazes, and the eye
     * itself for one that climbs, so the whole sky over a moon's shadow goes
     * dark together, and the lit air past the shadow's edge, which is the
     * glow round the horizon of a total eclipse, is not drawn. In render
     * axes: the stretch is linear, so the ray's fraction is the same in both.
     */
    const lowest = max(closest, 0).div(length(wallUnits.sub(eyeUnits)))
    const reachPoint = eyeRelative
      .add(wallRelative.sub(eyeRelative).mul(lowest))
      .div(seaLevel)
    const { above } = sunReach({
      horizon: float(1),
      eclipse: eclipseReach(shade, reachPoint),
      rings: ringReach(shade, reachPoint),
    })
    const radiance = inscatter.mul(sunColor).mul(ATMOSPHERE_GAIN).mul(above)
    const extinguished = oneMinus(
      survives.x.add(survives.y).add(survives.z).div(3),
    )
    return vec4(radiance, extinguished)
  })()

  const material = sensorRadiance(
    new MeshBasicNodeMaterial(),
    false,
    false,
    'alpha',
  )
  // Dark while the sun's reach is on view: the instrument looks at surfaces.
  material.colorNode = sky.rgb.mul(pictured)
  material.opacityNode = sky.a.mul(pictured)
  material.transparent = true
  material.depthWrite = false
  material.side = BackSide
  /*
   * Premultiplied compositing: out = L + T̄·background. The color node is
   * radiance, not radiance-divided-by-alpha, so the blend must add it whole
   * and use alpha only to extinguish what is behind — which is what
   * (One, OneMinusSrcAlpha) is. Alpha writes are (Zero, One) for the same
   * reason the starfield's are: additive passes stamping alpha into the
   * extended-range canvas is the compositor artifact `flare.ts` documents.
   */
  material.blending = CustomBlending
  material.blendEquation = AddEquation
  material.blendSrc = OneFactor
  material.blendDst = OneMinusSrcAlphaFactor
  material.blendEquationAlpha = AddEquation
  material.blendSrcAlpha = ZeroFactor
  material.blendDstAlpha = OneFactor

  return {
    material,
    center,
    outerRadius,
    innerRadius,
    seaLevel,
    sunDirection,
    sunColor,
    spinAxis,
    flattening,
    shade,
    setScattering(recipe, transmittance, multiScatter) {
      air.set(recipe, transmittance, multiScatter)
    },
    setLimb(lift, falloff) {
      air.lift(lift, falloff)
    },
  }
}

export interface StarfieldMaterial {
  readonly material: PointsNodeMaterial
  readonly positions: InstancedBufferAttribute
  /** Linear sRGB per star, from its blackbody temperature. */
  readonly colors: InstancedBufferAttribute
  /** Integrated illuminance in lux, before the lens collects it. */
  readonly prominence: InstancedBufferAttribute
  /** Screen size of the brightest star, in logical pixels. */
  readonly size: { value: number }
  readonly angularDensity: { value: number }
  readonly integrated: { value: number }
  /**
   * Magnitudes the sky in front takes from every star under Enhanced —
   * `skyMagnitudeLoss` of the air's luminance. Zero in a vacuum.
   */
  readonly skyLoss: { value: number }
  readonly visibility: InstancedBufferAttribute
  readonly enabled: InstancedBufferAttribute
  readonly transmission: InstancedBufferAttribute
}

/**
 * The distant star field, as instanced sprites rather than points.
 *
 * Not a stylistic choice. **WebGPU renders point primitives at exactly one
 * pixel** and has no point-size facility at all, so `PointsNodeMaterial` on a
 * `Points` object silently ignores `sizeNode` under the WebGPU backend: the
 * field would have shrunk on the one backend this migration is for and stayed
 * correct on the WebGL fallback, which is the worst way for a rendering bug to
 * behave. three's documented answer is a `Sprite` fed by an instanced position
 * attribute, with `Sprite.count` driving the draw.
 *
 * @param capacity Instances to allocate. The buffer is written in place and only
 *   the draw count moves; reallocating per survey would rebuild the pipeline.
 */
export function createStarfieldMaterial(
  capacity: number,
  projection?: StarProjection,
  transportedLight?: Node<'vec3'>,
): StarfieldMaterial {
  const legacyCapacity = projection === undefined ? capacity : 0
  const positions = new InstancedBufferAttribute(
    new Float32Array(legacyCapacity * 3),
    3,
  )
  const colors = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3)
  const prominence = new InstancedBufferAttribute(
    new Float32Array(legacyCapacity),
    1,
  )
  const visibility = new InstancedBufferAttribute(
    new Float32Array(legacyCapacity),
    1,
  )
  const enabled = new InstancedBufferAttribute(
    new Float32Array(capacity).fill(1),
    1,
  )
  const transmission = new InstancedBufferAttribute(
    new Float32Array(transportedLight === undefined ? capacity * 3 : 0).fill(1),
    3,
  )
  const integrated = uniform(0)
  const skyLoss = uniform(0)
  const size = uniform(1.8)
  const angularDensity = uniform(1)

  // Round, with a soft edge. A star is a point source seen through an aperture,
  // and the corners of the quad fade to nothing rather than being discarded —
  // the blend is cheaper than the branch at this instance count.
  const radius = length(uv().sub(0.5)).mul(2)
  const profile = oneMinus(smoothstep(0.15, 1, radius))
  // Typed explicitly for the reason `terrain.ts` gives: the literal widens.
  const scale =
    projection === undefined
      ? instancedBufferAttribute<'float'>(prominence, 'float')
      : varying(projection.illuminance)

  const material = sensorRadiance(new PointsNodeMaterial())
  material.positionNode = Fn(() => {
    const point = projection?.point ?? instancedBufferAttribute(positions)
    // The instance is the star. The quad's geometry is only its pixel footprint;
    // using it as the previous position invents motion across the whole sky.
    positionPrevious.assign(projection?.previousPoint ?? point)
    return point
  })()
  const legacyVisibility =
    projection === undefined
      ? instancedBufferAttribute<'float'>(visibility, 'float')
      : projection.visual
        ? float(0)
        : varying(projection.visibility)
  const absolute = (
    projection?.visual === true
      ? float(1)
      : (projection?.absoluteVisibility ?? float(0))
  ).greaterThan(0.5)
  const transported =
    transportedLight ?? instancedBufferAttribute<'vec3'>(transmission, 'vec3')
  // The sky's loss rides on the magnitude rather than on the brightness, so
  // a daylit sky takes the faint stars first and leaves the response's shape
  // alone for whatever is still bright enough to show through it.
  const magnitude = log2(
    scale.mul(transported.g).max(1e-30).div(STELLAR_V_ZERO_ILLUMINANCE),
  )
    .mul(-2.5 / Math.log2(10))
    .add(skyLoss)
  const amount = float(STAR_VISIBILITY.faintMagnitude)
    .sub(magnitude)
    .div(STAR_VISIBILITY.faintMagnitude - STAR_VISIBILITY.brightMagnitude)
    .clamp(0, 1)
  const absoluteVisibility = amount.mul(amount).mul(float(3).sub(amount.mul(2)))
  const visible = absolute.select(absoluteVisibility, legacyVisibility)
  const enhanced = integrated.greaterThan(0.5)
  material.sizeNode = enhanced
    .select(
      absolute.select(
        visible
          .pow(STAR_VISIBILITY.sizeExponent)
          .mul(STAR_VISIBILITY.maximumSize),
        visible.mul(0.55).add(0.45).mul(3.4),
      ),
      size,
    )
    .mul(instancedBufferAttribute<'float'>(enabled, 'float'))
    .mul(projection?.drawable ?? 1)
  material.sizeAttenuation = false
  // Enhanced maps transported V flux through its declared response. Dividing
  // the color by V keeps reddening without applying the dust column twice.
  const colorTransport = enhanced
    .and(absolute)
    .select(transported.div(transported.g.max(1e-20)), transported)
  material.colorNode = instancedBufferAttribute<'vec3'>(colors, 'vec3')
    .mul(colorTransport)
    .mul(profile.mul(profile))
    .mul(
      enhanced.select(
        absolute
          .select(
            visible.mul(STAR_VISIBILITY.peakRadiance),
            visible.mul(1.15).add(0.45),
          )
          .mul(integratedSkyGain),
        scale.mul(angularDensity).div(SURFACE_LUMINANCE),
      ),
    )
  material.opacityNode = profile
  material.transparent = true
  material.depthWrite = false
  // Overlapping stars in a dense field add rather than occlude, and the Milky
  // Way's band is that addition and nothing else. Custom rather than
  // `AdditiveBlending` for the alpha factors alone: the preset adds alpha
  // (One, One) too, and twenty thousand sprites stamping alpha into the
  // extended-range canvas is the same compositing artifact the lens flare
  // wore as hard rectangles — see `flare.ts` for the full autopsy. The
  // color factors here are exactly the preset's.
  material.blending = CustomBlending
  material.blendEquation = AddEquation
  material.blendSrc = SrcAlphaFactor
  material.blendDst = OneFactor
  material.blendEquationAlpha = AddEquation
  material.blendSrcAlpha = ZeroFactor
  material.blendDstAlpha = OneFactor
  return {
    material,
    positions,
    colors,
    prominence,
    visibility,
    integrated,
    skyLoss,
    size,
    angularDensity,
    enabled,
    transmission,
  }
}

/*
 * `createBodyMaterial` used to live here: one `MeshStandardNodeMaterial` and a
 * flat color per body kind. It is gone. A planet is not a rough dielectric
 * sphere — it is a photometric surface with measured maps, an ocean that glints,
 * a cloud deck at its own altitude and, in one case, rings that shadow it. See
 * `render/planet.ts`.
 */

/*
 * The streamed ground is `render/terrain.ts`, not this file. It carries its own
 * photometry rather than a standard material's, because the quadtree draws the
 * whole disk: the ground *is* the picture of the planet, and a rough dielectric
 * sphere under the scene's ambient light is not what a regolith world looks
 * like at any phase angle.
 */
