import { useThree } from '@react-three/fiber'
import { useRef } from 'react'
import type {
  AmbientLight,
  DirectionalLight,
  PerspectiveCamera,
  PointLight,
} from 'three/webgpu'
import { Vector3 } from 'three/webgpu'
import { nearFieldLighting, verticalFovDegrees } from '@inertialref/rendering'
import type { GameEngine } from '../engine/GameEngine.ts'
import { integratedGainFor } from '../render/radiance.ts'
import { ALL_LAYERS, OVER_CLOUDS_LAYER } from '../render/cloudLayers.ts'
import { hullSunlight } from '../render/hullSun.ts'
import { useTimedFrame } from './useTimedFrame.ts'

/** Reused per frame; a light direction is not worth an allocation at 144 Hz. */
const VIEW = /*@__PURE__*/ new Vector3()
const FILL = /*@__PURE__*/ new Vector3()

/**
 * How much of the key is subtracted out of the fill's direction.
 *
 * This is the whole design, and it is not a taste setting. The fill points back
 * down the lens *minus* `FILL_OFF_AXIS` of the direction to the star, so on any
 * surface its `N·L` is `N·toCamera − k·(N·toKey)`, clamped at zero. Near k = 1
 * that expression is negative wherever the key already reaches the face the
 * camera is looking at, and positive only where it does not: the fill switches
 * itself off on lit surfaces and covers exactly the ones the key cannot.
 *
 * Measured over `tng-intro` at k = 0.85 — the whole cruise (f700–1080), the
 * credit descent (f1770–2300) and the first wipe entry contribute **0.000**,
 * because their visible face already carries `key·face` between 0.77 and 0.99.
 * The fly-through wipes at f1290/f1440/f1540/f1560 carry `key·face` of −0.771 —
 * the camera is looking at the far side of the hull — and there the fill lands
 * at 0.68–0.77. Nothing that is already right can be brightened by it.
 *
 * That property is why k is high rather than the textbook 0.3–0.5, and it is
 * load-bearing beyond this scene: the hull's authored attitude is still being
 * refit against the reference's tracked landmarks, so which face any given beat
 * shows the camera moves from week to week. A fill that can only ever add light
 * where the key is absent stays correct across those refits instead of having
 * to be retuned after each one. At k = 0.4 it does not: the same sweep put
 * 0.31 of fill on the descent at f2085, on a face already lit at 0.877.
 *
 * Keep it strictly below 1. At exactly 1 the two vectors cancel when the star
 * sits behind the lens — `toCamera − toStar` is the zero vector — and
 * normalizing that is a NaN direction, which is a light that renders nothing
 * anywhere. At 0.85 the shortest the sum can get is 0.15 of a unit, which
 * normalizes fine.
 */
const FILL_OFF_AXIS = 0.85

/** Drives the real camera from the ship's canonical state, once per frame. */
export function CameraRig({ engine }: { engine: GameEngine }) {
  const camera = useThree((state) => state.camera)
  const size = useThree((state) => state.size)
  const light = useRef<PointLight>(null)
  const ambient = useRef<AmbientLight>(null)
  const fill = useRef<DirectionalLight>(null)
  // Set the layers where each light is made, before any warm-up
  // compiles against it (`cloudLayers.ts` says why every layer).
  const layers = engine.cloudsAvailable ? { layers: ALL_LAYERS } : {}

  const updateCamera = () => {
    const scene = engine.scene()
    /*
     * Whoever owns the pose this frame owns all of it.
     *
     * A cutscene's camera and the planetarium's are both already the scene's
     * eye (`buildScene` was handed the same pose), so the chase offset must
     * not be applied on top — a director frames shots and an observatory
     * frames bodies, and neither wants a ship 14 m in front of the lens. The
     * flight lens yields to a script's the same way — `engine.lens` resolves
     * that order once — and the observatory uses the flight lens deliberately,
     * because its framing math is solved against whatever the camera panel is
     * set to.
     */
    const cinematic = engine.cinematic

    // A missing scene must still release authored lighting when staging ends.
    const lighting = nearFieldLighting(
      engine.cameraPolicy,
      (cinematic?.effects.calibratedLight ?? 0) > 0,
    )
    // Enhanced's near field is staged light, like `stagedLight` in the
    // shaders: held at the calibration when a darkening sky opens the
    // exposure, or a hull at civil dusk would be lit two thousandfold. Last
    // frame's reading; the sensor draws after this.
    const reading = engine.exposure
    const staged =
      reading?.processing === 'enhanced' ? integratedGainFor(reading.total) : 1
    if (ambient.current !== null)
      ambient.current.intensity = lighting.ambient * staged
    if (fill.current !== null) fill.current.intensity = lighting.fill * staged
    if (scene === null) return

    /*
     * The lens, applied here rather than pushed at the camera from React: the
     * canvas remounts on an HDR change and R3F builds a fresh camera, so the
     * engine's value is the durable one and this is the only place that writes
     * it. Guarded, because `updateProjectionMatrix` every frame is waste.
     *
     * `camera.fov`, and never `filmGauge`/`setFocalLength`. Three's gauge is
     * the sensor's *long* side and `getFilmHeight()` divides it by the aspect
     * ratio, so a focal length pushed through that route yields an angle that
     * changes on a resize — which would move the terrain selection, the
     * observatory's standoff and every composed shot with it. `fov` is the
     * vertical field and aspect-independent, which is what the lens states.
     *
     * The aspect ratio too, from the store's own size, because R3F cannot be
     * relied on to have set it on the camera it ends up with. R3F 9.7 builds
     * its camera as `new PerspectiveCamera(75, 0, …)` — aspect zero — and
     * corrects it only from a store subscription that fires on a size or
     * pixel-ratio *change*. Its async `configure()` reads a state snapshot
     * taken before it awaits the `gl` factory, which here is a renderer build
     * of one to six seconds, and `<Canvas>` calls `configure()` again on every
     * re-render while it waits: a boot status line, the measured size, the
     * output description. Each queued call then finds no camera in its stale
     * snapshot and builds one; the last one built lands after the size is
     * already in the store, its `setSize` is a no-op, and the subscription
     * never fires for it. A zero aspect is a NaN projection: every draw is
     * submitted and rasterizes to nothing — 790k triangles a frame, opaque
     * black under a healthy HUD — and a remount cures it only because a
     * resolved renderer memo leaves fewer calls queued. Measured headless on
     * the dev build: three boots of three black, `camera.aspect === 0` with
     * the store at 1600×900. One compare a frame is the whole cost.
     */
    const perspective = camera as PerspectiveCamera
    const fov = verticalFovDegrees(engine.lens)
    const aspect =
      size.height > 0 ? size.width / size.height : perspective.aspect
    if (
      perspective.isPerspectiveCamera &&
      (perspective.fov !== fov || perspective.aspect !== aspect)
    ) {
      perspective.fov = fov
      perspective.aspect = aspect
      perspective.updateProjectionMatrix()
    }

    /*
     * The pose the engine resolved for the arm that owns the frame — the
     * script's or the observatory's camera, or the ship arm's chase rig — and
     * the same one the terrain selection was told the picture looks along.
     * `GameEngine.cameraPose` says why it is computed there.
     */
    const pose = engine.cameraPose()
    if (pose === null) return
    camera.quaternion.set(
      pose.orientation.x,
      pose.orientation.y,
      pose.orientation.z,
      pose.orientation.w,
    )
    camera.position.set(pose.position.x, pose.position.y, pose.position.z)
    // `onCreated` marks the camera R3F first hands over; one it builds later
    // would draw no overlay at all on a frame that splits the scene.
    if (engine.cloudsAvailable) camera.layers.enable(OVER_CLOUDS_LAYER)
    camera.updateMatrixWorld()

    // Sunlight comes from the nearest star's rendered position, so shadows and
    // terminators line up with where the star actually is.
    const star = scene.stars[0]
    if (light.current !== null)
      light.current.intensity =
        4 * (engine.visibilityProcessing ? staged : (star?.sunlight ?? 0))
    if (star !== undefined && light.current !== null) {
      light.current.position.set(
        star.placement.position.x,
        star.placement.position.y,
        star.placement.position.z,
      )
      light.current.color.setRGB(star.color.r, star.color.g, star.color.b)
    }

    /*
     * Aim the fill. It is a *direction*, so only `position − target` matters
     * and the default target at the origin is what makes a bare unit vector
     * the whole answer; the light's own place in render space is meaningless.
     *
     * This used to be the constant `[0.4, 1, 0.8]` while the comment in
     * `SceneView` called it camera-mounted, and the gap between those two is
     * the bug. A fixed direction fills whatever it happens to point at, so
     * whether the near field was readable came down to which way a shot faced
     * and where the render axes happened to lie — a coincidence, re-rolled
     * every time a camera moved. When it came up wrong the visible face was lit
     * by `ambientLight` 0.16 and nothing else, which through the ACES toe is
     * 1/255: a silhouette with its window rows showing. Measured on `tng-intro`
     * f1800 while the credit descent still had that geometry, the star lit the
     * hull's dorsal at 0.661, the camera sat on the ventral side at −0.609, and
     * the old fill's dot with that ventral face was −0.619 — clamped away. Two
     * hundred and five frames had a hero starship in them that the reference
     * diff could not find at all.
     */
    if (fill.current !== null) {
      // `getWorldDirection` is the way the camera is looking; the light has to
      // come back down it, from behind the lens.
      FILL.copy(camera.getWorldDirection(VIEW)).negate()
      if (star !== undefined) {
        VIEW.set(
          star.placement.position.x,
          star.placement.position.y,
          star.placement.position.z,
        )
          .sub(camera.position)
          .normalize()
        FILL.addScaledVector(VIEW, -FILL_OFF_AXIS)
      }
      fill.current.position.copy(FILL.normalize())
    }
  }
  // The engine samples at -1; every sky consumer reads this camera at 0.
  useTimedFrame('cameraRig', updateCamera, -0.5)

  return (
    <>
      <ambientLight ref={ambient} intensity={0} {...layers} />
      {/* decay 0: the star is tens of millions of render-meters away after
          compression, so physical falloff would make it useless as a light.
          What it casts is the sun's reach and no map: `hullSun.ts`. */}
      <pointLight
        ref={light}
        intensity={0}
        distance={0}
        decay={0}
        castShadow
        shadow-shadowNode={hullSunlight}
        {...layers}
      />
      {/* Aimed every frame above; the initial direction only has to be
          non-degenerate, because `DirectionalLight` normalizes nothing and a
          zero vector renders as a light pointing everywhere and nowhere. */}
      <directionalLight
        ref={fill}
        position={[0, 0, 1]}
        intensity={0}
        {...layers}
      />
    </>
  )
}
