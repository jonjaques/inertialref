import { invariant } from '@inertialref/shared'
import {
  type Camera,
  Color,
  type Layers,
  type Node,
  type PassNode,
  type Scene,
  type UniformNode,
  Vector2,
  type WebGPURenderer,
} from 'three/webgpu'
import { uniform } from 'three/tsl'
import {
  type CloudRadiance,
  type CloudRenderReport,
  cloudReportIdle,
  cloudsSettled,
} from '@inertialref/devtools'
import type { Extent } from '@inertialref/rendering'
import { type CloudField, createCloudField } from './cloudField.ts'
import { CloudComposite } from './cloudComposite.ts'
import { CloudDepth } from './cloudDepth.ts'
import {
  type CloudFrame,
  cloudFrame,
  type CloudFrameInputs,
} from './cloudFrame.ts'
import { type CloudFrameDriver, CloudFrameNode } from './cloudFrameNode.ts'
import { CloudHistory } from './cloudHistory.ts'
import { overClouds, UNDER_CLOUDS_LAYERS } from './cloudLayers.ts'
import {
  type CloudLevers,
  cloudLeversHash,
  resolveCloudLevers,
} from './cloudLevers.ts'
import type { CloudBudget, CloudResource } from './cloudNodes.ts'
import { CloudOverPassNode } from './cloudOverPass.ts'
import { CLOUD_PROFILE_BYTES } from './cloudProfile.ts'
import { CloudRadianceMeter } from './cloudRadiance.ts'
import { CloudTrace, type CloudTraceTextures } from './cloudTrace.ts'
import type { SceneLayout } from './sceneLayout.ts'

/*
 * The cloud system: owns every cloud resource, builds the frame's state
 * inside `sensor.render()`, runs the frame's passes in §4.2's order through
 * the composite's frame node, and reports. Built only under `?clouds=march`, and
 * only on WebGPU; with its levers off it draws nothing and adds no pass.
 *
 * It orchestrates and holds no shader code. The field and every node set
 * that reads it are built once, by `createCloudField`, and handed to every
 * module that reads them; `cloudField.ts` says why they must be shared.
 */

/* ------------------------------------------------------------------------- */
/* The front handle                                                           */
/* ------------------------------------------------------------------------- */

/*
 * What a material drawn after the composite needs, to read the clouds in
 * front of it: this frame's trace textures, and the two numbers `cloudFront`
 * reads beside them. The ring, the plumes and the entry trace are built
 * with no cloud system in reach, and the sensor's chain is rebuilt on a
 * picture change, so a uniform bundle a material captured from one system
 * goes stale with it. The handle is the engine's, made once when the cloud
 * chunk loads, and outlives every chain: the system that draws a frame
 * copies its numbers in and points the textures at its own trace, and the
 * uniforms inside the handle are the materials' own for the page's life.
 */

/** The screen's and the served body's numbers `cloudFront` reads, copied every frame. */
export interface CloudFrontUniforms {
  /** The trace's extent, texels: what maps a screen point to its trace texel. */
  readonly traceSize: UniformNode<'vec2', Vector2>
  /** The served body's day color: what the knots' light is drawn in. */
  readonly dayColor: UniformNode<'color', Color>
}

export interface CloudFrontHandle {
  /** This frame's trace textures; null on a frame with no clouds. */
  textures(): CloudTraceTextures | null
  readonly screen: CloudFrontUniforms
  /**
   * Point the handle at a trace, or at none: called by the system that
   * draws the frame, and by nothing that reads the handle.
   */
  follow(trace: (() => CloudTraceTextures) | null): void
}

export function createCloudFrontHandle(): CloudFrontHandle {
  let source: (() => CloudTraceTextures) | null = null
  return {
    textures: () => source?.() ?? null,
    screen: {
      traceSize: uniform(new Vector2(1, 1)),
      dayColor: uniform(new Color(1, 1, 1)),
    },
    follow(trace) {
      source = trace
    },
  }
}

export interface CloudSystemDeps {
  readonly renderer: WebGPURenderer
  readonly scene: Scene
  readonly camera: Camera
  readonly layout: SceneLayout
  readonly scenePass: PassNode
  /** The engine's front handle; a system built without one keeps its own. */
  readonly front?: CloudFrontHandle
  /**
   * Whether the trace reads the sky's light on a cloud from the served
   * body's sky table (design §5.6): true when absent. False, it draws the
   * march's placeholder, Ψ at a half, and binds no sky table: the frame the
   * term's cost is taken against.
   */
  readonly skyTable?: boolean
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

export interface CloudSystem {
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
  /** After `post.render`: the residual meter under composite 'residual', and a radiance capture asked for. */
  afterFrame(renderer: WebGPURenderer): void
  /**
   * The next frame's radiance at the trace's texels, read back after it,
   * with the texels the history holds cloud at: null on a frame that draws
   * no clouds (`cloudRadiance.ts`).
   */
  captureRadiance(): Promise<CloudRadiance | null>
  resetHistory(): void
  /** Every pipeline any lever set draws with, and the noise baked; `progress` four times. */
  warm(progress?: () => void): Promise<void>
  /**
   * The body the last frame served, or null: what a deck yields to
   * (`scene/Bodies.tsx`), read every frame, where `report` is built whole
   * at every read.
   */
  readonly served: string | null
  readonly report: CloudRenderReport
  /** Every resource the system holds, in the frame's order: the census's subject. */
  readonly resources: readonly CloudResource[]
  /** The field the frame draws and every node set that reads it: the instruments' subject. */
  readonly field: CloudField
  /** The handle this system writes each frame: the engine's, or its own. */
  readonly front: CloudFrontHandle
  dispose(): void
}

/** `createCloudSystem`, with the maker of the handle an engine holds for it. */
export interface CloudSystemFactory extends CloudChainFactory {
  (deps: CloudSystemDeps): CloudSystem
}

/**
 * What the sensor's chain asks of whichever renderer draws the clouds: the
 * system less the instruments' subjects, which are the native march's own.
 * The default port implements this interface in `clouds.ts`.
 */
export type CloudChainSystem = Omit<CloudSystem, 'resources' | 'field'>

/** A factory of either renderer's system, as the engine and the chain hold it. */
export interface CloudChainFactory {
  (deps: CloudSystemDeps): CloudChainSystem
  readonly createFront: () => CloudFrontHandle
  /** Whether this renderer reads the picture's weather lever. */
  readonly appliesWeather: boolean
}

/** The profile and statistics table, RGBA16F: not a resource of its own, 48 KB the report counts. */
const PROFILE_BYTES = CLOUD_PROFILE_BYTES

/* ------------------------------------------------------------------------- */
/* The pipeline census                                                        */
/* ------------------------------------------------------------------------- */

interface PipelineCensus {
  render: number
  compute: number
}

const CENSUSES = new WeakMap<object, PipelineCensus>()
/** Three labels a pipeline by its material's or kernel's name, and every cloud one is `cloud …`. */
const CLOUD_PIPELINE = /_cloud /
const BUILDERS = [
  ['createRenderPipeline', 'render'],
  ['createRenderPipelineAsync', 'render'],
  ['createComputePipeline', 'compute'],
  ['createComputePipelineAsync', 'compute'],
] as const

/**
 * The cloud pipelines a device has built, counted at the device by the
 * label three gives each, so the other producers a boot compiles beside the
 * clouds' warm-up never count. One wrapper a device, which outlives every
 * system built on it; the system reports what was built since its own
 * construction. A device three does not expose counts nothing (rule 65).
 */
function censusOf(renderer: WebGPURenderer): PipelineCensus {
  const device = (renderer.backend as { device?: object | null }).device
  if (device === undefined || device === null) return { render: 0, compute: 0 }
  const held = CENSUSES.get(device)
  if (held !== undefined) return held
  const census: PipelineCensus = { render: 0, compute: 0 }
  const builders = device as Record<
    string,
    ((descriptor: { readonly label?: string }) => unknown) | undefined
  >
  for (const [method, kind] of BUILDERS) {
    const build = builders[method]?.bind(device)
    if (build === undefined) continue
    builders[method] = (descriptor) => {
      if (CLOUD_PIPELINE.test(descriptor?.label ?? '')) census[kind] += 1
      return build(descriptor)
    }
  }
  CENSUSES.set(device, census)
  return census
}

/* ------------------------------------------------------------------------- */
/* The system                                                                 */
/* ------------------------------------------------------------------------- */

const pair = ({ width, height }: Extent): readonly [number, number] => [
  width,
  height,
]

/**
 * The scene pass's own size this frame, before its `updateBefore` sets it:
 * the drawing buffer at the pass's resolution scale, floored, as
 * `PassNode.setSize` takes it. The depth copy and the trace map texels
 * through this extent, so a frame read off the target's last size would be
 * a resize late.
 */
function extentsOf(
  renderer: WebGPURenderer,
  scenePass: PassNode,
  css: Vector2,
  buffer: Vector2,
): { readonly css: Extent; readonly render: Extent } {
  renderer.getSize(css)
  renderer.getDrawingBufferSize(buffer)
  const scale = scenePass.getResolutionScale()
  return {
    css: { width: css.x, height: css.y },
    render: {
      width: Math.floor(buffer.x * scale),
      height: Math.floor(buffer.y * scale),
    },
  }
}

function buildCloudSystem(deps: CloudSystemDeps): CloudSystem {
  const { renderer, scene, camera, layout, scenePass } = deps
  const front = deps.front ?? createCloudFrontHandle()
  const mrt = scenePass.getMRT()
  invariant(mrt !== null, 'the cloud system needs the scene pass’s MRT')
  const census = censusOf(renderer)
  const baseline = { ...census }

  const field = createCloudField()
  const { uniforms } = field
  const depth = new CloudDepth(uniforms, layout)
  depth.tie(scenePass.renderTarget)
  const trace = new CloudTrace({
    uniforms,
    medium: field.medium,
    sun: field.sun,
    phase: field.phase,
    far: field.farAtlas.far,
    depth: () => depth.texture,
    sky: field.sky,
    source: field.source,
    jitter: field.jitter,
    skyTable: deps.skyTable ?? true,
  })
  const traceOutputs = (): CloudTraceTextures => trace.outputs
  const history = new CloudHistory(uniforms, () => trace.outputs)
  const radiance = new CloudRadianceMeter(
    () => ({
      width: uniforms.trace.size.value.x,
      height: uniforms.trace.size.value.y,
      historyWidth: uniforms.trace.history.value.x,
      historyHeight: uniforms.trace.history.value.y,
      light: history.outputs.light,
    }),
    'transmittance',
  )
  /** What the system holds past the field's bakes: the field disposes its own. */
  const own = [depth, trace, history] as const
  const resources: readonly CloudResource[] = [...field.bakes, ...own]

  let frame: CloudFrame | null = null
  let levers: CloudLevers | null = null
  let inFrame = false
  /** This frame's cloud work threw: its composite and its measurements read nothing. */
  let failed = false
  let layered = false
  let frames = 0
  let disposed = false
  const css = new Vector2()
  const buffer = new Vector2()

  // The `sunSlices` lever is each cache's cap: what a rebuild may bake of
  // the volume a frame, and then of the grid.
  const budgetOf = (built: CloudFrame): CloudBudget => ({
    slices: built.levers.sunSlices,
    tiles: 1,
    jump: built.jump,
    sunSlices: built.levers.sunSlices,
  })

  /** §3.16's order: every bake and cache, the depth copy, then the trace and the history. */
  const run = (target: WebGPURenderer): void => {
    const built = frame
    if (built === null) return
    const budget = budgetOf(built)
    field.render(target, built, budget)
    depth.render(target)
    if (built.regime === 'immediate')
      for (let k = 0; k < 4; k += 1) {
        trace.dispatchPhase(target, built, k)
        history.renderImmediate(target, built, k)
      }
    else {
      trace.render(target, built, budget)
      history.render(target, built, budget)
    }
  }

  const driver: CloudFrameDriver = {
    get inFrame() {
      return inFrame && frame !== null
    },
    run,
    /*
     * The composite was shown at `beginFrame` and reads the history under
     * this frame's camera, so a throw that leaves the history as the last
     * good frame drew it composites that frame's cloud where the view has
     * since moved, and one partway through an immediate frame's four phases
     * composites a mix. The composite draws nothing this frame, and the next
     * converging frame keeps none of the history.
     */
    failed() {
      failed = true
      composite.inert()
      history.reset()
      front.follow(null)
    },
  }
  const frameNode = new CloudFrameNode(driver)
  const composite = new CloudComposite({
    uniforms,
    history: () => history.outputs,
    depth: () => depth.texture,
    far: field.farSecond.far,
    phase: field.phase,
    frameNode,
  })
  const overPass = new CloudOverPassNode(
    scene,
    camera,
    scenePass.renderTarget,
    mrt,
    composite,
  )
  scene.add(composite.mesh)

  const reportOf = (): CloudRenderReport => {
    if (disposed) return cloudReportIdle()
    const shown = frame
    const bytes: Record<string, number> = { profile: PROFILE_BYTES }
    for (const resource of resources) bytes[resource.name] = resource.bytes
    const total = Object.values(bytes).reduce((sum, n) => sum + n, 0)
    const { resets, sinceReset } = history.report
    const rest: Omit<CloudRenderReport, 'settle'> = {
      available: true,
      reason: null,
      on: shown !== null,
      levers: { ...(levers ?? {}) },
      leversHash: levers === null ? null : cloudLeversHash(levers),
      served: shown?.served.address ?? null,
      second: shown?.second?.address ?? null,
      appliedWeather: shown?.levers.weather ?? null,
      regime: shown?.regime ?? 'off',
      reset: shown?.reset ?? 'none',
      extents:
        shown === null
          ? cloudReportIdle().extents
          : {
              render: pair(shown.extents.render),
              css: pair(shown.extents.css),
              trace: pair(shown.extents.trace),
              history: pair(shown.extents.history),
            },
      frames,
      resets,
      sinceReset,
      pending: {
        maps: field.maps.pending,
        clipmap: field.clipmap.pending,
        volume: field.volume.pending,
        sunDepth: field.grid.pending,
        far: field.farAtlas.pending || field.farSecond.pending,
        history: history.pending,
      },
      bytes: { ...bytes, total },
      pipelines: {
        render: census.render - baseline.render,
        compute: census.compute - baseline.compute,
      },
      steps: trace.steps,
      residual: composite.residual,
    }
    return { ...rest, settle: cloudsSettled(rest) }
  }

  return {
    overPass,
    beginFrame(inputs, sensor) {
      if (disposed) return
      failed = false
      const previous = frame
      const extents = extentsOf(renderer, scenePass, css, buffer)
      // The levers this size draws with: what the frame reads and the
      // report hashes.
      levers =
        inputs === null
          ? null
          : resolveCloudLevers(inputs.levers, {
              ...extents.render,
              dpr: renderer.getPixelRatio(),
            })
      // Off is a fresh start: the next frame on is a first frame, which
      // rebuilds every cache from nothing rather than from a stale frame.
      frame =
        inputs === null || levers === null
          ? null
          : cloudFrame(
              {
                ...inputs,
                levers,
                ...extents,
                enhanced: sensor.processing === 'enhanced',
                delta: sensor.delta,
              },
              previous,
            )
      if (frame === null) {
        front.follow(null)
        return
      }
      frames += 1
      field.write(frame)
      front.screen.traceSize.value.copy(uniforms.trace.size.value)
      front.screen.dayColor.value.copy(uniforms.served.dayColor.value)
      front.follow(traceOutputs)
      const view = camera as Camera & { near?: number; far?: number }
      uniforms.camera.near.value = view.near ?? uniforms.camera.near.value
      uniforms.camera.far.value = view.far ?? uniforms.camera.far.value
      composite.setMode(frame.levers.composite)
      /*
       * The composite's form, a frame at a time. The marks are counted only
       * where a form asks: `chain` draws the scene once, on every layer,
       * while nothing marked over the clouds would draw, and goes back to
       * the two passes on the frame something would; `lean` asks whether
       * what pass B draws writes depth.
       */
      const over = frame.levers.over
      const marked = over === 'passes' ? 'depth' : overClouds(scene)
      const chained = over === 'chain' && marked === 'nothing'
      overPass.form = chained ? 'chain' : over === 'lean' ? 'lean' : 'passes'
      overPass.depthReadOnly = marked !== 'depth'
      if (!chained) {
        composite.show(true)
        scenePass.setLayers(UNDER_CLOUDS_LAYERS)
        layered = true
      }
      inFrame = true
    },
    endFrame() {
      inFrame = false
      composite.show(false)
      overPass.form = null
      if (layered) {
        // r185 takes null back to the camera's own mask; its types do not.
        scenePass.setLayers(null as unknown as Layers)
        layered = false
      }
    },
    afterFrame(target) {
      // A failed frame drew no cloud, so a capture of it answers null, as on
      // a frame the clouds are off, rather than the history it abandoned.
      if (frame?.levers.composite === 'residual' && !failed)
        composite.measureResidual(target, scenePass.renderTarget)
      radiance.measure(
        target,
        scenePass.renderTarget,
        frame !== null && !failed,
      )
    },
    captureRadiance() {
      return radiance.request()
    },
    resetHistory() {
      history.reset()
    },
    async warm(progress = () => {}) {
      if (disposed) return
      // The noise's warm-up bakes it, so the first frame reads baked noise.
      // A warm-up is idempotent, so the bakes' pass after the first three
      // compiles only the rest, in the frame's order.
      for (const bake of [field.noise, field.maps, field.clipmap])
        await bake.warm(renderer)
      progress()
      for (const bake of field.bakes) await bake.warm(renderer)
      await depth.warm(renderer)
      progress()
      await trace.warm(renderer)
      await history.warm(renderer)
      progress()
      await composite.warm(renderer, layout, camera, scene)
      // Both forms, so the frame one gives way to the other builds nothing.
      await overPass.warm(renderer)
      progress()
    },
    get served() {
      return frame?.served.address ?? null
    },
    get report() {
      return reportOf()
    },
    resources,
    field,
    front,
    dispose() {
      if (disposed) return
      disposed = true
      // Only while the handle still follows this system's trace: a chain
      // rebuilt beside this one may already have taken it.
      if (front.textures() === trace.outputs) front.follow(null)
      scene.remove(composite.mesh)
      overPass.dispose()
      composite.dispose()
      radiance.dispose()
      field.dispose()
      for (const resource of own) resource.dispose()
      frame = null
    },
  }
}

/**
 * The cloud system for a chain, and the maker of the front handle the engine
 * holds beside it (`GameEngine.cloudFront`).
 */
export const createCloudSystem: CloudSystemFactory =
  /*@__PURE__*/ Object.assign(buildCloudSystem, {
    createFront: createCloudFrontHandle,
    appliesWeather: true,
  })
