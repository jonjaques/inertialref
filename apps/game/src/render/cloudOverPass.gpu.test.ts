import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { logHub, RingBufferSink } from '@inertialref/shared'
import {
  AdditiveBlending,
  type ComputeNode,
  DirectionalLight,
  FloatType,
  type Layers,
  Mesh,
  MeshBasicNodeMaterial,
  MeshStandardNodeMaterial,
  type MRTNode,
  type Node,
  type NodeFrame,
  NodeMaterial,
  NodeUpdateType,
  type PassNode,
  PerspectiveCamera,
  PlaneGeometry,
  QuadMesh,
  RenderTarget,
  Scene,
  StorageBufferAttribute,
  type Texture,
  type WebGPURenderer,
} from 'three/webgpu'
import {
  Fn,
  If,
  instanceIndex,
  int,
  ivec2,
  nodeObject,
  pass,
  positionGeometry,
  screenUV,
  storage,
  textureLoad,
  uint,
  vec4,
  viewportSharedTexture,
} from 'three/tsl'
import {
  markOverClouds,
  OVER_CLOUDS_LAYER,
  overClouds,
  UNDER_CLOUDS_LAYERS,
} from './cloudLayers.ts'
import {
  CloudOverPassNode,
  type CloudOverSource,
  OVER_PASS_LABEL,
} from './cloudOverPass.ts'
import { adapterOffers, type GpuSession, openGpu } from './gpuHarness.ts'
import {
  installPassTimeline,
  namePass,
  passTimelineOf,
} from './passTimeline.ts'
import { DEFAULT_PICTURE } from './picture.ts'
import { runQuadPasses } from './quadPass.ts'
import {
  attachmentFormat,
  attachmentType,
  sceneBackend,
  sceneLayout,
  type SceneLayout,
} from './sceneLayout.ts'
import { sensorMrt } from './sensorMrt.ts'
import { warmCompile, warmRenderer } from './warmup.ts'

/*
 * The clouds' two scene passes, built the way the sensor's chain builds them: a
 * scene pass of the layout's shape on the UNDER layers, the over pass beside
 * it in a post quad's dependency sum after the scene term, and the post
 * drawn from the top. The camera tests layers 0 and 1, as `<Canvas
 * onCreated>` sets them when the cloud factory is available.
 *
 * The scene: an opaque ground over the upper half on layer 0; on the OVER
 * layer, an opaque square over the right half behind the ground and an
 * additive one over the left half in front of it. Upper left is ground plus
 * the additive square: pass B landed on pass A's color. Upper right is the
 * ground alone: the opaque square was depth-tested against pass A's depth.
 * The lower half is each square alone.
 *
 * Then the forms: pass B through the lean edit, held to the same frame and
 * read off the descriptor the device is handed.
 */

const SIZE = 32
const FOV = 60
const HALF_TAN = Math.tan((FOV / 2) * (Math.PI / 180))
const TIMESTAMPS = await adapterOffers('timestamp-query')

/** A half float's step at 1: the output attachment's resolution about its values here. */
const HALF = 2 ** -10
const GROUND = 0.25
const BEHIND = 0.5
const IN_FRONT = 0.5

/** Interior texels of the four quadrants, row 0 at the top. */
const QUADRANTS = [
  [8, 8],
  [24, 8],
  [8, 24],
  [24, 24],
] as const

let gpu: GpuSession
let renderer: WebGPURenderer
let device: GPUDevice
let layout: SceneLayout

beforeAll(async () => {
  gpu = await openGpu(SIZE, SIZE)
  renderer = gpu.renderer
  device = (renderer.backend as unknown as { device: GPUDevice }).device
  layout = sceneLayout(DEFAULT_PICTURE, sceneBackend(renderer))
})

afterAll(() => {
  gpu.dispose()
})

/**
 * Run `work` inside a validation scope of the test's own and fail on any
 * error either channel carried: a draw outside the harness's verbs is
 * watched by nobody else.
 */
async function checked(work: () => void): Promise<void> {
  const from = gpu.reported().length
  device.pushErrorScope('validation')
  try {
    work()
  } catch (failure) {
    await device.popErrorScope()
    throw failure
  }
  const scoped = await device.popErrorScope()
  if (scoped !== null) throw new Error(`the device reported: ${scoped.message}`)
  await device.queue.onSubmittedWorkDone()
  expect(
    gpu
      .reported()
      .slice(from)
      .filter((entry) => entry.type === 'error'),
  ).toEqual([])
}

/** The RGB of a 2D texture's texels, read by `textureLoad`, so nothing filters or flips them. */
async function texels(
  map: Texture,
  at: readonly (readonly [number, number])[],
): Promise<number[][]> {
  const out = new StorageBufferAttribute(new Float32Array(at.length * 3), 1)
  const into = storage(out, 'float', at.length * 3)
  const kernel = Fn(() => {
    at.forEach(([x, y], k) => {
      const read = textureLoad(map, ivec2(x, y))
      If(instanceIndex.equal(uint(0)), () => {
        into.element(k * 3).assign(read.x)
        into.element(k * 3 + 1).assign(read.y)
        into.element(k * 3 + 2).assign(read.z)
      })
    })
  })().compute(1)
  await gpu.compute(kernel)
  const values = new Float32Array(await gpu.readBuffer(out))
  return at.map((_, k) => [...values.subarray(k * 3, k * 3 + 3)])
}

function expectNear(
  read: number[][],
  expected: readonly (readonly number[])[],
): void {
  read.forEach((channels, k) => {
    channels.forEach((channel, c) => {
      expect(
        Math.abs(channel - expected[k]![c]!),
        `texel ${k}, channel ${c}: ${channel}`,
      ).toBeLessThanOrEqual(HALF)
    })
  })
}

/** Every texel of a 2D texture as RGBA floats, row-major from the top, read by `textureLoad`. */
const readers = new Map<
  Texture,
  { kernel: ComputeNode; out: StorageBufferAttribute; texels: number }
>()
async function whole(map: Texture): Promise<Float32Array> {
  const { width, height } = map.image as { width: number; height: number }
  let read = readers.get(map)
  if (read === undefined || read.texels !== width * height) {
    const texels = width * height
    const out = new StorageBufferAttribute(new Float32Array(texels * 4), 4)
    const into = storage(out, 'vec4', texels)
    const kernel = Fn(() => {
      If(instanceIndex.lessThan(uint(texels)), () => {
        const at = ivec2(
          int(instanceIndex.mod(uint(width))),
          int(instanceIndex.div(uint(width))),
        )
        into.element(instanceIndex).assign(textureLoad(map, at))
      })
    })().compute(texels)
    read = { kernel, out, texels }
    readers.set(map, read)
  }
  await gpu.compute(read.kernel)
  return new Float32Array(await gpu.readBuffer(read.out))
}

/** Every row of a scene target, by name. */
async function rows(target: RenderTarget): Promise<Map<string, Float32Array>> {
  const read = new Map<string, Float32Array>()
  for (const texture of target.textures)
    read.set(texture.name, await whole(texture))
  return read
}

const bits = (values: Float32Array): Uint32Array =>
  new Uint32Array(values.buffer.slice(0))

/**
 * Every render pass begun while `work` runs, as the device is handed it:
 * copied at the call, because three writes its cached descriptor again at
 * the next pass.
 */
function passesBegun(work: () => void): GPURenderPassDescriptor[] {
  const begun: GPURenderPassDescriptor[] = []
  const create = device.createCommandEncoder
  device.createCommandEncoder = (descriptor) => {
    const encoder = create.call(device, descriptor)
    const begin = encoder.beginRenderPass
    encoder.beginRenderPass = (pass) => {
      begun.push({
        ...pass,
        colorAttachments: [...pass.colorAttachments].map((attachment) =>
          attachment === null ? null : { ...attachment },
        ),
        ...(pass.depthStencilAttachment === undefined
          ? {}
          : { depthStencilAttachment: { ...pass.depthStencilAttachment } }),
      })
      return begin.call(encoder, pass)
    }
    return encoder
  }
  try {
    work()
  } finally {
    delete (device as { createCommandEncoder?: unknown }).createCommandEncoder
  }
  return begun
}

/** Pass B among the passes of a frame: the one that loads a multisampled color. */
const passB = (
  begun: readonly GPURenderPassDescriptor[],
): GPURenderPassDescriptor | undefined =>
  begun.find((pass) => {
    const [first] = pass.colorAttachments
    return (
      first !== null &&
      first !== undefined &&
      first.loadOp === 'load' &&
      first.resolveTarget !== undefined
    )
  })

/** A plane facing the camera, `depth` meters down its axis, over the image rectangle [x0, x1] × [y0, y1], y up. */
function facing(
  depth: number,
  [x0, x1, y0, y1]: readonly [number, number, number, number],
  material: NodeMaterial,
): Mesh {
  const scale = depth * HALF_TAN
  const mesh = new Mesh(
    new PlaneGeometry((x1 - x0) * scale, (y1 - y0) * scale),
    material,
  )
  mesh.position.set(((x0 + x1) / 2) * scale, ((y0 + y1) / 2) * scale, -depth)
  return mesh
}

function colored(color: Node<'vec4'>): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial()
  material.colorNode = color
  return material
}

function added(color: Node<'vec4'>): MeshBasicNodeMaterial {
  const material = colored(color)
  material.transparent = true
  material.blending = AdditiveBlending
  material.depthWrite = false
  return material
}

/** How many times each mesh was drawn since the last reset. */
function counted(...meshes: Mesh[]): { draws: number[]; reset(): void } {
  const draws = meshes.map(() => 0)
  meshes.forEach((mesh, k) => {
    mesh.onBeforeRender = () => {
      draws[k]! += 1
    }
  })
  return { draws, reset: () => draws.fill(0) }
}

interface Chain {
  readonly scene: Scene
  readonly camera: PerspectiveCamera
  readonly scenePass: PassNode
  readonly mrt: MRTNode
  readonly over: CloudOverPassNode
  /** The two passes for the frame: the scene pass on UNDER and pass B on, or neither. */
  passes(on: boolean): void
  frame(): void
  dispose(): void
}

/**
 * Pass A's name, which pass B hands back after its render: not the sensor's
 * own 'scene', so a pass that put back a literal of its own would show.
 */
const PASS_A = 'pass A'

/** The sensor's scene pass and the over pass, in a post quad's dependency sum. */
function chain(scene: Scene, composite: CloudOverSource | null = null): Chain {
  const camera = new PerspectiveCamera(FOV, 1, 0.05, 1e10)
  camera.layers.enable(OVER_CLOUDS_LAYER)
  camera.updateMatrixWorld()
  const mrt = sensorMrt(layout)
  // As `createSensor` configures its pass: the layout's samples, depth type,
  // MRT and formats, drawn once per render call.
  const scenePass = pass(scene, camera, { samples: layout.samples })
  namePass(scenePass.renderTarget, PASS_A)
  scenePass.renderTarget.depthTexture!.type =
    layout.depthType ?? scenePass.renderTarget.depthTexture!.type
  scenePass.setMRT(mrt)
  for (const row of layout.attachments) {
    const texture = scenePass.getTextureNode(row.name).value
    texture.format = attachmentFormat(row)
    texture.type = attachmentType(row)
  }
  scenePass.updateBeforeType = NodeUpdateType.RENDER
  const over = new CloudOverPassNode(
    scene,
    camera,
    scenePass.renderTarget,
    mrt,
    composite,
  )
  const post = new NodeMaterial()
  post.fragmentNode = vec4(scenePass.getTextureNode().rgb.min(65_504).mul(0), 0)
    .add(nodeObject(over).min(65_504).mul(0))
    .add(vec4(0, 0, 0, 1))
  const quad = new QuadMesh(post)
  const output = new RenderTarget(4, 4, { type: FloatType, depthBuffer: false })
  return {
    scene,
    camera,
    scenePass,
    mrt,
    over,
    passes(on) {
      // `@types/three` declares no null; r185 takes it as the camera's own
      // mask (`PassNode.js:518`), the one-pass frame.
      scenePass.setLayers((on ? UNDER_CLOUDS_LAYERS : null) as Layers)
      over.form = on ? 'passes' : null
    },
    frame() {
      runQuadPasses(renderer, quad, { linear: true }, (draw) => {
        draw('post', output, post)
      })
    },
    dispose() {
      scenePass.dispose()
      output.dispose()
      post.dispose()
    },
  }
}

/** The ground on layer 0 and the two squares on the OVER layer. */
function layered(): {
  readonly scene: Scene
  readonly ground: Mesh
  readonly behind: Mesh
  readonly inFront: Mesh
} {
  const ground = facing(10, [-1.5, 1.5, 0, 1.5], colored(vec4(GROUND, 0, 0, 1)))
  const behind = facing(20, [0, 1.5, -1.5, 1.5], colored(vec4(0, BEHIND, 0, 1)))
  const inFront = facing(
    5,
    [-1.5, 0, -1.5, 1.5],
    added(vec4(0, 0, IN_FRONT, 1)),
  )
  markOverClouds(behind)
  markOverClouds(inFront)
  const scene = new Scene()
  scene.add(ground, behind, inFront)
  scene.updateMatrixWorld(true)
  return { scene, ground, behind, inFront }
}

const LAYERED = [
  [GROUND, 0, IN_FRONT],
  [GROUND, 0, 0],
  [0, 0, IN_FRONT],
  [0, BEHIND, 0],
] as const

describe('the over pass', () => {
  it('loads what the pass under the clouds drew, and draws only the OVER layer', async () => {
    const { scene, ground, behind, inFront } = layered()
    const frame = chain(scene)
    const draws = counted(ground, behind, inFront)
    frame.passes(true)
    await checked(() => frame.frame())
    // Each mesh once: the ground in pass A only, the squares in pass B only.
    expect(draws.draws).toEqual([1, 1, 1])
    expectNear(
      await texels(frame.scenePass.renderTarget.texture, QUADRANTS),
      LAYERED,
    )
    // Off, one scene pass draws all three, and the frame is the same frame.
    draws.reset()
    frame.passes(false)
    await checked(() => frame.frame())
    expect(draws.draws).toEqual([1, 1, 1])
    expectNear(
      await texels(frame.scenePass.renderTarget.texture, QUADRANTS),
      LAYERED,
    )
    frame.dispose()
  })

  it('under lean discards each multisampled color beneath its resolve and stores its depth, and draws the same frame', async () => {
    const { scene } = layered()
    const frame = chain(scene)
    frame.passes(true)
    await checked(() => frame.frame())
    const stored = await rows(frame.scenePass.renderTarget)
    const before = passB(passesBegun(() => frame.frame()))!
    expect(before.colorAttachments.map((one) => one?.storeOp)).toEqual(
      layout.attachments.map(() => 'store'),
    )
    // The opaque square behind the ground writes depth, so the count says
    // pass B's depth stays writable.
    expect(overClouds(scene)).toBe('depth')
    frame.over.form = 'lean'
    frame.over.depthReadOnly = false
    let begun: GPURenderPassDescriptor[] = []
    await checked(() => {
      begun = passesBegun(() => frame.frame())
    })
    const lean = passB(begun)!
    expect(lean.colorAttachments.map((one) => one?.storeOp)).toEqual(
      layout.attachments.map(() => 'discard'),
    )
    // Every one of them resolves, which is what keeps the frame.
    expect(
      lean.colorAttachments.every((one) => one?.resolveTarget !== undefined),
    ).toBe(true)
    expect(lean.depthStencilAttachment).toMatchObject({
      depthLoadOp: 'load',
      depthStoreOp: 'store',
    })
    // The pass under the clouds is three's own: only pass B is edited.
    expect(
      begun.filter((pass) =>
        [...pass.colorAttachments].some((one) => one?.storeOp === 'discard'),
      ),
    ).toHaveLength(1)
    const discarded = await rows(frame.scenePass.renderTarget)
    for (const [name, values] of stored)
      expect(bits(discarded.get(name)!), name).toEqual(bits(values))
    // And the frame after it, which loads nothing pass B dropped: the pass
    // under the clouds clears.
    await checked(() => frame.frame())
    const again = await rows(frame.scenePass.renderTarget)
    for (const [name, values] of stored)
      expect(bits(again.get(name)!), name).toEqual(bits(values))
    frame.dispose()
  })

  it('under lean reads depth without storing it where nothing over the clouds writes it', async () => {
    const { scene, behind } = layered()
    // Only the additive square is left over the clouds.
    scene.remove(behind)
    expect(overClouds(scene)).toBe('drawn')
    const frame = chain(scene)
    frame.passes(true)
    await checked(() => frame.frame())
    const stored = await rows(frame.scenePass.renderTarget)
    frame.over.form = 'lean'
    frame.over.depthReadOnly = true
    let begun: GPURenderPassDescriptor[] = []
    // Checked: a pipeline that wrote depth here would be refused, and the
    // pass with it.
    await checked(() => {
      begun = passesBegun(() => frame.frame())
    })
    const depth = passB(begun)!.depthStencilAttachment!
    expect(depth.depthReadOnly).toBe(true)
    expect(depth.depthLoadOp).toBeUndefined()
    expect(depth.depthStoreOp).toBeUndefined()
    const read = await rows(frame.scenePass.renderTarget)
    for (const [name, values] of stored)
      expect(bits(read.get(name)!), name).toEqual(bits(values))
    // The additive square is still tested against the ground's depth and
    // lands on its color.
    expectNear(await texels(frame.scenePass.renderTarget.texture, QUADRANTS), [
      [GROUND, 0, IN_FRONT],
      [GROUND, 0, 0],
      [0, 0, IN_FRONT],
      [0, 0, 0],
    ])
    frame.dispose()
  })

  it('leaves the device and the backend as it found them after a lean pass', async () => {
    const { scene } = layered()
    const frame = chain(scene)
    const backend = renderer.backend as unknown as { beginRender: unknown }
    const beginRender = backend.beginRender
    const own = Object.hasOwn(backend, 'beginRender')
    frame.passes(true)
    frame.over.form = 'lean'
    await checked(() => frame.frame())
    expect(backend.beginRender).toBe(beginRender)
    expect(Object.hasOwn(backend, 'beginRender')).toBe(own)
    expect(Object.hasOwn(device, 'createCommandEncoder')).toBe(false)
    frame.dispose()
  })

  it('turns lean off, once and aloud, when something over the clouds reads the framebuffer', async () => {
    const sink = new RingBufferSink()
    const detach = logHub.addSink(sink)
    const { scene } = layered()
    // A square over the clouds whose color is the frame behind it: three
    // ends pass B to copy the frame and resumes it from its own descriptor,
    // which loads the samples the lean pass was begun to drop.
    const material = new MeshBasicNodeMaterial()
    material.colorNode = viewportSharedTexture(screenUV)
    material.transparent = true
    material.depthWrite = false
    const reads = facing(3, [-0.5, 0.5, -0.5, 0.5], material)
    markOverClouds(reads)
    scene.add(reads)
    scene.updateMatrixWorld(true)
    const frame = chain(scene)
    try {
      frame.passes(true)
      frame.over.form = 'lean'
      await checked(() => frame.frame())
      const warned = () =>
        sink
          .records()
          .filter((record) => record.scope === 'game.clouds')
          .map((record) => record.fields['cause'])
      expect(warned()).toEqual([
        'something over the clouds read the framebuffer',
      ])
      // From here the node draws pass B as three builds it, whatever the
      // form asked of it.
      let begun: GPURenderPassDescriptor[] = []
      await checked(() => {
        begun = passesBegun(() => frame.frame())
      })
      expect(
        begun.flatMap((pass) =>
          [...pass.colorAttachments].map((one) => one?.storeOp),
        ),
      ).not.toContain('discard')
      expect(warned()).toHaveLength(1)
    } finally {
      detach()
      frame.dispose()
      material.dispose()
    }
  })

  it('in the chain form lands on the rows the scene pass resolves into, and follows them to another size', async () => {
    // A stand-in for the composite, alone in a scene of its own: a plane
    // over the frame that adds a quarter of blue to what it lands on.
    const material = added(vec4(0, 0, 0.25, 1))
    material.depthTest = false
    material.vertexNode = vec4(positionGeometry.xy, 0, 1)
    const plane = new Mesh(new PlaneGeometry(2, 2), material)
    plane.layers.enableAll()
    plane.frustumCulled = false
    const alone = new Scene()
    alone.add(plane)
    const { scene, ground, behind, inFront } = layered()
    const frame = chain(scene, { over: alone })
    const draws = counted(ground, behind, inFront)
    const lit = LAYERED.map(([r, g, b]) => [r, g, b + 0.25])
    try {
      // One scene pass on every layer, then the plane over its resolve.
      frame.passes(false)
      frame.over.form = 'chain'
      await checked(() => frame.frame())
      expect(draws.draws).toEqual([1, 1, 1])
      expectNear(
        await texels(frame.scenePass.renderTarget.texture, QUADRANTS),
        lit,
      )
      // The scene target is made again at the new size, and its GPU
      // textures with it: a chain form still pointed at the ones it first
      // found would draw into textures the pass has left.
      renderer.setSize(2 * SIZE, 2 * SIZE, false)
      await checked(() => frame.frame())
      await checked(() => frame.frame())
      expect(frame.scenePass.renderTarget.width).toBe(2 * SIZE)
      expectNear(
        await texels(
          frame.scenePass.renderTarget.texture,
          QUADRANTS.map(([x, y]) => [2 * x, 2 * y] as const),
        ),
        lit,
      )
    } finally {
      renderer.setSize(SIZE, SIZE, false)
      frame.dispose()
      material.dispose()
    }
  })

  it('puts the camera, the target, the MRT and the clear back after pass B', async () => {
    const { scene } = layered()
    const frame = chain(scene)
    frame.passes(true)
    await checked(() => frame.frame())
    // Called alone, so the post's own restore is not the one being read.
    const elsewhere = new RenderTarget(4, 4, { depthBuffer: false })
    const mask = frame.camera.layers.mask
    renderer.setRenderTarget(elsewhere)
    try {
      await checked(() => {
        frame.over.updateBefore({ renderer } as unknown as NodeFrame)
      })
      expect(renderer.getRenderTarget()).toBe(elsewhere)
      expect(renderer.getMRT()).toBeNull()
      expect(renderer.autoClear).toBe(true)
      expect(frame.camera.layers.mask).toBe(mask)
    } finally {
      renderer.setRenderTarget(null)
      elsewhere.dispose()
      frame.dispose()
    }
  })

  it.each([
    ['every layer', 0, true],
    ['layer 0 alone', 1, false],
  ] as const)(
    'with the light on %s, the pipelines pass B builds past the boot warm-up: %i',
    async (_, built, everyLayer) => {
      const { scene } = layered()
      const light = new DirectionalLight(0xffffff, 1)
      light.position.set(0, 0, 1)
      if (everyLayer) light.layers.enableAll()
      scene.add(light)
      const lit = facing(
        4,
        [0, 1.5, 0, 1.5],
        new MeshStandardNodeMaterial({ color: 0x808080 }),
      )
      markOverClouds(lit)
      scene.add(lit)
      scene.updateMatrixWorld(true)
      const frame = chain(scene)
      frame.passes(true)
      // The boot warm-up, through the app's own recipe and the camera that
      // tests both layers.
      await warmCompile(warmRenderer(renderer, layout), {
        object: lit,
        camera: frame.camera,
        scene,
      })
      // A frame without it builds everything else the chain draws.
      lit.visible = false
      await checked(() => frame.frame())
      lit.visible = true
      const before = gpu.pipelinesBuilt()
      await checked(() => frame.frame())
      expect(gpu.pipelinesBuilt() - before).toBe(built)
      frame.dispose()
    },
  )

  it('lets a camera that does not test layer 1 compile nothing on a marked object, and one that does compile it', async () => {
    const marked = facing(
      6,
      [-1, 1, -1, 1],
      colored(vec4(0.0625, 0.125, 0.1875, 1)),
    )
    markOverClouds(marked)
    const scene = new Scene()
    scene.add(marked)
    scene.updateMatrixWorld(true)
    const unaware = new PerspectiveCamera(FOV, 1, 0.05, 1e10)
    unaware.updateMatrixWorld()
    const aware = unaware.clone()
    aware.layers.enable(OVER_CLOUDS_LAYER)
    const warm = warmRenderer(renderer, layout)
    const before = gpu.pipelinesBuilt()
    await warmCompile(warm, { object: marked, camera: unaware, scene })
    expect(gpu.pipelinesBuilt()).toBe(before)
    await warmCompile(warm, { object: marked, camera: aware, scene })
    expect(gpu.pipelinesBuilt()).toBe(before + 1)
  })
})

describe.skipIf(!TIMESTAMPS)('the over pass on the pass timeline', () => {
  it('is named for what it is, and gives the scene pass its name back', async () => {
    const stop = installPassTimeline(renderer)
    const { scene } = layered()
    const frame = chain(scene)
    try {
      const timeline = passTimelineOf(renderer)
      expect(timeline).not.toBeNull()
      const draw = () => frame.frame()
      frame.passes(true)
      await checked(draw) // compile outside the measurement
      const both = await timeline!.measure(draw, 4)
      expect(both.dropped).toBe(0)
      // Encode order: the post's pass begins before the passes its
      // dependencies draw. Four frames, each of them once, so pass A is named
      // `scene` again after every pass B.
      expect(both.passes.map((pass) => [pass.label, pass.count])).toEqual([
        ['post', 1],
        [PASS_A, 1],
        [OVER_PASS_LABEL, 1],
      ])
      // The lean edit begins the pass three named: the timeline's writes are
      // on the descriptor it copies.
      frame.over.form = 'lean'
      await checked(draw)
      const lean = await timeline!.measure(draw, 4)
      expect(lean.dropped).toBe(0)
      expect(lean.passes.map((pass) => [pass.label, pass.count])).toEqual([
        ['post', 1],
        [PASS_A, 1],
        [OVER_PASS_LABEL, 1],
      ])
      frame.passes(false)
      const one = await timeline!.measure(draw, 2)
      expect(one.passes.map((pass) => pass.label)).toEqual(['post', PASS_A])
    } finally {
      stop()
      frame.dispose()
    }
  })
})
