import { getLogger, invariant } from '@inertialref/shared'
import {
  type AtmosphereRecipe,
  type BodyWeather,
  type RenderBody,
  sunField,
} from '@inertialref/rendering'
import type { Body } from '@inertialref/universe'
import { Quaternion as Q, Vec } from '@inertialref/spatial'
import {
  type CloudRenderReport,
  cloudReportIdle,
  cloudsSettled,
} from '@inertialref/devtools'
import {
  Color,
  type Layers,
  Matrix4,
  Mesh,
  type MeshBasicNodeMaterial,
  Node,
  type NodeFrame,
  NodeUpdateType,
  type PerspectiveCamera,
  PlaneGeometry,
  Scene,
  Vector2,
  Vector3,
  type WebGPURenderer,
} from 'three/webgpu'
import {
  context as tslContext,
  positionGeometry,
  uniform,
  vec4,
} from 'three/tsl'
import type { AtmosphereContext } from '@takram/three-atmosphere/webgpu'
// John Fewell ports Shota Matsuda's cloud renderer to WebGPU: https://github.com/johnfewell/three-clouds-webgpu
import {
  assertWebGPUSupported,
  type BakedCloudTextures,
  clouds,
  type CloudsContext,
  type CloudsPassNode,
  inspectCloudsSetup,
  loadBakedCloudTextures,
} from 'three-clouds-webgpu'
import localWeatherUrl from 'three-clouds-webgpu/assets/local_weather.png?url'
import shapeDetailUrl from 'three-clouds-webgpu/assets/shape_detail.bin?url'
import shapeUrl from 'three-clouds-webgpu/assets/shape.bin?url'
import turbulenceUrl from 'three-clouds-webgpu/assets/turbulence.png?url'
import {
  OVER_CLOUDS_LAYER,
  overClouds,
  UNDER_CLOUDS_LAYERS,
} from './cloudLayers.ts'
import { CloudOverPassNode } from './cloudOverPass.ts'
import type {
  CloudChainFactory,
  CloudChainSystem,
  CloudFrontHandle,
  CloudSystemDeps,
} from './cloudSystem.ts'
import { createCloudsCamera } from './cloudsCamera.ts'
import { cloudsMaterial } from './cloudsMaterial.ts'
import { type CloudsShadow, createCloudsShadow } from './cloudsShadow.ts'
import { type CloudsWeather, createCloudsWeather } from './cloudsWeather.ts'
import { type CoverBasis, coverBasis } from './cloudsCover.ts'
import type { CloudWeather } from './cloudLevers.ts'
import { cloudsTargetBytes } from './cloudsTargets.ts'
import { sceneFarDepth } from './sceneDepth.ts'
import { textureSources } from './cloudsGzip.ts'
import { createCloudsAtmosphere } from './cloudsAtmosphere.ts'
import { type CloudsStrideFields, holdStride } from './cloudsStride.ts'
import type { CloudsAirParameters } from './cloudsAir.ts'
import { CloudRadianceMeter } from './cloudRadiance.ts'
import { CloudsDepth } from './cloudsDepth.ts'
import {
  ANCHOR_TO_ECEF,
  CLOUDS_ANCHOR_REACH,
  type CloudsAnchor,
  cloudsAnchor,
  cloudsPlacement,
  cloudsBody,
  cloudsComposite,
  cloudsSun,
} from './cloudsFrame.ts'
import {
  createCloudsSettings,
  type CloudsHandle,
  type CloudsSettings,
} from './cloudsTunables.ts'
import { warmCompile, warmRenderer } from './warmup.ts'

/*
 * The default WebGPU volume uses John Fewell's port of takram's clouds,
 * `three-clouds-webgpu`. A link can select the same port with `?clouds=1`.
 *
 * The port is used whole and unmodified. Its pass marches the clouds, lights
 * them from takram's atmosphere and resolves them into its own targets;
 * this module is the adapter round it, and holds no cloud shader of its own:
 *
 * - **The frame.** Our eye's height, heading and sun go into the port's
 *   Earth frame through one matrix (`cloudsFrame.ts`), and the port's world
 *   is the anchor's frame, which its camera is carried into
 *   (`cloudsCamera.ts`): its histories hold only where a cloud stands still.
 * - **The depth.** The port stops its march at the scene by sampling a depth
 *   texture, and ours is multisampled, so it reads a one-sample copy
 *   (`cloudsDepth.ts`).
 * - **The composite.** The port's resolved image is premultiplied light and
 *   opacity. It is drawn as the first opaque of the scene pass over the
 *   clouds, or alone over the scene target's resolved rows
 *   (`cloudOverPass.ts`, ADR-0063), with the over-blend. So the planet, the ground and the sea are ours, and
 *   an object marked over the clouds draws over these too.
 * - **The levers.** `engine.clouds.on`, `served`, `over` and `jitterFrame`
 *   are read; every preset and tunable of the port is `engine.cloudTunables`'s
 *   (`cloudsTunables.ts`).
 * - **The air.** The port lights and hazes a cloud through takram's
 *   atmosphere, built from the served body's own recipe (`cloudsAir.ts`,
 *   ADR-0077). Its parameters are constants of every program over them, so
 *   an air is a rig, and a body of another air swaps it.
 *
 * - **The shadow.** The chain on screen copies its rig's shadow into what the
 *   ground, the sea and the sphere read (`cloudsShadow.ts`, ADR-0078).
 *
 * What it does not do is each a fork point and is listed where the spike
 * reports: the weather is the port's tiled map, a cloud carries no motion
 * vector, and nothing reads the cloud in front of a transparent object.
 */

const log = getLogger('game.clouds.adapter')

/** Frames after a reset the port's histories are given before a capture. */
const SETTLE_FRAMES = 128

/** The composite draws first among the over-cloud opaques. */
const ORDER = -1e6

/** The air's lookup tables the port's light reads: four computes, each announced. */
const ATMOSPHERE_TABLES = 4

/** The port's shape noise: 128³ texels of one byte each. */
const SHAPE_BYTES = 128 ** 3
/** Its detail noise: 32³ texels of one byte each. */
const SHAPE_DETAIL_BYTES = 32 ** 3

/** Rec. 709 luminance weights, the atmosphere's own. */
const LUMINANCE = new Vector3(0.2126, 0.7152, 0.0722)

interface CloudsAssets {
  readonly textures: BakedCloudTextures
  /**
   * How strongly the volume draws a body unasked with the eye `height`
   * meters over its datum, 0 to 1, where 0 is not served: `cloudsServed`,
   * then `volumeShare`, which fades a body wearing a deck out by its ceiling.
   */
  readonly serves: (body: Body, height: number) => number
  /** `cloudsAirParameters` at the aerosol's asymmetry: a body's recipe in takram's terms. */
  readonly air: CloudsAir
  /** The shadow the page's materials read, which the chain on screen fills. */
  readonly shadow: CloudsShadow
  /** `cloudsWeatherOf`: the weather a body is drawn with under the lever. */
  readonly weatherOf: (body: Body, lever: CloudWeather) => BodyWeather
  /** Our weather in the port's map, which the chain on screen bakes. */
  readonly weather: CloudsWeather
}

/** One string per distinct air: two bodies that share it share a rig. */
const airKey = (air: CloudsAirParameters): string => JSON.stringify(air)

/** What a body's recipe and datum radius are in takram's atmosphere. */
export type CloudsAir = (
  recipe: AtmosphereRecipe,
  radius: number,
) => CloudsAirParameters

interface TableEvents {
  addEventListener(type: 'update', listener: () => void): void
  removeEventListener(type: 'update', listener: () => void): void
}

/**
 * The port's luminance for one scene unit.
 *
 * The port's light is the atmosphere's relative luminance: spectral radiance
 * times `sunRadianceToLuminance`, scaled so the sun's own color has unit
 * luminance. An albedo-one surface under that sun above the air is its
 * illuminance over π, and that surface is one scene unit (ADR-0065).
 */
function sceneUnitsPerLuminance(atmosphere: AtmosphereContext): number {
  const { solarIrradiance, sunRadianceToLuminance, luminanceScale } =
    atmosphere.parameters
  const illuminance = solarIrradiance
    .clone()
    .multiply(sunRadianceToLuminance)
    .multiplyScalar(luminanceScale)
    .dot(LUMINANCE)
  return Math.PI / illuminance
}

/**
 * The frame's term in the sensor's dependency sum: the depth copy, then the
 * composite's form. `vec4(0)` in the post program, there for its order.
 */
class CloudsOverNode extends Node<'vec4'> {
  static get type(): string {
    return 'CloudsOverNode'
  }

  readonly #run: (frame: NodeFrame) => void

  constructor(run: (frame: NodeFrame) => void) {
    super('vec4')
    this.#run = run
    this.updateBeforeType = NodeUpdateType.RENDER
  }

  override setup(): Node {
    return vec4(0)
  }

  override updateBefore(frame: NodeFrame): undefined {
    this.#run(frame)
    return undefined
  }
}

type ContextNode = WebGPURenderer['contextNode']

/**
 * What each renderer's context node was before the first of ours, and ours
 * on it since, oldest first.
 */
const INSTALLED = new WeakMap<
  WebGPURenderer,
  { readonly under: ContextNode; readonly ours: ContextNode[] }
>()

/**
 * Puts `providers` on the renderer's context node, where the port's nodes
 * and the atmosphere's find them, and answers what takes them off.
 *
 * A chain is built beside the one still drawing and either may be disposed
 * first (`chainHandover.ts`), so the node found here is often another
 * system's. Kept as this one's "previous", every system would hold the one
 * before it, with its pass and its targets, for as long as it lived, and the
 * last one disposed would hand the renderer the providers of a disposed
 * context. So what was there before any of ours is held once, a node is
 * made from the values of the one installed and not from the node, and
 * taking one off leaves the newest of the rest.
 */
function installProviders(
  renderer: WebGPURenderer,
  providers: Readonly<Record<string, unknown>>,
): () => void {
  const held = INSTALLED.get(renderer) ?? {
    under: renderer.contextNode,
    ours: [],
  }
  INSTALLED.set(renderer, held)
  const node = tslContext({
    ...(renderer.contextNode.value as Record<string, unknown>),
    ...providers,
  })
  held.ours.push(node)
  renderer.contextNode = node
  return () => {
    const at = held.ours.indexOf(node)
    if (at < 0) return
    held.ours.splice(at, 1)
    if (renderer.contextNode === node)
      renderer.contextNode = held.ours.at(-1) ?? held.under
    if (held.ours.length === 0) INSTALLED.delete(renderer)
  }
}

/** A front handle that never follows a trace: the port has none to read. */
function createFront(): CloudFrontHandle {
  return {
    textures: () => null,
    screen: {
      traceSize: uniform(new Vector2(1, 1)),
      dayColor: uniform(new Color(1, 1, 1)),
    },
    follow() {},
  }
}

/**
 * What the port draws one air with: takram's atmosphere for that air, the
 * port's pass and context over it, and the composite's material. The
 * atmosphere's parameters are constants of every program that reads them, so
 * an air is a rig, and another air is another rig.
 */
interface Rig {
  /** `airKey`, or null for takram's own Earth. */
  readonly key: string | null
  readonly atmosphere: AtmosphereContext
  readonly pass: CloudsPassNode
  readonly context: CloudsContext
  readonly material: MeshBasicNodeMaterial
  /** The air's tables the bake has announced. */
  tables: number
  /** Whether a frame has composited this rig: none does before its four tables. */
  lit: boolean
  /** How often the port's pass has run. */
  marches: number
  /** How often it has rendered a shadow atlas: once a drawn frame, when the prepared one is reused. */
  shadows: number
  dispose(): void
}

function build(
  deps: CloudSystemDeps,
  assets: CloudsAssets,
  settings: CloudsSettings,
): CloudChainSystem {
  const { renderer, scene, camera, layout, scenePass } = deps
  const front = deps.front ?? createFront()
  const sceneMrt = scenePass.getMRT()
  invariant(sceneMrt !== null, 'the clouds need the scene pass’s MRT')
  invariant(
    (camera as PerspectiveCamera).isPerspectiveCamera === true,
    'the clouds need a perspective camera: the port’s own is one',
  )
  const sceneCamera = camera as PerspectiveCamera
  assertWebGPUSupported(renderer)

  const depth = new CloudsDepth(layout)
  depth.tie(scenePass.renderTarget)
  /** Scene units for the port's luminance, times the key star's light. */
  const gain = uniform(new Vector3(1, 1, 1))
  /** 0 until the rig's tables are baked: the march runs, and composites nothing. */
  const shown = uniform(0)
  /*
   * The port's camera and its world: the anchor's frame, where a cloud
   * stands still, and not render space, which moves under a standing eye
   * (`cloudsFrame.ts`). Its world-to-ECEF is therefore a constant.
   */
  const portCamera = createCloudsCamera()
  const anchorToEcef = new Matrix4().fromArray(ANCHOR_TO_ECEF).transpose()
  /** Render space to the anchor's frame, this frame's (`worldToAnchor`). */
  const toAnchor = new Matrix4()
  /** Render space to the port's ECEF, this frame's: what the scene's own points go through. */
  const toEcef = new Matrix4()
  let last: Record<string, unknown> = {}

  const createRig = (air: CloudsAirParameters | null): Rig => {
    const atmosphere = createCloudsAtmosphere(air)
    // The port's own camera, in the port's world, for the air it reads too.
    atmosphere.camera = portCamera.camera
    // The port's own recipe: the lookup, not the raymarch, between eye and cloud.
    atmosphere.raymarchScattering = false
    // The node announces each table it computes; its types name `dispose` alone.
    const tablesOf = atmosphere.lutNode as unknown as TableEvents
    const tabled = (): void => {
      rig.tables += 1
    }
    tablesOf.addEventListener('update', tabled)

    const pass = clouds({ sceneDepth: depth.node })
    pass.camera = portCamera.camera
    /*
     * Once per render call, as the scene pass is here (`sensor.ts`): the port
     * ships it once per three frame, a counter only three's own animation
     * loop advances, so a rig that submits frames back to back would march
     * once and composite forty times, and time the quad.
     */
    pass.updateBeforeType = NodeUpdateType.RENDER
    const context = pass.cloudsContext
    Object.assign(context, assets.textures)
    // Our weather through the map's own structure (`cloudsWeather.ts`).
    context.weatherSampler = assets.weather.samplerFor(context)
    const march = pass.updateBefore.bind(pass)
    pass.updateBefore = (frame) => {
      rig.marches += 1
      return march(frame)
    }
    // A private of the port's, reached for with care: an instrument only.
    const atlas = pass as unknown as {
      renderShadowPass?: (...args: unknown[]) => unknown
    }
    const renderShadow = atlas.renderShadowPass?.bind(pass)
    if (renderShadow !== undefined)
      atlas.renderShadowPass = (...args) => {
        rig.shadows += 1
        return renderShadow(...args)
      }
    // The port's own composite over nothing is its layer, premultiplied.
    const layer = pass.composite(vec4(0))
    /*
     * Once per render call, as the pass above and for its reason. The
     * composite's `updateBefore` is what sees a setting move the graph's
     * version and marks this material to be built again, and the pass builds
     * its own graph only inside that build. Left once per three frame, a
     * write `flush` lands during a run of back-to-back frames waits for
     * three's own loop to turn: every frame of the run after it draws the
     * graph the last setting built, under the new one's uniforms, and times
     * neither.
     */
    layer.updateBeforeType = NodeUpdateType.RENDER
    const material = cloudsMaterial(
      layer as unknown as Node<'vec4'>,
      gain,
      shown,
    )
    material.vertexNode = vec4(positionGeometry.xy, sceneFarDepth, 1)

    const rig: Rig = {
      key: air === null ? null : airKey(air),
      atmosphere,
      pass,
      context,
      material,
      tables: 0,
      lit: false,
      marches: 0,
      shadows: 0,
      dispose() {
        settings.detach(context)
        tablesOf.removeEventListener('update', tabled)
        layer.dispose()
        pass.dispose()
        // The baked textures are the page's, and outlive this rig.
        context.localWeatherTexture = null
        context.shapeTexture = null
        context.shapeDetailTexture = null
        context.turbulenceTexture = null
        context.dispose()
        atmosphere.dispose()
        material.dispose()
      },
    }
    settings.attach(context, () => last)
    return rig
  }

  let rig = createRig(null)
  /** The stride eased over the rig's context for a frame (`holdStride`). */
  let stride = holdStride(rig.context.clouds as unknown as CloudsStrideFields)
  // Those of the rigs this chain has dropped: what `last` reports.
  let marchesBefore = 0
  let shadowsBefore = 0
  let rigs = 1

  // The port's nodes find their context and the air through the renderer.
  const removeProviders = installProviders(renderer, {
    getClouds: () => rig.context,
    getAtmosphere: () => rig.atmosphere,
  })

  const radianceMeter = new CloudRadianceMeter(() => {
    const target = rig.pass.historyRT ?? rig.pass.layerRT
    return {
      width: rig.pass.layerRT.width,
      height: rig.pass.layerRT.height,
      historyWidth: target.width,
      historyHeight: target.height,
      light: target.texture,
    }
  }, 'opacity')

  const unit = sceneUnitsPerLuminance(rig.atmosphere)

  const geometry = new PlaneGeometry(2, 2)
  /*
   * The port's composite samples its layer at the mesh's own uv, and is
   * written for three's `QuadMesh`, whose v is 0 at the top of the screen. A
   * plane's is 1 there, and drew the sky's clouds on the ground.
   */
  const uvs = geometry.getAttribute('uv')
  for (let k = 0; k < uvs.count; k += 1) uvs.setY(k, 1 - uvs.getY(k))
  const mesh = new Mesh(geometry, rig.material)
  mesh.layers.set(OVER_CLOUDS_LAYER)
  mesh.renderOrder = ORDER
  mesh.name = 'clouds composite'
  mesh.visible = false
  mesh.frustumCulled = false
  const alone = new Mesh(geometry, rig.material)
  alone.layers.enableAll()
  alone.name = 'clouds composite'
  alone.frustumCulled = false
  const over = new Scene()
  over.add(alone)
  scene.add(mesh)

  /**
   * Draws `air` from here on. The rig before it goes, and the port's
   * pipelines build on the next frame drawn, as they do on the first.
   */
  const swapRig = (air: CloudsAirParameters | null): void => {
    marchesBefore += rig.marches
    shadowsBefore += rig.shadows
    assets.shadow.release(rig.pass)
    rig.dispose()
    rig = createRig(air)
    stride = holdStride(rig.context.clouds as unknown as CloudsStrideFields)
    rigs += 1
    mesh.material = rig.material
    alone.material = rig.material
  }

  const inner = new CloudOverPassNode(
    scene,
    camera,
    scenePass.renderTarget,
    sceneMrt,
    { over },
  )
  let drawing = false
  const overPass = new CloudsOverNode((frame) => {
    if (!drawing || frame.renderer === null) return
    depth.render(frame.renderer as WebGPURenderer)
    inner.updateBefore(frame)
  })

  let served: RenderBody | null = null
  /** The body whose clouds this frame composites: what a deck yields to. */
  let composited: string | null = null
  /** The weather and the cover's basis last asked for: rebuilt on a change only. */
  let weatherFor: {
    readonly address: string
    readonly lever: CloudWeather
    readonly weather: BodyWeather
  } | null = null
  let basisFor: {
    readonly anchor: CloudsAnchor
    readonly basis: CoverBasis
  } | null = null
  // The served body's air is not known yet: its tables are still baking.
  let airPending = false
  let anchor: CloudsAnchor | null = null
  let levers: CloudRenderReport['levers'] | null = null
  let layered = false
  let frames = 0
  let resets = 0
  let sinceReset = 0
  let inspected = false
  let disposed = false
  const css = new Vector2()

  const reset = (): void => {
    rig.pass.resetHistory()
    resets += 1
    sinceReset = 0
  }

  const reportOf = (): CloudRenderReport => {
    if (disposed) return cloudReportIdle()
    // On while the served body's air is pending: a capture waits for it.
    const on = served !== null || airPending
    const { pass, tables } = rig
    const layerTarget = pass.layerRT
    const rest: Omit<CloudRenderReport, 'settle'> = {
      ...cloudReportIdle(),
      on,
      levers: { ...(levers ?? {}) },
      // No hash: `cloudLeversHash` reaches the procedural hash, and a chunk
      // that shares it with the page splits it out for every visit to load.
      leversHash: null,
      served: served?.address ?? null,
      // The lever's weather, drawn through the port's map (`cloudsWeather.ts`).
      appliedWeather:
        on && typeof levers?.weather === 'string' ? levers.weather : null,
      regime: on ? 'converging' : 'off',
      extents: {
        render: [scenePass.renderTarget.width, scenePass.renderTarget.height],
        css: [css.x, css.y],
        // The port's march target, and what it resolves into.
        trace: [layerTarget.width, layerTarget.height],
        history: [pass.historyRT?.width ?? 0, pass.historyRT?.height ?? 0],
      },
      frames,
      resets,
      sinceReset,
      pending: {
        // The served body's air, then its tables, which the port's light
        // reads: dark until all four.
        maps: airPending || (on && tables < ATMOSPHERE_TABLES),
        clipmap: false,
        volume: false,
        sunDepth: false,
        far: false,
        history: on && sinceReset < SETTLE_FRAMES,
      },
      bytes: cloudsTargetBytes(pass, depth.bytes),
    }
    return { ...rest, settle: cloudsSettled(rest) }
  }

  return {
    overPass,
    beginFrame(inputs, sensor) {
      if (disposed) return
      // The levers the page holds, drawn with or not: what the report says.
      levers = inputs === null ? null : { ...inputs.levers }
      const body =
        inputs === null || !inputs.levers.on
          ? null
          : cloudsBody(
              inputs.scene.bodies,
              inputs.camera.position,
              (candidate) => {
                const record = inputs.record(candidate.address)
                return (
                  record !== null &&
                  assets.serves(
                    record,
                    Vec.distance(
                      inputs.camera.position,
                      candidate.placement.position,
                    ) /
                      candidate.placement.compression -
                      candidate.trueRadius,
                  ) > 0
                )
              },
              inputs.levers.served,
            )
      // The served body's air: its recipe as the ground's tables hold it.
      const scattering =
        inputs === null || body === null ? null : inputs.scattering(body)
      airPending = body !== null && body.hasAtmosphere && scattering === null
      if (inputs === null || body === null || airPending) {
        served = null
        composited = null
        anchor = null
        assets.shadow.release(rig.pass)
        settings.flush(rig.context)
        return
      }
      // An airless body, which only a forced lever serves, takes takram's.
      const air =
        scattering === null
          ? null
          : assets.air(scattering.recipe, body.trueRadius)
      if ((air === null ? null : airKey(air)) !== rig.key) {
        swapRig(air)
        anchor = null
      }
      settings.flush(rig.context)
      const { context, atmosphere } = rig
      const eye = inputs.camera.position
      served = body
      renderer.getSize(css)

      // The first frame on holds no anchor either: one reset, counted once.
      if (anchor === null || anchor.address !== body.address) {
        anchor = cloudsAnchor(body, eye)
        reset()
      }
      const sun = cloudsSun(body, inputs.scene)
      let placed = cloudsPlacement(body, anchor, eye, sun)
      if (placed.drift > CLOUDS_ANCHOR_REACH) {
        anchor = cloudsAnchor(body, eye)
        placed = cloudsPlacement(body, anchor, eye, sun)
        reset()
      }
      // The placement is row-major and `fromArray` reads columns.
      toEcef.fromArray(placed.worldToEcef).transpose()
      toAnchor.fromArray(placed.worldToAnchor).transpose()
      context.worldToECEFMatrix.copy(anchorToEcef)
      atmosphere.matrixWorldToECEF.value.copy(anchorToEcef)
      context.sunDirection.set(placed.sun.x, placed.sun.y, placed.sun.z)
      atmosphere.sunDirectionECEF.value.copy(context.sunDirection)
      context.time = inputs.renderTime % 86_400
      context.frame = inputs.levers.jitterFrame ?? frames
      // Our weather: the lever's, on the served body, round the anchor.
      const record = inputs.record(body.address)
      if (record !== null) {
        const lever = inputs.levers.weather
        if (
          weatherFor?.address !== body.address ||
          weatherFor.lever !== lever
        ) {
          // Another weather on the same body: what the histories hold is the
          // last one's.
          if (weatherFor?.address === body.address) reset()
          weatherFor = {
            address: body.address,
            lever,
            weather: assets.weatherOf(record, lever),
          }
        }
        if (basisFor?.anchor !== anchor)
          basisFor = { anchor, basis: coverBasis(anchor.point) }
        assets.weather.update(
          context,
          {
            weather: weatherFor.weather,
            basis: basisFor.basis,
            sun: Q.rotate(Q.conjugate(body.orientation), sun),
            time: inputs.renderTime,
            key: `${body.address}:${lever}:${anchor.point.x}:${anchor.point.y}:${anchor.point.z}:${rig.key ?? ''}`,
          },
          settings.authored,
        )
      }
      /*
       * The port compiles each layer's channel and which lanes are on into
       * its graphs, and polls for a change once a frame in its own update,
       * after the shadow pass has been prepared. The weather has just
       * written the lanes, so the shadow of this frame is built from them.
       */
      context.checkLocalWeatherChannels()
      context.checkLayerStructure()
      // The march's stride by the eye's height over the layers' top.
      let top = 0
      for (const layer of context.cloudLayers)
        if (layer.height > 0) top = Math.max(top, layer.altitude + layer.height)
      const eased = stride.ease(placed.altitude - top)
      /*
       * The tables bake in idle slices while the march runs over them, and a
       * march over half-baked tables writes a cloud's opacity with no light
       * in it. Nothing is composited until all four are in, and the history
       * starts again on the first frame that is.
       */
      const ready = rig.tables >= ATMOSPHERE_TABLES
      // A lever that names the body draws it whole; served unasked, a body
      // wearing a deck fades out toward its ceiling as the deck fades in.
      const composite = cloudsComposite(
        body.address,
        ready,
        inputs.levers.served === body.address,
        record === null ? 1 : assets.serves(record, placed.altitude),
      )
      shown.value = composite.shown
      composited = composite.composited
      if (ready && !rig.lit) {
        rig.lit = true
        reset()
      }
      frames += 1
      sinceReset += 1

      const key = inputs.scene.stars[0]
      /*
       * A moon's shadow, as one number for the sky over the eye: the port has
       * one sun for all of its clouds, so the clouds past a shadow's edge
       * dim with the ones inside it.
       */
      const under = Vec.scale(
        Vec.normalize(Vec.sub(eye, body.placement.position)),
        body.trueRadius,
      )
      const light =
        (inputs.visibility ? 1 : body.sunlight) *
        sunField(inputs.scene).above(body.address, under)
      gain.value.set(
        (key?.color.r ?? 1) * light * unit,
        (key?.color.g ?? 1) * light * unit,
        (key?.color.b ?? 1) * light * unit,
      )

      // The composite's form, a frame at a time, from the `over` lever and the marks.
      const form = inputs.levers.over
      const marked = form === 'passes' ? 'depth' : overClouds(scene)
      const chained = form === 'chain' && marked === 'nothing'
      inner.form = chained ? 'chain' : form === 'lean' ? 'lean' : 'passes'
      inner.depthReadOnly = marked !== 'depth'
      if (!chained) {
        mesh.visible = true
        scenePass.setLayers(UNDER_CLOUDS_LAYERS)
        layered = true
      }
      drawing = true

      last = {
        served: body.address,
        altitude: placed.altitude,
        drift: placed.drift,
        eye: placed.eye,
        sun: placed.sun,
        bodyRadius: body.trueRadius,
        compression: body.placement.compression,
        gain: gain.value.toArray(),
        processing: sensor.processing,
        air: rig.key === null ? 'takram' : 'served',
        airTop:
          atmosphere.parameters.topRadius - atmosphere.parameters.bottomRadius,
        rigs,
        tables: rig.tables,
        frames,
        layersTop: top,
        stride: eased,
        marches: marchesBefore + rig.marches,
        shadows: shadowsBefore + rig.shadows,
        graphVersion: context.graphVersion,
      }
      if (!inspected) {
        inspected = true
        const { diagnostics, readiness } = inspectCloudsSetup({
          renderer,
          pass: rig.pass,
          atmosphere,
          depthMode: 'scene',
        })
        log.info('the port’s setup', { readiness, diagnostics })
      }
    },
    beforeScene() {
      /*
       * The shadow the ground, the sea and the sphere take: the port's atlas
       * for this frame's camera, sun and time, which its own march then
       * reuses. Here and not in `beginFrame`, because the upscaler's jitter
       * moves the projection between the two, and the port, finding a
       * projection other than the one it prepared for, builds the atlas
       * again and the scene and the march read two of them. The camera's
       * matrix is the one the render will hold, for the same reason, and the
       * port's camera is stood on it here, once, for the shadow and the
       * march both. A rig whose tables are still baking composites nothing
       * and casts nothing, and still marches.
       *
       * On a renderer's first frame three gives the scene's camera its depth
       * convention inside the scene's draw, after this, so that frame's
       * march holds the projection of before it. No rig is lit on a first
       * frame, and the first lit one starts the histories again.
       */
      if (!drawing) {
        assets.shadow.release(rig.pass)
        return
      }
      camera.updateMatrixWorld()
      portCamera.follow(sceneCamera, toAnchor)
      if (!rig.lit) {
        assets.shadow.release(rig.pass)
        return
      }
      rig.pass.prepareShadow(renderer, portCamera.camera)
      // As strongly as the composite: a volume fading out casts as it fades.
      // The scene's points are render space's, and reach the atlas through
      // this frame's own matrix.
      assets.shadow.follow(rig.pass, toEcef, shown.value)
    },
    endFrame() {
      // The configured stride back in the context, where the settings and
      // the tuning panel read it between frames.
      stride.restore()
      drawing = false
      mesh.visible = false
      inner.form = null
      if (layered) {
        // r185 takes null back to the camera's own mask; its types do not.
        scenePass.setLayers(null as unknown as Layers)
        layered = false
      }
    },
    afterFrame(renderer) {
      // A frame that composited nothing answers no clouds, whatever the
      // hidden march wrote.
      radianceMeter.measure(
        renderer,
        scenePass.renderTarget,
        drawing && shown.value > 0,
      )
    },
    captureRadiance: () => radianceMeter.request(),
    resetHistory() {
      // The sensor's cut — a new picture or held instant — is the weather's.
      assets.weather.cut()
      reset()
    },
    async warm(progress = () => {}) {
      if (disposed) return
      // The composite's program holds the port's whole graph, so compiling
      // it is what builds the port's. Its own pipelines, the march's and the
      // shadow's, have no compile-ahead and build on the first frame drawn.
      await warmCompile(warmRenderer(renderer, layout), {
        object: mesh,
        camera,
        scene,
      })
      progress()
      await inner.warm(renderer)
      /*
       * three runs a node's `updateBefore` while it compiles it, so the
       * port has marched outside a frame, with the camera and the matrices
       * the last one left. A chain that has drawn starts its histories
       * again; one that has not does so on its first frame.
       */
      if (frames > 0) reset()
      progress()
      progress()
      progress()
    },
    get served() {
      return composited
    },
    get shown() {
      return composited === null ? 0 : shown.value
    },
    get report() {
      return reportOf()
    },
    front,
    dispose() {
      if (disposed) return
      disposed = true
      assets.shadow.release(rig.pass)
      radianceMeter.dispose()
      scene.remove(mesh)
      removeProviders()
      inner.dispose()
      rig.dispose()
      depth.dispose()
      geometry.dispose()
    },
  }
}

/** What `App` takes from this chunk: the chain's factory and the page's handle. */
export interface Clouds {
  readonly factory: CloudChainFactory
  readonly handle: CloudsHandle
  /**
   * Puts the clouds' shadow where `renderer`'s materials find it
   * (`cloudsSunlight.ts`). Before the renderer builds its first program: one
   * built before it holds no cloud for its life.
   */
  install(renderer: WebGPURenderer): void
}

/** The page's one load, or null before it is asked for and after it fails. */
let page: Promise<Clouds> | null = null

/**
 * Loads the port's four baked textures and answers the factory the sensor's
 * chain builds its cloud system with. One per page: the textures and the
 * settings outlive every chain, and every canvas. `App` builds the canvas,
 * and with it the renderer, again when the display's range changes, and its
 * factory asks here each time; a second load would be a second set of
 * settings, and `engine.cloudTunables` would forget the preset and every tunable
 * the page had written.
 *
 * `serves` is `cloudsServed` and `volumeShare`, `air` is `cloudsAirParameters` and `weatherOf` is
 * `cloudsWeatherOf`, handed in and not imported: this chunk sharing the
 * weather's or the air's modules with the page re-partitions them, and the
 * page then loads one chunk more on every visit (`check-site-chunks.mjs`).
 */
export function loadClouds(
  serves: CloudsAssets['serves'],
  air: CloudsAir,
  weatherOf: CloudsAssets['weatherOf'],
  preset: string | null = null,
): Promise<Clouds> {
  page ??= load(serves, air, weatherOf, preset).catch((cause: unknown) => {
    // A load that failed is nobody's to keep: the next canvas asks again.
    page = null
    throw cause
  })
  return page
}

async function load(
  serves: CloudsAssets['serves'],
  air: CloudsAir,
  weatherOf: CloudsAssets['weatherOf'],
  preset: string | null,
): Promise<Clouds> {
  // The shape noise is 2 MiB the site serves uncompressed: its gzip copy,
  // inflated, and the other three fetched beside it (`cloudsGzip.ts`).
  const sources = await textureSources(
    {
      localWeather: localWeatherUrl,
      shape: shapeUrl,
      shapeDetail: shapeDetailUrl,
      turbulence: turbulenceUrl,
    },
    { shape: SHAPE_BYTES, shapeDetail: SHAPE_DETAIL_BYTES },
    { fetch: (input, init) => fetch(input, init), built: import.meta.env.PROD },
  )
  let textures: BakedCloudTextures
  try {
    textures = await loadBakedCloudTextures(sources.urls)
  } finally {
    sources.release()
  }
  const settings = createCloudsSettings(preset)
  const shadow = createCloudsShadow()
  const weather = createCloudsWeather()
  const assets: CloudsAssets = {
    textures,
    serves,
    air,
    shadow,
    weatherOf,
    weather,
  }
  return {
    factory: Object.assign(
      (deps: CloudSystemDeps) => build(deps, assets, settings),
      { createFront, appliesWeather: true },
    ),
    handle: settings,
    install(renderer) {
      installProviders(renderer, { getCloudSunlight: shadow.provider })
    },
  }
}
