import { oracleReach, type RenderScene } from '@inertialref/rendering'
import { Quaternion as Q, Vec, vec3, type Vec3 } from '@inertialref/spatial'
import {
  BoxGeometry,
  DirectionalLight,
  Group,
  Mesh,
  MeshStandardNodeMaterial,
  type Node,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  Scene,
} from 'three/webgpu'
import { context, float, shadow } from 'three/tsl'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { CloudSunlightProvider } from './cloudsSunlight.ts'
import { type GpuSession, openGpu, type Pixels } from './gpuHarness.ts'
import { hullSunlight, lightHull, wearSun } from './hullSun.ts'

let gpu: GpuSession
beforeAll(async () => {
  gpu = await openGpu()
  gpu.renderer.shadowMap.enabled = true
})
afterAll(() => gpu?.dispose())

const STAR = { offset: vec3(0, 0, 1.496e11), radius: 6.957e8 }
const EARTH = { offset: vec3(0, 0, 6.8e6), radius: 6.371e6 }

/** A star behind the eye and a planet between them, as the scene holds the two. */
const shadowed = {
  camera: { position: Vec.ZERO },
  stars: [
    {
      placement: {
        position: STAR.offset,
        distance: Vec.length(STAR.offset),
        scale: STAR.radius,
        compression: 1,
      },
    },
  ],
  bodies: [
    {
      address: 'earth',
      kind: 'terrestrial',
      figure: null,
      trueRadius: EARTH.radius,
      flattening: 1,
      orientation: Q.IDENTITY,
      rings: null,
      placement: {
        position: EARTH.offset,
        distance: Vec.length(EARTH.offset),
        scale: EARTH.radius,
        compression: 1,
      },
    },
  ],
} as unknown as RenderScene

/** Hulls in a row, one pixel each, of one template and one material. */
function row(count: number) {
  const material = new MeshStandardNodeMaterial({ color: 0xffffff })
  const template = new Group()
  template.add(new Mesh(new PlaneGeometry(1, 1), material))
  wearSun(template)
  const scene = new Scene()
  const key = new PointLight(0xffffff, 3, 0, 0)
  key.position.set(0, 0, 1e6)
  key.castShadow = true
  key.shadow.shadowNode = hullSunlight
  scene.add(key)
  const hulls = Array.from({ length: count }, (_, i) => {
    const hull = template.clone(true)
    hull.position.x = i - (count - 1) / 2
    scene.add(hull)
    return hull
  })
  const camera = new PerspectiveCamera(1, count, 1, 1000)
  camera.position.z = 0.5 / Math.tan(Math.PI / 360)
  camera.updateMatrixWorld()
  const draw = (): Promise<Pixels> =>
    gpu.draw(scene, camera, { width: count * 8, height: 8, float: true })
  const levels = (pixels: Pixels): number[] =>
    hulls.map((_, i) => pixels.at(i * 8 + 4, 4)[0])
  return { scene, key, camera, hulls, draw, levels }
}

/** In the umbra, across the 63 km the penumbra is here, and out. */
const PLACES: readonly Vec3[] = [
  vec3(0, 0, 0),
  vec3(0, 6.33e6, 0),
  vec3(0, 6.365e6, 0),
  vec3(0, 6.385e6, 0),
  vec3(0, 7e6, 0),
]

describe('the sun’s reach on a hull', () => {
  it('dims each hull of one material by what stands before its own star', async () => {
    const { hulls, draw, levels } = row(PLACES.length)
    // A clone nobody has dressed is in the whole of the light.
    const whole = levels(await draw())
    for (const level of whole) expect(level).toBeCloseTo(whole[0]!, 4)
    expect(whole[0]).toBeGreaterThan(0.3)

    hulls.forEach((hull, i) => {
      wearSun(hull)
      lightHull(hull, shadowed, PLACES[i]!)
    })
    const lit = levels(await draw()).map((level, i) => level / whole[i]!)
    const rays = PLACES.map((place) =>
      oracleReach(place, {
        star: STAR,
        eclipsers: [
          { address: 'earth', ...EARTH, axis: Vec.UNIT_Y, stretch: 0 },
        ],
      }),
    )
    expect(rays[0]).toBe(0)
    expect(rays[2]).toBeGreaterThan(0.1)
    expect(rays[2]).toBeLessThan(0.9)
    expect(rays[4]).toBe(1)
    lit.forEach((share, i) => expect(share).toBeCloseTo(rays[i]!, 2))
  })

  it('takes the clouds’ shadow where a renderer has clouds', async () => {
    const { draw, levels } = row(2)
    const whole = levels(await draw())
    const held = gpu.renderer.contextNode
    const getCloudSunlight: CloudSunlightProvider = (position) =>
      position.x.lessThan(0).select(float(0.25), float(1))
    gpu.renderer.contextNode = context({ getCloudSunlight })
    try {
      const under = levels(await row(2).draw())
      expect(under[0]! / whole[0]!).toBeCloseTo(0.25, 4)
      expect(under[1]! / whole[1]!).toBeCloseTo(1, 4)
    } finally {
      gpu.renderer.contextNode = held
    }
  })

  /*
   * A light has one `shadowNode`, so a map that a hull casts on itself has to
   * share it with the reach. The two are a product, and three draws the map
   * for the `shadow` node inside it.
   */
  it('shares the node with a shadow map', async () => {
    const { scene, key, hulls, draw, levels } = row(3)
    scene.remove(key)
    const sun = new DirectionalLight(0xffffff, 3)
    sun.position.set(-10, 0, 10)
    sun.castShadow = true
    sun.shadow.camera.near = 1
    sun.shadow.camera.far = 30
    sun.shadow.shadowNode = (shadow(sun) as unknown as Node<'float'>).mul(
      hullSunlight,
    )
    scene.add(sun, sun.target)
    // Between the first hull and the light, out of the picture's side.
    const box = new Mesh(
      new BoxGeometry(1, 1, 1),
      new MeshStandardNodeMaterial(),
    )
    box.position.set(hulls[0]!.position.x - 5, 0, 5)
    box.castShadow = true
    scene.add(box)
    hulls.forEach((hull) => wearSun(hull))
    lightHull(hulls[1]!, shadowed, PLACES[2]!)

    const [boxed, eclipsed, clear] = levels(await draw())
    expect(clear).toBeGreaterThan(0.3)
    expect(boxed! / clear!).toBeLessThan(0.02)
    expect(eclipsed! / clear!).toBeGreaterThan(0.1)
    expect(eclipsed! / clear!).toBeLessThan(0.9)
  })
})
