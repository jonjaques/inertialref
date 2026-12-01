import { afterAll, beforeAll, expect, it } from 'vitest'
import {
  AdditiveBlending,
  type Blending,
  Mesh,
  MeshBasicNodeMaterial,
  NormalBlending,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
} from 'three/webgpu'
import { openGpu, type GpuSession } from './gpuHarness.ts'
import { DEFAULT_PICTURE } from './picture.ts'
import { sensorRadiance } from './radiance.ts'
import { sceneBackend, sceneLayout } from './sceneLayout.ts'
import { warmRenderer } from './warmup.ts'

let gpu: GpuSession
beforeAll(async () => {
  gpu = await openGpu(64, 64)
})
afterAll(() => gpu.dispose())

/** What the device and three's sink say about compiling one transparent mesh. */
async function compileTransparent(blending: Blending): Promise<string[]> {
  const renderer = gpu.renderer
  const layout = sceneLayout(DEFAULT_PICTURE, sceneBackend(renderer))
  const material = sensorRadiance(new MeshBasicNodeMaterial())
  material.transparent = true
  material.blending = blending
  const mesh = new Mesh(new PlaneGeometry(1, 1), material)
  mesh.frustumCulled = false
  const scene = new Scene()
  scene.add(mesh)
  const camera = new PerspectiveCamera(60, 1, 0.1, 10)
  camera.position.z = 2
  camera.updateMatrixWorld()
  // The warm-up's compile and not the harness's: the claim is about the
  // pass's targets, which `gpu.compile` does not bind.
  const { device } = renderer.backend as unknown as { device: GPUDevice }
  const from = gpu.reported().length
  device.pushErrorScope('validation')
  await warmRenderer(renderer, layout).compileAsync(mesh, camera, scene)
  const scoped = await device.popErrorScope()
  const failures = gpu
    .reported()
    .slice(from)
    .filter((entry) => entry.type === 'error')
    .map((entry) => entry.message)
  if (scoped !== null) failures.push(scoped.message)
  material.dispose()
  return failures
}

const BLENDS = [
  ['normal', NormalBlending],
  ['additive', AdditiveBlending],
] as const

it.each(BLENDS)(
  'builds a transparent %s material into the scene pass on a core device',
  async (_name, blending) => {
    expect(await compileTransparent(blending)).toEqual([])
  },
)

/*
 * Why `createRenderer` keeps a browser with no core adapter off WebGPU.
 *
 * On a compatibility device three gives every attachment the material's own
 * blend, the rows' blends unread, and `meterMask` is one channel. The flag is
 * set by hand because the branch it selects is three's, in the pipeline
 * descriptor, and Dawn's refusal of that descriptor is core validation, the
 * same on this device as on a compatibility one. A three that builds these
 * turns this red, and the forced WebGL backend is then a choice to revisit.
 */
it.each(BLENDS)(
  "refuses a transparent %s material under three's compatibility branch",
  async (_name, blending) => {
    const backend = gpu.renderer.backend as unknown as {
      compatibilityMode: boolean
    }
    const core = backend.compatibilityMode
    expect(core).toBe(false)
    backend.compatibilityMode = true
    try {
      const failures = await compileTransparent(blending)
      expect(failures).toHaveLength(1)
      expect(failures[0]).toContain(
        'is reading alpha but it is missing from fragment output',
      )
      // `targets[2]` is the row the layout gives one channel.
      expect(failures[0]).toContain('targets[2]')
      expect(
        sceneLayout(DEFAULT_PICTURE, sceneBackend(gpu.renderer)).attachments[2],
      ).toMatchObject({ name: 'meterMask', channels: 1 })
    } finally {
      backend.compatibilityMode = core
    }
  },
)
