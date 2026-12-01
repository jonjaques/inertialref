import type {
  Camera,
  Color,
  Node,
  PassNode,
  Scene,
  StorageTexture,
  UniformNode,
  Vector2,
  WebGPURenderer,
} from 'three/webgpu'
import type { Quat, Vec3 } from '@inertialref/spatial'
import type { Body } from '@inertialref/universe'
import type { CloudRadiance, CloudRenderReport } from '@inertialref/devtools'
import type {
  Extent,
  Lens,
  RenderBody,
  RenderScene,
} from '@inertialref/rendering'
import type { AtmosphereScattering } from './atmosphereLuts.ts'
import type { CloudLevers } from './cloudLevers.ts'
import type { SceneLayout } from './sceneLayout.ts'

/*
 * The frame's contract with the cloud renderer: what the sensor's chain
 * hands it, what it answers, and the handle the materials drawn over the
 * clouds read it through. Types only, so the page loads no renderer through
 * this module; the renderer is `clouds.ts`, the port's adapter, reached by
 * the canvas's `import()`.
 */

/* ------------------------------------------------------------------------- */
/* The front handle                                                           */
/* ------------------------------------------------------------------------- */

/*
 * What a material drawn after the composite needs, to read the clouds in
 * front of it: the knots of this frame's clouds, and the two numbers
 * `cloudFront` reads beside them. The ring, the plumes and the entry trace
 * are built with no cloud system in reach, and the sensor's chain is rebuilt
 * on a picture change, so a uniform bundle a material captured from one
 * system goes stale with it. The handle is the engine's, made once when the
 * cloud chunk loads, and outlives every chain.
 *
 * The port records no transmittance by depth, so its handle follows nothing
 * and every material reads clear air through it (`clouds.ts`).
 */

/** The knots a transparent object reads the clouds in front of it from (`cloudFront.ts`). */
export interface CloudFrontTextures {
  /** 2w × h. [2i, j]: (entry₀, exit₀, entry₁, exit₁) km. [2i+1, j]: (entry₂, exit₂, entry₃, exit₃) km. */
  readonly knotDepth: StorageTexture
  /** 2w × 2h. Knot k of texel (i, j) at (2i + (k & 1), 2j + (k >> 1)): (L.rgb, T) at the knot's exit. */
  readonly knotLight: StorageTexture
}

/** The screen's and the served body's numbers `cloudFront` reads, copied every frame. */
export interface CloudFrontUniforms {
  /** The knots' extent, texels: what maps a screen point to its texel. */
  readonly traceSize: UniformNode<'vec2', Vector2>
  /** The served body's day color: what the knots' light is drawn in. */
  readonly dayColor: UniformNode<'color', Color>
}

export interface CloudFrontHandle {
  /** This frame's knots; null on a frame with none. */
  textures(): CloudFrontTextures | null
  readonly screen: CloudFrontUniforms
  /**
   * Point the handle at a frame's knots, or at none: called by the system
   * that draws the frame, and by nothing that reads the handle.
   */
  follow(knots: (() => CloudFrontTextures) | null): void
}

/* ------------------------------------------------------------------------- */
/* The system                                                                 */
/* ------------------------------------------------------------------------- */

export interface CloudSystemDeps {
  readonly renderer: WebGPURenderer
  readonly scene: Scene
  readonly camera: Camera
  readonly layout: SceneLayout
  readonly scenePass: PassNode
  /** The engine's front handle; a system built without one keeps its own. */
  readonly front?: CloudFrontHandle
}

/** A frame's inputs: the engine's, and the sensor's processing, extents and seconds. */
export interface CloudFrameInputs {
  readonly levers: CloudLevers
  /** `engine.scene()`. */
  readonly scene: RenderScene
  /** `engine.bodyFor`: `rotationPeriod`, for the sun under a synthetic clock. */
  readonly record: (address: string) => Body | null
  /** `scatteringOf(engine, body)`. */
  readonly scattering: (body: RenderBody) => AtmosphereScattering | null
  /** `engine.snapshot.renderTime` (rule 38). */
  readonly renderTime: number
  /** `engine.visibilityProcessing`: sunlight staged to 1. */
  readonly visibility: boolean
  /** This frame's processing is 'enhanced'. */
  readonly enhanced: boolean
  readonly pictureEpoch: number
  /** The sensor's own. */
  readonly historyKey: string
  /** Render space, unjittered. */
  readonly camera: { readonly position: Vec3; readonly quaternion: Quat }
  readonly lens: Lens
  readonly css: Extent
  readonly render: Extent
  /** This render call's seconds. */
  readonly delta: number
  /**
   * The world clock's own rate, seconds of world time a second of the wall's
   * (`WorldSnapshot.timeScale`): what a call's step of the clouds' time is
   * expected to be, times `delta`. 1 where a caller has no clock.
   */
  readonly rate: number
}

/** What the sensor knows of a frame that the engine does not. */
export interface CloudSensorState {
  readonly processing: 'enhanced' | 'photographic' | string
  /** This render call's seconds. */
  readonly delta: number
}

/**
 * A frame's inputs as the engine supplies them (`scene/Sensor.tsx`). The
 * processing, the extents and the call's seconds are the sensor's, known
 * only inside `render()`, and the system adds them.
 */
export type CloudEngineInputs = Omit<
  CloudFrameInputs,
  'enhanced' | 'css' | 'render' | 'delta'
>

/** What the sensor's chain asks of the cloud renderer (`clouds.ts`). */
export interface CloudChainSystem {
  /**
   * What stands over the scene, in the sensor's dependency sum: pass B, or
   * the composite alone over the resolved rows. vec4(0) in the post program.
   */
  readonly overPass: Node<'vec4'>
  beginFrame(inputs: CloudEngineInputs | null, sensor: CloudSensorState): void
  /**
   * After the upscaler jitters the frame's projection and before the scene
   * pass draws: what the scene's own materials read of the clouds this
   * frame, prepared at the camera the march will hold (`clouds.ts`'s shadow).
   */
  beforeScene?(): void
  endFrame(): void
  /** After `post.render`: a radiance capture asked for. */
  afterFrame(renderer: WebGPURenderer): void
  /**
   * The next frame's radiance at the cloud layer's texels, read back after
   * it: null on a frame that draws no clouds (`cloudRadiance.ts`).
   */
  captureRadiance(): Promise<CloudRadiance | null>
  resetHistory(): void
  /** Every pipeline the renderer draws with; `progress` four times. */
  warm(progress?: () => void): Promise<void>
  /**
   * The body whose clouds the frame composites, or null, from `beginFrame`
   * on: what a deck yields to (`scene/Bodies.tsx`, through the sensor's
   * `composited`), where `report` is built whole at every read. A served
   * body whose air's tables are still baking composites nothing, and its
   * deck stays whole until it does.
   */
  readonly served: string | null
  /**
   * How strongly the frame composites `served`'s clouds, 0 to 1: the volume's
   * share, which a deck takes the complement of. 0 when nothing composites.
   */
  readonly shown: number
  readonly report: CloudRenderReport
  /** The handle this system writes each frame: the engine's, or its own. */
  readonly front: CloudFrontHandle
  dispose(): void
}

/** The renderer's factory, as the engine and the chain hold it. */
export interface CloudChainFactory {
  (deps: CloudSystemDeps): CloudChainSystem
  readonly createFront: () => CloudFrontHandle
  /** Whether this renderer reads the picture's weather lever. */
  readonly appliesWeather: boolean
}
