import { rootSeed } from '@inertialref/procedural'
import {
  buildPatch,
  type SunReach,
  terrainPalette,
} from '@inertialref/rendering'
import { Quaternion as Q, Vec, vec3, type Vec3 } from '@inertialref/spatial'
import {
  catalogStub,
  COVER_CHANNELS,
  generateSystem,
  MILKY_WAY,
  regionAddress,
  TEST_CATALOG,
  walkBodies,
} from '@inertialref/universe'
import {
  BufferAttribute,
  Mesh,
  PerspectiveCamera,
  Scene,
  SphereGeometry,
} from 'three/webgpu'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { type GpuSession, openGpu, type Pixels } from './gpuHarness.ts'
import {
  patchGeometry,
  placeEye,
  sheetGeometry,
  wearGround,
  wearSea,
} from './groundWear.ts'
import { createPlanetMaterial } from './planet.ts'
import { setReachView } from './sunReach.ts'
import { createTerrainMaterial } from './terrain.ts'
import { createWaterMaterial } from './water.ts'

/*
 * One shadow over the whole of a body. The sphere is told its star, its rings
 * and what stands in the light in render axes, and the ground and the sea in
 * the body's own, turned; each forms its own point from its own geometry. What
 * a descent crosses at the relief gate is the difference between the two, so
 * the same rays are read off each and held together.
 */

let gpu: GpuSession
beforeAll(async () => {
  gpu = await openGpu()
})
afterAll(() => gpu?.dispose())
afterEach(() => setReachView('off'))

const RADIUS = 6e6
/** Drawn a million times smaller, as a body past the near field is. */
const COMPRESSION = 1e-6
const CENTER = vec3(12, -7, 5)
const TURN = Q.normalize({ x: 0.3, y: -0.5, z: 0.2, w: 0.7 })
const SIZE = 96

const patchOf = () => {
  const resolution = 65
  const border = 2
  const stride = resolution + 2 * border
  return buildPatch({
    region: regionAddress(0, 0, 0, 0),
    resolution,
    border,
    elevations: new Float32Array(stride * stride),
    cover: new Uint8Array(resolution * resolution * COVER_CHANNELS),
    bodyRadius: RADIUS,
    // Under the ground by enough to have a sheet over it.
    seaLevel: 1,
  })
}

/** The body as it is lit: a ring round it, and a moon in front of its star. */
function lit(up: Vec3): SunReach {
  const axis = Q.rotate(TURN, Vec.UNIT_Y)
  const sun = Vec.normalize(
    Vec.add(up, Vec.add(Vec.scale(axis, 0.35), vec3(0.2, 0.1, -0.15))),
  )
  const starAway = 1.2e11
  const moonAway = 2.4e8
  return {
    star: { offset: Vec.scale(sun, starAway), radius: 7e8 },
    eclipsers: [
      {
        address: 'moon',
        // Its shadow a third of a radius off the middle of the patch.
        offset: Vec.add(
          Vec.scale(sun, moonAway),
          Vec.scale(Vec.normalize(Vec.cross(sun, axis)), 1.2e6),
        ),
        radius: 3.2e6,
        axis: Vec.normalize(vec3(0.2, 1, 0.1)),
        stretch: 0.1,
      },
    ],
    ring: {
      axis,
      inner: 1.15 * RADIUS,
      outer: 2.2 * RADIUS,
      opticalDepth: 0.8,
    },
  }
}

describe('a body’s surfaces under one shadow', () => {
  it('agree about the moon’s and the rings’, turned and compressed', async () => {
    const patch = patchOf()
    const anchor = patch.anchor
    const up = Q.rotate(TURN, Vec.normalize(anchor))
    const reach = lit(up)
    const camera = new PerspectiveCamera(40, 1, 0.1, 1000)
    const eye = Vec.add(CENTER, Vec.scale(up, 3.2 * RADIUS * COMPRESSION))
    camera.position.set(eye.x, eye.y, eye.z)
    camera.lookAt(CENTER.x, CENTER.y, CENTER.z)
    camera.updateMatrixWorld()

    const sphere = new SphereGeometry(1, 512, 256)
    const seaLevel = RADIUS * COMPRESSION
    const planet = createPlanetMaterial()
    planet.center.value.set(CENTER.x, CENTER.y, CENTER.z)
    planet.seaLevel.value = seaLevel
    planet.compression.value = COMPRESSION
    planet.shade.set(reach, RADIUS)
    const disk = new Mesh(sphere, planet.material)
    disk.scale.setScalar(seaLevel)
    disk.position.copy(planet.center.value)

    const system = generateSystem(
      rootSeed('inertialref'),
      MILKY_WAY,
      catalogStub(TEST_CATALOG.stars[0]!),
    )
    const body = [...walkBodies(system)].find(({ name }) => name === 'Bennu')!
    const palette = { ...terrainPalette(body), airThickness: 0 }
    const terrain = createTerrainMaterial()
    const water = createWaterMaterial()
    water.setQuality({ frame: false, waveOctaves: 0 })
    const index = new BufferAttribute(patch.indices, 1)
    const ground = new Mesh(patchGeometry(patch, index), terrain.material)
    wearGround(ground, anchor, RADIUS)
    const sea = new Mesh(sheetGeometry(patch.water!, index), water.material)
    wearSea(sea, anchor)
    for (const [material, mesh] of [
      [terrain, ground],
      [water, sea],
    ] as const) {
      material.setPalette(palette, RADIUS)
      material.shade.set(reach, RADIUS, Q.conjugate(TURN))
      const at = Vec.add(CENTER, Vec.scale(Q.rotate(TURN, anchor), COMPRESSION))
      mesh.position.set(at.x, at.y, at.z)
      mesh.quaternion.set(TURN.x, TURN.y, TURN.z, TURN.w)
      mesh.scale.setScalar(COMPRESSION)
      const local = Q.rotate(
        Q.conjugate(TURN),
        Vec.scale(Vec.sub(eye, at), 1 / COMPRESSION),
      )
      placeEye(mesh, local, 1e12, 2e12, 0)
    }

    const draw = async (mesh: Mesh): Promise<Pixels> => {
      const scene = new Scene()
      scene.add(mesh)
      scene.updateMatrixWorld(true)
      return gpu.draw(scene, camera, { width: SIZE, height: SIZE, float: true })
    }
    try {
      /*
       * The moon's penumbra is a third of a radius wide and reads the same to
       * 2.2e-4. The rings' bands are as sharp as the penumbra under them, and
       * a facet of this patch is 1.4° across, a chord 75 millionths of a
       * radius under the sphere: 0.0084 at the steepest edge.
       */
      for (const [view, within] of [
        ['eclipse', 1e-3],
        ['rings', 0.012],
      ] as const) {
        setReachView(view)
        const held = await draw(disk)
        for (const [name, mesh] of [
          ['ground', ground],
          ['sea', sea],
        ] as const) {
          const seen = await draw(mesh)
          let worst = 0
          let least = 1
          let most = 0
          let compared = 0
          for (let y = 0; y < SIZE; y++)
            for (let x = 0; x < SIZE; x++) {
              const [value, , , drawn] = seen.at(x, y)
              const [other, , , behind] = held.at(x, y)
              // The middle of the face, clear of both limbs and of its edge.
              const off = Math.hypot(x - SIZE / 2, y - SIZE / 2) / SIZE
              if (drawn === 0 || behind === 0 || off > 0.22) continue
              compared += 1
              worst = Math.max(worst, Math.abs(value - other))
              least = Math.min(least, value)
              most = Math.max(most, value)
            }
          expect(compared, `${view} ${name}`).toBeGreaterThan(1000)
          expect(worst, `${view} ${name}`).toBeLessThan(within)
          expect(most - least, `${view} ${name}`).toBeGreaterThan(0.2)
        }
      }
    } finally {
      for (const mesh of [disk, ground, sea]) mesh.geometry.dispose()
      for (const one of [planet, terrain, water]) one.material.dispose()
    }
  })
})
