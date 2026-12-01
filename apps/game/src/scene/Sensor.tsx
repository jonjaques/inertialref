import { useThree } from '@react-three/fiber'
import { useEffect, useState } from 'react'
import type { WebGPURenderer } from 'three/webgpu'
import { invariant } from '@inertialref/shared'
import { pictureUpscales, type Picture } from '../render/picture.ts'
import type { GameEngine } from '../engine/GameEngine.ts'
import { sceneBackend, sceneLayout } from '../render/sceneLayout.ts'
import { createSensor, type Sensor as SensorChain } from '../render/sensor.ts'
import { observerAir } from '../render/radiance.ts'
import { scatteringOf } from '../render/atmosphereLuts.ts'
import { useTimedFrame } from './useTimedFrame.ts'
import { warmAtMount } from '../render/warmup.ts'
import { createHandover } from './chainHandover.ts'

/**
 * The sensor owns the frame.
 *
 * One `useFrame` at priority 1 is how R3F hands a render over: `update()` runs
 * every subscriber and then draws only when no subscriber has claimed a
 * priority, so mounting this callback takes the draw away from the loop and
 * gives it to `render/sensor.ts` — after every priority-0 consumer has written
 * its uniforms and after `EngineTick` at −1 has stepped the world. Nothing
 * else in the tree changes, and unmounting it hands the frame back.
 *
 * The chain is built in an effect rather than in a state initializer, because
 * it holds a render target on the device and StrictMode double-invokes
 * initializers while keeping one of the pair — the leak `render/firstLight.ts`
 * documents. An effect's cleanup releases what its setup built, so the doubled
 * mount costs one target that is freed, not one that is lost.
 *
 * A picture changed mid-session is a new chain, and the one on screen keeps the
 * frame until the new one's upscaler can dispatch: `chainHandover.ts` holds
 * the swap.
 */
export function Sensor({
  engine,
  picture,
  diagnostic,
}: {
  engine: GameEngine
  picture: Picture
  diagnostic?: 'bilinear'
}) {
  const gl = useThree((state) => state.gl)
  const scene = useThree((state) => state.scene)
  const camera = useThree((state) => state.camera)
  // The selected cloud chunk resolves before R3F mounts anything (`App.tsx`). A
  // dependency of the chain, so a factory that arrived late would rebuild it.
  const clouds = engine.cloudSystemFactory
  // One per mount. Its hooks close over the first render's engine, which is
  // the session's only one.
  const [handover] = useState(() =>
    createHandover<SensorChain>({
      ready: (chain) => chain.warmUpscale(),
      dispose: (chain) => chain.dispose(),
      show: (chain) => {
        // The measurement rig submits frames through the same chain the loop
        // does, or its figure is about a path nothing presents.
        engine.present =
          chain === null
            ? null
            : () => {
                chain.render()
                engine.exposure = chain.exposure
                engine.sensorDiagnostics = chain.diagnostics
              }
        engine.exposure = chain?.exposure ?? null
        engine.sensorDiagnostics = chain?.diagnostics ?? null
        // The capture reads the chain on screen's own target, so it moves
        // with the frame.
        const system = chain?.clouds ?? null
        engine.cloudRadiance =
          system === null ? null : () => system.captureRadiance()
      },
    }),
  )

  useEffect(() => {
    engine.declareCut()
    // The engine's, which every warm-up compiled against: the knob wrote
    // this picture before the preference re-rendered this component. It
    // carries the picture resolved for this backend, so nothing here
    // resolves it again.
    const layout = engine.sceneLayout(gl)
    // The prop is only this effect's dependency, so a mount whose picture is
    // not the engine's would draw the engine's and rebuild on the wrong
    // change. The two are one preference, and a layout is one object per
    // resolved picture, so identity is the whole comparison.
    invariant(
      layout === sceneLayout(picture, sceneBackend(gl)),
      'the sensor was handed a picture the engine is not drawing',
    )
    const built = createSensor(
      // The one cast, for the reason `warmRenderer` gives: R3F types `gl` as
      // its own renderer union, and the web `<Canvas>` here is always handed
      // a `WebGPURenderer` by `createRenderer`.
      gl as unknown as WebGPURenderer,
      scene,
      camera,
      layout,
      () => {
        const historyKey = [
          String(engine.world.galaxySeed),
          engine.harness.observatory.target?.address ?? 'flight',
          engine.galaxyView ?? '',
          engine.harness.observatory.timePaused
            ? engine.harness.observatory.heldTime
            : '',
          // A set or a release of the instant jumps the clock even while it
          // runs, and with it the weather the clouds were drawing.
          engine.harness.observatory.timeSets,
        ].join(':')
        const view = engine.scene()
        return {
          lens: engine.lens,
          pictureEpoch: engine.pictureEpoch,
          pictureDebug: engine.pictureDebug,
          settings: engine.sensorSettings,
          time: engine.snapshot?.renderTime ?? 0,
          adaptationTime: engine.presentationTime,
          renderOrigin: engine.origin,
          historyKey,
          pinned: engine.pinnedExposure,
          depth: observerAir.depth,
          stagingLook: (engine.cinematic?.effects.calibratedLight ?? 0) > 0,
          headroom: engine.gl?.description.headroom ?? 1,
          gamma: engine.gamma,
          motionBlur: engine.presentation.resolved().motionBlur,
          noiseTick: Math.floor(
            engine.cinematic?.frame ?? (engine.snapshot?.renderTime ?? 0) * 60,
          ),
          composited: engine.deckYield,
          // The pose the frame is drawn from, unjittered, copied: the camera's
          // own vectors move under the reader on the next frame.
          clouds:
            clouds === null || view === null
              ? null
              : {
                  levers: engine.clouds,
                  scene: view,
                  record: (address: string) => engine.bodyFor(address),
                  scattering: (body: Parameters<typeof scatteringOf>[1]) =>
                    scatteringOf(engine, body),
                  renderTime: engine.snapshot?.renderTime ?? 0,
                  rate: engine.snapshot?.timeScale ?? 1,
                  visibility: engine.visibilityProcessing,
                  pictureEpoch: engine.pictureEpoch,
                  historyKey,
                  camera: {
                    position: {
                      x: camera.position.x,
                      y: camera.position.y,
                      z: camera.position.z,
                    },
                    quaternion: {
                      x: camera.quaternion.x,
                      y: camera.quaternion.y,
                      z: camera.quaternion.z,
                      w: camera.quaternion.w,
                    },
                  },
                  lens: engine.lens,
                },
        }
      },
      diagnostic,
      clouds === null ? {} : { clouds },
    )
    const release = handover.offer(built)
    // The producer is registered once per label, so under StrictMode's
    // mount–unmount–mount it belongs to the first chain, which is released by
    // the time boot runs it. Warm the newest chain instead.
    if (pictureUpscales(layout.picture)) {
      warmAtMount({
        label: 'compiling the upscaler',
        units: 1,
        run: async (done) => {
          await handover.latest?.warmUpscale()
          done()
        },
      })
    }
    warmAtMount({
      label: 'warming the sensor',
      units: 1,
      run: async (done) => {
        await handover.latest?.warm()
        done()
      },
    })
    if (built.clouds !== null)
      warmAtMount({
        label: 'warming the clouds',
        units: 4,
        run: async (done) => {
          await handover.latest?.clouds?.warm(done)
        },
      })
    return release
    // `picture` is drawn through the engine's layout and only checked here;
    // it is a dependency because a new picture is a new chain.
  }, [gl, scene, camera, engine, picture, diagnostic, handover, clouds])

  useTimedFrame(
    'sensor',
    (_state, delta) => {
      const chain = handover.shown
      chain?.render(undefined, delta)
      engine.exposure = chain?.exposure ?? null
      engine.sensorDiagnostics = chain?.diagnostics ?? null
    },
    1,
  )

  return null
}
