import { useThree } from '@react-three/fiber'
import { scatteringOf } from '../render/atmosphereLuts.ts'
import { useEffect, useMemo, useRef } from 'react'
import { BufferAttribute, type Group, Mesh, type Scene } from 'three/webgpu'
import { Quaternion as Q } from '@inertialref/spatial'
import { HEIGHTFIELD_RESOLUTION } from '@inertialref/universe'
import {
  patchIndices,
  pixelAngle,
  starDirection,
  sunField,
} from '@inertialref/rendering'
import type { GameEngine } from '../engine/GameEngine.ts'
import { GEOMETRY_CACHE } from '../engine/terrainStreamer.ts'
import { seaQualityFor } from '../render/quality.ts'
import { ringStrip } from '../render/ringStrip.ts'
import type { WaterMaterial } from '../render/water.ts'
import { warmAtMount, warmCompile, warmRenderer } from '../render/warmup.ts'
import {
  disposeKeepingSharedIndex,
  placeEye,
  seaDummy,
  sheetGeometry,
  wearSea,
} from '../render/groundWear.ts'
import { useTimedFrame } from './useTimedFrame.ts'

/**
 * The sea, one sheet per patch the sea reaches.
 *
 * A sibling of `TerrainPatches` rather than a branch inside it: the two read
 * the same drawn set and place their meshes the same way, but a patch has a
 * ground always and a sheet only where the sea is, and the sheet is a
 * different material with a different pipeline. What is shared is the
 * placement, the index buffer, and the morph inputs — so a sheet and the
 * seabed under it hand over to their parents at the same distance.
 *
 * A sheet is transparent, which is what puts it after every opaque draw
 * and lets its material read the frame the seabed was just drawn into.
 */
export function WaterPatches({
  engine,
  water,
}: {
  engine: GameEngine
  water: WaterMaterial
}) {
  const group = useRef<Group>(null)
  const meshes = useMemo(() => new Map<string, Mesh>(), [])
  const indices = useMemo(
    () => new BufferAttribute(patchIndices(HEIGHTFIELD_RESOLUTION), 1),
    [],
  )
  const gl = useThree((state) => state.gl)
  const anisotropy = useThree(
    (state) => state.gl.capabilities?.getMaxAnisotropy?.() ?? 8,
  )
  const camera = useThree((state) => state.camera)
  const scene = useThree((state) => state.scene)

  /*
   * Compile the sheet's pipelines at mount on a one-triangle dummy carrying
   * every attribute the graph reads, for the reason `TerrainPatches` gives:
   * the first real sheet otherwise pays the build in the frame it lands.
   * Every material the sea lever can select, not only the one it selects
   * now: the lever moved mid-descent is a different pipeline, built in the
   * frame it moved.
   */
  useEffect(() => {
    warmAtMount({
      label: 'compiling the sea',
      units: water.materials.length,
      run: async (done) => {
        const renderer = warmRenderer(gl, engine.sceneLayout(gl))
        for (const material of water.materials) {
          const dummy = seaDummy(material)
          await warmCompile(renderer, {
            object: dummy,
            camera,
            scene: scene as Scene,
          }).then(done)
          dummy.geometry.dispose()
        }
      },
    })
  }, [engine, gl, camera, scene, water])

  useTimedFrame('waterPatches', () => {
    const container = group.current
    if (container === null) return
    const state = engine.terrainState()
    water.setQuality(seaQualityFor(engine.surfaceQuality.sea))
    const material = water.material
    if (state.palette !== null && state.orientation !== null) {
      water.setPalette(state.palette, state.datumRadius)
      if (state.lens !== null) {
        const display = pixelAngle(state.lens.lens, state.lens.viewport)
        const perSample =
          state.lens.viewport.height / Math.max(1, gl.domElement.height)
        water.setPixelAngle(display * perSample)
      }
      const frame = engine.scene()
      const key = frame?.stars[0]
      const body = frame?.bodies.find(
        (candidate) => candidate.address === state.bodyAddress,
      )
      if (frame !== null && key !== undefined) {
        const toStar =
          body === undefined
            ? null
            : starDirection(
                body.placement,
                key.placement,
                frame.camera.position,
              )
        const toBody = Q.conjugate(state.orientation)
        if (toStar !== null) {
          const local = Q.rotate(toBody, toStar)
          water.sunDirection.value.set(local.x, local.y, local.z)
        }
        // What the sphere behind it is told, turned into the ground's axes.
        water.shade.set(
          body === undefined ? null : sunField(frame).over(body.address),
          state.datumRadius,
          toBody,
          body === undefined ? null : ringStrip(body, anisotropy),
        )
        water.sunColor.value.setRGB(key.color.r, key.color.g, key.color.b)
        const light = body?.sunlight ?? key.sunlight
        water.sunIntensity.value = engine.visibilityProcessing ? 1 : light
      }
      // The body's own air, as the ground beside the sheet takes it.
      const tables = body === undefined ? null : scatteringOf(engine, body)
      if (tables === null) water.air.clear()
      else {
        water.air.set(tables.recipe, tables.transmittance, tables.multiScatter)
        water.air.lift(body?.limb ?? 0, body?.limbFalloff ?? 0)
      }
      water.setTime(engine.snapshot?.renderTime ?? 0)
    }
    const drawn = state.palette !== null && state.palette.sheet > 0
    const seen = new Set<string>()

    if (drawn) {
      for (const placed of state.patches) {
        const { patch, placement, key } = placed
        const sheet = patch.water
        if (sheet === null) continue
        seen.add(key)
        let mesh = meshes.get(key)
        if (mesh !== undefined && mesh.userData.patch !== patch) {
          mesh.removeFromParent()
          disposeKeepingSharedIndex(mesh)
          meshes.delete(key)
          mesh = undefined
        }
        if (mesh === undefined) {
          mesh = new Mesh(sheetGeometry(sheet, indices), material)
          wearSea(mesh, patch.anchor)
          mesh.userData.patch = patch
          meshes.set(key, mesh)
        }
        // The lever's material every frame: reassigning the one a mesh holds
        // is a property write, and a moved lever reaches every sheet in the
        // frame it moved rather than only the sheets built after it.
        mesh.material = material
        if (mesh.parent === null) container.add(mesh)
        mesh.position.set(
          placement.position.x,
          placement.position.y,
          placement.position.z,
        )
        mesh.quaternion.set(
          placement.orientation.x,
          placement.orientation.y,
          placement.orientation.z,
          placement.orientation.w,
        )
        mesh.scale.setScalar(placement.scale)
        placeEye(
          mesh,
          placed.eyeLocal,
          placed.morphStart,
          placed.morphEnd,
          placed.finerEdges,
        )
      }
    }

    for (const [key, mesh] of meshes) {
      if (seen.has(key)) continue
      container.remove(mesh)
      if (meshes.size > GEOMETRY_CACHE) {
        disposeKeepingSharedIndex(mesh)
        meshes.delete(key)
      }
    }
  })

  return <group ref={group} />
}
