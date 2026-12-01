import { afterAll, beforeAll, expect, it } from 'vitest'
import {
  FloatType,
  LinearSRGBColorSpace,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  NoToneMapping,
  PerspectiveCamera,
  PlaneGeometry,
  RenderTarget,
  Scene,
} from 'three/webgpu'
import { vec3, vec4 } from 'three/tsl'
import { cloudReportIdle } from '@inertialref/devtools'
import type { CloudChainFactory, CloudChainSystem } from './cloudSystem.ts'
import { openGpu, type GpuSession } from './gpuHarness.ts'
import type { Picture } from './picture.ts'
import { sceneBackend, sceneLayout } from './sceneLayout.ts'
import { createSensor } from './sensor.ts'

/*
 * When the chain asks the clouds for what the scene's materials read of them
 * (`beforeScene`): after the upscaler jitters the projection, so the port's
 * shadow is prepared at the camera its march then holds. Asked before the
 * jitter, the port found another projection at its march and rendered the
 * atlas a second time a frame: 120 atlases in 120 frames at G1 under
 * temporal reconstruction, against the port's own cadence of 60.
 */

let gpu: GpuSession
const SIZE = 64
beforeAll(async () => {
  gpu = await openGpu(SIZE, SIZE)
  gpu.renderer.toneMapping = NoToneMapping
  gpu.renderer.outputColorSpace = LinearSRGBColorSpace
})
afterAll(() => gpu.dispose())

const temporal: Picture = { aa: 'temporal', scale: 'quality', sharpness: 'off' }

it('prepares what the scene reads of the clouds at the projection the scene draws with', async () => {
  gpu.renderer.setSize(SIZE, SIZE, false)
  const layout = sceneLayout(temporal, sceneBackend(gpu.renderer))
  const camera = new PerspectiveCamera(60, 1, 0.05, 1e10)
  const scene = new Scene()
  const material = new MeshBasicNodeMaterial()
  material.colorNode = vec3(0.25, 0.5, 2)
  const slab = new Mesh(new PlaneGeometry(100, 100), material)
  slab.position.z = -10
  scene.add(slab)
  scene.updateMatrixWorld(true)
  camera.updateMatrixWorld(true)

  const seen: Record<'begin' | 'before' | 'drawn', Matrix4[]> = {
    begin: [],
    before: [],
    drawn: [],
  }
  slab.onBeforeRender = (_renderer, _scene, drawn) => {
    seen.drawn.push(drawn.projectionMatrix.clone())
  }
  const system: CloudChainSystem = {
    overPass: vec4(0),
    beginFrame() {
      seen.begin.push(camera.projectionMatrix.clone())
    },
    beforeScene() {
      seen.before.push(camera.projectionMatrix.clone())
    },
    endFrame() {},
    afterFrame() {},
    captureRadiance: async () => null,
    resetHistory() {},
    async warm() {},
    served: null,
    shown: 0,
    report: cloudReportIdle(),
    front: {
      textures: () => null,
      screen: {} as CloudChainSystem['front']['screen'],
      follow() {},
    },
    dispose() {},
  }
  const factory = Object.assign(() => system, {
    createFront: () => system.front,
    appliesWeather: false,
  }) as CloudChainFactory
  const sensor = createSensor(
    gpu.renderer,
    scene,
    camera,
    layout,
    undefined,
    undefined,
    { clouds: factory },
  )
  await sensor.warmUpscale()
  const target = new RenderTarget(SIZE, SIZE, { type: FloatType })
  try {
    for (let k = 0; k < 3; k += 1) {
      sensor.render(target)
      await gpu.read(target)
    }
    expect(seen.before).toHaveLength(3)
    // The last frame's: the scene pass draws the slab once a frame.
    const drawn = seen.drawn.at(-1)!
    const before = seen.before.at(-1)!
    const begin = seen.begin.at(-1)!
    expect(before.equals(drawn)).toBe(true)
    // The jitter is on: the pose's projection is not the one drawn.
    expect(begin.equals(drawn)).toBe(false)
  } finally {
    sensor.dispose()
    target.dispose()
    slab.geometry.dispose()
    material.dispose()
  }
})
