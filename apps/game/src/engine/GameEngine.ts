import {
  isPictureDebug,
  PICTURE_DEBUG_VIEWS,
  type PictureDebug,
} from '../render/upscale.ts'
import type {
  BuildIdentity,
  GalaxyRenderReport,
  ObserverPose,
  GuideHostPort,
  SoundtrackHostPort,
} from '@inertialref/devtools'
import type { SensorDiagnostics } from '../render/sensor.ts'
import { DEFAULT_PICTURE, type Picture } from '../render/picture.ts'
import {
  isReachView,
  REACH_VIEWS,
  reachView,
  setReachView,
} from '../render/sunReach.ts'
import {
  sceneBackend,
  sceneLayout,
  type SceneLayout,
} from '../render/sceneLayout.ts'
import { CharacterController } from './characterController.ts'
import type { CharacterView } from './characterView.ts'
import { resolveFrameOwner } from './frameOwner.ts'
import { type HeldMemory, presentOnFoot } from './onFootPresentation.ts'
import {
  DEFAULT_SENSOR_SETTINGS,
  GALAXY_VIEWS,
  exposurePinnedToLens,
  resolveCameraPolicy,
  rotationStopCue,
  type RotationStopCue,
  isSensorSettings,
  type SensorSettings,
  type Exposure,
} from '@inertialref/rendering'
import { getLogger, getTimer, type Seconds } from '@inertialref/shared'
import { formatSeed } from '@inertialref/procedural'
import {
  orientationToRenderSpace,
  Quaternion as Q,
  type Quat,
  type RenderOrigin,
  toRenderSpace,
  Vec,
  type Vec3,
  vec3,
} from '@inertialref/spatial'
import {
  snapshot,
  type World,
  type WorldSnapshot,
} from '@inertialref/simulation'
import {
  type Body,
  type DepositSlopeTable,
  drains,
  type EntityId,
  findBody,
  hasSolidSurface,
  MARS_PAD,
  parseAddress,
  type StarCatalog,
  type SurfaceParameters,
  type SystemId,
} from '@inertialref/universe'
import {
  buildScene,
  CHASE_OFFSET,
  flightCameraPose,
  lookAlong,
  ROCI_HALF_LENGTH,
  type CinematicEffects,
  type CinematicTextState,
  isUsableLens,
  type Lens,
  LENS_PRESETS,
  type LensView,
  lodThresholds,
  NO_EFFECTS,
  originForCamera,
  type RenderScene,
  verticalFovDegrees,
  type Viewport,
} from '@inertialref/rendering'
import {
  type ArchivedSource,
  HeightfieldArchive,
  type HeightfieldSource,
  poolHeightfieldSource,
  type Heightfields,
  surveySkyTask,
  SurfacePreparation,
  type WorkerFactory,
  WorkerPool,
} from '@inertialref/workers'
import {
  type FrameStats,
  type GameHarness,
  openSession,
  type OrbitPath,
  orbitPaths,
  type Session,
} from '@inertialref/devtools'
import { DEFAULT_SLOT, type SaveStore } from '@inertialref/persistence'
import type { RendererHandle } from '../render/createRenderer.ts'
import type { FirstLightPhase } from '../render/bootState.ts'
import { canMeasureGpu, measureGpuFrameMs } from '../render/measure.ts'
import {
  passTimelineOf,
  type PassTimelineResult,
} from '../render/passTimeline.ts'
import { holdFrames } from './frameHold.ts'
import {
  type CloudLevers,
  type DeckYield,
  DEFAULT_CLOUD_LEVERS,
  isCloudLevers,
} from '../render/cloudLevers.ts'
import type {
  CloudChainFactory,
  CloudFrontHandle,
} from '../render/cloudSystem.ts'
// Types only: the WebGPU port loads when the canvas selects it.
import type { CloudsHandle } from '../render/cloudsTunables.ts'
import { PictureWeatherHold } from './pictureWeather.ts'
import type { LoadedShip } from '../render/shipModels.ts'
import { createBrowserWorkerPort, poolSize } from './browserWorker.ts'
import type { Camera, Object3D } from 'three/webgpu'
import { FrameMetrics, usedHeapMb } from './frameMetrics.ts'
import { type StarField } from './starSelection.ts'
import {
  browserTimingPort,
  onTimingLevel,
  timingDetailed,
} from './browserTiming.ts'
import {
  ENGINE_LATE,
  ENGINE_PHASE,
  PhaseClock,
  TRACK_GROUP,
} from './frameTiming.ts'
import { DROPPED_FRAME_MS, ENGINE_BUDGET_MS } from './perfBudgets.ts'
import { IndexedDbSaveStore } from './indexedDbStore.ts'
import { IndexedDbHeightfieldStore } from './terrainStore.ts'
import {
  createCutsceneSession,
  type CutsceneSession,
} from '../cinema/session.ts'
import {
  createPresentationStack,
  type StanceHandle,
  type OrbitScope,
  type PresentationStack,
} from './presentation.ts'
import {
  cellPixelsFor,
  DEFAULT_SURFACE_QUALITY,
  type SurfaceQuality,
} from '../render/quality.ts'
import {
  type GroundUnderEye,
  TerrainStreamer,
  type TerrainState,
} from './terrainStreamer.ts'
import { OrbitTraceCache } from './orbitTraces.ts'
import { StarSurvey, type StarSurveyStatus } from './starSurvey.ts'
import type { CloudRadiance, TerrainReport } from '@inertialref/devtools'

/*
 * The engine.
 *
 * Owns the world, the worker pool, the render origin and the scene, and is
 * driven by one call per animation frame. React does not own any of this: the
 * components below read `engine.scene` and `engine.snapshot`, and the only
 * thing that ever writes canonical state is the fixed-step simulation.
 *
 * That split is what makes the frame loop honest. `frame(delta)` hands the
 * wall-clock delta to the clock, which decides how many fixed ticks to run;
 * everything after that is presentation.
 */

const log = getLogger('game.engine')

/*
 * The frame's two entries — `engine` and `frame` — and the eight phases that
 * tile the first of them.
 *
 * `timer` is constructed at module scope and `main.tsx` attaches the sink in
 * its own body — after every static import has been evaluated to completion —
 * so `on` has to be a getter over the live hub rather than a boolean captured
 * here. It is; see `packages/shared/src/timing.ts`.
 *
 * `ENGINE_PHASE` and `ENGINE_LATE` are frozen module constants chosen by one
 * comparison, rather than a detail built per frame: a track, a group and a
 * color are the same on every frame and only lateness varies. That keeps the
 * cheap level allocation-free at the sites that run sixty times a second, which
 * is the claim the whole flag rests on. `DROPPED_FRAME_MS` is the same number
 * the panel draws its warning line at — one definition of over-budget colors
 * the plot *and* the trace entry.
 */
const timer = getTimer('game.engine')

/**
 * The lens the game is flown behind — 18.84 mm on a 24 mm gauge, which is 65°.
 *
 * One definition: the `<Canvas>` starts from its angle, the camera panel's
 * reset returns to it, and `CameraRig` applies whatever the panel chose. A
 * `Lens` rather than a bare angle because an angle cannot carry an aperture, a
 * focus or an exposure, and the panel shows all three.
 */
export const DEFAULT_LENS: Lens = LENS_PRESETS.flight

/** The same lens as an angle, for the two places Three.js wants degrees. */
export const DEFAULT_FOV_DEG = verticalFovDegrees(DEFAULT_LENS)

/** A camera's own forward: Three's cameras look down their −Z. */
const FORWARD: Vec3 = vec3(0, 0, -1)

export type { StarField }

/**
 * A cutscene frame, converted to render space for the scene components.
 *
 * `texts` and `effects` pass through untouched — they are screen-space — and
 * `NO_EFFECTS` is re-exported beside this so the effects layer has a stable
 * "dormant" value to compare against rather than allocating one per frame.
 */
export interface CinematicView {
  readonly frame: number
  readonly presentationTime?: number
  readonly elapsedSeconds?: number
  readonly stage?: {
    readonly model: string
    readonly placementId?: string
    readonly position: Vec3
    readonly orientation: Quat
  }
  /** The shot's own lens. `engine.lens` resolves it against the flight one. */
  readonly lens: Lens
  readonly camera: { readonly position: Vec3; readonly orientation: Quat }
  readonly ship: {
    readonly model?: string
    readonly throttle?: number
    readonly position: Vec3
    readonly orientation: Quat
    readonly visible: boolean
  }
  readonly texts: readonly CinematicTextState[]
  readonly effects: CinematicEffects
}

/**
 * The observatory's eye, converted to render space.
 *
 * Narrower than `CinematicView` on purpose: an observer has no script, no
 * titles, no effects and no hero hull — it is a camera and nothing else, and
 * giving it the cinematic shape would invite scene code to read fields that
 * are permanently inert.
 */
export interface ObserverView {
  readonly camera: { readonly position: Vec3; readonly orientation: Quat }
}

/**
 * The frame's owner as the scene reads it: the arm, what that arm draws from,
 * and the player's ship — the walker's ship on foot, the player otherwise —
 * so the hull, its plumes and the nav ball name one ship whatever holds the
 * camera.
 */
export type PresentedFrame =
  | {
      readonly arm: 'cutscene'
      readonly ship: EntityId | null
      readonly cinematic: CinematicView
    }
  | {
      readonly arm: 'observatory' | 'walker'
      readonly ship: EntityId | null
      readonly view: ObserverView
    }
  | { readonly arm: 'ship'; readonly ship: EntityId | null }

export { NO_EFFECTS }
export type { CinematicEffects, CinematicTextState }

export interface GameEngineOptions {
  readonly canFly?: boolean
  readonly seed?: string
  /** The star catalog this world is generated against. */
  readonly catalog?: StarCatalog
  /**
   * Where worker tasks run. Omit for the browser default; pass `null` to
   * generate on the main thread; pass an in-process factory to run the whole
   * engine under Node.
   */
  readonly workers?: WorkerFactory | null
  /**
   * Where generated tiles are kept across reloads (ADR-0045). Omit for the
   * browser's IndexedDB archive; pass `null` for none. The caller that passes
   * one owns it, and closes it.
   */
  readonly heightfieldArchive?: HeightfieldArchive | null
  readonly store?: SaveStore
  readonly now?: () => number
  /**
   * Which build this is and which tree serves it, for `ir.build()`. The app
   * passes `build.ts`'s two constants; a test passes one of its own, or
   * nothing, and the harness names neither.
   */
  readonly build?: BuildIdentity
}

/**
 * The engine is the *presentation* half of a session.
 *
 * It used to be the whole thing: the constructor built a `World`, an
 * `IndexedDbSaveStore`, a browser `WorkerPool` and a console log sink, then
 * spawned a ship and put it in orbit. Every one of those had a port underneath
 * it built precisely so it could be swapped — and none of them could be,
 * because the engine reached past its own seams to the concrete adapter. That
 * is why nothing under `apps/` had a test.
 *
 * `openSession` now owns assembly and the mutable (world, player) pair. What is
 * left here is what genuinely belongs to a rendering host: the frame loop, the
 * render origin, the scene, the terrain streamer and the starfield.
 */
export class GameEngine {
  readonly character: CharacterController
  /** The player's own suit, when the player is one; also in `characterViews`. */
  characterView: CharacterView | null = null
  characterViews: readonly CharacterView[] = []
  /** The walker camera's filters, keyed by the cut they were made in. */
  #onFootMemory: HeldMemory | null = null
  parkedRocinante: ObserverView['camera'] | null = null
  readonly session: Session
  readonly harness: GameHarness
  /** Supplied only while the Planetarium owns its lazy guide. */
  guide: GuideHostPort | null = null
  /**
   * The soundtrack player, as the harness reads it. Supplied by the app's
   * soundtrack runtime for as long as it is mounted; presentation only, and
   * nothing the simulation reads.
   */
  soundtrack: SoundtrackHostPort | null = null
  /**
   * Watching a cutscene, as one object.
   *
   * Here rather than in a component because three of them used to poll the
   * director at three rates and each reach around it into
   * `world.clock.paused`. It publishes through the engine store's sampler, so
   * it costs no timer of its own; `cinema/session.ts` is the whole of it.
   */
  readonly cutscene: CutsceneSession
  /**
   * What is drawn, and who is allowed to say so.
   *
   * Modes push a stance on mount and release it on unmount; a panel's override
   * is another push. `engine/presentation.ts` carries why it is a stack rather
   * than a table, and what "restored by whoever lowered it" was costing before
   * anybody owned it.
   */
  readonly presentation: PresentationStack
  readonly saves: SaveStore
  /*
   * Private, because `terrain()` is what the host answers `ir.terrain()` with
   * and `terrainState()` is the renderer's way in. Nothing outside reaches for
   * the streamer itself.
   *
   * The name is the harness's: `ir.terrain()` asks the host what the streamer
   * holds, and the host cannot answer with the streamer object because that
   * carries `Float32Array`s and the harness returns JSON.
   */
  readonly #terrain: TerrainStreamer
  /**
   * The one object over the tile store. The pool and the GPU producer are
   * each wrapped by it, and its clear retires both producers' lookups in
   * flight — which reaching the store directly would not: a lookup still in
   * flight would write its tile back into a cache the caller had just
   * discarded.
   */
  readonly #archive: HeightfieldArchive | null
  /**
   * The one preparation of a body's ground on this thread: the streamer's
   * floor, the GPU producer's hold and the site list's wait all read it, so
   * a surface is prepared once whichever of them asks first.
   */
  readonly #preparation: SurfacePreparation
  /** Rolling per-frame samples for the performance overlay. */
  readonly metrics = new FrameMetrics()

  /*
   * The scene and camera R3F built, for measurements that drive the renderer
   * directly rather than watch it.
   *
   * Held because `measureGpuFrameMs` submits its own frames and there is no
   * other way to reach them: R3F keeps its root state in a store keyed by the
   * canvas element and does not hand it out. `null` until `onCreated`.
   */
  view: { readonly scene: Object3D; readonly camera: Camera } | null = null

  /**
   * Whatever presents a frame — the sensor's chain, once `scene/Sensor.tsx`
   * has mounted, and null before.
   *
   * Beside `view` because it answers the same question for the measurement
   * rig: `measureGpu` submits frames through this when it is set and through
   * `renderer.render` on `view` when it is not, so the figure is about the path
   * the loop actually presents. The chain is the only writer; nothing reads it
   * per frame.
   */
  present: (() => void) | null = null

  /** Whether `measureGpu` has a frame to submit at all. */
  canDrawFrame(): boolean {
    return this.present !== null || this.view !== null
  }

  /**
   * Submit `frames` frames and time them across a drained queue, or null when
   * there is nothing to submit or no device to drain — see `measureGpuFrameMs`.
   *
   * The loop is held for the whole measurement, and taken synchronously here
   * rather than inside the awaited helper: a caller that hides a mesh and
   * asks for the figure on the next line has to know no frame ran between
   * the two. `engine/frameHold.ts` says why the hold is not R3F's
   * `frameloop`.
   */
  measureGpu(frames?: number): Promise<number> | null {
    const gl = this.gl
    if (gl === null || !canMeasureGpu(gl.renderer)) return null
    const present = this.present
    const view = this.view
    const draw =
      present ??
      (view === null ? null : () => gl.renderer.render(view.scene, view.camera))
    if (draw === null) return null
    const release = holdFrames()
    return measureGpuFrameMs(gl.renderer, draw, frames).finally(release)
  }

  /**
   * `measureGpu`'s frames with every pass timed and named — see
   * `render/passTimeline.ts`. Null where `measureGpu` is, and on a device
   * without `timestamp-query`. Only the presenting chain is timed: the
   * fallback `renderer.render` is a path nothing presents.
   */
  measurePasses(frames = 40): Promise<PassTimelineResult> | null {
    const gl = this.gl
    const present = this.present
    if (gl === null || present === null) return null
    const timeline = passTimelineOf(gl.renderer)
    if (timeline === null) return null
    const release = holdFrames()
    return timeline.measure(present, frames).finally(release)
  }

  origin: RenderOrigin | null = null
  snapshot: WorldSnapshot | null = null

  /*
   * Whether to draw the debug ship and the meter-scale reference props.
   *
   * Presentation only — nothing canonical moves — which is why it lives here
   * rather than in the harness: the headless runner has no ship to draw. It
   * exists for the camera bookmarks, where a gray cone parked dead center of
   * every composition defeats the point of composing.
   *
   * **Written by `presentation` and by the console, and by nothing else.** It
   * had three writers, one of them a panel, under a convention this file named
   * ("restored by whoever lowered it") and assigned to nobody — which is how
   * leaving the planetarium after arriving from the menu restored it to a value
   * it had never held. A mode that wants it hidden pushes a stance.
   */
  showShip = true

  /*
   * Presentation switches the dock's graphics and camera panels drive.
   *
   * Plain fields like `showShip`, and for the same reason: the frame loop
   * reads them every frame and must not touch React to do it. Each is bound
   * to the persisted preference that owns it by `state/engineKnobs.ts`, so
   * neither side needs the other to re-render. The lens is applied by
   * `CameraRig` rather than written to the camera here, because the camera
   * belongs to R3F and is replaced whenever the canvas remounts — a value
   * pushed at a camera object would be lost with it.
   */
  lensFlare = true

  /**
   * The display gamma the sensor's output stage applies, bound to the
   * persisted preference by `state/engineKnobs.ts` exactly as `lensFlare`
   * is. A power on the range up to white; `render/tonemap.ts` has it.
   */
  gamma = 1

  /**
   * What the surface may be turned down to, bound to the persisted preference
   * by `state/engineKnobs.ts` exactly as `lensFlare` is, and reachable from a
   * driving script as `engine.surfaceQuality = {...}`. The streamer reads
   * the refinement threshold off it every step; the scene components read
   * the rest every frame and write uniforms only when a value moved.
   */
  surfaceQuality: SurfaceQuality = DEFAULT_SURFACE_QUALITY

  /**
   * The clouds' levers, which the sensor's chain reads every frame and a
   * script writes whole: `engine.clouds = { ...engine.clouds, on: true }`.
   * A malformed set throws rather than landing, because a mistyped field
   * would otherwise measure the default without a word. Held as a frozen
   * copy, because a field written in place skips that check, and the frame
   * compares its levers against the last frame's, which would be the same
   * object: a weather changed that way keeps the old one's history. Inert
   * on a clouds-off page, which builds no system to read them.
   */
  #clouds: CloudLevers = DEFAULT_CLOUD_LEVERS

  get clouds(): CloudLevers {
    return this.#clouds
  }

  set clouds(levers: CloudLevers) {
    if (!isCloudLevers(levers)) throw new Error('Invalid cloud levers.')
    this.#clouds = Object.freeze({ ...levers })
  }

  #cloudSystemFactory: CloudChainFactory | null = null
  #cloudFront: CloudFrontHandle | null = null

  /**
   * The port's chunk, resolved in the canvas's
   * renderer factory. Null when the canvas has no cloud renderer. What comes back builds a system
   * that writes this engine's front handle, so every chain the sensor builds
   * feeds the one handle the scene's materials hold.
   */
  get cloudSystemFactory(): CloudChainFactory | null {
    return this.#cloudSystemFactory
  }

  set cloudSystemFactory(factory: CloudChainFactory | null) {
    const front = factory?.createFront() ?? null
    this.#cloudFront = front
    this.#cloudSystemFactory =
      factory === null || front === null
        ? null
        : Object.assign(
            (deps: Parameters<CloudChainFactory>[0]) =>
              factory({ ...deps, front }),
            {
              createFront: factory.createFront,
              appliesWeather: factory.appliesWeather,
            },
          )
  }

  /**
   * The WebGPU port's presets and tunables, which a script writes as
   * `engine.cloudTunables.preset('ultra')` and
   * `engine.cloudTunables.set({ coverage: 0.4 })`. Null when the canvas has no port.
   * The levers above still switch the clouds on
   * and name the body they are served on.
   */
  cloudTunables: CloudsHandle | null = null

  /**
   * What a material drawn after the composite reads the clouds in front of
   * it through: this frame's trace textures and the numbers beside them.
   * The canvas creates one handle per cloud factory. The port supplies an
   * empty handle, and a canvas without a factory leaves this null.
   */
  get cloudFront(): CloudFrontHandle | null {
    return this.#cloudFront
  }

  /** Whether this page loaded the clouds at all. */
  get cloudsAvailable(): boolean {
    return this.#cloudSystemFactory !== null
  }

  /** The levers a picture's weather set, and their release (`pictureWeather.ts`). */
  readonly pictureWeather = new PictureWeatherHold()

  /**
   * Whether the clouds draw unasked: the player's `render.clouds`, bound by
   * `state/engineKnobs.ts` on a page no `?clouds=` link built. It is the
   * `on` lever's value outside a picture, and what a picture without weather
   * keeps (`pictureWeather.ts`).
   */
  get cloudsByDefault(): boolean {
    return this.pictureWeather.byDefault
  }

  set cloudsByDefault(on: boolean) {
    this.pictureWeather.setDefault(this, on)
  }

  /**
   * The player's own lens — what the flight camera is looking through.
   *
   * Bound to the persisted preference by `state/engineKnobs.ts`, exactly as
   * `lensFlare` is. It is not `lens`: a script's lens outranks it, and the
   * resolution of that order is the getter below rather than a field anyone
   * can overwrite.
   *
   * **The setter declines a lens it cannot use and keeps the last good one**,
   * which is the guard the framing solver used to make on the angle it was
   * pushed. This is public on an object `App` hands to `window.engine`, so a
   * capture script computing a focal length from `Number(input)` reaches it
   * without a slider or a storage predicate in the way; `isUsableLens` carries
   * what a NaN costs, and the worst of it — a NaN standoff, stored — outlives
   * the assignment.
   */
  #flightLens: Lens = DEFAULT_LENS

  get flightLens(): Lens {
    return this.#flightLens
  }

  set flightLens(lens: Lens) {
    if (isUsableLens(lens)) this.#flightLens = lens
  }

  /**
   * The lens this frame is composed through.
   *
   * **One producer, under the pose's own precedence.** `AGENTS.md` forbids a
   * second producer of the camera and orders the arms *cutscene, then
   * observatory, then the controlled entity*; the optics follow that order through the
   * same code, because a picture composed through one lens and measured through
   * another is exactly the class of bug this phase exists to close. The
   * ordinary observatory solves a standoff against the player's flight lens.
   * A fixed galaxy instrument supplies its declared lens only while that
   * instrument is active; entering and leaving it preserves the flight lens.
   *
   * A getter rather than a field: `this.owner` is written once per frame by
   * `#step`, and a mirrored copy would be a second thing to keep in step.
   */
  get lens(): Lens {
    return (
      this.cinematic?.lens ??
      (this.galaxyView === null
        ? this.#flightLens
        : GALAXY_VIEWS[this.galaxyView].lens)
    )
  }

  /**
   * Where a lens the engine did not choose goes.
   *
   * Installed by `state/engineKnobs.ts`, because the persisted preference
   * *owns* the lens: it is what a reload restores and what the panel's sliders
   * show, so a lens a verb fitted has to reach it or the picture on screen and
   * the picture the panel describes part company at the next slider move.
   *
   * Null headlessly, where there is no preference and no panel, and the field
   * is the whole of the truth.
   */
  onLensRequest: ((lens: Lens) => void) | null = null

  /**
   * Fit a lens, through whoever owns it — and **both** writes are required.
   *
   * The field first, because it is what `framingLens()` answers *this instant*
   * and `ir.preset` composes on the very next line: a `fill` standoff is solved
   * against the lens, so a fit that only queued the owner's write would compose
   * against the lens from a moment ago. Measured: `the-rings` landed at 2.735
   * radii instead of 2.249, which is the 65° answer wearing an 80° label.
   *
   * Then the owner, so the preference the panel shows and a reload restores is
   * the lens on screen. The binding carries it back to this field, which is the
   * same value again.
   *
   * Declined at both boundaries, each by its own guard: a lens the field's
   * setter would refuse does not reach the owner either, or the preference
   * holds a NaN the next reload rejects while the picture keeps the last good
   * one; and a lens the owner refuses — outside the sliders' band, which a
   * capture script may well ask for — stays on the field alone, because
   * `state/engineKnobs.ts` asks the owner only what it accepts.
   *
   * Not a second producer: `engine.lens` resolves cinematic, fixed instrument, then flight,
   * and this writes the one flight lens a panel's slider also writes.
   */
  requestLens(lens: Lens): void {
    if (!isUsableLens(lens)) return
    this.#flightLens = lens
    this.onLensRequest?.(lens)
  }

  /**
   * The flight lens alone — what the observatory's framing solver reads.
   *
   * Separate from `lensView` because that one resolves cutscene-first, and the
   * observatory produces a camera only when the cutscene arm is null. See
   * `Observatory.#lens` for the standoff error the composed lens would cause.
   */
  framingLens(): Lens {
    return this.#flightLens
  }

  /**
   * The lens and the pixels it lands on, for anything that needs both.
   *
   * `null` until the scene has reported a drawing buffer, which is the honest
   * answer before the first frame: a circle of confusion is a claim about a
   * display, and there is no display yet.
   */
  lensView(): LensView | null {
    const viewport = this.#viewport
    return viewport === null ? null : { lens: this.lens, viewport }
  }

  /**
   * How much bigger the drawing buffer is than the display, per axis.
   *
   * 2 at 4× AA, 1 otherwise, bound to the anti-aliasing preference by
   * `state/engineKnobs.ts` beside `lensFlare`.
   * Supersampling raises the sample count, not the detail a viewer can
   * resolve — so feeding the raw buffer height into the terrain predicate asks
   * for 6.5× the patches to draw geometry the resolve filter averages away.
   * The place to spend on sharper terrain is `cellPixels`.
   */
  supersample = 1

  /**
   * The picture preference, or the page's `?picture=` over it, bound by
   * `state/engineKnobs.ts` beside `supersample`.
   */
  picture: Picture = DEFAULT_PICTURE

  /**
   * What the scene pass draws into on `renderer`, for this engine's picture.
   *
   * The one answer the sensor's pass and every warm-up read, so a pipeline
   * compiled ahead is the one the first frame draws with. A function of the
   * renderer rather than a field because the renderer is replaced when the
   * output preference remounts the canvas, and of the picture, which the
   * knob writes the moment the preference changes — before the sensor that
   * follows the same preference rebuilds. `render/sceneLayout.ts` holds the
   * rows.
   */
  sceneLayout(renderer: object): SceneLayout {
    return sceneLayout(this.picture, sceneBackend(renderer))
  }

  /**
   * How many *display* pixels one CSS pixel is, written by the shell.
   *
   * Named for what it holds rather than for the port that reads it: the
   * session's render side answers `pixelRatio()` from this field.
   *
   * The companion to `supersample` and a different number: that one is the
   * factor the buffer is inflated by for anti-aliasing and is divided back out,
   * this one is the device ratio and is deliberately kept — the terrain
   * predicate and the circle of confusion are claims about physical pixels.
   *
   * What needs it is the pointer. A drag delta arrives in CSS pixels, and a
   * sensitivity solved from `pixelAngle` alone is per display pixel: on a 2×
   * display it moves the picture at half the rate of the hand, and on a phone,
   * which is the case free look exists for, at two thirds.
   */
  displayRatio = 1

  #viewport: Viewport | null = null

  /**
   * The drawing buffer's size, from the scene, in buffer pixels.
   *
   * Divided back down to display pixels here rather than at the call site,
   * because the scene knows the buffer and the engine knows what made it that
   * size. A two-times *display* genuinely wants twice the patches for the same
   * picture and keeps them; a two-times *supersample* does not.
   */
  set viewportPixels(size: { width: number; height: number }) {
    // Written every frame by the scene, so unchanged inputs return before
    // allocating — otherwise a fresh viewport object churns per frame for a
    // value that moves only on a resize.
    const factor = Math.max(1, this.supersample)
    const width = Math.max(1, Math.round(size.width / factor))
    const height = Math.max(1, Math.round(size.height / factor))
    const held = this.#viewport
    if (held !== null && held.width === width && held.height === height) return
    this.#viewport = { width, height }
  }

  /*
   * How much of the lens's artifact stack is showing, 0..1 — the ghost chain,
   * not the glow and the streak, which are always the whole point.
   *
   * A field rather than a constant in `SunFlare` because it is a *composition*
   * decision and the two producers of a camera disagree about it. A flight
   * camera is 1: `docs/design/art.md` § the lens is explicit that the camera
   * admits it is a camera. A scripted shot runs near 0 (`SunFlare` floors the
   * cinematic case). The menu is the third case and the reason this exists —
   * the ghosts march along the line from the star through frame center, so a
   * sun on the right of the poster puts a red aperture ring squarely over the
   * paragraph on the left. That is a lens artifact landing on type, which is
   * the one place it is never a photograph.
   *
   * Pushed and released like `showShip`, through `presentation`.
   */
  flareArtifacts = 1

  sensorSettings: SensorSettings = DEFAULT_SENSOR_SETTINGS
  onSensorRequest: ((settings: SensorSettings) => void) | null = null
  /** Adaptation follows presentation, including a held photographic instant. */
  presentationTime = 0
  /** A brief counter-thrust picture, captured before the world stops the spin. */
  rotationStop: (RotationStopCue & { readonly entity: EntityId }) | null = null
  exposure: Exposure | null = null
  sensorDiagnostics: SensorDiagnostics | null = null
  /**
   * Sets each body's cloud deck from the body whose clouds the frame about to
   * draw composites, how strongly, and its levers; `scene/Bodies.tsx` sets it, and the sensor calls it once
   * the clouds' frame has begun. Null with no bodies mounted.
   */
  deckYield: DeckYield | null = null
  /**
   * The cloud system's radiance capture on the chain on screen, set with it
   * by `scene/Sensor.tsx`; null without one (`ir.cloudRadiance()`).
   */
  cloudRadiance: (() => Promise<CloudRadiance | null>) | null = null
  /** Temporal image history is presentation state, outside the world hash. */
  pictureEpoch = 0
  pictureDebug: PictureDebug = 'none'

  declareCut(): void {
    this.pictureEpoch += 1
  }
  galaxyRenderer: (() => GalaxyRenderReport) | null = null
  #presentedPose: ObserverPose | null = null

  /** The pose already sampled for this scene, never a second camera update. */
  get galaxyPose(): ObserverPose | null {
    return this.cinematic === null &&
      (this.presentation.resolved().diffuseGalaxy || this.galaxyInstrument)
      ? this.#presentedPose
      : null
  }

  get galaxyInstrument(): boolean {
    return (
      this.owner?.arm === 'observatory' &&
      this.harness.observatory.galaxyInstrument
    )
  }

  get starSurvey(): StarSurveyStatus {
    return this.#survey.status(this.#generation)
  }

  /** The resolved external instrument, under the usual camera precedence. */
  get galaxyView() {
    return this.owner?.arm === 'observatory'
      ? this.harness.observatory.galaxyView
      : null
  }

  get pinnedExposure(): number | null {
    return (
      this.cinematic?.effects.exposure ??
      (this.galaxyView === null ? null : exposurePinnedToLens(this.lens))
    )
  }

  get cameraPolicy() {
    return resolveCameraPolicy(
      this.sensorSettings,
      this.lens,
      this.pinnedExposure,
    )
  }

  /** Enhanced visibility and declared cinematic lighting own these source-side gains. */
  get visibilityProcessing(): boolean {
    return (
      this.cameraPolicy.processing === 'enhanced' ||
      (this.cinematic?.effects.calibratedLight ?? 0) > 0
    )
  }

  requestSensorSettings(settings: SensorSettings): void {
    if (!isSensorSettings(settings)) throw new Error('Invalid camera settings.')
    this.sensorSettings = settings
    this.onSensorRequest?.(settings)
  }

  /**
   * Whether the interface is in the frame.
   *
   * A plain field written by the presentation stack beside `showShip`, so the
   * sampler publishes it and every piece of chrome reads one answer. `Shift+H`,
   * `ir.chrome(false)` and a capture script all reach it through `setChrome`.
   */
  chrome = true

  /** Names on the sky. A stance field, so a capture can push it off. */
  labels = true

  /**
   * The layer stance a capture holds, while it holds one.
   *
   * Names and traces together, because they are one question to the thing that
   * asks it: a plate shows what the preset does, and both of these are drawn
   * over whatever it does.
   */
  #layerStance: StanceHandle | null = null

  setLayers(visible: boolean): void {
    if (visible) {
      this.#layerStance?.release()
      this.#layerStance = null
      return
    }
    this.#layerStance ??= this.presentation.push({
      labels: false,
      showOrbits: false,
    })
  }

  /*
   * The host's renderer, once it has one. `null` under Node, and for as long as
   * the capability probe is still running.
   *
   * Here rather than only in React state because a renderer you cannot reach
   * from the console is a renderer you cannot debug: `engine.gl.description`
   * answers "am I actually on WebGPU", `engine.gl.tone.shoulder.value = 0.6`
   * retunes the highlight roll-off without a reload, and `engine.gl.renderer.info`
   * is the draw-call count. The dock reads the same object, so what is displayed
   * and what is inspected cannot disagree.
   */
  gl: RendererHandle | null = null

  /**
   * Where the boot cover is, supplied by the app that owns `firstLight`. A
   * driver asks `ir.status().boot` rather than reading the cover's markup.
   * An engine with no app around it has no cover to lift.
   */
  bootPhase: () => FirstLightPhase = () => 'done'

  /*
   * The modeled hull the player is flying, once its glTF resolves.
   *
   * `ShipModel` mounts it and `CameraRig` scales the chase distance from its
   * length. The selected hull can change during a session. It lives on
   * the engine rather than in module state in `SceneView`, because Vite
   * re-evaluates an edited render module while Fast Refresh preserves the
   * mounted components' hook state: a module-level copy resets to null mid-
   * session and the chase camera snaps back to the 6 m framing, inside the
   * saucer. The engine is the one singleton every HMR generation shares.
   * Null means the debug cone is standing in.
   */
  hull: LoadedShip | null = null

  /*
   * The hull `stagedModel` names — a playing script's hero prop, or the pad's
   * parked Rocinante — once that glTF resolves.
   *
   * A second slot rather than a swap of `hull`, because `hull` is read as the
   * player's: `CameraRig` solves the chase distance from its length, `WarpFx`
   * scales the streaks from it and `ThrusterFx` keys the plumes on its id. A
   * scene's prop written there flows into all three — for the frames between
   * the script's last sample and the player's reload landing, the chase
   * frames a 46 m Rocinante at the entity's pose and its plumes burn beside
   * the Enterprise. Null means no script has asked for one yet, or the one
   * asked for is still loading; `hullOnStage` resolves which slot the frame
   * draws.
   */
  stagedHull: LoadedShip | null = null

  /**
   * The stations whose model the scene drew last frame, by address, and the
   * model it drew.
   *
   * Written by `Stations` and read by the planetarium's click, on the engine
   * for the reason `hull` is. A spacecraft takes a click only while something
   * of it is on screen, and the scene's `drawn` says only that a station is
   * near enough and large enough to be: between first sight and a 21.8 MB
   * model arriving, or after a load that failed, nothing is there. The model
   * is what the click is tested against, triangle by triangle
   * (`render/modelNear.ts`), because its bounding sphere is mostly space.
   */
  readonly stationsDrawn = new Map<string, Object3D>()

  /**
   * The model `stagedHull` is loaded against: the script's prop while a
   * playing scene names one, the Rocinante the Mars pad fixture parks beside
   * its walker, and null for the player's own hull.
   */
  get stagedModel(): string | null {
    return (
      this.cinematic?.ship.model ??
      (this.character.padPreview ? 'rocinante' : null)
    )
  }

  /**
   * The hull the frame draws: the staged model when there is one, the
   * player's otherwise. Null while a staged model is still loading, so
   * nothing scales an effect from the wrong hull in the meantime.
   */
  get hullOnStage(): LoadedShip | null {
    const model = this.stagedModel
    if (model === null) return this.hull
    return this.stagedHull?.id === model ? this.stagedHull : null
  }

  /*
   * The frame's cinematic state, in render space, when a cutscene is playing.
   *
   * The director (in devtools) speaks universe coordinates; this is its output
   * converted through the frame's origin, ready for the scene components to
   * copy onto objects. On the engine rather than in any module for the same
   * reason `hull` is: `CameraRig`, `ShipModel`, the effects layer and the DOM
   * overlay all read it every frame, and module state in an edited render file
   * silently resets under Fast Refresh. `null` means no cutscene — the whole
   * system dormant, which is the normal state of the game.
   */
  get cinematic(): CinematicView | null {
    return this.owner?.arm === 'cutscene' ? this.owner.cinematic : null
  }

  /*
   * The planetarium's camera, in render space, when the observatory owns the
   * frame — the second producer of a presentation eye. `null` means the
   * camera belongs to a script, the walker or the ship.
   */
  get observer(): ObserverView | null {
    return this.owner?.arm === 'observatory' ? this.owner.view : null
  }

  /** The walker camera, in render space, when the walker owns the frame. */
  get characterCamera(): ObserverView | null {
    return this.owner?.arm === 'walker' ? this.owner.view : null
  }

  /*
   * Who owns this frame, published once by `#step` in render space: the arm
   * `resolveFrameOwner` chose, its eye, and the player's ship. Every consumer
   * switches on `arm` rather than re-deriving the precedence, and `null` is
   * a frame no arm could supply an eye for, which publishes no eye at all.
   *
   * On the engine rather than in any module for the reason `hull` is: the
   * scene components read it every frame, and module state in an edited
   * render file silently resets under Fast Refresh.
   */
  owner: PresentedFrame | null = null

  /*
   * Whether to trace each body's orbit, and the traces themselves.
   *
   * Presentation, like `showShip`, and rebuilt rather than sampled: a trace is
   * a period of Kepler solves per body — a few milliseconds for a system — and
   * doing that per frame would be a visible hitch at every time warp. What
   * makes rebuilding rare enough is that a trace's *shape* is fixed in its
   * primary's frame; only the anchor moves, and the scene component re-hangs
   * the curve on the primary's current position for one vector add per point.
   * See `orbitPaths.ts`, which carries the anchor for exactly this.
   */
  showOrbits = false
  /** Whether a trace is drawn for everything, or only for the subject's context. */
  orbitScope: OrbitScope = 'context'
  get orbits(): readonly OrbitPath[] {
    return this.#traces.visible(this.#generation)
  }
  /** The traces, sampled and filtered; `orbitTraces.ts` says why in two halves. */
  readonly #traces = new OrbitTraceCache()

  /**
   * URL of an audio track that stands in for a scene's declared soundtrack.
   *
   * A script names its music (`CutsceneScript.soundtrack`); the title
   * sequence is timed against a piece this repository does not carry, which
   * `scripts/media.mjs` pulls out of the site's R2 bucket at build time into
   * `apps/game/public/media/`, and `hud/CutsceneOverlay.tsx` probes for it
   * and adopts it when it is there. Set from the console
   * (`engine.cutsceneAudio = '/media/other.m4a'` after dropping a local file
   * into `apps/game/public/media/`) and the overlay plays that file instead,
   * kept within a lip-sync tolerance of the reference clock — for a scene
   * that declares a soundtrack. A scene without one stays silent whatever
   * this holds: sound is staging, and the script is where staging is set.
   */
  cutsceneAudio: string | null = null

  /**
   * The frame's phase sequence, one instance for the life of the engine.
   *
   * A field rather than a local, so the boundary survives from `open` to the
   * last `step` without being threaded through nine call sites — and so the
   * allocation happens once rather than sixty times a second.
   */
  readonly #phases = new PhaseClock('game.engine')

  /**
   * When the previous animation frame began, so a `frame` entry can cover the
   * interval between them rather than the engine's share of one.
   *
   * `null` until the first frame has been drawn. Written unconditionally, even
   * while the level is `off`, so that turning it on mid-session cannot emit a
   * first bar reaching back to whenever it was last on.
   */
  #lastFrameStart: number | null = null

  #scene: RenderScene | null = null
  #frameMs = 16
  #fps = 60
  #ticksLastFrame = 0
  /*
   * The world generation: bumped once, in `#invalidateDerived`, wherever the
   * world is replaced. The star survey and the orbit traces key on it rather
   * than being cleared field by field, so nothing derived from a world can
   * outlive it by being left off a list.
   */
  #generation = 0
  readonly #survey = new StarSurvey((request) => {
    const pool = this.pool()
    return pool === null
      ? surveySkyTask.run(request, { canceled: () => false })
      : pool.run(surveySkyTask, request)
  })

  constructor(options: GameEngineOptions = {}) {
    this.session = openSession({
      ...(options.canFly === undefined ? {} : { canFly: options.canFly }),
      ...(options.seed === undefined ? {} : { seed: options.seed }),
      ...(options.catalog === undefined ? {} : { catalog: options.catalog }),
      ...(options.build === undefined ? {} : { build: options.build }),
      // `undefined` means "the browser default"; `null` means "no pool at all".
      workers:
        options.workers === undefined
          ? () => createBrowserWorkerPort()
          : options.workers,
      poolSize: poolSize(),
      now: options.now ?? (() => performance.now()),
      store: options.store ?? new IndexedDbSaveStore(),
      // The one production adapter of the render side, whole.
      render: {
        declareCut: () => this.declareCut(),
        picture: (debug) => {
          if (debug !== undefined) {
            if (!isPictureDebug(debug))
              throw new Error(
                `Unknown picture diagnostic. Choose ${PICTURE_DEBUG_VIEWS.join(', ')}.`,
              )
            this.pictureDebug = debug
          }
          return this.sensorDiagnostics?.picture ?? null
        },
        reach: (view) => {
          if (view !== undefined) {
            if (!isReachView(view))
              throw new Error(
                `Unknown view of the sun's reach. Choose ${REACH_VIEWS.join(', ')}.`,
              )
            setReachView(view)
          }
          return reachView()
        },
        guide: () => this.guide,
        soundtrack: () => this.soundtrack,
        scene: () => this.#scene,
        frameStats: () => this.frameStats(),
        // No renderer, a renderer under the boot cover, or the cover lifted.
        boot: () =>
          this.gl === null
            ? 'booting'
            : this.bootPhase() === 'done'
              ? 'booted'
              : 'drawing',
        terrain: () => this.terrain(),
        terrainCache: () => this.terrainCache(),
        clearTerrainCache: () => this.clearTerrainCache(),
        galaxyRender: () => this.galaxyRenderer?.() ?? null,
        clouds: () => this.sensorDiagnostics?.clouds ?? null,
        cloudRadiance: () => this.cloudRadiance?.() ?? Promise.resolve(null),
        lensView: () => this.lensView(),
        framingLens: () => this.framingLens(),
        cameraProcessing: () => {
          const { peak: _peak, ...processing } = this.sensorSettings
          return { ...processing, range: { ...processing.range } }
        },
        setWeather: (weather, address) =>
          this.pictureWeather.apply(this, weather, address),
        setCameraProcessing: (processing) =>
          this.requestSensorSettings({
            ...processing,
            peak: this.sensorSettings.peak,
          }),
        pixelRatio: () => this.displayRatio,
        setFlightLens: (lens) => this.requestLens(lens),
        timing: () => browserTimingPort,
        setChrome: (visible) => this.setChrome(visible),
        setLayers: (visible) => this.setLayers(visible),
        measureGpu: (frames) => this.measureGpu(frames),
        measurePasses: (frames) => this.measurePasses(frames),
      },
      onWorldReplaced: () => this.#invalidateDerived(),
    })
    this.harness = this.session.harness
    this.character = new CharacterController(this)
    this.cutscene = createCutsceneSession({
      director: this.harness.cutscene,
      // The one reader of this field on the presentation side. It used to have
      // three, in three components, answering the same question.
      paused: () => this.world.clock.paused,
      pause: () => this.harness.pause(),
      resume: () => this.harness.resume(),
      // `#step` writes the owner once a frame, so a stop is invisible to
      // anything that reads it before the next one — the store's sampler, and
      // the player's own exit, which republishes the snapshot as it leaves.
      stopped: () => {
        if (this.owner?.arm === 'cutscene') this.owner = null
      },
    })
    let observerStance = false
    this.presentation = createPresentationStack((stance) => {
      if (observerStance !== stance.observatory) this.declareCut()
      observerStance = stance.observatory
      this.showShip = stance.showShip
      this.showOrbits = stance.showOrbits
      this.labels = stance.labels
      this.orbitScope = stance.orbitScope
      this.flareArtifacts = stance.flareArtifacts
      this.chrome = stance.chrome
      // The observatory's *lifetime*, not the camera: a layer that was holding
      // a target releases it on the way out, and the camera falls back to the
      // ship through the precedence in `#step` exactly as it always did.
      if (!stance.observatory) this.harness.observatory.clear()
    })
    this.saves = this.session.store
    this.#archive =
      options.heightfieldArchive === undefined
        ? typeof indexedDB === 'undefined'
          ? null
          : new HeightfieldArchive(new IndexedDbHeightfieldStore())
        : options.heightfieldArchive
    const pool = this.session.pool()
    const fallback = pool === null ? null : poolHeightfieldSource(pool)
    this.#preparation = new SurfacePreparation(pool)
    this.#terrain = new TerrainStreamer(
      pool,
      fallback === null ? null : this.#archived(fallback),
      this.#preparation,
    )
    /*
     * The level, forwarded across the worker boundary.
     *
     * A worker is a separate global scope with its own module registry, so it
     * cannot read `browserTiming.ts`'s level and has to be sent it. The engine
     * is the one thing that holds both the switch and the pool, and it fires
     * once on subscribe — the level is decided in `main.tsx` before any engine
     * exists, and a change-only subscription would leave a pool built after
     * `?timing=full` never hearing about it.
     */
    this.#releaseTiming = onTimingLevel((level) => {
      this.session.pool()?.setTimingLevel(level)
    })
    this.#start()
  }

  readonly #releaseTiming: () => void

  /** Live read, never a captured reference — loading a save replaces it. */
  get world(): World {
    return this.session.world
  }

  /**
   * The layer that holds the interface out of the frame, while there is one.
   *
   * A push rather than a field, because clearing the chrome is a viewer's
   * override on top of whatever the mode asked for — the same shape as the
   * ship toggle — and `release()` means "whatever was underneath" rather than
   * a literal `true` that a later mode might not have wanted.
   */
  #chromeStance: StanceHandle | null = null

  /**
   * Put the interface in or out of the frame.
   *
   * Here rather than in React state so that `Shift+H`, `ir.chrome(false)` and
   * a plate script all reach one switch. It is the state a plate is defined to
   * be taken in, and a plate has to be reproducible from a script.
   */
  setChrome(visible: boolean): void {
    if (visible) {
      this.#chromeStance?.release()
      this.#chromeStance = null
      return
    }
    this.#chromeStance ??= this.presentation.push({ chrome: false })
  }

  /* ----------------------------------------------------------------------- */
  /* The render side of the host                                             */
  /* ----------------------------------------------------------------------- */

  scene(): RenderScene | null {
    return this.#scene
  }

  /**
   * Where the camera stands and looks this frame, in render space. Null
   * before the first scene.
   *
   * A script's camera and the observatory's or the walker's are the frame
   * owner's own pose. The ship arm's is not the entity's: it is
   * `flightCameraPose`, the chase behind the hull or the orbit beside it with
   * the head turned as the flight camera says. The offset scales with the
   * modeled hull once one is mounted; the hand-tuned 6 m default covers the
   * debug cone, whose orbit is measured against the same length.
   *
   * One function with two readers, which is why it is here rather than in
   * `CameraRig`: the terrain streamer needs the camera's forward inside
   * `#step`, before any component has run, and a second copy of the chase
   * arithmetic for it would be a second producer of the pose that only agrees
   * with the first until one of them changes.
   */
  cameraPose(): { readonly position: Vec3; readonly orientation: Quat } | null {
    const scene = this.#scene
    if (scene === null) return null
    const owner = this.owner
    if (owner !== null && owner.arm !== 'ship')
      return owner.arm === 'cutscene'
        ? owner.cinematic.camera
        : owner.view.camera
    return flightCameraPose(
      scene,
      this.harness.flightCamera.state,
      this.hull === null ? 6 : this.hull.lengthMeters,
      this.hull === null ? CHASE_OFFSET : undefined,
    )
  }

  frameStats(): FrameStats {
    return {
      fps: this.#fps,
      frameMs: this.#frameMs,
      ticksLastFrame: this.#ticksLastFrame,
    }
  }

  pool(): WorkerPool | null {
    return this.session.pool()
  }

  /**
   * Install the heightfield producer the renderer offers, or take it away.
   *
   * The GPU tile producer follows the renderer, which arrives after this
   * engine is built and is rebuilt when the HDR preference remounts the
   * canvas — so it is a setter rather than a constructor option, like `gl`.
   * `null` puts the pool back.
   */
  setHeightfieldSource(source: ArchivedSource | null): void {
    /*
     * Held until the surface is prepared, inside the archive: a stored tile
     * needs no graph, and the producer's pack reads one. The orbital bake asks
     * for ninety-six tiles the first frame a generated world is in view, and
     * unheld, that pack builds the graph in the arrival frame.
     */
    this.#terrain.heightfields.preferred =
      source === null ? null : this.#archived(this.#preparation.holding(source))
  }

  /**
   * Settles once the body at `address` can be read on this thread without
   * building anything here, starting the preparation if nothing has.
   *
   * At once for an address with no loaded body, and for a body with no solid
   * surface: the site list draws an empty state for both and reads no ground.
   * At once for a body that does not drain, too: its graph is a null nothing
   * builds, and the site list's own search is the whole cost of reading it.
   *
   * Asked again when the wait is canceled, because that is a replaced world:
   * the address names a new body, and a load with the same seed changes
   * neither of the site list's keys, so nothing else would ask.
   */
  async surfacePrepared(address: string): Promise<void> {
    for (;;) {
      const body = this.bodyFor(address)
      if (body === null || !hasSolidSurface(body) || !drains(body.surface))
        return
      if ((await this.#preparation.whenPrepared(body.surface)) !== null) return
    }
  }

  /** A source, answering from the archive first when there is one. */
  #archived(source: ArchivedSource): HeightfieldSource {
    return this.#archive?.wrap(source) ?? source
  }

  /** Shared CPU/GPU archive counters and the host's bounded storage usage. */
  async terrainCache() {
    const archive = this.#archive
    let storage = null
    let available = archive !== null
    try {
      storage = (await archive?.storage()) ?? null
    } catch {
      available = false
    }
    return { available, activity: archive?.stats() ?? null, storage }
  }

  async clearTerrainCache(): Promise<void> {
    await this.#archive?.clear()
  }

  get starField(): StarField {
    return this.#survey.field(this.#generation)
  }

  terrainState(): TerrainState {
    return this.#terrain.state()
  }

  /**
   * The drawn ground under the eye while a body's ground is streaming, as
   * radii from its center in meters (`TerrainStreamer.groundUnderEye`): what
   * hides the sun's flare from a standing eye, in place of the sunk sphere.
   */
  groundUnderEye(): GroundUnderEye | null {
    return this.#terrain.groundUnderEye()
  }

  /** Streaming and orbital baking share one heightfield routing policy. */
  get heightfields(): Heightfields {
    return this.#terrain.heightfields
  }

  /**
   * The deposit slope table of the body whose ground is streaming, or null
   * until a worker has measured it — asked every frame by the material's
   * host, and the asking is what starts it, once the surface is prepared and
   * no tile waits in the pool's queue. The deposits read the mesh's own slope
   * until then.
   */
  depositSlopeTable(): DepositSlopeTable | null {
    const surface = this.#terrain.surface
    return surface === null ? null : this.#preparation.slopes(surface)
  }

  /**
   * A surface's deposit slope table once a worker has measured it, through
   * the one preparation the ground reads it from, so a body is measured
   * once whichever of the ground and the bake asks first.
   */
  depositSlopes(surface: SurfaceParameters): Promise<DepositSlopeTable | null> {
    return this.#preparation.whenSlopes(surface)
  }

  /**
   * The body at an address, out of the loaded world, or null.
   *
   * For a reader holding a `RenderBody` — the scene's description, which
   * carries the address and the appearance and not the surface — that needs
   * the body itself: the orbital bake wants `surface`, and the scene is
   * right not to carry a surface grammar per drawn body per frame.
   *
   * `world.system` rather than `loadSystem`, because the bake also asks about
   * addresses it is *holding* rather than drawing, and those outlive their
   * system: `updateInterest` unloads anything past 7.5 ly, and a replaced
   * world keeps none of the previous galaxy's ids. `loadSystem` answers a
   * question about a system that is gone by regenerating it — installing its
   * frames and recording a `system-loaded` inside a cache eviction — or by
   * tripping its own `Unknown system` invariant out into the frame loop. An
   * address nothing has loaded has no body, which is what this already says.
   */
  bodyFor(address: string): Body | null {
    const parsed = parseAddress(address)
    if (parsed.kind !== 'body') return null
    const system = this.world.system(parsed.system)
    if (system === undefined) return null
    return findBody(system, parsed.body) ?? null
  }

  /**
   * What the streamer holds this frame, as data the harness can return.
   *
   * The triangle count is summed from the drawn set rather than multiplied out
   * from a constant. A patch is 64² quads and its resolution is a parameter, so
   * a figure that quoted 8,192 would be the one number in the terrain baseline
   * nobody re-measured.
   */
  terrain(): TerrainReport | null {
    const { bodyAddress, ...rest } = this.#terrain.summary()
    const surface = this.#terrain.surface
    return {
      body: bodyAddress,
      ...rest,
      depositsPending:
        surface !== null && this.#preparation.slopesPending(surface),
    }
  }

  /**
   * Everything derived from the world, dropped in one place.
   *
   * Called whenever the world is replaced. Split across `replaceWorld` and
   * `load`, whichever path missed a field kept the previous world's — the
   * starfield across a jump of four light years.
   */
  #invalidateDerived(): void {
    this.character.reset()
    // Not how a cut drops it — `harness.load` declares one, and the epoch
    // does that — but derived from the world all the same, so it goes with
    // everything else here.
    this.#onFootMemory = null
    if (this.owner?.arm === 'walker') this.owner = null
    this.characterView = null
    this.characterViews = []
    this.rotationStop = null
    this.origin = null
    this.snapshot = null
    this.#scene = null
    this.#generation += 1
    this.#terrain.clear()
    this.#preparation.clear()
    log.info('world replaced, derived state dropped', {
      tick: this.world.clock.tick,
    })
  }

  /** Frame the opening shot. The ship itself is placed by `openSession`. */
  #start(): void {
    /*
     * Earth, three-quarter lit, from the `gibbous` bookmark — not the session's
     * default target in a 400 km sunward orbit, which opened on a flat
     * full-phase wall of Mercury. The first frame is the one place the game
     * chooses its own composition, and Earth is the one disk every player can
     * judge at a glance. The galaxy-relative form, because the address resolves
     * against whatever galaxy this seed named; Sol itself is in every world —
     * it is home.
     */
    this.harness.shot('gibbous', 's:SOL/b:2')
    log.info('universe ready', {
      seed: this.world.seedText,
      seedHex: formatSeed(this.world.rootSeed),
      system: this.session.system.name,
      opening: 'Earth · gibbous',
    })
  }

  /**
   * One animation frame.
   *
   * `delta` is wall-clock seconds. It reaches the clock and nothing else — the
   * simulation is stepped a whole number of fixed ticks, and the leftover is
   * the interpolation alpha for presentation.
   */
  frame(delta: Seconds): void {
    const started = performance.now()
    this.#step(delta, started)
    const elapsed = performance.now() - started

    this.#frameMs = this.#frameMs * 0.9 + elapsed * 0.1
    this.#fps = delta > 0 ? this.#fps * 0.9 + (1 / delta) * 0.1 : this.#fps

    /*
     * Sampled out here rather than at the end of `#step`, because `#step`
     * returns early on a frame with no player and those are exactly the frames
     * worth seeing on a plot — a gap in the trace during a load is information,
     * and a plot that quietly omits them shows a frame rate the session never
     * had.
     *
     * `renderer.info` is last frame's, because this runs before the draw. That
     * is the correct pairing anyway: the draw call count belongs to the scene
     * that produced it, not the one being built now.
     *
     * Nothing here allocates. `clock.achievedTimeScale` and `pool.queued` exist
     * as getters precisely so this loop does not build two throwaway objects a
     * frame to read two numbers off them.
     */
    const render = this.gl?.renderer.info.render
    this.metrics.sample({
      periodMs: delta * 1000,
      engineMs: elapsed,
      ticks: this.#ticksLastFrame,
      achievedTimeScale: this.world.clock.achievedTimeScale,
      drawCalls: render?.drawCalls ?? Number.NaN,
      triangles: render?.triangles ?? Number.NaN,
      queuedJobs: this.pool()?.queued ?? Number.NaN,
      heapMb: usedHeapMb(),
    })

    /*
     * Two entries, and which budget each is judged against is the whole point.
     *
     * `engine` is this method's own work — ticks, snapshot, scene build, terrain
     * reconciliation — and it is what `metrics.engineMs` plots against
     * `ENGINE_BUDGET_MS`. `frame` is the wall-clock interval between animation
     * frames, which is what `metrics.period` plots against `DROPPED_FRAME_MS`.
     *
     * They were one entry, named `frame`, covering the engine step and colored
     * against 25 ms — which is `perfBudgets.ts`'s constant for the *period*, and
     * that file's own comment warns that "coloring on the budget alone gets this
     * wrong in the most misleading direction". It did: a session whose engine ran
     * at 2 ms while the renderer took 28 reported "none over 25 ms", because the
     * only thing being compared to 25 was the half that was fine.
     *
     * **The period covers the frame that just ended, not the one starting now.**
     * `[#lastFrameStart, started]` is the interval every span from the previous
     * frame actually falls inside — its engine phases, and the ten `useFrame`
     * consumers that run *after* `frame` returns and would otherwise be outside
     * any frame at all. That containment is what lets `ir.profile` compute a
     * share of wall clock and name a Render span as the thing that dominated a
     * late frame. Skipped on the first frame, which has no previous.
     *
     * The counts ride on the period entry, which is where they belong: they are
     * last frame's draw, and last frame is what this bar covers. Built only at
     * `full` — `trace` has no properties channel, so formatting four integers
     * into strings sixty times a second would fill a table nothing renders.
     */
    if (timer.on) {
      timer.measure(
        'engine',
        started,
        started + elapsed,
        elapsed > ENGINE_BUDGET_MS ? ENGINE_LATE : ENGINE_PHASE,
      )
      const previous = this.#lastFrameStart
      if (previous !== null) {
        const late = started - previous > DROPPED_FRAME_MS
        timer.measure(
          'frame',
          previous,
          started,
          timingDetailed()
            ? {
                track: 'Engine',
                group: TRACK_GROUP,
                color: late ? 'error' : 'primary',
                properties: [
                  ['drawCalls', String(render?.drawCalls ?? 0)],
                  ['triangles', String(render?.triangles ?? 0)],
                  ['ticks', String(this.#ticksLastFrame)],
                  ['queued', String(this.pool()?.queued ?? 0)],
                ],
              }
            : late
              ? ENGINE_LATE
              : ENGINE_PHASE,
        )
      }
    }
    // Outside the `timer.on` branch: turning the level on mid-session must not
    // produce a first `frame` bar reaching back to whenever it was last off.
    this.#lastFrameStart = started

    // Now that the previous frame's counters have been recorded, clear them for
    // the draw that follows. `autoReset` is off for the reason given where it is
    // turned off; this is the other half of that decision.
    this.gl?.renderer.info.reset()
  }

  /**
   * The eight distinguishable things a frame does, which `engineMs` reports as
   * one number.
   *
   * `started` comes from `frame` rather than being read again here, so the
   * phases begin exactly where the frame does and the tiling has no gap at its
   * head. Every `#phases.step` closes the phase since the previous boundary and
   * opens the next one there — see `frameTiming.ts` for why one read per
   * boundary rather than a pair per span, which is a fact about the clock's
   * 100 µs resolution rather than a micro-optimization.
   *
   * The early returns below emit nothing further, and that is the honest
   * picture: a frame with no camera or no player did not do the work, and a gap
   * in the trace during a load is information.
   */
  #step(delta: Seconds, started: number): void {
    this.presentationTime += Math.max(0, Math.min(0.1, delta))
    this.#phases.open(started)
    this.#ticksLastFrame = this.world.advance(delta)
    /*
     * The tick batch, never one entry per tick: 64 marks a second is the
     * instrumentation becoming the load.
     *
     * **The name is `advance` on every frame and the two counts ride in
     * `properties`,** which is the same trade `serveTasks` makes for a region
     * address and for the same three reasons: a label is the aggregation key in
     * `ir.profile`, a key in the sink's retained-name set, and the argument to
     * `clearMeasures`. `achievedTimeScale` is `timeScale × steps / wanted`, and
     * once the step budget caps — which is what the warp button is for — that
     * ratio is a different float every frame. Folding it in gives one bucket
     * per frame, a name set that grows at frame rate, and a flame chart in
     * which no two bars share a name, precisely in the mode where frames are
     * most likely to be late.
     *
     * Behind `timingDetailed()`, so the ternary evaluates to a frozen constant
     * at every level below `full` and this call site allocates nothing. It has
     * to be here rather than inside `step`: arguments are evaluated before the
     * call, so a string built for a `PhaseClock` that is closed is a string
     * built for nothing, sixty times a second, in the shipped build.
     */
    this.#phases.step(
      'advance',
      timingDetailed()
        ? {
            ...ENGINE_PHASE,
            properties: [
              ['ticks', String(this.#ticksLastFrame)],
              ['warp', this.world.clock.achievedTimeScale.toFixed(2)],
            ],
          }
        : ENGINE_PHASE,
    )

    if (
      this.harness.cutscene.status() === null &&
      this.harness.observatory.target !== null
    )
      this.harness.observatory.advanceTime(delta)
    this.pictureWeather.frame(this, this.harness.observatory.target !== null)
    // A surface stage holds its ephemeris epoch while the director samples
    // live render time. Feeding the held snapshot time back freezes the playhead.
    // Sampling before the player lookup also lets a scene end during a hand-off.
    const cinematic = this.harness.cutscene.sample(this.world.clock.renderTime)
    this.#phases.step('cutscene', ENGINE_PHASE)
    const shot = snapshot(
      this.world,
      undefined,
      cinematic?.presentationTime ??
        (cinematic === null && this.harness.observatory.target !== null
          ? this.harness.observatory.time
          : undefined),
    )
    this.snapshot = shot
    this.#phases.step('snapshot', ENGINE_PHASE)

    /*
     * The observatory's eye, when a cutscene is not already holding the camera.
     *
     * `delta` rather than simulation time: the fly-to easing is a presentation
     * filter, and a planetarium in which pausing the clock also froze a
     * transition mid-flight would be a bug in every screenshot taken while
     * paused. It reads the lens off this engine when it needs one, so nothing
     * has to be pushed into it first.
     */
    const observed =
      cinematic === null ? this.harness.observerSample(delta) : null
    this.#phases.step('observatory', ENGINE_PHASE)

    const player = this.session.player()
    const camera =
      player === null
        ? undefined
        : shot.entities.find((entity) => entity.id === player)

    const onFoot = presentOnFoot({
      shot,
      player,
      view: this.character.view,
      pitch: this.character.pitch,
      delta,
      epoch: this.pictureEpoch,
      memory: this.#onFootMemory,
    })
    this.#onFootMemory = onFoot.memory

    // The one precedence order, written once in `frameOwner.ts`.
    const owner = resolveFrameOwner({
      cutscene: cinematic?.camera ?? null,
      observatory: observed ?? null,
      walker: onFoot.pose,
      player: camera ?? null,
      walkerShip: this.character.ship,
      walking: this.character.active,
    })
    this.#presentedPose = owner?.pose ?? null
    if (owner === null) {
      // Nothing owns the camera this frame. Publishing that is the point: an
      // eye held across a frame nobody owns is what latched the chrome off,
      // and the rig reads only the arm that owns the frame.
      this.owner = null
      return
    }
    const eye = owner.pose.position

    this.origin = originForCamera(this.origin, eye)
    const origin = this.origin
    const inRender = (pose: ObserverPose): ObserverView['camera'] => ({
      position: toRenderSpace(origin, pose.position),
      orientation: orientationToRenderSpace(origin, pose.orientation),
    })
    // Every character in the frame gets a view, the player's own drawn only
    // from outside its head. A second player's suit arrives the same way a
    // second ship does: as an entity in the snapshot, not a second producer.
    const views: CharacterView[] = onFoot.walkers.map((walker) => ({
      id: walker.id,
      position: toRenderSpace(origin, walker.feet),
      orientation: orientationToRenderSpace(origin, walker.orientation),
      visible:
        (owner.arm === 'walker' || owner.arm === 'ship') &&
        (!walker.own || this.character.view === 'third'),
      animation: walker.animation,
      speed: walker.speed,
      forward: walker.forward,
      right: walker.right,
    }))
    this.characterViews = views
    this.characterView = views.find((view) => view.id === player) ?? null
    this.owner =
      owner.arm === 'cutscene' && cinematic !== null
        ? {
            arm: 'cutscene',
            ship: owner.ship,
            cinematic: {
              frame: cinematic.frame,
              presentationTime: cinematic.presentationTime,
              elapsedSeconds: cinematic.elapsedSeconds,
              stage:
                cinematic.stage === undefined
                  ? undefined
                  : {
                      model: cinematic.stage.model,
                      placementId: cinematic.stage.placementId,
                      position: toRenderSpace(
                        this.origin,
                        cinematic.stage.position,
                      ),
                      orientation: orientationToRenderSpace(
                        this.origin,
                        cinematic.stage.orientation,
                      ),
                    },
              lens: cinematic.lens,
              camera: {
                position: toRenderSpace(this.origin, cinematic.camera.position),
                orientation: orientationToRenderSpace(
                  this.origin,
                  cinematic.camera.orientation,
                ),
              },
              ship: {
                position: toRenderSpace(this.origin, cinematic.ship.position),
                orientation: orientationToRenderSpace(
                  this.origin,
                  cinematic.ship.orientation,
                ),
                visible: cinematic.ship.visible,
                model: cinematic.ship.model,
                throttle: cinematic.ship.throttle,
              },
              texts: cinematic.texts,
              effects: cinematic.effects,
            },
          }
        : owner.arm === 'observatory' || owner.arm === 'walker'
          ? {
              arm: owner.arm,
              ship: owner.ship,
              view: { camera: inRender(owner.pose) },
            }
          : { arm: 'ship', ship: owner.ship }

    /*
     * Everything above is camera; everything below is the scene, which takes
     * the owner's eye and needs no entity. A playerless observatory frame is
     * drawn from the observatory's eye like any other.
     */

    // The render-space transforms above belong to no phase — a handful of
    // quaternion multiplies — and charging them to whichever phase happens to
    // follow is a lie the tiling would make invisible.
    this.#phases.skip()

    /*
     * The lens reaches the scene as thresholds, so the tier a body draws at
     * follows the optics it is being looked at through — a telephoto resolves a
     * distant moon into a sphere at a distance a wide lens still draws as a
     * point. Only the point-to-billboard step moves; `lod.ts` says why the
     * other two do not.
     */
    const view = this.lensView()
    this.#scene = buildScene(
      shot,
      this.origin,
      camera === undefined ? null : camera.id,
      owner.eye,
      view === null ? undefined : lodThresholds(view.lens, view.viewport),
    )
    const pad = this.character.padPreview
      ? this.#scene.structures.find((structure) => structure.id === MARS_PAD.id)
      : undefined
    this.parkedRocinante =
      pad === undefined
        ? null
        : {
            position: Vec.add(
              pad.position,
              Q.rotate(pad.orientation, vec3(0, ROCI_HALF_LENGTH, 0)),
            ),
            orientation: Q.multiply(
              pad.orientation,
              lookAlong(vec3(0, 1, 0), vec3(0, 0, -1)),
            ),
          }
    this.#phases.step('scene', ENGINE_PHASE)

    /*
     * `shot.renderTime`, not the clock: the snapshot presents the world one tick
     * in the past, and terrain that disagrees with the ship about what time it
     * is drifts from under it by 800 m at orbital speed.
     *
     * And `presentationTime` beside it, for the look-ahead's velocity. A
     * cutscene that declares its own instant pins `shot.renderTime` for the
     * whole scene, so a delta taken from it is zero on every frame of the
     * fastest camera in the game; the presentation clock advances whether or
     * not the instant does.
     *
     * The whole `RenderBody` rather than its address, because a patch has to
     * ride the compression `placeAt` gave the body it sits on. Past
     * `NEAR_LIMIT` the sphere is drawn nearer and smaller so its angular size
     * survives, and terrain placed at true meters against it would be a
     * different object at a different distance.
     */
    // The lens the selection is made against, set beside the eye it is made
    // from. A per-frame presentation input and not the streamer's to decide,
    // and the *pair* rather than its halves — a lens measured over a viewport
    // it never landed on is a selection nobody can reproduce.
    this.#terrain.lensView = view
    this.#terrain.cellPixels = cellPixelsFor(this.surfaceQuality.terrain)
    // And where it looks, so a long lens spends its patches inside the frame.
    const looking = this.cameraPose()
    this.#terrain.forward =
      looking === null ? null : Q.rotate(looking.orientation, FORWARD)
    this.#terrain.update(
      this.world,
      shot.renderTime,
      this.presentationTime,
      eye,
      this.origin,
      this.#scene.terrainCandidates[0] ?? null,
    )
    /*
     * One phase on the Engine track; the streamer's own five are on the Terrain
     * track inside it. Two tracks at two granularities is what tracks are for —
     * these tile the engine step and those tile this — and it is why a
     * share-of-frame sum is taken per track rather than across all of them.
     */
    this.#phases.step('terrain', ENGINE_PHASE)

    this.#survey.update(this.#generation, eye, this.world)
    // A star sweep fires once per 8 ly of hysteresis, so it is rare and large —
    // exactly the shape a mean over 240 frames cannot show and a track can.
    this.#phases.step('survey', ENGINE_PHASE)

    this.#maybeTraceOrbits()
    this.#phases.step('orbits', ENGINE_PHASE)
  }

  /**
   * Keep the orbit traces in step with what is loaded.
   *
   * Rebuilt when the toggle turns on, when a save replaces the world, and when
   * the set of loaded systems changes — and at no other time. A timer would be
   * the obvious alternative and would be wrong twice: it rebuilds when nothing
   * has changed, and it does *not* rebuild at the moment a new system loads,
   * which is the one moment there is something new to draw.
   */
  #maybeTraceOrbits(): void {
    if (!this.showOrbits) {
      this.#traces.hide()
      return
    }
    const systems = this.world.loadedSystems()
    /*
     * Which traces are worth drawing depends on what is being looked at, so the
     * focused frame is part of the scope.
     *
     * Everything at once is what the first version drew, and in a system viewed
     * from inside it is a dozen ellipses seen edge-on — a fan of near-straight
     * lines across the frame that says nothing about anything. A planetarium
     * shows the *context* of its subject: the orbits of its siblings, and the
     * orbits of the things going round it. That is two relationships, and both
     * are one field on the path. `visibleOrbits` and `orbitScopeKey`, in
     * `packages/devtools/src/orbitPaths.ts`, are the rule and its key.
     */
    const focus = this.harness.observatory.target?.frame ?? null
    this.#traces.update(
      this.#generation,
      systems.map((system) => system.id),
      {
        focus,
        // The frame the subject itself orbits, so its siblings can be recognized.
        grandparent:
          focus !== null && this.world.frames.has(focus)
            ? this.world.frames.get(focus).parent
            : null,
        subject: this.harness.observatory.target?.address ?? null,
        scope: this.orbitScope,
      },
      () => systems.flatMap((system) => orbitPaths(this.world, system)),
    )
  }

  /* --------------------------------------------------------------------- */
  /* Player commands                                                        */
  /* --------------------------------------------------------------------- */

  /**
   * The ship the keys fly, or null on foot.
   *
   * These commands are the flight keys and the throttle buttons, and the ones
   * the character context does not claim stay live beside it. A walker who
   * presses one meant to walk, so on foot they are dropped rather than
   * boarding the ship the way a harness verb does (`onFoot.ts`).
   */
  #pilot(): EntityId | null {
    return this.harness.onFoot.active ? null : this.session.player()
  }

  setControl(
    translation: [number, number, number],
    rotation: [number, number, number],
  ): void {
    const player = this.#pilot()
    if (player === null) return
    this.world.setControl(player, vec3(...translation), vec3(...rotation))
  }

  /** The main drive, 0..1. Returns the setting the world kept. */
  setThrottle(fraction: number): number {
    const player = this.#pilot()
    if (player === null) return 0
    return this.world.setThrottle(player, fraction).control.throttle
  }

  /**
   * The drive's setting on the ship the keys fly, 0..1; zero on foot. Read by
   * the pad's rumble, which is presentation and writes nothing.
   */
  throttle(): number {
    const player = this.#pilot()
    if (player === null) return 0
    return this.world.entities.get(player)?.control.throttle ?? 0
  }

  /** Walk the throttle by a step, from wherever it is. */
  nudgeThrottle(delta: number): number {
    const player = this.#pilot()
    if (player === null) return 0
    const held = this.world.entities.require(player).control.throttle
    return this.world.setThrottle(player, held + delta).control.throttle
  }

  toggleFlightAssist(): boolean {
    const player = this.#pilot()
    if (player === null) return false
    return this.world.setFlightAssist(
      player,
      !this.world.entities.require(player).flightAssist,
    )
  }

  killRotation(): void {
    const player = this.#pilot()
    if (player === null) return
    const entity = this.world.entities.require(player)
    const cue = rotationStopCue(
      entity.state.angularVelocity,
      entity.thrusters?.torque ?? 0,
      this.presentationTime,
    )
    if (cue !== null) this.rotationStop = { ...cue, entity: player }
    this.world.killRotation(player)
  }

  loadedSystemIds(): readonly SystemId[] {
    return this.world.loadedSystems().map((system) => system.id)
  }

  async save(slot: string = DEFAULT_SLOT): Promise<string> {
    const text = this.harness.save()
    await this.saves.write(slot, text)
    log.info('saved', { slot, bytes: text.length })
    return text
  }

  async load(slot: string = DEFAULT_SLOT): Promise<boolean> {
    const contents = await this.saves.read(slot)
    if (!contents.ok) {
      log.warn('load failed', { slot, error: contents.error })
      return false
    }
    const result = this.harness.load(contents.value)
    if (!result.ok) {
      log.warn('load failed', { slot, error: result.error })
      return false
    }
    // No `this.origin = null` here: `onWorldReplaced` already dropped every
    // piece of derived state, which is the point of having one hook. A
    // walker's held keys are not derived state — they are canonical, and a
    // headless load replays them — but no key is held in this browser after
    // a load, so the game's own load lets go of them (ADR-0047).
    this.character.stop()
    return true
  }

  dispose(): void {
    // Before the session, because releasing the subscription is what stops a
    // level change reaching a pool that is about to be terminated. `App.tsx`
    // holds the engine in a module `singleton ??=`, so StrictMode's second pass
    // returns the same instance and the browser never reaches here at all —
    // this is the tests' path, and the one a second host would take.
    this.#releaseTiming()
    // The ground before the session. A producer the host installed is the
    // host's to dispose, but the reference is this engine's, and so is the
    // window in flight on it: a job that lands after the pool is gone is an
    // answer into a cache nothing reads.
    this.#terrain.heightfields.preferred = null
    this.#terrain.clear()
    this.session.dispose()
  }
}
