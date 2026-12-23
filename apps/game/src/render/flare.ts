import { sensorRadiance, stagedLight } from './radiance.ts'
import {
  AddEquation,
  Color,
  CustomBlending,
  Group,
  Mesh,
  MeshBasicNodeMaterial,
  OneFactor,
  type PerspectiveCamera,
  PlaneGeometry,
  Vector2,
  Vector3,
  ZeroFactor,
} from 'three/webgpu'
import {
  abs,
  clamp,
  dot,
  exp,
  float,
  length,
  mix,
  oneMinus,
  pow,
  smoothstep,
  uniform,
  uv,
  vec3,
} from 'three/tsl'
import { type Lens, saturate, verticalFov } from '@inertialref/rendering'
import { asVector } from './noiseNodes.ts'
import {
  edgeFade,
  type FlareDisk,
  type FlareOccluder,
  type FlareVisibility,
  GHOST_DISK_LIMIT,
  ghostCover,
  ghostPosition,
} from './flareMath.ts'

/*
 * The lens flare: the camera admitting it is a camera.
 *
 * `docs/design/art.md` § the lens names this directly — "diffraction spikes,
 * ghosting, and a real point-spread function around a star ... It is a lens" —
 * and every reference photograph in `design/inspiration/` carries the
 * signature: a bloomed core, a streak, and iris ghosts strung along the line
 * from the star's image through the frame's center, because that line is the
 * axis of symmetry of the optics. The red ring in the ISS sunset frame is the
 * classic aperture ghost, mirrored past center.
 *
 * Screen-space sprites in camera space, not a post pass: the elements are
 * quads parented to a group that is snapped onto the camera every frame, so
 * they cost a handful of draws with no readback and no extra render target.
 * Occlusion is analytic (`flareMath.ts`) — the scene description already
 * knows where every limb is, which is why this can fade *smoothly* as the
 * star sets, something a depth-buffer test answers with a pop.
 *
 * Everything renders additively with depth ignored: a flare happens inside
 * the lens, in front of everything, including the planet that is eclipsing
 * its source — that is why the ISS photographs show ghosts hanging over the
 * dark Earth.
 */

/** How far in front of the camera the quads sit. Arbitrary; depth is ignored. */
const PLANE = 20

/**
 * Where the occluder's limb sits in the corona quad's UV circle: the quad is
 * `CORONA_SPAN`× the disk's diameter, so the limb is at `1/CORONA_SPAN`.
 */
const CORONA_SPAN = 1.9
const CORONA_LIMB = 1 / CORONA_SPAN

/** 0 on the star's image, 1 once a ghost is clear of its glare. */
function smoothFade(distance: number): number {
  const t = Math.min(1, Math.max(0, (distance - 0.08) / (0.3 - 0.08)))
  return t * t * (3 - 2 * t)
}

type ElementKind = 'glow' | 'streak' | 'disc' | 'ring' | 'corona' | 'anamorphic'

interface ElementSpec {
  readonly kind: ElementKind
  /** Position on the sun→center axis; see `ghostPosition`. */
  readonly t: number
  /** Size as a fraction of the frame's height. */
  readonly size: number
  /** Tint applied on top of the star's color. */
  readonly tint: readonly [number, number, number]
  /** Radiance multiplier. The glow is authored into HDR headroom on purpose. */
  readonly gain: number
}

/*
 * The recipe. Tints are the classic coating colors — teal and magenta from
 * anti-reflective coatings, the warm ring from the aperture — kept faint: a
 * flare the eye reads as "photograph" is one it barely notices.
 */
const ELEMENTS: readonly ElementSpec[] = [
  // Tuned on the extended-range path, where the tone curve lifts highlights
  // into the display's headroom: what reads as restrained on an SDR capture
  // was a furnace on an EDR display, which is where these were re-metered.
  { kind: 'glow', t: 0, size: 0.24, tint: [1, 1, 1], gain: 1.1 },
  { kind: 'streak', t: 0, size: 1.0, tint: [1, 0.95, 0.9], gain: 0.16 },
  { kind: 'disc', t: 0.38, size: 0.05, tint: [0.5, 0.9, 0.85], gain: 0.22 },
  { kind: 'disc', t: 0.62, size: 0.034, tint: [0.95, 0.6, 0.85], gain: 0.18 },
  { kind: 'disc', t: 0.85, size: 0.08, tint: [0.55, 0.75, 0.95], gain: 0.12 },
  { kind: 'disc', t: -0.28, size: 0.045, tint: [1, 0.8, 0.55], gain: 0.15 },
  { kind: 'ring', t: 1.42, size: 0.26, tint: [1, 0.45, 0.4], gain: 0.08 },
]

interface FlareElement {
  readonly spec: ElementSpec
  readonly mesh: Mesh
  readonly tint: { value: Color }
  readonly intensity: { value: number }
}

/**
 * Which way the star lies from the occluder, in the corona quad's own axes,
 * and how one-sided that makes the ring.
 *
 * Only the corona reads these; the other kinds never put them in their node
 * graph, so their WGSL is unchanged and the pipeline count does not move.
 */
interface CoronaAim {
  readonly sunward: { value: Vector2 }
  readonly asymmetry: { value: number }
}

/**
 * One element's material: a radial profile carried entirely in `colorNode`,
 * added onto the frame. Every element of a kind generates the same WGSL, so
 * the seven quads compile at most four pipelines.
 */
function elementMaterial(kind: ElementKind): {
  material: MeshBasicNodeMaterial
  tint: { value: Color }
  intensity: { value: number }
  aim: CoronaAim
} {
  const tint = uniform(new Color(1, 1, 1))
  const intensity = uniform(0)
  const sunward = uniform(new Vector2(1, 0))
  const asymmetry = uniform(0)

  const centered = uv().sub(0.5).mul(2)
  const r = length(centered)
  const tinted = asVector(tint)

  let profile
  let color
  switch (kind) {
    case 'glow': {
      profile = exp(r.mul(-7))
        .add(exp(r.mul(-2.6)).mul(0.05))
        .mul(oneMinus(smoothstep(float(0.8), float(1), r)))
      color = tint
      break
    }
    case 'streak': {
      const across = abs(centered.y).mul(30)
      const along = oneMinus(smoothstep(float(0), float(1), abs(centered.x)))
      profile = exp(across.negate()).mul(pow(along, 3))
      color = tint
      break
    }
    case 'anamorphic': {
      const across = abs(centered.y)
      const along = abs(centered.x)
      profile = exp(across.mul(-120))
        .add(exp(across.mul(-25)).mul(0.08))
        .mul(exp(along.mul(-3)))
        .mul(oneMinus(smoothstep(0.82, 1, along)))
      color = mix(
        vec3(0.22, 0.46, 1.15),
        vec3(1.5, 0.83, 0.3),
        exp(along.mul(-12)),
      ).mul(tinted)
      break
    }
    case 'disc': {
      // An iris ghost: a soft disk whose rim runs warm — the chromatic
      // fringing real coatings leave on out-of-focus apertures.
      profile = oneMinus(smoothstep(float(0.3), float(0.95), r))
      color = tinted.mul(
        mix(
          vec3(1),
          vec3(1.3, 0.75, 0.6),
          smoothstep(float(0.5), float(0.95), r),
        ),
      )
      break
    }
    case 'ring': {
      // The aperture ghost: a hollow ring, red outside and blue inside, like
      // the one hanging above the limb in the ISS sunset reference — which is
      // a smudge, not a drawn circle, so both edges stay wide and soft.
      profile = smoothstep(float(0.3), float(0.8), r).mul(
        oneMinus(smoothstep(float(0.8), float(1), r)),
      )
      color = tinted.mul(
        mix(
          vec3(0.6, 0.75, 1.3),
          vec3(1.4, 0.6, 0.5),
          smoothstep(float(0.62), float(0.95), r),
        ),
      )
      break
    }
    case 'corona': {
      /*
       * The star's own light around an occulting limb.
       *
       * Not a ghost: this one is anchored on the *body*, sized to its disk,
       * and it is the only thing on screen during a total eclipse — the
       * occluder's night side is by definition unlit, so without it the
       * signature shot of any transit is a hole. The quad is 1.9× the disk, so
       * the limb sits at r = 0.526 and everything inside it stays dark, which
       * is what makes the silhouette read.
       */
      const outside = r.sub(CORONA_LIMB).max(0)
      /*
       * One-sided until the alignment closes, and that is the shot.
       *
       * A ring drawn evenly all the way round is only right at *exact*
       * totality. Measured on the reference's own frames, its glow is plainly
       * banked toward the star through the whole approach — spilling over the
       * upper-left limb at f264, still brightest there at f272 — and a uniform
       * annulus reads as a graphic rather than as light bending past a body.
       * `asymmetry` is how far off-center the star sits as a fraction of the
       * occluder's own radius, so this term vanishes on its own at alignment
       * and no script has to remember to turn it off.
       *
       * The floor is 0.18 rather than 0: the far limb of a real eclipse is not
       * black, and a term that reaches zero puts a hard seam across the ring
       * exactly where the eye is looking for the silhouette's edge.
       */
      // `centered / max(r, eps)` rather than `normalize(centered)`: the quad's
      // exact center is the zero vector, `normalize` of that is 0/0, and the
      // NaN is not killed by the radial gate below — `0 * NaN` is NaN, and
      // `mix(1, NaN, 0)` is NaN too, so an additive quad would stamp it into
      // the frame at the middle of the silhouette.
      const sunDot = dot(centered.div(r.max(1e-6)), sunward)
      const banked = mix(
        float(1),
        clamp(sunDot, float(0), float(1)).mul(0.82).add(0.18),
        clamp(asymmetry, float(0), float(1)),
      )
      profile = smoothstep(
        float(CORONA_LIMB - 0.035),
        float(CORONA_LIMB + 0.006),
        r,
      )
        .mul(exp(outside.mul(-11)).add(exp(outside.mul(-3.4)).mul(0.42)))
        .mul(oneMinus(smoothstep(float(0.82), float(1), r)))
        .mul(banked)
      color = tint
      break
    }
  }

  // An overlay: the quads hang twenty meters in front of the lens, and the
  // sensor must not take that for the distance of the sky behind the Sun.
  const material = sensorRadiance(new MeshBasicNodeMaterial(), true)
  // Staged under Enhanced, unlike the disk: the ghosts were authored at the
  // calibration, and a sunset that opens the camera by three stops would
  // otherwise brighten every one of them eightfold.
  material.colorNode = color.mul(profile).mul(intensity).mul(stagedLight)
  material.transparent = true
  /*
   * Additive in color, and **silent in alpha** — not `AdditiveBlending`.
   *
   * three's additive preset blends alpha (One, One), so every flare quad
   * stamps +1 into the framebuffer's alpha channel. The color math is
   * unaffected — the scene render target is tone-mapped and blitted by RGB —
   * but on the extended path that alpha survives into the `rgba16float`
   * canvas, and Chrome's premultiplied compositing turns each quad's alpha
   * footprint into a visible brightness step: hard rectangles exactly at the
   * quad edges, worst on an EDR display where the compositor's
   * un-premultiply actually divides by it. The profiles were never the
   * problem; the alpha was. Zero/One leaves dst alpha exactly as the scene
   * wrote it.
   */
  material.blending = CustomBlending
  material.blendEquation = AddEquation
  material.blendSrc = OneFactor
  material.blendDst = OneFactor
  material.blendEquationAlpha = AddEquation
  material.blendSrcAlpha = ZeroFactor
  material.blendDstAlpha = OneFactor
  material.depthTest = false
  material.depthWrite = false
  return { material, tint, intensity, aim: { sunward, asymmetry } }
}

export interface LensFlare {
  readonly group: Group
  update(
    camera: PerspectiveCamera,
    /** Where the glare stands: `StarGlare.glare`, on what is seen of the star. */
    sunWorld: { readonly x: number; readonly y: number; readonly z: number },
    starColor: { readonly r: number; readonly g: number; readonly b: number },
    /** Apparent brightness of the star, 0..1 within the scene. */
    brightness: number,
    /** Angular radius of the disk, radians — a close star blooms wider. */
    angularRadius: number,
    occlusion: FlareVisibility,
    /**
     * How much of the artifact stack the lens is showing, 0..1. The flight
     * camera is 1. Each script chooses its coating response; the title
     * sequence keeps a clean lens so ghosts do not cross its composition.
     */
    artifacts: number,
    /**
     * Whether an eclipse may draw its corona, 0..1 — a scripted effect drive
     * (`CinematicEffects.corona`) rather than a property of the geometry.
     *
     * Zero is the default everywhere, and the ring's absence is not a missing
     * feature: at planetarium and menu ranges the physical corona is a fraction
     * of a degree past the limb, where this one is authored at `CORONA_SPAN`
     * times the disk because it exists to read from the back of a cinema. Any
     * camera that wandered onto a body's anti-sun line got a gold halo across
     * the whole frame in a mode that had never asked for an eclipse.
     */
    coronaDrive: number,
    /**
     * The lens the frame is composed through — `engine.lens`.
     *
     * Not `camera.fov`, which is a second opinion: the quads are placed at a
     * fixed camera-space depth and sized by `tan(fov/2)`, so a lens the host
     * has changed and this has not puts the ghost chain somewhere other than on
     * the line through frame center — which is the one thing the whole artifact
     * stack is. A default here would be worst exactly where it fires, on a
     * camera that is not a `PerspectiveCamera` and therefore least like the
     * picture any fixed angle describes.
     */
    lens: Lens,
    /** Enhanced and calibrated scripts own the analytic core; photographs use the PSF. */
    natural?: boolean,
    /** Explicit coating streak, anchored to the same real star and visibility. */
    anamorphicDrive?: number,
    /** Gain on the analytic solar glow alone, independent of coating artifacts. */
    coreGain?: number,
    /**
     * Every drawn body, as the visibility test sees them: a ghost fades
     * where it lands on one's disk (`ghostCover`).
     */
    occluders?: readonly FlareOccluder[],
  ): void
  dispose(): void
}

export function createLensFlare(): LensFlare {
  const group = new Group()
  group.visible = false
  // The quads live at fixed camera-space depth with depth testing off; what
  // keeps them out of the opaque pass's way is draw order alone.
  group.renderOrder = 10

  const quad = new PlaneGeometry(1, 1)
  const elements: FlareElement[] = ELEMENTS.map((spec) => {
    const { material, tint, intensity } = elementMaterial(spec.kind)
    const mesh = new Mesh(quad, material)
    mesh.frustumCulled = false
    mesh.renderOrder = 10
    group.add(mesh)
    return { spec, mesh, tint, intensity }
  })

  const coronaParts = elementMaterial('corona')
  const corona = new Mesh(quad, coronaParts.material)
  corona.frustumCulled = false
  corona.renderOrder = 10
  group.add(corona)

  const anamorphicParts = elementMaterial('anamorphic')
  const anamorphic = new Mesh(quad, anamorphicParts.material)
  anamorphic.name = 'anamorphic-sun-streak'
  anamorphic.frustumCulled = false
  anamorphic.renderOrder = 10
  anamorphic.visible = false
  group.add(anamorphic)

  const projected = new Vector3()
  const view = new Vector3()
  const occluderNdc = new Vector3()
  const bodyView = new Vector3()
  const bodyNdc = new Vector3()
  const disks: FlareDisk[] = []

  return {
    group,
    update(
      camera,
      sunWorld,
      starColor,
      brightness,
      angularRadius,
      occlusion,
      artifacts,
      coronaDrive,
      lens,
      natural = true,
      anamorphicDrive = 0,
      coreGain = 1,
      occluders = [],
    ) {
      // Behind test in view space; NDC alone cannot tell front from back.
      view
        .set(sunWorld.x, sunWorld.y, sunWorld.z)
        .applyMatrix4(camera.matrixWorldInverse)
      const behind = view.z >= 0

      projected.set(sunWorld.x, sunWorld.y, sunWorld.z).project(camera)
      const fade = behind ? 0 : edgeFade(projected.x, projected.y)
      const strength = occlusion.visibility * fade * (0.35 + 0.65 * brightness)

      /*
       * The corona survives the test that hides everything else. Visibility is
       * *zero* at totality, which is precisely when the ring is the shot —
       * gating the whole group on `strength` is what used to leave a total
       * eclipse as an unlit disk on an empty starfield.
       */
      const eclipse = behind || coronaDrive <= 0.002 ? null : occlusion.eclipse
      const coronaStrength =
        eclipse === null
          ? 0
          : coronaDrive * eclipse.depth * fade * (0.35 + 0.65 * brightness)

      if (strength < 0.003 && coronaStrength < 0.003) {
        group.visible = false
        return
      }

      group.visible = true
      group.position.copy(camera.position)
      group.quaternion.copy(camera.quaternion)

      const tanHalf = Math.tan(verticalFov(lens) / 2)
      const aspect = camera.aspect ?? 1
      const frameHeight = 2 * tanHalf * PLANE

      /*
       * The bodies on screen as disks, for the ghosts to fade on where they
       * land (`ghostCover`). A body the eye stands on or skims is left out:
       * past `GHOST_DISK_LIMIT` its edge is the horizon, not a limb. Under
       * the clean coating every ghost is at nothing, and so is the
       * projection of every body for them.
       */
      disks.length = 0
      if (artifacts > 0)
        for (const body of occluders) {
          if (body.radius <= 0) continue
          bodyView
            .set(body.position.x, body.position.y, body.position.z)
            .applyMatrix4(camera.matrixWorldInverse)
          if (bodyView.z >= 0) continue
          const distance = bodyView.length()
          const angle = Math.asin(Math.min(1, body.radius / distance))
          if (angle > GHOST_DISK_LIMIT) continue
          bodyNdc
            .set(body.position.x, body.position.y, body.position.z)
            .project(camera)
          disks.push({
            x: bodyNdc.x * aspect,
            y: bodyNdc.y,
            radius: Math.tan(angle) / tanHalf,
          })
        }
      // A star that subtends real angle blooms wider than a point: the glow
      // tracks the disk so a close pass reads as approaching a *sun*, not a
      // lamp.
      const bloom = 1 + Math.min(3, angularRadius * 30)
      anamorphic.visible = anamorphicDrive > 0 && strength > 0
      anamorphic.position.set(
        projected.x * tanHalf * aspect * PLANE,
        projected.y * tanHalf * PLANE,
        -PLANE,
      )
      anamorphic.scale.set(frameHeight * aspect * 2.5, frameHeight * 0.18, 1)
      anamorphicParts.intensity.value =
        saturate(anamorphicDrive) * strength * 0.75
      anamorphicParts.tint.value.setRGB(starColor.r, starColor.g, starColor.b)

      if (eclipse === null || coronaStrength < 0.003) {
        coronaParts.intensity.value = 0
      } else {
        occluderNdc
          .set(eclipse.position.x, eclipse.position.y, eclipse.position.z)
          .project(camera)
        corona.position.set(
          occluderNdc.x * tanHalf * aspect * PLANE,
          occluderNdc.y * tanHalf * PLANE,
          -PLANE,
        )
        // Sized to the occluder's own disk, so the ring lands on its limb
        // wherever the body is and however big it looks.
        const discRadius =
          Math.atan(eclipse.radius / Math.max(eclipse.distance, 1e-6)) * PLANE
        const span = discRadius * 2 * CORONA_SPAN
        corona.scale.set(span, span, 1)
        /*
         * Where the star sits relative to the limb, in the quad's own axes.
         *
         * NDC spans −1..1 on both axes while the frame is `aspect` wider than
         * tall, so the x component has to be stretched before the direction
         * means anything on screen — the same correction `warpEffects.ts` makes
         * for its streak angle. Expressed in occluder radii, so `asymmetry`
         * reads 0 at alignment and 1 when the star is a full radius off, which
         * is what makes the banking fade out on its own.
         */
        const offX = (projected.x - occluderNdc.x) * aspect
        const offY = projected.y - occluderNdc.y
        const offset = Math.hypot(offX, offY)
        const radiusNdc = discRadius / (tanHalf * PLANE)
        if (offset > 1e-6) {
          coronaParts.aim.sunward.value.set(offX / offset, offY / offset)
        }
        coronaParts.aim.asymmetry.value = Math.min(
          1,
          offset / Math.max(radiusNdc, 1e-6),
        )
        /*
         * 0.34, not 1.9.
         *
         * The ring was clipping. Captured against the reference at totality the
         * render meant 27.0 across the whole frame where the reference means
         * 8.1, and the ring's own pixels sat at 250 of 255 — a saturated cream
         * annulus, uniformly bright right out to the quad's edge, where the
         * reference is a warm gold band that falls off within half a disk
         * radius. The profile was never the problem: driven past the tone
         * curve's shoulder every radius in it reads the same, so the *shape*
         * only becomes visible once the peak comes back down onto the curve.
         * A clipped effect is not a bright effect; it is a shapeless one.
         *
         * Metered on `tng-intro`'s eclipse in three windows, because one mean
         * over the shot hides the answer — the ring is only on for a third of
         * it, and the dark frames either side average its excess away. Whole
         * frame, render minus reference: before, f240–247 −3.2 / f248–276
         * **+29.8** / f280–300 −3.5; at 0.62, +10.1 in the ring window; at
         * 0.34, **+4.6**, with the other two windows unmoved because the ring
         * is not lit in them.
         */
        coronaParts.intensity.value = coronaStrength * 0.34
        /*
         * A corona is the star's light bent past a limb, so it carries the
         * star's color warmed the way a grazing sight line always is — and
         * warmed hard. Measured off the reference's totality, the ring runs
         * about (230, 150, 20): the green channel at two-thirds and the blue
         * nearly gone. Anything gentler tone-maps to cream, because the ring
         * is bright enough to sit on the curve's shoulder where saturation
         * goes to die.
         */
        coronaParts.tint.value.setRGB(
          starColor.r * 1.3,
          starColor.g * 0.58,
          starColor.b * 0.14,
        )
      }

      for (const element of elements) {
        const { spec } = element
        const at = ghostPosition(projected.x, projected.y, spec.t)
        element.mesh.position.set(
          at.x * tanHalf * aspect * PLANE,
          at.y * tanHalf * PLANE,
          -PLANE,
        )
        const core = spec.t === 0
        const scale = spec.size * frameHeight * (core ? bloom : 1)
        element.mesh.scale.set(
          spec.kind === 'streak' ? scale * 2.2 : scale,
          spec.kind === 'streak' ? scale * 0.1 : scale,
          1,
        )

        /*
         * Grazing a limb reddens everything: the light arriving at the lens
         * has crossed the deepest slant of whatever air hangs over that limb.
         * Ghosts redden ahead of the core — they are dimmer, so the sunset
         * takes them first.
         */
        const warm = occlusion.graze * (core ? 0.75 : 0.9)
        element.tint.value.setRGB(
          starColor.r * spec.tint[0] * (1 + warm * 0.15),
          starColor.g * spec.tint[1] * (1 - warm * 0.45),
          starColor.b * spec.tint[2] * (1 - warm * 0.7),
        )
        /*
         * A ghost that lands on the star's own image is swamped by the glare
         * in a real photograph; drawn at full strength here it reads as a
         * targeting reticle around a centered sun. Distance in aspect-corrected
         * NDC, so the fade ring is a circle on screen, not an ellipse.
         */
        const nearSun = core
          ? 1
          : smoothFade(
              Math.hypot((at.x - projected.x) * aspect, at.y - projected.y),
            )
        // The quad is `size` of the frame's height across, so its radius in
        // NDC units of the height is `size` itself.
        const onDisk = core
          ? 1
          : ghostCover({ x: at.x * aspect, y: at.y, radius: spec.size }, disks)
        const lens = spec.kind === 'glow' ? 1 : artifacts
        element.intensity.value =
          spec.gain *
          strength *
          nearSun *
          onDisk *
          lens *
          (core && !natural ? 0 : 1) *
          (spec.kind === 'glow' ? coreGain : 1)
      }
    },
    dispose() {
      for (const element of [
        ...elements.map((e) => e.mesh),
        corona,
        anamorphic,
      ]) {
        element.removeFromParent()
        const material = element.material
        if (!Array.isArray(material)) material.dispose()
      }
      quad.dispose()
    },
  }
}
