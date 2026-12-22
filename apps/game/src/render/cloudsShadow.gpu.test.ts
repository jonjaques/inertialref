import { expect, it } from 'vitest'
import { context, vec3, vec4 } from 'three/tsl'
import {
  DataArrayTexture,
  DataUtils,
  HalfFloatType,
  LinearFilter,
  Matrix4,
  Mesh,
  PerspectiveCamera,
  RingGeometry,
  Scene,
  SphereGeometry,
  type UniformNode,
  type Vector2,
  type Vector3,
} from 'three/webgpu'
import { clouds } from 'three-clouds-webgpu'
import { createCloudsShadow } from './cloudsShadow.ts'
import { cloudSunlight } from './cloudsSunlight.ts'
import { openGpu } from './gpuHarness.ts'
import { groundDummy, seaDummy } from './groundWear.ts'
import { createPlanetMaterial, createRingMaterial } from './planet.ts'
import { createTerrainMaterial } from './terrain.ts'
import { createWaterMaterial } from './water.ts'

/*
 * The shadow a material reads through `cloudSunlight` is the port's own: the
 * same atlas, cascades and frame, copied into the page's nodes by `follow`.
 * The atlas here is written by hand, a cumulus's optical depth of 2 over its
 * left half and clear air over its right, and one cascade lays it over the
 * ground in front of the camera; the port's `cloudShadowAt` over the pass
 * that holds it is the reference.
 *
 * The port's world is the anchor's frame and a material asks in render
 * space (`cloudsFrame.ts`), so the two stand apart here as they do on the
 * page: the port answers at its world's points, and the material at the
 * render-space points that are the same places.
 */

/** takram's ground, meters: the port's world sits on it at ECEF (R, 0, 0), up along +X. */
const R = 6_360_000
/**
 * Meters across the atlas from render space to the port's world: more than
 * the cloud's half of it, so a point read in the wrong one of the two lands
 * on the other side of the cloud's edge.
 */
const APART = 70
/** The cumulus's optical depth toward the sun, where the atlas holds it. */
const DEPTH = 2
const WIDTH = 64

function atlas(): DataArrayTexture {
  const data = new Uint16Array(WIDTH * 4)
  for (let x = 0; x < WIDTH; x += 1) {
    // r: the front's distance from the shadow's top, in units; g: mean
    // extinction per unit; b: the column's whole depth.
    const shadowed = x < WIDTH / 2
    data[x * 4 + 0] = DataUtils.toHalfFloat(0)
    data[x * 4 + 1] = DataUtils.toHalfFloat(shadowed ? 1 : 0)
    data[x * 4 + 2] = DataUtils.toHalfFloat(shadowed ? DEPTH : 0)
    data[x * 4 + 3] = DataUtils.toHalfFloat(1)
  }
  const map = new DataArrayTexture(data, WIDTH, 1, 1)
  map.type = HalfFloatType
  map.minFilter = LinearFilter
  map.magFilter = LinearFilter
  map.needsUpdate = true
  return map
}

interface MarchValues {
  readonly sunDirection: UniformNode<'vec3', Vector3>
  readonly bottomRadius: UniformNode<'float', number>
  readonly altitudeCorrection: UniformNode<'vec3', Vector3>
  readonly worldToECEFMatrix: UniformNode<'mat4', Matrix4>
  readonly ecefToWorldMatrix: UniformNode<'mat4', Matrix4>
  readonly worldToUnit: UniformNode<'float', number>
}

it('gives a material the port’s own shadow, dark under a cloud and whole beside it', async () => {
  const gpu = await openGpu()
  const pass = clouds({ sceneDepth: null })
  const shadow = createCloudsShadow()
  try {
    // A point under the cloud's half of the atlas and one under the clear
    // half, on the ground 100 m in front of a camera looking along −Z.
    const under = vec3(0, -35, -100)
    const beside = vec3(0, 35, -100)
    // Mints the pass's descriptor and march uniforms, as a first build does.
    const reference = [pass.cloudShadowAt(under), pass.cloudShadowAt(beside)]

    const map = atlas()
    const descriptor = pass.cloudShadow
    descriptor.map = map
    descriptor.mapNode.value = map
    descriptor.cascadeCount = 1
    descriptor.cascadeCountNode.value = 1
    ;(descriptor.intervals.array[0] as Vector2).set(0, 1)
    // Ground y ∈ [−50, 50] across the atlas, z ∈ [−200, 0] along it.
    const toAtlas = new Matrix4().set(
      ...[0, 1 / 50, 0, 0],
      ...[0, 0, 1 / 100, 1],
      ...[0, 0, 0, 0],
      ...[0, 0, 0, 1],
    )
    ;(descriptor.matrices.array[0] as Matrix4).copy(toAtlas)
    ;(descriptor.inverseMatrices.array[0] as Matrix4).copy(toAtlas).invert()
    descriptor.far.value = 1_000
    descriptor.topHeight.value = 2_000
    descriptor.texelSize.value.set(1 / WIDTH, 1)

    const privates = pass as unknown as { _marchUniforms: MarchValues }
    const march = privates._marchUniforms
    march.sunDirection.value.set(1, 0, 0)
    march.bottomRadius.value = R
    march.altitudeCorrection.value.set(0, 0, 0)
    march.worldToECEFMatrix.value.makeTranslation(R, 0, 0)
    march.ecefToWorldMatrix.value.makeTranslation(-R, 0, 0)
    march.worldToUnit.value = 1 / R
    const camera = pass.cloudsContext.cameraUniforms
    camera.viewMatrix.value.identity()
    camera.cameraNear.value = 0.1

    // Render space to ECEF: to the port's world, then the port's own.
    const worldToEcef = new Matrix4()
      .makeTranslation(R, 0, 0)
      .multiply(new Matrix4().makeTranslation(0, APART, 0))
    shadow.follow(pass, worldToEcef)
    gpu.renderer.contextNode = context({ getCloudSunlight: shadow.provider })
    const read = await gpu.drawGraph(
      vec4(
        reference[0]!,
        reference[1]!,
        // The same two places, as render space holds them.
        cloudSunlight(under.sub(vec3(0, APART, 0))),
        cloudSunlight(beside.sub(vec3(0, APART, 0))),
      ),
      { width: 1, height: 1, float: true },
    )
    const [portUnder, portBeside, oursUnder, oursBeside] = read.at(0, 0)
    // The hand-written atlas is in effect: e^−2 under the cloud, whole beside.
    expect(portUnder).toBeCloseTo(Math.exp(-DEPTH), 2)
    expect(portBeside).toBeCloseTo(1, 3)
    // The plan's bound: the material's shadow within 5% of the port's.
    expect(Math.abs(oursUnder! / portUnder! - 1)).toBeLessThan(0.05)
    expect(Math.abs(oursBeside! / portBeside! - 1)).toBeLessThan(0.05)

    // Released, no surface is shadowed.
    shadow.release(pass)
    const clear = await gpu.drawGraph(vec4(cloudSunlight(under), 0, 0, 1), {
      width: 1,
      height: 1,
      float: true,
    })
    expect(clear.at(0, 0)[0]).toBeCloseTo(1, 5)
  } finally {
    shadow.release(pass)
    pass.dispose()
    pass.cloudsContext.dispose()
    gpu.dispose()
  }
})

it('leaves every surface room among the bindings a stage has', async () => {
  const gpu = await openGpu()
  const pass = clouds({ sceneDepth: null })
  const shadow = createCloudsShadow()
  const camera = new PerspectiveCamera(60, 1, 0.1, 100)
  camera.position.set(0, 0, 4)
  camera.updateMatrixWorld()
  try {
    gpu.renderer.contextNode = context({ getCloudSunlight: shadow.provider })
    const terrain = createTerrainMaterial().material
    for (const [name, mesh] of [
      [
        'sphere',
        new Mesh(new SphereGeometry(1), createPlanetMaterial().material),
      ],
      ['ground', groundDummy(terrain)],
      ['rocks', groundDummy(terrain, 1024)],
      ['sea', seaDummy(createWaterMaterial().material)],
      ['rings', new Mesh(new RingGeometry(), createRingMaterial().material)],
    ] as const) {
      const scene = new Scene()
      scene.add(mesh)
      // The device refuses a pipeline past its limits, which are the ones
      // WebGPU promises everywhere: three asks for no more.
      await gpu.compile(mesh, camera, scene)
      const { fragmentShader } = await gpu.shader(mesh, camera, scene)
      const count = (of: RegExp) => (fragmentShader.match(of) ?? []).length
      const textures = count(/var \w+ : texture_/g)
      const buffers = count(/var<uniform>/g)
      expect(textures, name).toBeLessThanOrEqual(16)
      expect(buffers, name).toBeLessThanOrEqual(12)
      // The overlap once, in a loop over the slots, told by its series' last
      // coefficient, 5/72. The instrument's view is a branch, and a term first
      // met inside one is built again in the next.
      expect(count(/0\.0694444/g), name).toBe(1)
      // So is what a surface shares with its bake: the horizon's fade, and the
      // ceiling on the ground's albedo.
      expect(count(/-0\.025, 0\.025/g), name).toBeLessThanOrEqual(1)
      expect(count(/\b0\.88 \//g), name).toBeLessThanOrEqual(1)
    }
  } finally {
    pass.dispose()
    pass.cloudsContext.dispose()
    gpu.dispose()
  }
})

it('builds no cloud into a material on a renderer without the clouds', async () => {
  const gpu = await openGpu()
  try {
    const read = await gpu.drawGraph(
      vec4(cloudSunlight(vec3(0, 0, -100)), 0, 0, 1),
      { width: 1, height: 1, float: true },
    )
    expect(read.at(0, 0)[0]).toBe(1)
  } finally {
    gpu.dispose()
  }
})
