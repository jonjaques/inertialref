import {
  airToward,
  type AirUniforms,
  createAirUniforms,
  sunThrough,
} from './air.ts'
import { cloudSunlight } from './cloudsSunlight.ts'
import { sensorRadiance, skyOverhead, visibilityAmbient } from './radiance.ts'
import { ATMOSPHERE_GAIN } from '@inertialref/rendering'
import {
  createReachUniforms,
  eclipseReach,
  type ReachUniforms,
  ringReach,
  sunReach,
} from './sunReach.ts'
import { skylightLeft } from './twilight.ts'
import {
  Color,
  DataTexture,
  LinearFilter,
  MeshBasicNodeMaterial,
  RGBAFormat,
  type Texture,
  Vector2,
  type Node,
  type TextureNode,
  type UniformNode,
  Vector3,
  Vector4,
} from 'three/webgpu'
import {
  acos,
  atan,
  attribute,
  clamp,
  cross,
  dFdx,
  dFdy,
  dot,
  float,
  floor,
  Fn,
  If,
  length,
  max,
  mix,
  normalize,
  normalLocal,
  oneMinus,
  min,
  positionLocal,
  positionPrevious,
  pow,
  saturate,
  smoothstep,
  sqrt,
  texture,
  uint,
  uniform,
  varying,
  vec2,
  vec3,
  vec4,
  vertexIndex,
  positionWorld,
} from 'three/tsl'
import type { DepositSlopeTable, LinearRgb } from '@inertialref/universe'
import {
  LIMB_OWN_FROM,
  LIMB_OWN_TO,
  OPEN_OCEAN,
  REFLECTANCE_CEILING,
  type SurfaceMaterial,
  type TerrainPalette,
} from '@inertialref/rendering'
import {
  asField,
  asVector,
  bumped,
  type Field,
  latticeNoise,
  noiseFetch,
  noiseSampler,
  stripes,
  STRIPES_PER_CELL,
  type Vector,
} from './noiseNodes.ts'
import { NOISE_CELLS, noiseTexture } from './noiseTexture.ts'
import { createSlopeTable } from './slopeTable.ts'
import { vertexMorphFactor } from './morph.ts'
import { groundWearOf, NO_SLOPE_LEVEL } from './wear.ts'
import {
  DEFAULT_SURFACE_QUALITY,
  groundBandsFor,
  type GroundDetail,
} from './quality.ts'
import { TERRAIN_RELIEF_PIXELS } from '../engine/terrainStreamer.ts'

/*
 * The ground's own material.
 *
 * `render/planet.ts` draws a body from a photograph. This draws one from its
 * geology, and the two have to agree at the seam where a descent crosses from
 * one to the other — which is why the photometry here is the same lunar-Lambert
 * blend, taken from the same `lunarLambert` split, rather than Three's standard
 * lighting model. A `MeshStandardNodeMaterial` under the scene's ambient light
 * was survivable while terrain was nine patches under a landing ship. It is not
 * survivable now that the quadtree draws the whole disk: the ground *is* the
 * picture of the planet, and a rough dielectric sphere is not what a regolith
 * world looks like at any phase angle.
 *
 * **Everything in this graph is in body-fixed axes.** The normal is body-fixed
 * because the geometry is; the eye arrives body-fixed because the morph already
 * needed it that way; and the sun is rotated into body-fixed axes by the host,
 * which is one quaternion on the CPU instead of a normal matrix in the shader
 * and leaves nothing in this file mixing two frames. The alternative —
 * transforming the shading normal to world space to meet a world-space sun —
 * costs the same and has one more place to be wrong.
 *
 * **What is missing from the plan's material, and why.** § 7 asks for hex-tiling
 * and triplanar projection, and both are answers to questions an *authored*
 * material set asks: hex-tiling breaks the visible period of a tiled texture and
 * triplanar chooses which way to project one onto a curved surface. The design
 * bible's "few dozen authored assets" do not exist yet, so the detail here is
 * gradient noise evaluated on the body-fixed position — which has no period to
 * break and no projection to choose. When the art budget lands, `detailField`
 * below is the seam, and both techniques come back with the textures that need
 * them.
 */

/** The uniforms the host writes each frame. */
export interface TerrainMaterial {
  readonly material: MeshBasicNodeMaterial
  /** Unit vector toward the star, **in the body's own rotating axes**. */
  readonly sunDirection: { value: Vector3 }
  readonly sunColor: { value: Color }
  readonly sunIntensity: { value: number }
  /** The air in front of the ground and the column over it; see `air.ts`. */
  readonly air: AirUniforms
  /** What stands between the ground and its star, in the same body-fixed axes. */
  readonly shade: ReachUniforms
  /** Enhanced visibility on the lit surface; orbital bakes remain physical. */
  readonly albedoScale: { value: number }
  /**
   * How much sky one sample of the drawing buffer subtends, radians, and one
   * display pixel — the second is what the relief gate counts in, and it is
   * the first wherever the two are the same. See `pixelAngle`.
   */
  setPixelAngle(radians: number, displayRadians?: number): void
  /** Point the material at one body's surface appearance. Idempotent. */
  setPalette(palette: TerrainPalette, datumRadius: number): void
  /**
   * The archive's albedo map for this body, or null where there is none.
   *
   * Written every frame like every other uniform, because the loader hands back
   * a `Texture` before its pixels arrive and the graph is built once against
   * whatever the manifest says exists.
   */
  setAlbedoMap(map: Texture | null, hasMap: boolean): void
  /**
   * The body's deposit slope table, or null for none — the deposits then
   * read the drawn slope at every level. Compares by identity before it
   * uploads, so writing it every frame is free.
   */
  setSlopeTable(table: DepositSlopeTable | null): void
  /**
   * The ground's slice of the surface-quality lever — the sea's goes to
   * `WaterMaterial`, the rocks' to the scatter. Compares before it writes.
   */
  setQuality(ground: GroundDetail): void
  /**
   * Bake mode: 0 draws the ground, 1 writes its reflectance, 2 writes the
   * sphere's normal-map record — the slopes east and north in RG and the sea
   * mask in B. On for the orbital bake's twelve draws and back to 0 before
   * the frame's own.
   */
  setBakeMode(mode: 0 | 1 | 2): void
}

/**
 * Ground wavelength of the coarsest detail octave, meters: one cell of
 * `latticeNoise`, which is a gradient noise's wavelength — it is zero on
 * every lattice point and has one feature between two of them.
 *
 * **The macro band never repeats, and that is why it is not a fetch.** Every
 * other octave reads the baked texture, which closes on `NOISE_CELLS`; this
 * one is the coarsest, so its period is the one a frame can hold — thirty-two
 * cells is 128 km, and a footprint of a few hundred meters a pixel draws the
 * same tile several times across. It is `latticeNoise`, the texture's own
 * construction on a lattice with no period, at two octaves.
 *
 * **Its coordinate is the patch anchor split in float64, plus the patch-local
 * position.** `anchor + local` in float32 is rounded to half a meter on
 * Earth, by a different amount in each patch, so a lattice coordinate formed
 * from it steps at every seam — invisible at four kilometers, and a gully
 * fifteen meters across cut off at every patch edge. So the CPU splits the
 * unrounded anchor into whole cells and a remainder (`macroCell`,
 * `macroOffset` in `wear.ts`), and the graph adds the patch-local offset to
 * the remainder: exact to a fraction of a millimeter at every distance,
 * continuous over the whole body, and the split the gullies' finer lattices
 * read too, which is why their cells divide this one exactly.
 */
export const MACRO_METERS = 4000

/**
 * The gullies' coarsest lattice cell, meters — a hundred and twenty-eighth of
 * the macro cell, so a gully cell index is `macroCell · 128` plus the floor
 * of a small offset, exact. Stripes at `STRIPES_PER_CELL` a cell put the
 * coarse gullies 15.6 m apart and the fine ones 7.8 m, which is the micro
 * band's scale: below the mesh at a hover, a hillside's own texture from a
 * stance.
 */
const GULLY_CELL = MACRO_METERS / 128

/** Octaves of gullies, each half the last and cut along the slope the last one left. */
const GULLY_OCTAVES = 2

/**
 * How much shallower each octave's walls pitch than the last's. At one the
 * rills are as steep as the gullies they feed, and two equal octaves read as
 * a comb drawn down the slope rather than as water's work.
 */
const GULLY_GAIN = 0.6

/**
 * The steepest a gully's wall pitches the ground across the fall line, as a
 * slope. A V of this pitch at 15.6 m is a gully 1.5 m deep, which is what a
 * hillside a mesh cell across can carry without the shading claiming relief
 * the silhouette does not have.
 */
const GULLY_SLOPE = 0.3

/**
 * The ground slopes between which gullies come in, from none to full
 * strength. Water does not channel on the flat, and a ridge crest has no fall
 * line to run along; both read zero, and under the first figure the gullies
 * are a branch not taken — most of a coastal plain.
 */
const GULLY_FLOOR = 0.08
const GULLY_ONSET = 0.35

/**
 * How much a gully's floor darkens the ground, per unit of floor depth: the
 * fines and the shade collect there. The coarse octave's floor is 0.9 deep
 * and its spur −0.005, so a floor is 7.2% darker than the spur beside it,
 * and 10.9% where a fine floor at half the depth lies in a coarse one.
 */
const GULLY_SHADE = 0.08

/** The gullies' lattice seed, so their phases are not the macro noise's gradients. */
const GULLY_SEED = 0x6a09e667

/**
 * And of the middle octave, evaluated on the patch-local position instead.
 *
 * Anchor-relative meters are exact — a patch anchor is subtracted in float64 on
 * the CPU, so `positionLocal` resolves to microns — but they are *patch*-local,
 * so this octave's phase jumps across a patch boundary. It is invisible for two
 * reasons and both are load-bearing: the contrast is a tenth, and the field
 * fades out entirely once a pixel covers more than a couple of wavelengths, so
 * at any distance where the boundary itself is a visible line the detail on
 * both sides of it is already gone.
 */
const MICRO_METERS = 7

/** Peak-to-peak relief of the micro octave, meters. Half the canonical floor. */
const MICRO_RELIEF = 0.25

/**
 * Ground wavelength of the coarsest **grain** octave, meters.
 *
 * The band below the mesh. A patch at the detail floor is 0.35 to 1.41 m a cell
 * across the zoo, and standing at two meters one of those cells is two hundred
 * display pixels across — so everything between a cell and a pixel is this
 * band's, and there was nothing there: the ground under the camera drew as a
 * smooth swell with `MICRO_METERS`'s seven-meter octave on it and no texture at
 * all.
 *
 * Seventy centimeters down to nine, at a slope of about fifteen degrees, which
 * is what lunar regolith measures at centimeter baselines.
 */
export const GRAIN_METERS = 0.7

/** Octaves of it. Two reaches 17 cm; the third, at 9 cm, was a fetch a pixel over the whole near ground for a band the chop under it already carries. */
const GRAIN_OCTAVES = 2

/** Peak-to-peak relief of the coarsest grain octave, meters. */
const GRAIN_RELIEF = 0.035

/**
 * How many grain wavelengths the field repeats over.
 *
 * The whole point of this band is that its domain is **continuous across a
 * patch boundary**, which `positionLocal` is not: two patches have different
 * anchors, so a noise on the patch-local position jumps phase at every edge —
 * invisible at seven meters of wavelength and a straight line across the ground
 * at seventy centimeters. The obvious fix is the *body-fixed* position, and that
 * is worse: `anchor + local` is 1.7 × 10⁶ on Luna where float32 resolves 0.1 m,
 * which quantizes a nine-centimeter octave out of existence.
 *
 * So the domain is the body-fixed position **reduced modulo this period on the
 * CPU, in float64**, and the noise is periodic over it. Two patches whose
 * anchors differ by any amount agree exactly wherever they overlap, because both
 * evaluate the same periodic function of the same reduced coordinate — and the
 * coordinate stays under 45 m, where float32 resolves microns.
 *
 * `NOISE_CELLS`, because every octave has to close on the texture's period:
 * octave `i` has `32 · 2ⁱ` wavelengths in it, a whole number for both. The
 * repeat is 22.4 m of ground — a few periods across the frame at the distance
 * the band survives to from a standing stance, more from a hover, and the
 * grain is under the swell and the macro band there.
 */
export const GRAIN_PERIOD = NOISE_CELLS

export function createTerrainMaterial(): TerrainMaterial {
  const sunDirection = uniform(new Vector3(1, 0, 0))
  const sunColor = uniform(new Color(1, 1, 1))
  const sunIntensity = uniform(1)
  const albedoScale = uniform(1)

  /*
   * One color and one `(roughness, grain, bump)` triple per deposit.
   *
   * The three scalars ride in a vector so that laying one deposit over another
   * is two `mix`es rather than five: whatever wins the color has to win its
   * roughness and its grain with it, and a slope that is half regolith and half
   * bedrock genuinely is half as smooth.
   */
  const rock = deposit()
  const regolith = deposit()
  const basalt = deposit()
  const sand = deposit()
  const evaporite = deposit()
  const ice = deposit()
  const seabed = deposit()
  const pigment = deposit()

  const mineralLow = uniform(new Color(1, 1, 1))
  const mineralHigh = uniform(new Color(1, 1, 1))
  const freshGain = uniform(1.6)
  const lunarLambert = uniform(0.92)
  /** The datum's radius, meters: what a height carries the sun past the horizon by. */
  const bodyRadius = uniform(1)
  const aeolian = uniform(0)
  const evaporitic = uniform(0)
  const repose = uniform(0.16)
  /*
   * The angle of repose as a slope, rise over run — the unit every gradient
   * in the erosion field is in, where `repose` is `1 − cos θ` for the
   * deposits' sake.
   */
  const reposeSlope = uniform(0.65)
  const maxElevation = uniform(1)
  const seaEnabled = uniform(0)
  const seaDatum = uniform(0)
  const oceanColor = uniform(
    new Color(OPEN_OCEAN.r, OPEN_OCEAN.g, OPEN_OCEAN.b),
  )
  /*
   * Whether the sea is a sheet over this ground or a color painted on it.
   *
   * One where `WaterPatches` draws the datum as a surface of its own, and the
   * ground under it is a seabed; zero where there is no sheet — a mapped body
   * — and the flat clamped ground wears the water's color.
   */
  const seaSheet = uniform(0)
  const liquidGlow = uniform(new Color(0, 0, 0))
  /*
   * The surface-quality lever, as the count of detail bands that run:
   * two is the macro and micro octaves with the grain, one the macro alone,
   * zero none. A uniform rather than a build option so the setting takes
   * effect on the next frame, and a *branch* on it rather than a multiply
   * by zero, because a noise multiplied by zero is a noise evaluated — and
   * the evaluation is the cost this exists to remove.
   */
  const detailBands = uniform(groundBandsFor(DEFAULT_SURFACE_QUALITY.ground))
  /*
   * Bake mode: the graph answers "what does this ground reflect, and is it
   * sea" instead of "what color is this pixel". One graph rather than a
   * second material, so the sphere's picture of a body and the ground's are
   * the same deposits, the same tints and the same rivers by construction —
   * the one way the seam rule can hold for a bake without a second copy of
   * the stack to keep in step.
   */
  const bakeMode = uniform(0)
  const skyColor = uniform(new Color(0, 0, 0))
  const skyStrength = uniform(0)
  const air = createAirUniforms()
  const shade = createReachUniforms()
  /**
   * How much of the sky one display pixel subtends, radians.
   *
   * The lens's own figure, written by the host from the same `LensView` the
   * terrain selection was made against — so the detail fades out exactly where
   * the mesh it decorates stops being refined, and a zoom moves both together.
   */
  const pixelAngle = uniform(1e-3)
  /*
   * And one *display* pixel's, which differs by the supersampling factor:
   * the relief gate counts display pixels, so the footprint at which the
   * streamer hands the body back to its sphere is a ratio of the two.
   */
  const displayPixelAngle = uniform(1e-3)
  /*
   * The archive's own picture of this body, and whether there is one.
   *
   * A mapped body's ground wears its published map — the same photograph the
   * sphere behind it is drawn from — because that is the truth about its
   * large-scale albedo and no generator gets a vote
   * ([art](../../../../docs/design/art.md)). What the cover field invents in its
   * place is switched off by `mapped`: the maria, the ray systems and the
   * compositional ramp are all *in* the photograph already, and inventing a
   * second set on top of them is two disagreeing planets in one frame.
   *
   * The geometric deposits stay on both paths. A map is ten kilometers a texel
   * and knows nothing about the slope under the camera, so bedrock on a scarp
   * and frost on a north-facing floor are things only the terrain can say.
   */
  const albedoMap = texture(BLANK)
  const mapped = uniform(0)
  // The baked noise every detail octave is a fetch of. See `noiseTexture.ts`.
  const noise = noiseSampler(noiseTexture())

  /*
   * The per-mesh inputs, read off what the mesh wears — one record, one key,
   * dressed by `groundWear.ts`. See `wear.ts` for what each is and why the
   * anchor arrives rounded with its altitude measured against that rounding.
   */
  const eyeLocal = uniform(new Vector3()).onObjectUpdate(
    ({ object }) => groundWearOf(object).eyeLocal,
  )
  const morphBand = uniform(new Vector2()).onObjectUpdate(
    ({ object }) => groundWearOf(object).morphBand,
  )
  const morphEdges = uniform(new Vector4(0, 0, 0, 0)).onObjectUpdate(
    ({ object }) => groundWearOf(object).morphEdges,
  )
  const morphCorners = uniform(new Vector4(0, 0, 0, 0)).onObjectUpdate(
    ({ object }) => groundWearOf(object).morphCorners,
  )
  // The patch's level, the row of the body's slope table its deposits read
  // (`slopeTable.ts`) — or `NO_SLOPE_LEVEL` for a rock or a dummy, whose
  // normal is no level's.
  const patchLevel = uniform(NO_SLOPE_LEVEL).onObjectUpdate(
    ({ object }) => groundWearOf(object).level,
  )
  const slopeTable = createSlopeTable()
  /*
   * The patch's own anchor, which is what turns an anchor-relative vertex back
   * into a place on the body.
   *
   * float32 at planetary magnitude, and that is exactly good enough for what
   * reads it: a direction (to a twentieth of a microradian) and an altitude (to
   * an eighth of a meter on Luna). Nothing that needs meter precision goes
   * through it — the detail octave that does reads `positionLocal` directly,
   * which never leaves the patch.
   */
  const anchor = uniform(new Vector3()).onObjectUpdate(
    ({ object }) => groundWearOf(object).anchor,
  )
  /*
   * How far the *rounded* anchor sits above the datum, meters, so `altitude`
   * below is exact rather than exact-up-to-a-per-patch-offset.
   */
  const anchorAltitude = uniform(0).onObjectUpdate(
    ({ object }) => groundWearOf(object).anchorAltitude,
  )
  /*
   * The patch anchor reduced modulo the grain period, in grain wavelengths.
   *
   * Handed over already small, which is the whole trick: added to
   * `positionLocal` it gives a coordinate that is continuous across every
   * patch boundary *and* exact, where the body-fixed position is continuous
   * and quantized and the patch-local one is exact and discontinuous. See
   * `GRAIN_PERIOD`.
   */
  const grainOrigin = uniform(new Vector3()).onObjectUpdate(
    ({ object }) => groundWearOf(object).grainOrigin,
  )
  /*
   * The anchor split across the macro lattice — whole cells, and meters under
   * one — so the bands that may not repeat read an exact coordinate from
   * `positionLocal` and these. See `MACRO_METERS`.
   */
  const macroCell = uniform(new Vector3()).onObjectUpdate(
    ({ object }) => groundWearOf(object).macroCell,
  )
  const macroOffset = uniform(new Vector3()).onObjectUpdate(
    ({ object }) => groundWearOf(object).macroOffset,
  )

  /*
   * The varyings, and none of them may take an attribute's name.
   *
   * `varying` and `attribute` both become identifiers in the generated WGSL, so
   * a varying called `terrainCover` beside the attribute of that name is a
   * redeclaration — which surfaces as `[Invalid ShaderModule "vertex"]` with the
   * real message on a channel the page console does not carry, and a planet that
   * draws nothing at all.
   */
  const shadedNormal = varying(vec3(), 'terrainShaded')
  const localPosition = varying(vec3(), 'terrainLocal')
  const surfaceCover = varying(vec4(), 'terrainDeposit')
  const surfaceCover2 = varying(vec4(), 'terrainDeposit2')
  // How far this vertex has slid onto its parent's grid, for the row of the
  // slope table its deposits read between the two levels.
  const morphFactor = varying(float(), 'terrainMorphFactor')

  const material = sensorRadiance(new MeshBasicNodeMaterial())

  /*
   * The morph, and the three things that ride along with it.
   *
   * Position and normal are Phase 1's; the cover is the material's, and it has
   * to make the same journey or every ray edge and mare margin slides by one
   * child cell across the morph band. `terrainPatch.test.ts` holds the endpoint
   * for all three: a fully morphed child *is* its parent.
   */
  material.positionNode = Fn(() => {
    // The type argument is not a restatement: `attribute`'s type parameter is
    // unconstrained, so the literal widens to `string` without it.
    const target = attribute<'vec3'>('terrainMorph', 'vec3')
    const targetNormal = attribute<'vec3'>('terrainMorphNormal', 'vec3')
    const cover = attribute<'vec4'>('terrainCover', 'vec4')
    const targetCover = attribute<'vec4'>('terrainMorphCover', 'vec4')
    const cover2 = attribute<'vec4'>('terrainCover2', 'vec4')
    const targetCover2 = attribute<'vec4'>('terrainMorphCover2', 'vec4')
    const k = vertexMorphFactor(
      float(vertexIndex),
      positionLocal,
      eyeLocal,
      morphBand,
      morphEdges,
      morphCorners,
    )
    const moved = mix(positionLocal, target, k)
    // The sensor's velocity compares this against the previous position, and
    // that defaults to the raw attribute: a morphed vertex would then report
    // its whole snap as motion every frame and blur the band while parked.
    positionPrevious.assign(moved)
    morphFactor.assign(k)
    shadedNormal.assign(normalize(mix(normalLocal, targetNormal, k)))
    localPosition.assign(moved)
    surfaceCover.assign(mix(cover, targetCover, k))
    surfaceCover2.assign(mix(cover2, targetCover2, k))
    return moved
  })()

  material.colorNode = Fn(() => {
    const local = localPosition
    const cover = surfaceCover
    const cover2 = surfaceCover2

    /* --- where on the body this is ---------------------------------------- */

    /*
     * The outward radial — the geometric normal of the datum, which altitude,
     * latitude, the terminator and the map's own longitude are all measured
     * against — built so that it can be *differentiated*.
     *
     * `normalize(anchor + local)` is the obvious form and its value is fine.
     * Its derivative is not: at Earth's radius one float32 step is half a meter
     * and a pixel two kilometers up covers a few, so the screen-space
     * difference of that sum is a tenth noise and constant-biased per patch.
     * Everything downstream of the derivative then reads per-patch — which drew
     * the flat sea as a grid of rectangles, because the mip level the albedo map
     * was sampled at changed at every patch boundary.
     *
     * `anchor + local = |anchor| · (anchorDir + local/|anchor|)`, exactly, and
     * the direction of the right-hand side is a unit vector plus a small,
     * precise increment. The derivative below is then taken from `local` alone.
     */
    const anchorLength = max(length(anchor), float(1))
    const anchorDirection = anchor.div(anchorLength)
    const up = normalize(anchorDirection.add(local.div(anchorLength)))
    const radius = length(anchor.add(local))

    /*
     * Altitude, without subtracting two planetary radii from each other.
     *
     * `length(anchor + local) − datumRadius` is the obvious form and it is
     * unusable: both terms are 6.4 × 10⁶ on Earth, where one float32 step is
     * half a meter, so the difference arrives quantized to half a meter — inside
     * a water band four meters wide. The shoreline came out as a stair, and the
     * morph walks `local` across those steps every frame as the camera moves,
     * so the stair *crawled*. Two kilometers above an island chain that is the
     * coastline visibly warping several times a second.
     *
     * The cancellation is avoided rather than tolerated. Since
     * `|p|² − |a|² = 2(a·l) + l·l` exactly, and `|p| − |a|` is that over
     * `|p| + |a|`, the large numbers never meet: `a·l` is 6 × 10⁸ against a
     * `local` of a hundred meters, and the quotient lands within ten microns.
     * `anchorAltitude` carries the last half-meter — how far the *rounded*
     * anchor sits off the datum, measured in float64 against the same vector
     * the uniform holds.
     */
    const altitude = dot(anchor, local)
      .mul(2)
      .add(dot(local, local))
      .div(max(radius.add(anchorLength), float(1)))
      .add(anchorAltitude)
    const relief = saturate(altitude.div(max(maxElevation, float(1))))

    /*
     * How much of this body the generator gets to invent.
     *
     * Zero where the archive has a photograph. Everything below that is a claim
     * the map already makes — the maria, the ray systems, the compositional
     * ramp, and where the water is — is multiplied by it, because a second set
     * on top of the first is two disagreeing planets in one frame.
     */
    const invented = oneMinus(mapped)

    const normal = normalize(shadedNormal)
    // `1 − cos θ` rather than the angle: it is one dot product, it is the form
    // the angle of repose is expressed in, and it has more resolution near flat
    // — which is where every threshold in this material sits.
    const slope = saturate(oneMinus(dot(normal, up)))

    /* --- the detail field -------------------------------------------------- */

    /*
     * How much ground one pixel covers, in meters — from the lens and the
     * distance, **not** from a screen-space derivative.
     *
     * Every octave below fades out once this passes its own wavelength, which
     * is the whole of this material's anti-aliasing: a noise field sampled
     * finer than the pixel grid is white noise that crawls when the camera
     * moves, and there is no mip chain to save it because there is no texture.
     * It doubles as the fix for the one seam the micro octave has — the
     * patch-local phase jump is only visible at a distance where the octave
     * carrying it has already faded to nothing.
     *
     * `max(length(dFdx(local)), …)` is the obvious way to measure it and it is
     * wrong in a way that is invisible until you look at flat ground: `local`
     * is linear across a triangle, so its screen derivative is **constant over
     * the whole triangle** and steps at every edge. The fade then steps with
     * it, and at two kilometers up — where the far ground is coarse enough that
     * one cell covers a hundred pixels — the ground draws as flat-toned
     * quadrilaterals, each one a mesh cell wearing its own amount of detail.
     *
     * The distance to the eye is exact and continuous, the lens's pixel angle
     * is a uniform, and their product is the same number without the staircase.
     * Divided by how square-on the surface is, because a grazing pixel covers
     * far more ground than a head-on one and it is grazing pixels that alias.
     */
    const toEye = eyeLocal.sub(local)
    const view = normalize(toEye)
    const squareOn = max(dot(normal, view).abs(), float(0.08))
    /*
     * In bake mode the eye is not where `eyeLocal` says. The bake's camera is
     * at the body's center and every patch is worn at its own anchor, so
     * measured from the anchor the footprint fell to nothing around each of
     * the ninety-six and the bake drew detail there at kilometers a texel.
     * From the center a texel covers the radius times its angle, everywhere.
     */
    const footprint = mix(
      length(toEye).mul(pixelAngle).div(squareOn),
      anchorLength.mul(pixelAngle),
      saturate(bakeMode),
    )

    /*
     * The footprint at which this ground stops being drawn, and the detail
     * that is gone before it.
     *
     * The streamer hands a body back to its sphere once its relief covers
     * fewer than `TERRAIN_RELIEF_PIXELS` display pixels, and the sphere wears
     * the orbital bake, which holds none of the bands below — so every one of
     * them has to be zero on this side of the switch, or the switch is a step
     * (ADR-0020's seam). At that height the nearest ground is the eye's height
     * away, give or take the relief itself, which is under one percent of the
     * height at any lens; no pixel's footprint is smaller than that height
     * times the sample angle, which is `gateFootprint`. Reaching zero at nine
     * tenths of it leaves the margin for the relief, and the bands fade in
     * over the factor of four below.
     */
    const gateFootprint = maxElevation
      .mul(pixelAngle)
      .div(max(displayPixelAngle, float(1e-12)).mul(TERRAIN_RELIEF_PIXELS))
    const gate = oneMinus(
      smoothstep(gateFootprint.mul(0.25), gateFootprint.mul(0.9), footprint),
    )

    /*
     * The macro band's two octaves fade on their own wavelengths — four
     * kilometers and two — and both on the gate.
     */
    const macroFade = oneMinus(
      smoothstep(float(MACRO_METERS * 0.25), float(MACRO_METERS), footprint),
    ).mul(gate)
    const macroFineFade = oneMinus(
      smoothstep(
        float(MACRO_METERS * 0.125),
        float(MACRO_METERS * 0.5),
        footprint,
      ),
    ).mul(gate)

    /*
     * Each octave runs only where it is worth anything: inside a branch on
     * its own fade as well as on the quality lever. Past its fade an octave
     * multiplies out to zero, and a zero that cost a Perlin evaluation per
     * pixel is most of what a whole-screen ground costs at a retina size —
     * the far ground, which is most of the frame from any height, pays for
     * none of the micro or the grain this way.
     *
     * Each field is a value and a gradient — `x` and `yzw` — and the gradient
     * is carried in meters per meter along the body-fixed axes.
     *
     * The bake reads none of it: its texels are kilometers, the sphere draws
     * nothing finer than the bake, and a band sampled once a texel is noise.
     */
    const macro = vec4(0).toVar()
    If(
      detailBands
        .greaterThan(0.5)
        .and(macroFade.greaterThan(0))
        .and(bakeMode.lessThan(0.5)),
      () => {
        macro.assign(
          macroOctave(
            asVector(macroCell),
            asVector(macroOffset),
            asVector(local),
            0,
          ).mul(macroFade),
        )
        If(macroFineFade.greaterThan(0), () => {
          macro.addAssign(
            macroOctave(
              asVector(macroCell),
              asVector(macroOffset),
              asVector(local),
              1,
            ).mul(macroFineFade.mul(0.5)),
          )
        })
        macro.mulAssign(1 / 1.5)
      },
    )

    /* --- which deposit is here --------------------------------------------- */

    /*
     * The deposits are layered rather than weighted, and that is the physical
     * story as well as the cheaper one: bedrock is what a body is, and
     * everything else lies *on* it. A six-way normalized splat has to invent a
     * rule for what happens when three weights all say 0.4; a stack of `mix`es
     * says the ice is on top of the sand, which is true.
     */
    /*
     * How flat, twice — and both bands are **wide** on purpose.
     *
     * Every deposit here is chosen from the mesh's own normal, and the mesh is
     * a level of detail: two patches covering adjacent ground at different
     * levels genuinely report different slopes for it, by about the error the
     * selection refines to. A narrow band turns that difference into a step in
     * the material, and near-flat ground sits inside the band — measured on
     * Earth's coastal plain with `level` running from 11° to 23°, the ground
     * drew as flat-toned quadrilaterals differing by 4%, one per mesh cell.
     *
     * Widened to reach the angle of repose itself, the same LOD difference
     * moves the weight by a fraction of a percent, because near-flat ground is
     * no longer in the transition at all. It costs nothing: the deposits are
     * *about* the angle of repose, and 33° is where loose material stops
     * resting whatever it is made of.
     *
     * Wide bands do not account for all of it, because the difference is not
     * noise: a coarse patch's normal is the ground smoothed over its cell, so
     * a coarser level draws flatter ground on average — 0.4 to 1.4% of the
     * drawn value at each level boundary on Iapetus and the shore world,
     * rings of tone at every morph band. So the slope the deposits read is the
     * drawn one mapped through the body's slope table onto the floor's
     * distribution (`depositSlope.ts`): rank kept, so a coarse level's
     * steepest ground is still where its bedrock goes, and the fraction past
     * any threshold the floor's at every level. Blended between the patch's
     * row and its parent's by the morph, so a patch that has slid onto its
     * parent's grid reads its parent's row with its parent's normal.
     */
    const depositSlope = slopeTable.read(slope, patchLevel, morphFactor)
    const mantled = oneMinus(
      smoothstep(repose.mul(0.6), repose.mul(2.2), depositSlope),
    )
    // A dune sea and a playa need flatter ground than a regolith mantle does.
    const level = oneMinus(
      smoothstep(repose.mul(0.05), repose.mul(1), depositSlope),
    )

    /*
     * Water is a different material, not a different color — and it is decided
     * *before* the deposits, because two of them are nonsense underneath it.
     *
     * `groundElevation` clamps the mesh **to** the sea datum, so an ocean is
     * already flat geometry sitting at a known altitude and the test is one
     * comparison rather than a mask that has to be generated, streamed and
     * morphed. The band is four meters, which is a few times the eighth of a
     * meter float32 resolves an altitude to at planetary scale: narrower and
     * the shoreline shimmers, wider and it is a beach.
     *
     * **It runs upward from the datum, not across it, and that follows from the
     * clamp.** No vertex is ever below the sea, so a band centered on the datum
     * has half of itself in ground that does not exist and the sea sits on its
     * midpoint: `water` saturates at 0.5, `dry` never falls below 0.5, and every
     * gate below that spends `dry` is half-open over open ocean — the mottle and
     * the bump the comments here say a sea must not have, and the salt flat the
     * next paragraph says this gate removes, all at half strength.
     *
     * An ocean is also the flattest and lowest ground on the body, which is the
     * evaporite's own definition — so without this gate Earth's entire sea
     * surface came out as salt flat at 2.4 times the reference, and the water
     * underneath it was a white sheet.
     *
     * **And it is `invented`, so a mapped body has none of it.** The generated
     * field and the archive's photograph disagree about where Earth's land is —
     * the terrain carve-out is exactly that they are two different sources and
     * only one of them has been ingested — so painting deep ocean wherever the
     * *generated* sea datum says water goes puts open sea over the map's
     * continents. Measured either side of the eight-pixel gate it was 48% of
     * the drawn value, and the picture was a blue planet with the coastlines in
     * the wrong places. Where a photograph exists it wins, which is the same
     * rule the maria and the ray systems already follow.
     */
    const flat = seaEnabled
      .mul(invented)
      .mul(oneMinus(smoothstep(seaDatum, seaDatum.add(4), altitude)))
    /*
     * Under a sheet the ground here is the *seabed* and is drawn as one: a
     * shelf that shows through the water. The painted water survives only
     * where there is no sheet. The rivers are the cover's `wet` channel and
     * are painted whichever way the sea is drawn, because a river is a few
     * hundred meters wide and a sheet of its own would be a mesh per valley.
     */
    const submerged = flat.mul(seaSheet)
    const river = saturate(cover2.x).mul(invented)
    const water = max(flat.mul(oneMinus(seaSheet)), river)
    const dry = oneMinus(water)
    /*
     * Low ground, measured from the *shoreline* rather than from the datum.
     *
     * A playa is a lake bed that dried, so what makes ground low is how far it
     * is above the water — and on an ocean world the datum is not the water.
     * `seaDatum` is zero where there is no sea, which is the same expression.
     *
     * The band is narrow because a closed basin floor is a narrow thing. Half a
     * percent to five percent of the relief budget is 40 to 500 m above the
     * shoreline on Earth; taken out to a fifth of the budget instead, which was
     * the first reading of "low", every flat hectare below two and a half
     * kilometers was a salt flat and the whole planet's lowland went white.
     */
    const lowGround = oneMinus(
      smoothstep(
        seaDatum.add(maxElevation.mul(0.004)),
        seaDatum.add(maxElevation.mul(0.05)),
        altitude,
      ),
    )

    const flooded = saturate(cover.y).mul(invented)
    /*
     * A dune sea is not on the high ground: an erg is where saltating grains
     * *end up*, which is the low flat middle of a basin rather than a plateau.
     * Mars's ergs ring Hellas and the polar basins, and there is nothing on the
     * flanks of Tharsis.
     */
    const blown = saturate(
      aeolian
        .mul(level)
        .mul(dry)
        .mul(oneMinus(smoothstep(0.25, 0.7, relief))),
    )
    const dried = saturate(evaporitic.mul(level).mul(dry).mul(lowGround))
    /*
     * Volatiles last, because they condense on top of everything else — and
     * subject to the same repose rule as the regolith under them.
     *
     * Without `flat` this is the outermost mix in both stacks at a weight of
     * exactly one on every mapless icy moon: `iceCover`'s shell term saturates
     * at a bulk density of 1,680, which is Mimas, Enceladus, Tethys, Dione,
     * Rhea, Iapetus, Miranda, Ariel, Umbriel, Titania and Oberon. Eleven bodies
     * whose bedrock, regolith and basalt were all mixed out, and with them the
     * whole slope path — so the one thing that makes a crater wall read as a
     * crater wall could never appear on any of them, and they drew as featureless
     * white. Frost slides off a steep slope exactly as dust does, so it takes
     * the same `mantled` weight the regolith does.
     */
    const frozen = saturate(cover.w).mul(mantled)
    /*
     * The seabed under a sheet, and the growth over the land.
     *
     * The seabed goes on after the wind-blown and evaporite deposits and
     * before the ice, because a shelf is sorted fines whatever the shore
     * beside it is made of, and frost lies on a frozen sea's floor as it does
     * on anything. The pigment goes on *before* the ice and after every
     * mineral deposit: a biosphere covers whatever soil it grows in, and the
     * cap covers the biosphere. It is thinned on steep ground with the
     * regolith it roots in — bare rock at the angle of repose is bare.
     */
    const seafloor = submerged.mul(
      smoothstep(seaDatum.sub(maxElevation.mul(0.12)), seaDatum, altitude),
    )
    const grown = saturate(cover2.y).mul(invented).mul(dry).mul(mantled)

    let color = mix(rock.albedo, regolith.albedo, mantled)
    color = mix(color, basalt.albedo, flooded)
    color = mix(color, sand.albedo, blown)
    color = mix(color, evaporite.albedo, dried)
    color = mix(color, seabed.albedo, seafloor)
    color = mix(color, pigment.albedo, grown)
    color = mix(color, ice.albedo, frozen)

    let scalars = mix(rock.params, regolith.params, mantled)
    scalars = mix(scalars, basalt.params, flooded)
    scalars = mix(scalars, sand.params, blown)
    scalars = mix(scalars, evaporite.params, dried)
    scalars = mix(scalars, seabed.params, seafloor)
    scalars = mix(scalars, pigment.params, grown)
    scalars = mix(scalars, ice.params, frozen)

    const roughness = scalars.x
    const grain = scalars.y
    const bump = scalars.z

    /* --- the eroded detail -------------------------------------------------- */

    /*
     * Everything finer than the macro band, read against the slope it lies on.
     *
     * `fall` is the running slope in meters per meter along the body-fixed
     * axes: the landform's own, from the mesh normal against the radial, and
     * then each band's added as it is drawn — scaled as the shading will see
     * it, by the deposit's bump and nothing on water. Three things read it.
     *
     * **The roughness is damped by it.** Each octave's amplitude is divided by
     * `1 + |fall|² / tan²(repose)` — Quílez's accumulation, in slopes rather
     * than in noise units, so an octave keeps half its strength at the angle
     * of repose and nearly all of it on the flat. Erosion takes the texture
     * off a slope and leaves it on the ground the slope runs down to, and the
     * gradient each fetch already carries is the whole cost: one add an
     * octave.
     *
     * **The gullies run down it.** See `stripes` in `noiseNodes.ts`; each
     * octave's stripes follow the slope the coarser one left, so the fine
     * gullies bend into the coarse ones the way rills feed a gully. `fall`
     * is the landform's gradient, which is the fall line wherever the ground
     * drains in a straight line; a drainage segment's own direction is the
     * better answer near a channel, and when the material can read one it
     * replaces the landform's gradient here and nowhere else.
     *
     * **The talus settles at it.** Loose ground is not drawn steeper than the
     * angle of repose — the detail's slope is clamped where the sum would
     * exceed it — so the apron under a scarp reads as the smooth, planar fan
     * a scree slope is, under the gullied rock above. Rock steeper than the
     * angle keeps its own slope; the clamp limits what the detail adds.
     */
    const fineBands = detailBands.greaterThan(1.5)
    const bumpWeight = bump.mul(dry)
    const landSlope = up.sub(normal.div(max(dot(normal, up), float(0.2))))
    const fall = landSlope
      .add(macro.yzw.mul(0.6 * MICRO_RELIEF).mul(bumpWeight))
      .toVar()
    const reposeSquared = reposeSlope.mul(reposeSlope)
    const damping = (): Node<'float'> => {
      const across = fall.sub(up.mul(dot(fall, up)))
      return float(1).div(float(1).add(dot(across, across).div(reposeSquared)))
    }

    /*
     * The gullies: `x` how deep in a gully floor this is, for the albedo, and
     * `yzw` the slope of its walls. Their fades are their stripes' — 15.6 m
     * and 7.8 m — and the gate's, and they end at one wavelength rather than
     * the noise bands' two: a stripe is a period, and a period sampled
     * coarser than itself is a moiré where noise is only noise. The mask is
     * the slope's, eased out from the flat and the crest, and each octave's
     * mask is the coarser one's times its own, so the fine gullies keep to
     * the slopes the coarse ones cut.
     *
     * They are cut before the micro octave is laid on, so the fall line they
     * follow is the landform's: the micro octave's own slope is a few
     * hundredths, which on a plain is all the slope there is, and stripes
     * steered by it wander across the flat like a fingerprint.
     */
    /*
     * Not under water: neither the painted river nor the seabed under the
     * sheet. A gully is what running water cuts into a slope it runs over,
     * and the seabed is drawn in full and then mostly absorbed — at a
     * two-meter stance over the shore it is two thirds of the frame.
     */
    const exposed = dry.mul(oneMinus(submerged))
    const gully = vec4(0).toVar()
    const gullyFades = Array.from({ length: GULLY_OCTAVES }, (_, octave) => {
      const wavelength = GULLY_CELL / 2 ** octave / STRIPES_PER_CELL
      return oneMinus(
        smoothstep(float(wavelength * 0.25), float(wavelength), footprint),
      ).mul(gate)
    })
    If(
      fineBands
        .and(exposed.greaterThan(0))
        .and(gullyFades[0]!.greaterThan(0))
        .and(length(fall.sub(up.mul(dot(fall, up)))).greaterThan(GULLY_FLOOR)),
      () => {
        const mask = float(1).toVar()
        for (let octave = 0; octave < GULLY_OCTAVES; octave += 1) {
          const cell = GULLY_CELL / 2 ** octave
          const flowing = fall.sub(up.mul(dot(fall, up)))
          const steepness = length(flowing)
          const flat = saturate(
            steepness.sub(GULLY_FLOOR).div(GULLY_ONSET - GULLY_FLOOR),
          ).oneMinus()
          mask.mulAssign(oneMinus(flat.mul(flat)))
          // `up × flowing` is the across-slope direction at the slope's length.
          const across = cross(up, flowing).div(max(steepness, float(1e-4)))
          const point = asVector(macroOffset.add(local).mul(1 / cell))
          const whole = asVector(floor(point))
          const phasor = stripes(
            asVector(macroCell.mul(MACRO_METERS / cell).add(whole)),
            asVector(point.sub(whole)),
            asVector(across),
            uint(GULLY_SEED + octave),
          )
          /*
           * The profile is `√((1 − cos θ)/2)`, a V at the floor and a round
           * spur between — gullies cut into a slope rather than ripples on
           * it — and its slope across the fall line is `sin θ / 2q` times
           * the wall's pitch: ±1 at the floor, zero on the spur. The small
           * constant under the root rounds the V's point, which is where a
           * float decides a sign.
           */
          const depth = sqrt(
            max(oneMinus(phasor.x).mul(0.5), float(0)).add(0.01),
          )
          const weight = mask.mul(gullyFades[octave]!).mul(exposed)
          const wall = across.mul(
            phasor.y
              .div(depth.mul(2))
              .mul(weight.mul(GULLY_SLOPE * GULLY_GAIN ** octave)),
          )
          gully.addAssign(
            vec4(
              oneMinus(depth)
                .mul(weight)
                .mul(0.5 ** octave),
              wall,
            ),
          )
          fall.addAssign(wall)
        }
      },
    )

    // Meters-domain, so it stays sharp at arm's length. See `MICRO_METERS`.
    const microFade = oneMinus(
      smoothstep(float(MICRO_METERS * 0.4), float(MICRO_METERS * 2), footprint),
    )
    const micro = vec4(0).toVar()
    If(fineBands.and(microFade.greaterThan(0)), () => {
      const field = noiseFetch(
        noise,
        asVector(local.mul(float(1 / MICRO_METERS))),
      )
      micro.assign(
        vec4(field.x, field.yzw.mul(float(1 / MICRO_METERS))).mul(
          microFade.mul(damping()),
        ),
      )
      fall.addAssign(micro.yzw.mul(0.4 * MICRO_RELIEF).mul(bumpWeight))
    })
    const detail = macro.x.mul(0.6).add(micro.x.mul(0.4))
    const detailSlope = macro.yzw.mul(0.6).add(micro.yzw.mul(0.4))

    /*
     * And the grain: the band between a mesh cell and a pixel.
     *
     * Its own fade, its own domain and its own amplitude, so it is a separate
     * term from `detail` rather than two more octaves of it — `detail` is spent
     * on reflectance as well as on shape, and mottling an ocean or a dust plain
     * at nine centimeters is not the same decision as bumping it.
     */
    const grainFade = oneMinus(
      smoothstep(
        float(GRAIN_METERS * 0.3),
        float(GRAIN_METERS * 1.5),
        footprint,
      ),
    )
    const grit = vec4(0).toVar()
    If(fineBands.and(grainFade.greaterThan(0)), () => {
      const point = asVector(
        grainOrigin.add(local.mul(float(1 / GRAIN_METERS))),
      )
      let amplitude = 1 / (2 - 0.5 ** (GRAIN_OCTAVES - 1))
      let scale = 1
      for (let octave = 0; octave < GRAIN_OCTAVES; octave += 1) {
        const field = noiseFetch(noise, asVector(point.mul(scale)))
        const octaveField = vec4(
          field.x,
          field.yzw.mul(float(scale / GRAIN_METERS)),
        ).mul(damping().mul(amplitude))
        grit.addAssign(octaveField)
        fall.addAssign(
          octaveField.yzw.mul(grainFade.mul(GRAIN_RELIEF)).mul(bumpWeight),
        )
        amplitude *= 0.5
        scale *= 2
      }
      grit.mulAssign(grainFade)
    })

    /* --- what it reflects --------------------------------------------------- */

    /*
     * The compositional ramp, as a tint on whatever deposit won — and *white*
     * where a photograph already carries the composition.
     *
     * Neutralized at the tint rather than at the ramp position, which is the
     * distinction that matters here. The ramp's ends are deliberately asymmetric
     * — `{0.9, 0.93, 1.02}` against `{1.1, 1.04, 0.93}` — so its midpoint is
     * `{1, 0.985, 0.975}` rather than white, and pinning `cover.z` to 0.5 on a
     * mapped body multiplies the archive's photograph by a fixed warm tint
     * 1.25% down in luminance that `render/planet.ts` does not carry. That is a
     * step at the eight-pixel gate of the same order as the 1.7% the deposit
     * gain was tuned to reach, and in the one place this phase promises none.
     */
    const mineral = mix(mix(mineralLow, mineralHigh, cover.z), vec3(1), mapped)
    /*
     * Mottling: the detail field spent on reflectance rather than on shape, and
     * nothing at all on water.
     *
     * The fine octave is patch-local, so its phase jumps at a patch boundary —
     * invisible against ground that has its own structure, and a grid of
     * rectangles across a flat sea, which has none. A wave field is not in this
     * noise and mottling an ocean with rock grain is the one thing that would
     * make it read as wet concrete.
     */
    const mottle = float(1)
      .add(detail.mul(grain).mul(dry))
      .mul(oneMinus(gully.x.mul(GULLY_SHADE)))
    // And the one high-contrast feature an airless world has.
    const fresh = mix(float(1), freshGain, saturate(cover.x).mul(invented))

    /*
     * The published map, sampled by direction rather than by a UV attribute.
     *
     * The layout is `SphereGeometry`'s, which is what every albedo map in the
     * archive is authored against and what `buildShapeMesh` reproduces for the
     * small bodies — so the same photograph fits the sphere and the patches in
     * front of it, and a descent does not cross a color change.
     *
     * Sampled with **explicit gradients**, and the wrap is why. Longitude comes
     * out of an `atan2`, so it jumps by a whole turn along one meridian; the
     * value is right on both sides of that seam because the sampler repeats,
     * but the *derivative* the hardware infers there is enormous, which picks
     * the coarsest mip and draws the seam as a blurred stripe from pole to
     * pole. Wrapping the derivative into half a turn is exact everywhere except
     * a fragment that genuinely spans half the planet.
     */
    const mapUv = vec2(
      atan(up.z, up.x.negate()).mul(1 / (2 * Math.PI)),
      oneMinus(acos(clamp(up.y, -1, 1)).mul(1 / Math.PI)),
    )
    /*
     * And its gradients, analytically, from the *tangential* part of a
     * precise screen-space step.
     *
     * `d(up) = (I − up⊗up)·d(local)/|anchor|`, and the two texture axes follow
     * from differentiating the pair above: longitude gives
     * `(z·dx − x·dz)/(x² + z²)` and latitude `dy/√(1 − y²)`, sharing the same
     * denominator because `x² + z² = 1 − y²` on a unit vector.
     *
     * The wrap goes away with it. A `dFdx` of a longitude computed from an
     * `atan` jumps by a whole turn along one meridian, which selects the
     * coarsest mip and draws a blurred stripe from pole to pole; the analytic
     * form is continuous there because the *angle* is the thing that wrapped,
     * not its rate of change.
     */
    const horizontal = max(oneMinus(up.y.mul(up.y)), float(1e-8))
    const uvGradient = (step: Node<'vec3'>): ReturnType<typeof vec2> => {
      const along = step.sub(up.mul(dot(step, up))).div(anchorLength)
      return vec2(
        up.z
          .mul(along.x)
          .sub(up.x.mul(along.z))
          .div(horizontal)
          .mul(1 / (2 * Math.PI)),
        along.y.div(sqrt(horizontal)).mul(1 / Math.PI),
      )
    }
    // Sampled only on a mapped body. The stand-in is one white texel, and a
    // fetch with explicit gradients is legal inside a branch — but it is
    // still a fetch, on every pixel of every mapless world.
    const published = vec3(1).toVar()
    If(mapped.greaterThan(0.5), () => {
      published.assign(
        sampled(
          albedoMap,
          mapUv,
          uvGradient(dFdx(local)),
          uvGradient(dFdy(local)),
        ),
      )
    })

    /*
     * The ceiling, spent once and here.
     *
     * On a mapped body the palette holds multipliers on a photograph rather
     * than reflectances, so clamping at the palette's end would clamp the
     * multiplier and flatten every contrast the photograph has. What may not
     * exceed one is the product: a surface that reflects more than it receives
     * gains energy at every bounce and blows out to white while its neighbors
     * are correctly exposed.
     */
    const raw = color.mul(published).mul(mineral).mul(mottle).mul(fresh)
    /*
     * Ceilinged by the brightest channel, so the whole color scales together.
     *
     * A per-channel `min` is the obvious form and it does not clamp a color,
     * it *rotates* one: an evaporite whose red is over the ceiling and whose
     * blue is not comes back with its red clipped and its blue untouched, so
     * the hue slides toward gray exactly where the surface is brightest. The
     * palette's reference ceiling keeps bedrock, regolith and basalt under the
     * line by construction; the deposits above the brightest one a body can
     * reach — an evaporite at 1.9 of the reference, on the ten Saturnian and
     * Uranian moons where it lands at 1.42 — are what this catches.
     */
    const peak = max(max(raw.r, raw.g), raw.b)
    const ground = raw.mul(
      min(float(1), float(REFLECTANCE_CEILING).div(max(peak, float(1e-4)))),
    )

    /*
     * The painted water's color. Open sea — where there is no sheet — is
     * the liquid's deep color; a river is a few meters deep and shows its
     * bed through the water, so the channel is the bed tinted rather than
     * the deep color laid on.
     */
    const riverColor = mix(ground.mul(0.55), oceanColor.mul(2.2), float(0.6))
    const surfaceAlbedo = mix(
      mix(ground, oceanColor, water),
      riverColor,
      river.mul(seaSheet.add(oneMinus(seaEnabled))),
    ).mul(albedoScale)
    // Water is smooth and rock is not; the glint below is what the roughness
    // is actually spent on.
    const surfaceRoughness = mix(roughness, float(0.06), water)
    // A magma river is its own light; the sea sheet carries the glow for the
    // sea, and the painted water carries it for the channels.
    const emission = liquidGlow.mul(water)

    /* --- the shading normal ------------------------------------------------- */

    /*
     * Detail relief, as the height field's own gradient.
     *
     * The fields carry their slopes, so the shading normal is the mesh normal
     * tilted by the tangential part of the summed slope — no screen-space
     * derivative anywhere in it. Differencing the height across pixels is
     * the form the texture cannot take: a trilinear fetch is piecewise linear, so its screen difference
     * is constant across a texel and the texel grid shows through the shading
     * as a crease at arm's length. The analytic gradient is smooth where the
     * value is only continuous.
     *
     * Water gets none of it. A wave field is not in this noise, and mottling
     * a flat sea with rock grain is the one thing that would make an ocean
     * read as wet concrete.
     */
    const detailRelief = detailSlope
      .mul(float(MICRO_RELIEF))
      .add(grit.yzw.mul(float(GRAIN_RELIEF)))
      .mul(bumpWeight)
      .add(gully.yzw)
    /*
     * The talus clamp. On loose ground — a landform under the angle of
     * repose, eased off above it — the slope the detail draws may not exceed
     * the angle or the landform's own slope, whichever is steeper; what it
     * would add beyond that is taken back along the summed slope's own
     * direction, so the detail keeps its pattern and loses its steepness.
     */
    const loose = oneMinus(
      smoothstep(reposeSlope.mul(0.9), reposeSlope.mul(1.4), length(landSlope)),
    )
    const drawnSlope = landSlope.add(detailRelief)
    const drawnSteepness = max(length(drawnSlope), float(1e-4))
    const allowed = max(reposeSlope, length(landSlope))
    const settled = drawnSlope.mul(min(float(1), allowed.div(drawnSteepness)))
    const slopeOfDetail = mix(drawnSlope, settled, loose).sub(landSlope)
    const shaded = bumped(asVector(normal), asVector(slopeOfDetail))

    /* --- the light ---------------------------------------------------------- */

    const sun = normalize(sunDirection)

    /*
     * The terminator is measured against the *radial*, not the shading normal,
     * and each point carries the sun past it by its own height.
     *
     * A slope may face the sun on the far side of a planet and it is still on
     * the far side; letting the shading normal decide alone lights specks in
     * the dark, which is the classic artifact. But a hard geometric terminator
     * is wrong in the other direction: a peak of height `h` catches the sun
     * `√(2h/R)` of a radian past it, which on Luna's 22 km of relief is 0.16 —
     * six times the 0.025 an airless disk is drawn with. The sphere widens
     * its terminator by the body's whole relief, which from orbit averages
     * its peaks and valleys; the same width on every point of the ground lit
     * the whole of Mars within 6° past its terminator at up to half the sun,
     * and slopes tilted toward a sun 2.6° under the horizon burned under an
     * open exposure. Here the sun is carried past the horizon by the point's
     * own height — early for a basin under the datum — and the terminator
     * keeps the airless disk's width: a valley floor goes dark at the
     * geometric terminator, and a 20 km peak keeps the sun 6° past it. The
     * twilight on the ground is the sky's, `skylightLeft` below.
     */
    const incidence = dot(up, sun)
    const pastHorizon = altitude
      .abs()
      .mul(2)
      .div(max(bodyRadius, float(1)))
      .sqrt()
      .mul(altitude.sign())
    const daylight = smoothstep(
      float(-BEAM_TERMINATOR),
      float(BEAM_TERMINATOR),
      incidence.add(pastHorizon),
    )

    // Lunar-Lambert. Lommel-Seeliger normalized so head-on gives 1, blended
    // toward Lambert by however much air there is over the surface.
    const mu0 = max(dot(shaded, sun), float(0))
    const mu = max(dot(shaded, view), float(0.05))
    // Normalized so head-on illumination and view give 1; the `sign` is a guard
    // that zeroes it where there is no light rather than a term. Identical to
    // `render/planet.ts`, because the two have to agree across the seam a
    // descent crosses.
    const lommel = mu0.div(mu0.add(mu)).mul(2)
    const photometric = mix(mu0, lommel.mul(mu0.sign()), lunarLambert)

    // Sea-level units about the body's center, for the air: `anchor + local`
    // is the point and `anchor + eyeLocal` the eye, both body-fixed, and the
    // half-meter float32 keeps at this scale is nothing to a column of air.
    // The direct beam arrives through the column the table holds for this
    // point's altitude and sun — reddened and dimmed as the sun drops, white
    // on an airless world — as the sphere's does, from the same table.
    const pointUnits = anchor.add(local).div(bodyRadius)
    const eyeUnits = anchor.add(eyeLocal).div(bodyRadius)
    // The star's light as it is above the air, which the skylight and the
    // in-scatter are made of; the beam alone crosses the column.
    const dayColor = sunColor.mul(sunIntensity)
    // Less what stands in front of the sun: the sphere's product.
    const reach = sunReach({
      horizon: daylight,
      eclipse: eclipseReach(shade, pointUnits),
      rings: ringReach(shade, pointUnits),
      clouds: cloudSunlight(positionWorld),
    })
    const sunlight = dayColor
      .mul(sunThrough(air, pointUnits, sun))
      .mul(reach.beam)

    /*
     * Skylight, which on a body with air is most of what lights a shadow — and
     * it is taken **out of** the direct beam rather than added beside it.
     *
     * That is conservation and it is also the only way the two halves of a
     * descent agree. Light scattered into the sky is light that did not arrive
     * along the sun ray, so a surface under air receives about as much in total
     * as one without it; added on top instead, the streamed ground came out 15%
     * brighter than the photograph of the same planet, measured either side of
     * the eight-pixel gate on Mars — a step at the switch, in the one place
     * this phase promises there is none.
     *
     * A hemisphere rather than a direction, so it keys off how much sky the
     * point can see — for a heightfield, how radial its normal is — and off the
     * sun still being up. The atmosphere shell in front of the terrain already
     * carries the inscatter between the camera and the ground; what it cannot
     * do is put light *on* the ground.
     */
    // Capped at one: the fraction comes out of the beam, and over one it is
    // a negative beam.
    const diffuse = min(skyStrength.mul(SKY_FRACTION), 1)
    const skyView = saturate(dot(shaded, up)).mul(0.5).add(0.5)
    /*
     * Past a few of Earth's columns the fraction is the whole beam and only
     * the tables know what the sky delivers: under Titan's four optical
     * depths the zenith is 1.4% of white and the beam e^−4.3 of itself, so a
     * ground lit by the authored tan at a third of the sun stands cream under
     * a near-black sky. There the sky is the marched zenith over the ground
     * (`skyOverhead`), the irradiance of a uniform sky over π, which a sky
     * that deep is (`deepSky`). That sky is not taken out of the beam: it is
     * the tables' own light rather than a share of the beam's, and the beam
     * already arrives through the tables' extinction. Taken out as well, the
     * fraction leaves the ground no sun and no shading from it.
     */
    const deep = deepSky(skyStrength)
    const direct = surfaceAlbedo
      .mul(photometric)
      .mul(daylight)
      .mul(sunlight)
      .mul(oneMinus(diffuse.mul(oneMinus(deep))))
    const thin = skyColor
      .mul(diffuse)
      .mul(skyView)
      .mul(skylightLeft(incidence, 0.25))
      .mul(dayColor)
    const ambient = mix(thin, skyOverhead.mul(skyView), deep)
      // The sky is lit from past the air, so what stands there dims it too.
      .mul(reach.above)
      // A crater floor sees half the sky a plain does, including Enhanced's
      // visibility fill. Photographic views retain only the scattered light.
      .add(skyView.mul(visibilityAmbient))
    const indirect = surfaceAlbedo.mul(ambient)

    /*
     * Sun-glint on water: Fresnel, two lobes, and the *radial* rather than the
     * shaded normal.
     *
     * The same three facts `render/planet.ts` spends on an ocean seen from
     * orbit. Water reflects 2% head-on and nearly everything at grazing
     * incidence, so the glint is modest under a high sun and a blown sheet
     * toward the limb; two lobes because a single tight exponent reads as a
     * chrome ball and the wide skirt is most of what the eye calls "sea"; and
     * the radial normal because the wave field is not in any of this geometry.
     */
    const half = normalize(sun.add(view))
    const facing = max(dot(view, half), float(0))
    const fresnel = float(0.02).add(pow(oneMinus(facing), 5).mul(0.98))
    const lobe = max(dot(up, half), float(0))
    const sharpness = float(2).div(
      max(surfaceRoughness.mul(surfaceRoughness), float(1e-4)),
    )
    const glint = pow(lobe, sharpness)
      .add(pow(lobe, sharpness.div(16)).mul(0.32))
      .mul(fresnel)
      .mul(water)
      .mul(daylight)

    /*
     * Aerial perspective: the ground seen through its own air.
     *
     * The atmosphere shell in front of the terrain is a back-side sphere, so it
     * only survives the depth test **outside** the planet's silhouette —
     * everything the air does between the camera and the ground has to happen
     * here, which is the same reason `render/planet.ts` carries this term for
     * the disk. The same march through the same tables (`air.ts`), because
     * the two are the same body and the gate between them is one pixel of
     * relief, and because the sky the shell draws at the horizon is what the
     * far ground has to fade into: fifty kilometers of desert veiled 27%
     * toward an authored haze color, where the path's transmittance is 0.22,
     * meets a gray-white horizon in a hard line.
     */
    const marched = airToward(air, eyeUnits, pointUnits, sun)
    const surface = direct.add(indirect).add(sunlight.mul(glint)).add(emission)
    const lit = surface
      .mul(marched.transmittance)
      .add(
        marched.inscatter.mul(dayColor).mul(ATMOSPHERE_GAIN).mul(reach.above),
      )
    /*
     * The bake: mode 1 is the reflectance alone; mode 2 is the sphere's
     * normal-map record — the mesh normal's components along geographic east
     * and north in RG as `x / 2 + 1/2`, and the sea mask in B, which is the
     * layout `render/planet.ts` reads the archive's map in, so the disk
     * decodes a bake and a photograph through one path. The half-up encoding
     * is not only for symmetry with the archive: a signed channel does not
     * survive the material's output stage — measured through the harness,
     * a north of −0.19 read back as zero from a float target — and half the
     * relief is downhill. Two passes rather than the mask in the
     * reflectance's alpha lane, because an opaque node material writes an
     * alpha of one whatever the opacity node says — measured as a mask of
     * 1.0 over every face of the first bake, and a sphere that was all sea.
     *
     * The frame is the sphere's own. The spin axis is +Y in body-fixed axes,
     * north is the axis with its radial part removed, and east is north × up
     * — the same three lines `planet.ts` builds from `normalWorld` and the
     * rotated axis, so a slope written here is read back in the frame it was
     * measured in. Degenerate at the two poles, where the sphere's frame is
     * too. The slope is the *mesh* normal's rather than the bumped one's: at
     * a texel of kilometers every detail octave has faded to nothing, and the
     * sphere's own exaggeration is applied where it reads. Under the sea the
     * mesh is the seabed and the sea is flat, so the mask zeroes the slope.
     */
    const seaMask = max(flat, river)
    const bakeNorth = normalize(vec3(0, 1, 0).sub(up.mul(up.y)))
    const bakeEast = cross(bakeNorth, up)
    const bakeSlope = vec2(dot(normal, bakeEast), dot(normal, bakeNorth)).mul(
      oneMinus(seaMask),
    )
    const baked = mix(
      mix(ground, riverColor, river),
      vec3(bakeSlope.mul(0.5).add(0.5), seaMask),
      saturate(bakeMode.sub(1)),
    )
    return mix(reach.shown(lit, sunIntensity), baked, saturate(bakeMode))
  })()

  return {
    material,
    sunDirection,
    sunColor,
    sunIntensity,
    air,
    shade,
    albedoScale,
    setPixelAngle(radians, displayRadians = radians) {
      pixelAngle.value = radians
      displayPixelAngle.value = displayRadians
    },
    setPalette(palette, datumRadius) {
      write(rock, palette.rock)
      write(regolith, palette.regolith)
      write(basalt, palette.basalt)
      write(sand, palette.sand)
      write(evaporite, palette.evaporite)
      write(ice, palette.ice)
      write(seabed, palette.seabed)
      write(pigment, palette.pigment)
      paint(mineralLow, palette.mineralLow)
      paint(mineralHigh, palette.mineralHigh)
      freshGain.value = palette.freshGain
      lunarLambert.value = palette.lunarLambert
      bodyRadius.value = datumRadius
      aeolian.value = palette.aeolian
      evaporitic.value = palette.evaporitic
      repose.value = palette.repose
      maxElevation.value = palette.maxElevation
      seaEnabled.value = palette.seaLevel === null ? 0 : 1
      seaDatum.value = palette.seaLevel ?? 0
      seaSheet.value = palette.sheet
      paint(oceanColor, palette.oceanColor)
      paint(liquidGlow, palette.liquid?.glow ?? BLACK_RGB)
      paint(skyColor, palette.skyColor)
      skyStrength.value = palette.airThickness
      reposeSlope.value = Math.tan(Math.acos(1 - palette.repose))
    },
    setQuality(ground) {
      const bands = groundBandsFor(ground)
      if (detailBands.value !== bands) detailBands.value = bands
    },
    setBakeMode(mode) {
      bakeMode.value = mode
    },
    setAlbedoMap(map, hasMap) {
      /*
       * The **key** decides whether a body is mapped; the texture only supplies
       * the pixels. Two predicates was one predicate too many: `texturesFor`
       * returns `NO_TEXTURES` for a key with no manifest entry, so a body that
       * gained a key before its asset shipped had the palette calling it mapped
       * — white reference, deposit ratios at one — while this called it
       * unmapped and switched the invented cover and the ocean back on. A white
       * planet with invented maria on it, and the sphere beside it drawing
       * something else again.
       */
      albedoMap.value = map ?? BLANK
      mapped.value = hasMap ? 1 : 0
    },
    setSlopeTable(table) {
      slopeTable.set(table)
    },
  }
}

/**
 * One octave of the macro band at a point on the ground: `latticeNoise` at
 * `2^octave` cells a `MACRO_METERS` cell, the value in `x` and its gradient
 * per meter in `yzw`. `cell` and `offset` are a wearer's `macroCell` and
 * `macroOffset`; the octave's whole cells are the anchor's times its scale
 * plus the floor of a small number, so no lattice decision is taken on a
 * planetary-sized float.
 */
export function macroOctave(
  cell: Vector,
  offset: Vector,
  local: Vector,
  octave: number,
): Field {
  const scale = 2 ** octave
  const point = asVector(offset.add(local).mul(scale / MACRO_METERS))
  const whole = asVector(floor(point))
  const field = asField(
    latticeNoise(
      asVector(cell.mul(scale).add(whole)),
      asVector(point.sub(whole)),
    ),
  )
  return asField(vec4(field.x, field.yzw.mul(scale / MACRO_METERS)))
}

/**
 * One body-fixed coordinate reduced into the grain field's own period.
 *
 * In grain wavelengths, so the shader adds `positionLocal / GRAIN_METERS` to it
 * directly. See `GRAIN_PERIOD` in `render/terrain.ts` for why the reduction has
 * to happen on this side of the uniform.
 */
export function grainWrap(meters: number): number {
  const cycles = meters / GRAIN_METERS
  return cycles - Math.floor(cycles / GRAIN_PERIOD) * GRAIN_PERIOD
}

/**
 * A texture read with explicit gradients, as a color.
 *
 * `TextureNode.sample` and `.grad` each return a `TextureNode` and each are
 * *typed* as returning the base `Node`, so chaining them loses both the second
 * method and the swizzle at the end. Re-narrowed once here rather than three
 * casts at the call site.
 */
function sampled(
  map: TextureLike,
  uvNode: ReturnType<typeof vec2>,
  dx: ReturnType<typeof vec2>,
  dy: ReturnType<typeof vec2>,
): ReturnType<typeof vec3> {
  const node = map.sample(uvNode) as unknown as TextureLike
  return (node.grad(dx, dy) as unknown as TextureLike)
    .rgb as unknown as ReturnType<typeof vec3>
}

type TextureLike = TextureNode

/** One deposit's uniforms: what it reflects, and how it takes the light. */
function deposit(): Deposit {
  return {
    albedo: uniform(new Color(1, 1, 1)),
    params: uniform(new Vector3(1, 0, 0)),
  }
}

interface Deposit {
  readonly albedo: UniformNode<'color', Color>
  readonly params: UniformNode<'vec3', Vector3>
}

function write(into: Deposit, from: SurfaceMaterial): void {
  paint(into.albedo, from.albedo)
  into.params.value.set(from.roughness, from.grain, from.bump)
}

/**
 * One palette color into one uniform.
 *
 * Spelled out, each of these names its field three times, which is the shape a
 * `skyColor.b` pasted into the `oceanColor` block type-checks through and then
 * reads as an art choice rather than as a bug.
 */
export function paint(into: { value: Color }, from: LinearRgb): void {
  into.value.setRGB(from.r, from.g, from.b)
}

/**
 * Half-width of the direct beam's terminator on the ground, in cosine of the
 * incidence: the airless disk's, which covers the sun's half degree and the
 * air's refraction. A point's own height carries the beam past it.
 */
export const BEAM_TERMINATOR = 0.025

/**
 * How much of the light under a full atmosphere arrives from the sky rather
 * than along the sun ray, at `airThickness` 1.
 *
 * A third is the diffuse fraction of a clear terrestrial noon; it rises toward
 * one under overcast, which is a state this model does not carry. Scaled by
 * `airThickness` so Mars's dust, at 0.57, gives 19% and Luna's absent air
 * gives none.
 */
export const SKY_FRACTION = 0.33

/**
 * How far a ground or a sea under `skyStrength` of Earth's columns takes its
 * sky from the marched zenith (`skyOverhead`) instead of the authored tint:
 * none under `LIMB_OWN_FROM`, all past `LIMB_OWN_TO`, the same columns over
 * which the limb's lift leaves a haze to its own ring.
 */
export function deepSky(skyStrength: Node<'float'>): Node<'float'> {
  return smoothstep(float(LIMB_OWN_FROM), float(LIMB_OWN_TO), skyStrength)
}

/*
 * A one-pixel white stand-in, so a body with no map runs the identical graph.
 *
 * The alternative is a branch on whether a texture exists, which is a second
 * pipeline for the same material — and a whole-disk selection is several
 * hundred patches through one of them.
 *
 * **Filtered, and that is load-bearing.** `DataTexture` defaults to
 * `NearestFilter` both ways, and the WGSL builder treats nearest-both-ways as
 * *unfilterable*: it binds the texture with no sampler and reads it with
 * `textureLoad`. The gradient sample `sampled` emits has no such path — it
 * names `<texture>_sampler` unconditionally — so against the default stand-in
 * the fragment stage references a binding that was never declared, Tint
 * refuses the module, and the ground of every mapless body streams 706 patches
 * into a black frame. A published map is loaded linear, which is why mapped
 * bodies never showed it, and why the boot warm-up — which compiles against
 * this stand-in — was compiling a pipeline that could not build.
 * `materials.gpu.test.ts` holds the stand-in and a real map to the same WGSL.
 */
const BLANK = /*@__PURE__*/ (() => {
  const map = new DataTexture(
    new Uint8Array([255, 255, 255, 255]),
    1,
    1,
    RGBAFormat,
  )
  map.magFilter = LinearFilter
  map.minFilter = LinearFilter
  map.needsUpdate = true
  return map
})()

export const BLACK_RGB: LinearRgb = { r: 0, g: 0, b: 0 }
