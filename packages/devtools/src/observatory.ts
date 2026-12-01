import {
  formatDistance,
  formatReading,
  getLogger,
  type Meters,
  type Radians,
  type Seconds,
} from '@inertialref/shared'
import {
  type FrameId,
  type Quat,
  Quaternion as Q,
  UV,
  type UniverseVector,
  Vec,
  type Vec3,
} from '@inertialref/spatial'
import {
  type Body,
  bodyFixedFrameId,
  bodyFrameId,
  directionToGeodetic,
  formatAddress,
  parentOf,
  hasSolidSurface,
  parseAddress,
  type StarSystem,
  type SurveySite,
  systemFrameId,
  type SystemId,
  type UniverseAddress,
  walkBodies,
  planetCount,
} from '@inertialref/universe'
import {
  GALAXY_VIEWS,
  createGalaxyJourney,
  galaxyJourneyState,
  galaxyJourneyProgress,
  validateGalaxyJourney,
  type GalaxyJourneyRoute,
  type GalaxyView,
  isGalaxyView,
  anglesForPhase,
  angularRadius,
  applyDrag,
  applyLook,
  applyZoom,
  approachState,
  clampDistance,
  clampElevation,
  clampStanceHeight,
  distanceBounds,
  DRAG_RADIANS_PER_PIXEL,
  findComposition,
  framingDistance,
  isCentered,
  type LookOffset,
  NO_LOOK,
  MIN_DISTANCE_RADII,
  type ObserverState,
  observerPose,
  type Lens,
  placeComposition,
  RISE_CLEARANCE,
  riseFov,
  riseStance,
  shortestAngle,
  smooth,
  expApproach,
  stanceToward,
  verticalFov,
  verticalFovDegrees,
  zoomFactorForNotches,
} from '@inertialref/rendering'
import { pairFrame } from './tracking.ts'
import type { PictureFraming } from './pictures.ts'
import { dragSensitivityOf } from './dragSensitivity.ts'
import { currentSystemOf, resolveDestination } from './travel.ts'
import {
  heldBasis,
  holdOn,
  holdReading,
  type StationHold,
  stationSubject,
} from './stationHold.ts'
import type { Host } from './host.ts'
import { HeldTime } from './heldTime.ts'
import {
  bodyOf,
  type DescentStatus,
  SurfaceArm,
  type SurfaceStatus,
} from './surfaceArm.ts'
import {
  type DropAim,
  type EntryArcPreview,
  type StanceFlight,
} from './stanceGeometry.ts'

/*
 * The observatory: the planetarium's camera, bound to a live world.
 *
 * `packages/rendering/src/observer.ts` holds the arithmetic — where a camera
 * goes given a target and three numbers — and knows nothing about addresses,
 * frames or bodies. This is the half that does: it resolves what you named,
 * asks the world where that is *this tick*, and hands back a pose. The split is
 * the same one `cinematic.ts` and `cutscene.ts` make, and it exists for the
 * same reason: the geometry is then testable in Node without a universe, and
 * the resolution is testable with one.
 *
 * One deliberate difference from the cutscene director, worth naming because it
 * looks like a violation of that module's rule: **`sample` here does touch the
 * world.** A cutscene resolves its stage once at `prepare` and is a pure
 * function of the frame afterward, because a scripted scene must be
 * reproducible frame for frame. The observatory is the opposite kind of object
 * — it is *following* something that moves, and a planetarium that resolved
 * Jupiter's position once and then orbited where Jupiter used to be would drift
 * off it within a minute of time warp. Its determinism guarantee is weaker on
 * purpose: given the same tick and the same state, it returns the same pose.
 *
 * Nothing here is canonical. The observatory never teleports the player, never
 * touches the clock, and never writes entity state — you can open it, fly the
 * galaxy for an hour and close it, and `world.stateHash()` will be whatever the
 * simulation made it. That is what makes the planetarium a *view* of the same
 * universe rather than a second game mode with its own rules.
 */

const log = getLogger('devtools.observatory')

export {
  FLIGHT_FAST,
  FLIGHT_FLOOR_SPEED,
  FLIGHT_SPEED_PER_HEIGHT,
} from './stanceGeometry.ts'
export type {
  DropAim,
  EntryArcPreview,
  StanceFlight,
} from './stanceGeometry.ts'
export type { DescentStatus, SurfaceStatus } from './surfaceArm.ts'

/** A camera pose in universe coordinates: where the eye is, and where it looks. */
export interface ObserverPose {
  readonly position: UniverseVector
  readonly orientation: Quat
}

/**
 * What the camera is looking at, once an address has been resolved.
 *
 * An anchor and a radius, whatever the subject is: a frame to orbit the
 * origin of and a sphere about it the camera keeps 1.5 of outside. A star, a
 * body and a station all answer with a frame; a ship will answer with an
 * entity beside it, which is why nothing here asks what kind of thing holds
 * the frame.
 */
export interface ObserverTarget {
  /** Text address — a system (`s:SOL`), a body (`s:SOL/b:2`), a station (`s:SOL/b:2/a:0`). */
  readonly address: string
  readonly name: string
  readonly kind: 'star' | 'planet' | 'moon' | 'station'
  /** The system this target belongs to, for the star-direction lookup. */
  readonly system: SystemId
  /** The frame whose origin the camera orbits. */
  readonly frame: FrameId
  /** Meters. A star's own radius, a body's equatorial radius, a station's bounding sphere. */
  readonly radius: Meters
  /** One line of description for a panel header. */
  readonly detail: string
}

/** Everything a panel needs to draw the observatory's state. */
export interface GalaxyJourneyStatus {
  readonly progress: number
  readonly destination: number
  readonly remainingSeconds: number
}

export interface ObserverMotionRecipe {
  readonly durationSeconds: Seconds
  readonly azimuthDelta: Radians
  readonly elevationDelta: Radians
  readonly distanceFactor: number
}

export interface ObserverMotionStatus {
  readonly elapsedSeconds: Seconds
  readonly durationSeconds: Seconds
}

export interface ObserverStatus {
  readonly time: number
  readonly heldTime: number | null
  readonly timePaused: boolean
  readonly timeScale: number
  readonly journey: GalaxyJourneyStatus | null
  /** Non-null exactly while a drop is flying. See `drop`. */
  readonly descent: DescentStatus | null
  readonly galaxyView: GalaxyView | null
  readonly target: ObserverTarget | null
  readonly tracking: ObserverTarget | null
  /**
   * Which basis the camera holds around a station — a direction in space or
   * the station's own axes — and null when the subject is not a station.
   */
  readonly hold: 'space' | 'station' | null
  readonly state: ObserverState
  /** Where the head is turned, relative to what the pose aims at. */
  readonly look: LookOffset
  /** Whether the head is turned at all — what the panel's readout keys off. */
  readonly aimed: boolean
  /** Where the camera is easing to. Equal to `state` once it has arrived. */
  readonly desired: ObserverState
  /** True while a fly-to is still visibly moving. */
  readonly traveling: boolean
  /** Finite motion within an arrived view, independent of travel to that view. */
  readonly motion: ObserverMotionStatus | null
  /** Distance from the target's *surface*, which is what a reader wants. */
  readonly altitude: Meters
  readonly altitudeText: string
  /** How much of the frame height the target subtends, 0–1. */
  readonly fill: number
  /** Non-null exactly while the camera is on the ground. See `stand`. */
  readonly surface: SurfaceStatus | null
}

/**
 * How long a fly-to takes to close 63% of the gap, seconds.
 *
 * Slower than a UI easing because the gap can be fourteen decades of distance
 * and the point of the transition is that you *see* the scale change — a fast
 * ease across that range is indistinguishable from a cut, which is the thing
 * a planetarium exists not to do. Tuned by flying Earth → Proxima and asking
 * whether the intervening emptiness registered.
 */
export const TRAVEL_TAU: Seconds = 0.55

/**
 * Below this the ease has arrived and snaps.
 *
 * A tenth of a percent of the distance and a milliradian of orbit — under a
 * pixel at any framing. An exponential approach never actually reaches its
 * target, so without a floor `traveling` stays true forever and a panel that
 * shows it flickers a "moving" indicator for the rest of the session.
 */
const ARRIVED_LOG_EPSILON = 1e-3

/**
 * The opening framing for a newly picked target: a disk with space around it.
 *
 * 0.55 of the frame height rather than 0.9. Every recognizable photograph of a
 * planet has sky around it, and a body that arrives edge-to-edge gives the eye
 * nothing to judge its size against. See `shots.ts`, which argues the same
 * thing in body radii.
 */
export const DEFAULT_FILL = 0.55

/**
 * How high a rise stands, as a fraction of the body's own radius.
 *
 * 0.063 puts the eye 110 km over Luna, which is where the Apollo 8 frame was
 * taken from — low enough that the horizon is a curve rather than a limb, high
 * enough that the parent clears ground the geology has not been built yet.
 * Relative to the radius rather than a fixed height, because the same fraction
 * has to make a picture on Phobos (710 m up) and on Ganymede (166 km).
 */
export const RISE_HEIGHT_RADII = 0.063

export class Observatory {
  #mutationRevision = 0
  #sampling = false
  #motion: {
    readonly from: ObserverState
    readonly to: ObserverState
    readonly duration: Seconds
    elapsed: Seconds
  } | null = null

  /** Explicit camera and photographic-time edits, excluding render advancement. */
  get mutationRevision(): number {
    return this.#mutationRevision
  }

  #changed(): void {
    if (!this.#sampling) {
      this.#motion = null
      this.#mutationRevision += 1
    }
  }

  /** A finite, target-relative move sampled by this camera's existing owner. */
  startMotion(recipe: ObserverMotionRecipe): boolean {
    if (
      ![
        recipe.durationSeconds,
        recipe.azimuthDelta,
        recipe.elevationDelta,
        recipe.distanceFactor,
      ].every(Number.isFinite) ||
      recipe.durationSeconds < 12 ||
      recipe.durationSeconds > 90 ||
      Math.abs(recipe.azimuthDelta) > Math.PI / 4 ||
      Math.abs(recipe.elevationDelta) > Math.PI / 18 ||
      recipe.distanceFactor < 0.8 ||
      recipe.distanceFactor > 1.3
    )
      throw new Error(
        'Choose a bounded camera motion lasting 12 to 90 seconds.',
      )
    if (
      this.#target === null ||
      this.#surface.standing ||
      this.#galaxyView !== null
    )
      return false
    this.#changed()
    this.#stopJourneyTravel()
    this.#phaseOrbit = null
    const from = { ...this.#state }
    const scale = this.#trackingTransform().scale
    const to = {
      azimuth: from.azimuth + recipe.azimuthDelta,
      elevation: clampElevation(from.elevation + recipe.elevationDelta),
      distance:
        clampDistance(
          from.distance * scale * recipe.distanceFactor,
          this.#target.radius,
        ) / scale,
    }
    this.#desired = from
    this.#motion = { from, to, duration: recipe.durationSeconds, elapsed: 0 }
    return true
  }

  /** Stop only future recipe frames; the sampled view keeps its revision. */
  stopMotion(): boolean {
    if (this.#motion === null) return false
    this.#motion = null
    this.#desired = { ...this.#state }
    return true
  }

  #advanceMotion(dt: Seconds): void {
    const motion = this.#motion
    if (motion === null) return
    motion.elapsed = Math.min(motion.duration, motion.elapsed + Math.max(0, dt))
    if (motion.duration - motion.elapsed < 1e-9)
      motion.elapsed = motion.duration
    const t = motion.elapsed / motion.duration
    const eased = smooth(t)
    this.#state = this.#desired =
      t === 1
        ? motion.to
        : {
            azimuth:
              motion.from.azimuth +
              shortestAngle(motion.from.azimuth, motion.to.azimuth) * eased,
            elevation:
              motion.from.elevation +
              (motion.to.elevation - motion.from.elevation) * eased,
            distance: expApproach(
              motion.from.distance,
              motion.to.distance,
              eased,
            ),
          }
    if (t === 1) this.#motion = null
  }

  /** Stop presentation travel at the current pose without touching the world. */
  hold(): ObserverStatus {
    this.#changed()
    this.#stopJourneyTravel()
    this.#desired = { ...this.#state }
    this.#phaseOrbit = null
    this.#surface.halt()
    return this.status()
  }

  /** The photographic instant. `heldTime.ts` holds its bounds. */
  readonly #clock: HeldTime
  get timePaused(): boolean {
    return this.#clock.paused
  }
  get timeScale(): number {
    return this.#clock.scale
  }
  setTimePaused(paused: boolean): void {
    this.#changed()
    this.#clock.setPaused(paused)
  }
  setTimeScale(scale: number): void {
    this.#changed()
    this.#clock.setScale(scale)
  }
  advanceTime(seconds: number): void {
    this.#clock.advance(seconds)
  }

  /** A held photographic instant, or the live simulation's presentation time. */
  get time(): number {
    return this.#clock.time
  }
  get heldTime(): number | null {
    return this.#clock.heldTime
  }
  /**
   * How many times the instant has been set or released to live. Each is a
   * jump of the picture's clock, where running, pausing and a new rate are
   * not, so a picture's histories start again on a change of it.
   */
  get timeSets(): number {
    return this.#timeSets
  }
  #timeSets = 0
  setTime(time: number | null): void {
    this.#changed()
    this.#timeSets += 1
    this.#clock.set(time)
  }

  capture(): Extract<PictureFraming, { kind: 'camera' }> {
    if (this.#target === null || this.galaxyInstrument)
      throw new Error('Choose a planet, moon or star before saving a shot.')
    const transform = this.#trackingTransform()
    return {
      kind: 'camera',
      ...(transform.rotation === Q.IDENTITY
        ? {}
        : { basis: transform.rotation }),
      ...(this.#tracking === null
        ? {}
        : {
            tracking: {
              address: this.#tracking.target.address,
              referenceTime: this.time,
            },
          }),
      state: {
        ...this.#state,
        distance: this.#state.distance * transform.scale,
      },
      look: { ...this.#look },
      surface:
        this.#surface.stance === null ? null : { ...this.#surface.stance },
    }
  }

  validatePicture(address: string, framing: PictureFraming): void {
    const target = this.#resolve(address)
    if (framing.kind !== 'camera') {
      const body = bodyOf(this.#host.world, target)
      if (body === null)
        throw new Error(
          'This preset needs a planet or moon to compose against.',
        )
      const standoff =
        framing.kind === 'compose'
          ? findComposition(framing.composition).standoff
          : null
      // Fill framings clamp to the orbit floor; only authored radii request a stance.
      const surface =
        standoff === null ||
        (standoff.kind === 'radii' && standoff.radii < MIN_DISTANCE_RADII)
      if (surface && !hasSolidSurface(body))
        throw new Error('This preset has no solid surface to stand on.')
      if (framing.kind === 'rise' && this.#parentBody(body) === null)
        throw new Error(`Nothing for ${body.name} to see rise`)
    }
    if (framing.kind === 'camera') {
      if (framing.tracking !== undefined) {
        const tracked = this.#resolve(framing.tracking.address)
        if (
          framing.surface !== null ||
          tracked.address === target.address ||
          tracked.system !== target.system
        )
          throw new Error(
            'Tracking needs two different bodies in one system and an orbit camera.',
          )
        this.#pair(target, tracked, framing.tracking.referenceTime)
      }
      if (framing.surface !== null) {
        const body = bodyOf(this.#host.world, target)
        if (body === null || !hasSolidSurface(body))
          throw new Error('This preset has no solid surface to stand on.')
        if (
          framing.surface.height !==
          clampStanceHeight(framing.surface.height, body.radius)
        )
          throw new Error('This preset is outside the surface camera range.')
      } else if (framing.state.distance < target.radius) {
        throw new Error('This preset puts the camera inside its subject.')
      }
    }
  }

  restore(
    address: string,
    framing: Extract<PictureFraming, { kind: 'camera' }>,
  ): ObserverStatus {
    this.#changed()
    this.focus(address, { ease: false })
    if (framing.surface !== null) this.stand(undefined, framing.surface)
    this.#state = this.#desired = { ...framing.state }
    this.#look = { ...framing.look }
    this.#basis = framing.basis ?? Q.IDENTITY
    // A picture records the turn it was taken at, not a hold: restored, it
    // holds a direction in space from exactly that pose.
    this.#hold = null
    this.#tracking =
      framing.tracking === undefined
        ? null
        : {
            target: this.#resolve(framing.tracking.address),
            referenceTime: framing.tracking.referenceTime,
          }
    return this.status()
  }

  readonly #host: Host
  #target: ObserverTarget | null = null
  #basis: Quat = Q.IDENTITY
  #tracking: { target: ObserverTarget; referenceTime: number } | null = null
  /** Non-null while the camera holds a station's own axes. See `holdStation`. */
  #hold: StationHold | null = null

  #pair(anchor: ObserverTarget, target: ObserverTarget, time: number) {
    const a = this.#host.world.frames.pose(anchor.frame, time)
    const b = this.#host.world.frames.pose(target.frame, time)
    return pairFrame(
      UV.difference(b.position, a.position),
      Vec.sub(b.velocity, a.velocity),
    )
  }

  #trackingTransform(): { rotation: Quat; scale: number } {
    /*
     * The station's turn since the hold began, applied to the whole orbit
     * pose about the station's center: the second producer of this rotation
     * beside a tracked companion's, and never a second camera (Rule 31). The
     * two are exclusive — `holdStation` and `track` each bake the other's
     * turn into the basis before taking over — so only one is live.
     */
    if (this.#hold !== null)
      return {
        rotation: heldBasis(
          this.#host.world.frames,
          this.#hold,
          this.time,
          this.#basis,
        ),
        scale: 1,
      }
    const held = this.#tracking
    if (
      held === null ||
      this.#target === null ||
      held.referenceTime === this.time
    )
      return { rotation: this.#basis, scale: 1 }
    const before = this.#pair(this.#target, held.target, held.referenceTime)
    const now = this.#pair(this.#target, held.target, this.time)
    return {
      rotation: Q.normalize(
        Q.multiply(
          Q.multiply(now.orientation, Q.conjugate(before.orientation)),
          this.#basis,
        ),
      ),
      // A shrinking pair cannot carry the observer below its safe orbit floor.
      scale:
        clampDistance(
          (this.#state.distance * now.distance) / before.distance,
          this.#target.radius,
        ) / this.#state.distance,
    }
  }

  /**
   * Target a companion while keeping the current orbit anchor and composition.
   *
   * `null` lets go of a companion and of nothing else. A station hold is the
   * other producer of the same rotation, and settling with no companion to
   * release folds the hold's turn into the basis and drops it: the console's
   * "stop following" would end a hold nobody asked to end, and the Camera
   * panel's switch would flip off under the person holding it.
   */
  track(address: string | null): ObserverStatus {
    this.#changed()
    const target = address === null ? null : this.#resolve(address)
    if (target !== null) {
      if (
        this.#target === null ||
        this.#surface.standing ||
        this.galaxyInstrument
      )
        throw new Error('Enter orbit before targeting another body.')
      if (
        target.address === this.#target.address ||
        target.system !== this.#target.system
      )
        throw new Error('Choose another body in this system.')
      this.#pair(this.#target, target, this.time)
    }
    if (target !== null || this.#tracking !== null) this.#settleTransform()
    this.#tracking =
      target === null ? null : { target, referenceTime: this.time }
    this.#phaseOrbit = null
    return this.status()
  }

  /**
   * Fold whatever turn and scale the live producer has applied into the
   * basis and the distances, and release it, so handing the rotation to the
   * other producer — or to none — moves nothing on screen. The one place the
   * two are made exclusive: each takes over only through here.
   */
  #settleTransform(): void {
    const transform = this.#trackingTransform()
    this.#tracking = null
    this.#hold = null
    this.#basis = transform.rotation
    this.#state = {
      ...this.#state,
      distance: this.#state.distance * transform.scale,
    }
    this.#desired = {
      ...this.#desired,
      distance: this.#desired.distance * transform.scale,
    }
  }

  /**
   * Hold the station's own axes, or let go and hold a direction in space.
   *
   * By default the camera keeps a direction in space and a station in nadir
   * attitude turns under it once an orbit, as a planet turns under it. Held,
   * it turns with the station's `af:` frame, so the station stands still in
   * the frame and its parent stays below — the view a docking approach wants.
   * Taking or releasing the hold settles the turn so far into the basis, so
   * the picture does not jump either way.
   */
  holdStation(on: boolean): ObserverStatus {
    // Refused, or already so, before anything changes: either leaves a
    // running motion and the mutation revision where they were.
    const hold = on
      ? holdOn(this.galaxyInstrument ? null : this.#target, this.time)
      : null
    if (on === (this.#hold !== null)) return this.status()
    this.#changed()
    this.#settleTransform()
    this.#hold = hold
    return this.status()
  }

  /** Fit the pair inside the vertical field while retaining its orbit angles. */
  framePair(): void {
    this.#changed()
    if (this.#target === null || this.#tracking === null) return
    const pair = this.#pair(this.#target, this.#tracking.target, this.time)
    this.#look = NO_LOOK
    this.setDistance(
      framingDistance(
        pair.distance + this.#tracking.target.radius,
        verticalFovDegrees(this.#lens),
        0.8,
      ),
    )
  }

  #orbitPose(center: UniverseVector): ObserverPose {
    const transform = this.#trackingTransform()
    const pose = observerPose(center, this.#state, this.#look)
    if (transform.rotation === Q.IDENTITY && transform.scale === 1) return pose
    return {
      position: UV.translate(
        center,
        Q.rotate(
          transform.rotation,
          Vec.scale(UV.difference(pose.position, center), transform.scale),
        ),
      ),
      orientation: Q.normalize(
        Q.multiply(transform.rotation, pose.orientation),
      ),
    }
  }
  #galaxyView: GalaxyView | null = null
  #journey: {
    route: GalaxyJourneyRoute
    progress: number
    motion: {
      from: ObserverState
      to: number
      duration: number
      elapsed: number
    } | null
  } | null = null

  get galaxyInstrument(): boolean {
    return this.#galaxyView !== null || this.#journey !== null
  }

  get journey(): GalaxyJourneyStatus | null {
    const held = this.#journey
    return held === null
      ? null
      : {
          progress: held.progress,
          destination: held.motion?.to ?? held.progress,
          remainingSeconds:
            held.motion === null
              ? 0
              : held.motion.duration - held.motion.elapsed,
        }
  }

  travelGalaxy(progress: number, seconds: number): ObserverStatus {
    this.#changed()
    validateGalaxyJourney(progress, seconds)
    if (this.#journey === null) {
      this.focus('s:SOL/b:2', { ease: false })
      const earth = this.#targetPosition(this.#target!)
      if (earth === null) throw new Error('Earth has no presentation frame')
      const route = createGalaxyJourney(earth, this.#target!.radius)
      this.#state = this.#desired = galaxyJourneyState(route, 0)
      this.#journey = { route, progress: 0, motion: null }
    }
    const held = this.#journey
    held.motion =
      seconds === 0
        ? null
        : {
            from: this.#state,
            to: progress,
            duration: seconds,
            elapsed: 0,
          }
    if (held.motion === null) {
      held.progress = progress
      this.#state = this.#desired = galaxyJourneyState(held.route, progress)
      this.#look = NO_LOOK
    }
    return this.status()
  }

  /** Hold the displayed pose, including an orbit gesture made during the journey. */
  holdGalaxyJourney(): ObserverStatus {
    this.#changed()
    this.#stopJourneyTravel()
    this.#desired = this.#state
    return this.status()
  }

  #stopJourneyTravel(): void {
    const held = this.#journey
    if (held === null) return
    held.motion = null
    held.progress = galaxyJourneyProgress(held.route, this.#state.distance)
  }

  #advanceJourney(dt: Seconds): void {
    const held = this.#journey
    if (held === null) return
    const motion = held.motion
    if (motion === null) {
      held.progress = galaxyJourneyProgress(held.route, this.#state.distance)
      return
    }
    motion.elapsed = Math.min(motion.duration, motion.elapsed + Math.max(0, dt))
    // Repeated frame deltas may sum an ulp short of an exact endpoint.
    if (motion.duration - motion.elapsed < 1e-9)
      motion.elapsed = motion.duration
    const t = motion.elapsed / motion.duration
    const eased = t * t * (3 - 2 * t)
    const destination = galaxyJourneyState(held.route, motion.to)
    this.#state = this.#desired =
      t === 0
        ? motion.from
        : t === 1
          ? destination
          : {
              azimuth:
                motion.from.azimuth +
                shortestAngle(motion.from.azimuth, destination.azimuth) * eased,
              elevation:
                motion.from.elevation +
                (destination.elevation - motion.from.elevation) * eased,
              distance:
                motion.from.distance *
                (destination.distance / motion.from.distance) ** eased,
            }
    held.progress =
      t === 1
        ? motion.to
        : galaxyJourneyProgress(held.route, this.#state.distance)
    if (t === 1) held.motion = null
  }

  get galaxyView(): GalaxyView | null {
    return this.#galaxyView
  }

  viewGalaxy(view: GalaxyView): ObserverStatus {
    this.#changed()
    if (!isGalaxyView(view)) throw new Error('Unknown galaxy view')
    this.clear()
    this.#galaxyView = view
    this.#host.render.declareCut()
    return this.status()
  }
  #state: ObserverState = { azimuth: 0.6, elevation: 0.25, distance: 1e9 }
  #desired: ObserverState = this.#state
  #phaseOrbit: {
    phase: number
    rate: number
    tilt: number
  } | null = null
  /** The second camera arm: standing on the target's ground. */
  readonly #surface: SurfaceArm
  /**
   * Where the head is turned, relative to whatever the pose aims at.
   *
   * The orbit arm aims at the target's center by construction, so without this
   * there is no way to look at a limb, at a moon beside the disk, or at the sky
   * at all. It is an *offset* rather than a replacement, so a composition still
   * means what it says and the viewer turns their head from there.
   *
   * **Cleared by whatever replaces the pose, and by nothing else.** A focus, a
   * frame, a home, a shot, a preset — those are new pictures. A drag, a dolly,
   * a wheel notch and leaving and re-entering the mode are not, so a viewer who
   * turned to look at Io beside Jupiter is still looking at Io after the wheel.
   * The surface arm keeps its offset in the stance's own heading and pitch,
   * which is what those two numbers already are.
   */
  #look: LookOffset = NO_LOOK

  constructor(host: Host) {
    this.#host = host
    this.#clock = new HeldTime(() => host.world.clock.renderTime)
    this.#surface = new SurfaceArm(host, {
      target: () => this.#target,
      resolve: (destination) => this.#resolve(destination),
      focus: (address) => {
        this.focus(address, { ease: false })
      },
      enter: () => {
        this.#journey = null
        this.track(null)
        this.#basis = Q.IDENTITY
        this.#phaseOrbit = null
        this.#look = NO_LOOK
      },
      pose: () => this.pose(),
      eye: () => this.eye,
      time: () => this.time,
      starInBody: () => {
        const toStar = this.#starDirection()
        return toStar === null ? null : this.#toBodyFixed(toStar)
      },
      changed: () => this.#changed(),
      moved: () => {
        this.#mutationRevision += 1
      },
    })
  }

  get target(): ObserverTarget | null {
    return this.#target
  }

  get state(): ObserverState {
    return {
      ...this.#state,
      distance: this.#state.distance * this.#trackingTransform().scale,
    }
  }

  /** Whether the camera is on the ground rather than in orbit. */
  get standing(): boolean {
    return this.#surface.standing
  }

  /**
   * Where the camera is this instant, or null when it is holding nothing.
   *
   * Deliberately not `sample()`: that one advances the ease and is the render
   * loop's to call exactly once per frame. This is a *reading*, for anything
   * that needs to know where the viewer is without being the viewer — the
   * catalog sorts by distance from it, so calling `sample` to find out would
   * have a panel stepping the camera's animation every time it polled.
   */
  get eye(): UniverseVector | null {
    if (this.#galaxyView !== null)
      return GALAXY_VIEWS[this.#galaxyView].pose.position
    const target = this.#target
    if (target === null) return null
    // The surface arm first, because when it holds the camera the orbit state
    // underneath it is stale by design — a catalog sorting by distance from
    // "the viewer" while the viewer is standing on Iapetus must not sort by
    // where the viewer was before the descent.
    if (this.#surface.standing) return this.#surface.pose()?.position ?? null
    const center = this.#targetPosition(target)
    return center === null ? null : this.#orbitPose(center).position
  }

  /**
   * The whole camera this instant — `eye` with its orientation — or null.
   *
   * A reading, not `sample()`, for the same reason `eye` is one: the drop
   * takes the camera as it stands at release, orientation included, and a
   * verb that stepped the ease to find out where the camera was would move
   * the thing it is measuring.
   */
  pose(): ObserverPose | null {
    if (this.#galaxyView !== null) return GALAXY_VIEWS[this.#galaxyView].pose
    const target = this.#target
    if (target === null) return null
    if (this.#surface.standing) return this.#surface.pose()
    const center = this.#targetPosition(target)
    return center === null ? null : this.#orbitPose(center)
  }

  /**
   * The lens the framing math is solved against: the *flight* lens, always.
   *
   * Read from the host, never held here. A private copy pushed in once a frame
   * is a second idea of the optics kept in step only by nobody forgetting the
   * call, and the lens has one producer — `GameEngine`, under the pose's own
   * precedence.
   *
   * **Deliberately not the composed lens.** That one resolves cutscene-first,
   * and this arm produces a camera only when the cutscene arm is null, so
   * framing against a script's lens is the observatory depending on the arm it
   * is the fallback for. It is not a transient error either: `focus` and
   * `frameTarget` *store* the standoff they solve, so a `ir.goTo` typed while
   * `tng-intro` plays leaves the planetarium parked 29.8 Mm from Earth against
   * the 20.8 Mm the flight lens asks for — 43% too far, and nothing recomputes
   * it.
   *
   * The fallback is the flight preset because a headless host has no camera
   * panel, not because the value is uncertain.
   */
  get #lens(): Lens {
    return this.#host.render.framingLens()
  }

  /**
   * Point the observatory at something, and frame it.
   *
   * Lenient about what it is handed, exactly like `goTo`: this is typed into a
   * search box or clicked out of a list, and `parseAddress` is deliberately
   * strict everywhere else. `ease` is what makes a click a *move* — the camera
   * travels there rather than cutting, which is the whole reason to look at a
   * planetarium instead of a table of coordinates.
   */
  focus(
    destination: string,
    options: { fill?: number; ease?: boolean } = {},
  ): ObserverStatus {
    this.#changed()
    const target = this.#resolve(destination)
    const previous = this.#target
    this.#galaxyView = null
    this.#journey = null
    this.#target = target
    this.#tracking = null
    this.#hold = null
    this.#basis = Q.IDENTITY
    this.#phaseOrbit = null
    // Focusing something else is leaving the ground. A stance names a latitude
    // and a longitude on one particular body, so carrying it across a change of
    // target would put the camera at those coordinates on a different world.
    this.#surface.reset()
    // A focus is a new picture, so the head goes back to center. The other
    // three writers that replace a pose — `frameTarget`, `setAngles` and
    // `stand` — do the same; a drag, a dolly and a wheel notch do not.
    this.#look = NO_LOOK

    const distance = clampDistance(
      framingDistance(
        target.radius,
        verticalFovDegrees(this.#lens),
        options.fill ?? DEFAULT_FILL,
      ),
      target.radius,
    )
    /*
     * Keep the angles across a change of target, and only the distance moves.
     *
     * Resetting them would spin the camera around the new body on every click,
     * which reads as the interface reasserting itself over the user. Keeping
     * them means a tour through six moons is six dolly moves from a consistent
     * angle — and the phase presets are there for when a specific lighting
     * angle is actually wanted.
     */
    this.#desired = {
      azimuth: this.#state.azimuth,
      elevation: this.#state.elevation,
      distance,
    }
    /*
     * And the ease starts from a distance the *new* target permits.
     *
     * `approachState` interpolates distance in log space and clamps only
     * elevation on the way, so every intermediate frame is whatever the old
     * target's band allowed. Settled 3.2e6 m from Luna and then clicking the
     * Sun put the eye 695,700 km inside the photosphere for the second the
     * transition took, and nothing surfaced it: `status().altitude` is
     * `Math.max(0, distance - radius)`, so a negative clearance reads as zero.
     *
     * Clamped here, at the moment of re-target, rather than inside
     * `approachState` — that is shared with zoom, where clamping the
     * *interpolant* would change the easing curve rather than its endpoints.
     */
    this.#state = {
      ...this.#state,
      distance: clampDistance(this.#state.distance, target.radius),
    }
    if (options.ease === false || previous === null) {
      this.#state = this.#desired
    }
    if (options.ease === false || previous?.address !== target.address)
      this.#host.render.declareCut()

    log.info('observatory focused', {
      address: target.address,
      distance: formatDistance(distance),
    })
    return this.status()
  }

  /**
   * Let go of the camera.
   *
   * With no target the observatory produces no pose, and the host falls back to
   * whatever owns the camera otherwise — the ship, in every flight mode. That
   * fallback is the whole mechanism for leaving the planetarium: there is no
   * "restore" step and nothing to put back, because nothing was taken.
   */
  clear(): void {
    this.#changed()
    // Releasing a held pose switches the camera back to its next producer.
    // Idle presentation updates also clear, and must not reset every frame.
    if (this.#target !== null || this.#galaxyView !== null)
      this.#host.render.declareCut()
    this.#clock.release()
    this.#journey = null
    this.#galaxyView = null
    this.#target = null
    this.#tracking = null
    this.#hold = null
    this.#basis = Q.IDENTITY
    this.#phaseOrbit = null
    this.#surface.reset()
    this.#look = NO_LOOK
  }

  /*
   * The orbit arm's writers refuse while the surface arm holds the camera.
   *
   * `sample` short-circuits to the surface arm's pose when a stance is held, so a drag,
   * a wheel notch or a preset down here changes nothing on screen — and every
   * one of them is wired straight through by `useObserverInput`, which has no
   * idea which arm is drawing. Without the refusal the gesture silently rewrites
   * the state `leaveSurface` returns to, so a scroll while standing lands the
   * ascent on a framing nobody chose and leaves `traveling` true forever,
   * because `sample` never runs the ease that would clear it.
   */
  /**
   * Orbit by a pointer drag, in pixels.
   *
   * The sensitivity defaults to the solved one rather than to 1, so a caller
   * that omits it gets the lens's own pixel angle instead of a 4.8× drag at the
   * flight lens. `turn` solves it internally for the same reason; the argument
   * survives for a script that wants a stated rate.
   */
  drag(
    dxPixels: number,
    dyPixels: number,
    sensitivity = this.dragSensitivity(),
  ): void {
    this.#changed()
    if (this.#surface.standing || this.#galaxyView !== null) return
    this.#stopJourneyTravel()
    // Both are written, not just the desired: a drag is direct manipulation and
    // must not lag a damping filter. Easing is for travel, not for the hand.
    this.#desired = applyDrag(this.#desired, dxPixels, dyPixels, sensitivity)
    this.#state = { ...this.#state, ...pick(this.#desired) }
  }

  /** Zoom by a ratio. Above 1 retreats. */
  zoom(factor: number): void {
    this.#changed()
    if (this.#surface.standing || this.#galaxyView !== null) return
    this.#stopJourneyTravel()
    const radius = this.#target?.radius ?? 0
    const scale = this.#trackingTransform().scale
    const actual = applyZoom(
      { ...this.#desired, distance: this.#desired.distance * scale },
      factor,
      radius,
    )
    this.#desired = { ...actual, distance: actual.distance / scale }
    // The wheel eases while the drag does not, because a wheel arrives in
    // discrete jumps a hand cannot smooth and a drag arrives already smooth.
    // Without this a notch is a visible step at every scale.
  }

  /** Zoom by whole wheel notches. Positive retreats. */
  zoomNotches(notches: number): void {
    this.#changed()
    this.zoom(zoomFactorForNotches(notches))
  }

  /** Set the distance directly — the panel's slider and the presets. */
  setDistance(distance: Meters, ease = true): void {
    this.#changed()
    if (this.#surface.standing || this.#galaxyView !== null) return
    this.#stopJourneyTravel()
    const radius = this.#target?.radius ?? 0
    this.#desired = {
      ...this.#desired,
      distance:
        clampDistance(distance, radius) / this.#trackingTransform().scale,
    }
    if (!ease) this.#state = this.#desired
  }

  /**
   * Set the orbit angles directly — the panel's presets and every composition.
   *
   * The one writer that takes a look offset with the angles, because a
   * composition that aims at a limb or a specular point is *two* numbers about
   * the pose and one about the head. Absent, the head goes back to center: a
   * composed picture replaces the pose, so carrying a viewer's free look into
   * it would frame something other than what the composition names.
   */
  setAngles(
    azimuth: number,
    elevation: number,
    ease = true,
    look: LookOffset = NO_LOOK,
  ): void {
    this.#changed()
    if (this.#surface.standing || this.#galaxyView !== null) return
    this.#stopJourneyTravel()
    this.#desired = {
      ...this.#desired,
      azimuth,
      elevation: clampElevation(elevation),
    }
    this.#look = look
    if (!ease) this.#state = this.#desired
  }

  /** Re-frame the current target so it fills `fill` of the frame height. */
  frameTarget(fill = DEFAULT_FILL): void {
    this.#changed()
    if (this.#target === null) return
    // `F` is a new picture of the subject, so the head comes back to it. This
    // is the difference between framing and dollying, and it is the whole
    // reason the two have separate verbs.
    this.#look = NO_LOOK
    this.setDistance(
      framingDistance(
        this.#target.radius,
        verticalFovDegrees(this.#lens),
        fill,
      ),
    )
  }

  /* --------------------------------------------------------------------- */
  /* Free look                                                              */
  /* --------------------------------------------------------------------- */

  /** Where the head is turned, relative to what the pose aims at. */
  get look(): LookOffset {
    return this.#look
  }

  /**
   * Turn the head by a drag, in pixels.
   *
   * On the ground the offset *is* the heading and the pitch, which the stance
   * already holds — so this is the one verb that writes through both arms, and
   * the orbit writers' refusal does not apply to it. That refusal is why this
   * verb exists: with it and nothing else listening, a drag on Miranda's summit
   * does nothing at all.
   *
   * `sensitivity` is `pixelAngle(lens, viewport) / DRAG_RADIANS_PER_PIXEL` when
   * a caller has a display, which makes the ground under the pointer follow the
   * pointer at any lens. Solved here rather than at the call site because the
   * observatory already reads the lens and a second reader of it is a second
   * idea of the optics.
   */
  turn(dxPixels: number, dyPixels: number): void {
    this.#changed()
    const sensitivity = this.dragSensitivity()
    if (
      this.#surface.turn(
        dxPixels,
        dyPixels,
        DRAG_RADIANS_PER_PIXEL * sensitivity,
      )
    )
      return
    this.#look = applyLook(this.#look, dxPixels, dyPixels, sensitivity)
  }

  /** Aim the head at an absolute offset, radians. `ir.aim`. */
  setLook(yaw: number, pitch: number): void {
    this.#changed()
    if (this.#surface.look(yaw, pitch)) return
    this.#look = { yaw, pitch: clampElevation(pitch) }
  }

  /** Back to whatever the pose aims at. */
  center(): void {
    this.#changed()
    if (this.#surface.standing) {
      this.levelToHorizon()
      return
    }
    this.#look = NO_LOOK
  }

  /**
   * Radians of camera motion per pixel of pointer, over the reference rate.
   *
   * The one number every draggable camera reads; `dragSensitivity.ts` carries
   * the two pixel counts it reconciles and why a constant cannot.
   */
  dragSensitivity(): number {
    return dragSensitivityOf(this.#host.render)
  }

  /**
   * Move to a photographic phase angle — full face, gibbous, crescent.
   *
   * The angle is measured against where the star actually is *now*, so the
   * preset means the same thing at any point in a planet's year. That is the
   * bug `placeShot` documents in the flight harness, met again here: a phase
   * solved once against a stale sun line is right in one season and wrong in
   * the other three.
   */
  setPhase(phaseDeg: number, elevationDeg = 10, ease = true): void {
    this.#changed()
    const toStar = this.#starDirection()
    if (toStar === null) return
    const { azimuth, elevation } = anglesForPhase(
      Q.rotateInverse(this.#trackingTransform().rotation, toStar),
      phaseDeg,
      elevationDeg,
    )
    this.setAngles(azimuth, elevation, ease)
  }

  /**
   * An automatic phase sweep, in degrees per presented second, held while the
   * clock is paused.
   *
   * Presented rather than simulated seconds: the simulated clock runs at
   * whatever time warp a flight session left behind, and the front door,
   * which is the caller, is forbidden from changing that warp to fix it.
   */
  orbitPhase(phase: number, rate: number, tilt = 10): void {
    this.#changed()
    if (this.#target === null || this.#surface.standing) return
    this.#phaseOrbit = { phase, rate, tilt }
    this.setPhase(phase, tilt, false)
  }

  /** The band the current target permits. Panels draw sliders against it. */
  bounds(): { readonly min: Meters; readonly max: Meters } {
    return distanceBounds(this.#target?.radius ?? 0)
  }

  /**
   * Take a named composition of whatever is being looked at.
   *
   * The observatory's placer, beside the ship's. One list, two placers, and the
   * difference is what they move: `placeShot` teleports a hull and this moves a
   * camera, so `ir.shot('gibbous')` and `compose('gibbous')` end with the same
   * picture and only one of them changes canonical state.
   *
   * Which arm it lands on is `placeComposition`'s decision and it is a real
   * one: the orbit arm clamps at 1.5 radii, and `sunset` at 1.04 radii *is* a
   * stance four hundredths of a radius up. Three of the sixteen were ship-only
   * for exactly this reason before the surface arm existed to receive them.
   */
  compose(id: string): ObserverStatus {
    // Before anything changes: a refusal leaves the camera, a running motion
    // and the mutation revision where they were.
    if (this.#target?.kind === 'station')
      throw new Error(
        `${this.#target.name} is not a world a composition can frame`,
      )
    this.#changed()
    this.track(null)
    this.#basis = Q.IDENTITY
    const composition = findComposition(id)
    const body = this.#body()
    const toStar = this.#starDirection()
    if (body === null || toStar === null) {
      throw new Error(
        `${this.#target?.name ?? 'nothing'} has no star to compose against`,
      )
    }
    const placement = placeComposition(
      composition,
      body.radius,
      toStar,
      verticalFovDegrees(this.#lens),
    )
    if (placement.kind === 'orbit') {
      // The stance goes first: `setAngles` refuses while one is held, and a
      // composition above the floor is a claim about the orbit arm.
      this.#surface.clearStance()
      this.#host.render.declareCut()
      this.setDistance(placement.distance)
      this.setAngles(
        placement.azimuth,
        placement.elevation,
        true,
        placement.look,
      )
      return this.status()
    }
    /*
     * The sun direction is in universe axes and a stance is in the body's own,
     * so the placement's `up` has to come back through the spin pose. Without
     * this a composition lands at the right angle to the star and on whatever
     * longitude the body happened to be showing at the instant it was solved,
     * which is a different place every time the same button is pressed.
     */
    const up = this.#toBodyFixed(placement.up)
    const forward = this.#toBodyFixed(placement.forward)
    if (up === null || forward === null)
      throw new Error(`${body.name} is not turning`)
    /*
     * *Both* directions come back through the spin pose, and then the heading
     * is solved.
     *
     * A heading is measured against a triad built on the pole of the axes it
     * was solved in, so it cannot be carried across a frame change. Solved
     * against universe north and applied against the body's own — which is
     * tilted by `axialTilt` — `sunset` aims 5.31° off the sunward limb on
     * Earth and `oblique` 14.36°, which is the whole subject of both pictures.
     * `pitch` would survive, being a dot product with `up`; it is solved here
     * anyway so there is one place the pair comes from.
     */
    const { latitude, longitude } = directionToGeodetic(up)
    const aimed = stanceToward(up, forward)
    return this.stand(this.#target?.address, {
      latitude,
      longitude,
      height: placement.height,
      heading: aimed.heading,
      pitch: aimed.pitch,
    })
  }

  /**
   * Stand on this body with its parent a stated clearance over the horizon.
   *
   * Earthrise, and the two-body composition it is the only example of. Every
   * other picture here is relative to whatever is under the camera; this one
   * names the *other* body, which is why it needs a verb of its own and why the
   * lens is solved with it — Earth is 1.9° across from Luna and Mars is 42.39°
   * from Phobos, and one focal length is not the picture for both.
   *
   * Returns the field of view it solved, because the caller has to fit it: the
   * observatory has no lens of its own by design (`#lens` says why), so the
   * host's `setFlightLens` carries it to the flight lens and the standoff
   * arithmetic here reads it back.
   */
  rise(
    options: { readonly clearance?: Radians; readonly height?: Meters } = {},
  ): { readonly status: ObserverStatus; readonly fovDeg: number } {
    this.#changed()
    const body = this.#body()
    if (body === null) throw new Error('The observatory is not on a body')
    const parent = this.#parentBody(body)
    if (parent === null) {
      throw new Error(`Nothing for ${body.name} to see rise`)
    }
    const toParent = this.#toBodyFixedOffset(parent)
    if (toParent === null) {
      throw new Error(`${parent.name} is not where ${body.name} can see it`)
    }
    const distance = Vec.length(toParent)
    const fovDeg = riseFov(parent.radius, distance)
    const height = clampStanceHeight(
      options.height ?? RISE_HEIGHT_RADII * body.radius,
      body.radius,
    )
    const stance = riseStance(
      body.radius,
      toParent,
      height,
      options.clearance ?? RISE_CLEARANCE,
      fovDeg,
    )
    const { latitude, longitude } = directionToGeodetic(stance.up)
    return {
      status: this.stand(this.#target?.address, {
        latitude,
        longitude,
        height: stance.height,
        heading: stance.heading,
        pitch: stance.pitch,
      }),
      fovDeg,
    }
  }

  /** The body this one goes round, when it is a moon of one. */
  #parentBody(body: Body): Body | null {
    try {
      const address = parseAddress(formatAddress(body.address))
      if (address.kind !== 'body') return null
      const system = this.#host.world.system(address.system)
      if (system === undefined) return null
      return parentOf(system, body)
    } catch {
      return null
    }
  }

  /** A universe-axes direction, in the body's own rotating axes. */
  #toBodyFixed(direction: Vec3): Vec3 | null {
    const body = this.#body()
    if (body === null) return null
    try {
      const spin = this.#host.world.frames.pose(
        bodyFixedFrameId(body.address),
        this.time,
      )
      return Q.rotateInverse(spin.orientation, direction)
    } catch {
      return null
    }
  }

  /**
   * The displacement to another body, in this one's rotating axes.
   *
   * A displacement rather than a direction, and `riseStance` says at length why
   * that matters: read as a direction the answer is wrong by up to
   * `asin((R + h)/d)`, which for Earth from Luna is 0.28° against a clearance
   * being solved for of 3°.
   *
   * `renderTime`, like everything else that places something for the picture.
   */
  #toBodyFixedOffset(other: Body): Vec3 | null {
    const body = this.#body()
    if (body === null) return null
    const world = this.#host.world
    try {
      const here = world.frames.pose(bodyFixedFrameId(body.address), this.time)
      const there = world.frames.pose(
        bodyFrameId(other.address),
        this.time,
      ).position
      return Q.rotateInverse(
        here.orientation,
        UV.difference(there, here.position),
      )
    } catch {
      return null
    }
  }

  /* --------------------------------------------------------------------- */
  /* The surface arm                                                        */
  /* --------------------------------------------------------------------- */

  /** Put the camera on the ground. A cut, not a fly-to. See `SurfaceArm.stand`. */
  stand(
    destination?: string,
    options: {
      readonly site?: string
      readonly latitude?: Radians
      readonly longitude?: Radians
      readonly height?: Meters
      readonly heading?: Radians
      readonly pitch?: Radians
    } = {},
  ): ObserverStatus {
    this.#surface.stand(destination, options)
    return this.status()
  }

  /** Fly the stance with the keys: axes in the stance's own heading, -1..1. */
  setStanceFlight(flight: StanceFlight | null): void {
    this.#surface.setStanceFlight(flight)
  }

  /** Back to orbit, at whatever framing the camera had before the descent. */
  leaveSurface(): ObserverStatus {
    this.#surface.leaveSurface()
    return this.status()
  }

  /** Fly from orbit down to a point on the ground. See `SurfaceArm.drop`. */
  drop(
    destination: string | undefined,
    point: { readonly latitude: Radians; readonly longitude: Radians },
    options: { readonly seconds?: Seconds } = {},
  ): ObserverStatus {
    this.#surface.drop(destination, point, options)
    return this.status()
  }

  /** Where a ray from the eye meets a body's ground, or null when it misses. */
  groundUnderRay(
    destination: string | undefined,
    direction: Vec3,
  ): {
    readonly address: string
    readonly latitude: Radians
    readonly longitude: Radians
  } | null {
    return this.#surface.groundUnderRay(destination, direction)
  }

  /** The point a drop is being aimed at, or null when nothing is being aimed. */
  get aim(): DropAim | null {
    return this.#surface.aim
  }

  previewDrop(
    point: { readonly latitude: Radians; readonly longitude: Radians } | null,
  ): void {
    this.#surface.previewDrop(point)
  }

  /** Aim by a held point in body radii. Gravity chooses the touchdown. */
  previewLaunch(hold: Vec3, up: Vec3): void {
    this.#surface.previewLaunch(hold, up)
  }

  /** Scene geometry in body radii, sharing the landing coordinate with release. */
  entryArcPreview(
    destination: string | undefined,
    point: DropAim,
    samples = 48,
  ): EntryArcPreview | null {
    return this.#surface.entryArcPreview(destination, point, samples)
  }

  /** Move the stance without changing the height or the heading. */
  moveTo(site: string | { latitude: Radians; longitude: Radians }): void {
    this.#surface.moveTo(site)
  }

  /** Set the height above the ground, meters. Direct, unfiltered. */
  setStanceHeight(height: Meters): void {
    this.#surface.setStanceHeight(height)
  }

  /** Set the height from a scrub position in [0, 1]. See `heightForScrub`. */
  setStanceScrub(t: number): void {
    this.#surface.setStanceScrub(t)
  }

  /** Compass heading in radians: 0 is north, increasing toward east. */
  setHeading(heading: Radians): void {
    this.#surface.setHeading(heading)
  }

  /** Above the horizontal, radians. Clamped short of vertical. */
  setPitch(pitch: Radians): void {
    this.#surface.setPitch(pitch)
  }

  /** Put the horizon across the middle of the frame from where the eye is now. */
  levelToHorizon(): void {
    this.#surface.levelToHorizon()
  }

  /** The named places on the body being looked at. Empty for a star. */
  sites(): readonly SurveySite[] {
    return this.#surface.sites()
  }

  /** The height band the surface arm covers here. Panels draw sliders against it. */
  stanceBounds(): { readonly min: Meters; readonly max: Meters } {
    return this.#surface.stanceBounds()
  }

  status(): ObserverStatus {
    const radius = this.#target?.radius ?? 0
    const scale = this.#trackingTransform().scale
    const distance = this.#state.distance * scale
    const altitude = Math.max(0, distance - radius)
    const surface = this.#surface.status()
    /*
     * How much of the frame the body fills — and standing on it, that is all of
     * it, whatever the orbit arm was left at.
     *
     * `state` and `desired` below stay the orbit arm's own held numbers on
     * purpose: they are what `leaveSurface` returns to, and a reader asking for
     * them is asking about that camera. `fill` is not like that. It is a
     * property of the picture, and computing it from a distance the picture is
     * not being taken at made the Object panel's readout describe where the
     * viewer had been before the descent.
     */
    // A ratio of two angles, so it is taken in radians and `angularRadius`
    // owns the half of it that `lod.ts` also asks for. Written out in degrees
    // it carries two 180/π factors that cancel, which is one edit away from
    // the panel and the LOD tier disagreeing about a body's angular size.
    const fill =
      surface !== null
        ? 1
        : radius > 0 && distance > radius
          ? (2 * angularRadius(radius, distance)) / verticalFov(this.#lens)
          : 0
    return {
      time: this.time,
      heldTime: this.heldTime,
      timePaused: this.timePaused,
      timeScale: this.timeScale,
      journey: this.journey,
      descent: this.#surface.descentStatus(),
      galaxyView: this.#galaxyView,
      target: this.#target,
      tracking: this.#tracking?.target ?? null,
      hold: holdReading(this.#target, this.#hold, this.galaxyInstrument),
      state: { ...this.#state, distance },
      desired: { ...this.#desired, distance: this.#desired.distance * scale },
      look: this.#look,
      aimed: !isCentered(this.#look),
      traveling:
        this.#galaxyView === null &&
        (this.#surface.descending ||
          this.#journey?.motion != null ||
          !this.#arrived()),
      motion:
        this.#motion === null
          ? null
          : {
              elapsedSeconds: this.#motion.elapsed,
              durationSeconds: this.#motion.duration,
            },
      // Standing, the reader wants the height above the ground under their feet
      // — not the distance from a datum the orbit arm was last left at.
      altitude: surface?.stance.height ?? altitude,
      altitudeText: formatReading(surface?.stance.height ?? altitude),
      fill,
      surface,
    }
  }

  /**
   * The camera pose for this frame, or null when no target is set.
   *
   * `dt` is wall-clock seconds — the same delta the render loop already has —
   * because the easing is a presentation filter and must run at display rate
   * even when the simulation is paused. A planetarium in which pausing time
   * also freezes a fly-to mid-flight would be a bug in every screenshot.
   */
  sample(dt: Seconds): ObserverPose | null {
    this.#sampling = true
    try {
      return this.#sample(dt)
    } finally {
      this.#sampling = false
    }
  }

  #sample(dt: Seconds): ObserverPose | null {
    if (this.#galaxyView !== null) return GALAXY_VIEWS[this.#galaxyView].pose
    const target = this.#target
    if (target === null) return null
    // A drop rewrites the stance every frame from its arc and the wall clock,
    // and lands by clearing itself. Before the short-circuit below, because it
    // is one of the two motions the surface arm has; the keys are the other.
    this.#surface.advance(dt)
    // The surface arm short-circuits the ease entirely. See `stand`.
    if (this.#surface.standing) return this.#surface.pose()

    const orbit = this.#phaseOrbit
    if (orbit !== null) {
      if (!this.#host.world.clock.paused)
        orbit.phase += orbit.rate * Math.max(0, dt)
      // A solved sweep has no trailing ease: a held simulated instant must
      // hold the whole picture, including the camera, on its first frame.
      this.setPhase(orbit.phase, orbit.tilt, false)
    }

    this.#advanceJourney(dt)
    this.#advanceMotion(dt)
    if (!this.#arrived()) {
      this.#state = approachState(this.#state, this.#desired, dt, TRAVEL_TAU)
    } else {
      this.#state = this.#desired
    }

    const center = this.#targetPosition(target)
    if (center === null) return null
    return this.#orbitPose(center)
  }

  /** Whether the ease has close enough that holding it open is noise. */
  #arrived(): boolean {
    const a = this.#state
    const b = this.#desired
    return (
      Math.abs(Math.log(a.distance) - Math.log(b.distance)) <
        ARRIVED_LOG_EPSILON &&
      // `shortestAngle`, because that is the way `approachState` converges.
      // Against the raw difference, an azimuth more than half a turn from the
      // desired one settles at a difference near 2π that never falls below the
      // epsilon — so `traveling` stays true for the rest of the session,
      // which is the exact failure this constant's docstring exists to
      // prevent. Azimuth accumulates as you drag; two headings naming the same
      // direction can be many turns apart numerically.
      Math.abs(shortestAngle(a.azimuth, b.azimuth)) < ARRIVED_LOG_EPSILON &&
      Math.abs(a.elevation - b.elevation) < ARRIVED_LOG_EPSILON
    )
  }

  /**
   * Where the thing being looked at is, at the instant it is *drawn*.
   *
   * `renderTime`, never `clock.time`. The scene places every body at the
   * snapshot's render time, so a camera anchored to the tick sits at a point
   * the drawn body has already left — by the body's velocity times up to one
   * tick, sawtoothing as alpha sweeps and resets. See `SimulationClock.
   * renderTime`; the short version is that it made Phobos and Deimos vibrate by
   * 11 and 19 pixels in the planetarium while everything larger held still.
   */
  #targetPosition(target: ObserverTarget): UniverseVector | null {
    const world = this.#host.world
    try {
      return world.frames.pose(target.frame, this.time).position
    } catch {
      // The frame belongs to a system that was unloaded, or to a world that
      // has been replaced under us by a save load. Losing the pose for a frame
      // is not worth throwing out of a render loop over.
      return null
    }
  }

  /** The body being looked at, or null when it is a star or has gone away. */
  #body(): Body | null {
    return bodyOf(this.#host.world, this.#target)
  }

  /** Unit vector from the target toward its star, in universe axes. */
  #starDirection(): Vec3 | null {
    const target = this.#target
    if (target === null || target.kind === 'star') return null
    const world = this.#host.world
    const center = this.#targetPosition(target)
    if (center === null) return null
    try {
      // Same instant as `#targetPosition`, for the same reason: the lighting
      // direction is measured between two points that must both be sampled at
      // the moment the frame depicts.
      const star = world.frames.pose(
        systemFrameId(target.system),
        this.time,
      ).position
      const toStar = UV.difference(star, center)
      return Vec.length(toStar) > 0 ? Vec.normalize(toStar) : null
    } catch {
      return null
    }
  }

  /**
   * Turn anything a human names into a target.
   *
   * `resolveDestination` is the same resolver `goTo` uses, so `SOL`, `b:2` and
   * `g:milky-way/s:SOL/b:2` all mean here what they mean there. One resolver,
   * because a planetarium whose search box accepted a different vocabulary
   * from the console would be a second addressing scheme in the same build.
   */
  #resolve(destination: string): ObserverTarget {
    const world = this.#host.world
    const resolved = resolveDestination(
      destination,
      world.galaxy,
      currentSystemOf(world, this.#host.player()),
    )
    const system = world.loadSystem(resolved.system)

    if (resolved.kind === 'system') {
      return {
        // `resolveDestination` hands a system back as an id rather than text,
        // because the verbs that take one take an id. A target's address is
        // the string a bookmark, a URL and a panel header all carry, so it is
        // written in the canonical galaxy-qualified form here.
        address: `g:${world.galaxy}/s:${resolved.system}`,
        name: system.name,
        kind: 'star',
        system: resolved.system,
        frame: systemFrameId(resolved.system),
        radius: system.star.radius,
        detail: `${system.star.spectralType} · ${planetCount(system)} planets`,
      }
    }

    if (resolved.kind === 'station') return stationSubject(system, resolved)

    // `TravelDestination` carries the address as the open union, and a region
    // or an object address resolves to the body containing it — so this is a
    // narrowing, not a possibility worth a branch of its own.
    const address = resolved.address
    if (address.kind !== 'body')
      throw new Error(`${resolved.text} does not name a body`)
    const body = findBodyByAddress(system, address)
    if (body === undefined) throw new Error(`No body at ${resolved.text}`)
    return {
      address: resolved.text,
      name: body.name,
      // Depth in the issue path, not a stored flag: `b:5.2` is a moon because
      // it hangs off a planet, which is the only thing that makes it one.
      kind: address.body.length > 1 ? 'moon' : 'planet',
      system: resolved.system,
      frame: bodyFrameId(address),
      radius: body.radius,
      detail: `${body.kind} · ${body.provenance} · ${formatReading(
        body.elements.semiMajorAxis,
      )}`,
    }
  }
}

/** Only azimuth and elevation. A drag never moves the camera in or out. */
const pick = (
  state: ObserverState,
): Pick<ObserverState, 'azimuth' | 'elevation'> => ({
  azimuth: state.azimuth,
  elevation: state.elevation,
})

function findBodyByAddress(
  system: StarSystem,
  address: UniverseAddress,
): Body | undefined {
  if (address.kind !== 'body') return undefined
  const wanted = formatAddress(address)
  for (const body of walkBodies(system)) {
    if (formatAddress(body.address) === wanted) return body
  }
  return undefined
}
