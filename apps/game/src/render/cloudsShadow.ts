import {
  DataArrayTexture,
  HalfFloatType,
  LinearFilter,
  Matrix4,
  type UniformNode,
  Vector2,
  Vector3,
} from 'three/webgpu'
import {
  cameraPosition,
  float,
  length,
  mix,
  smoothstep,
  texture,
  uniform,
  uniformArray,
} from 'three/tsl'
import {
  type CloudShadowDescriptor,
  type CloudsPassNode,
  cloudShadowAtlasResolution,
  createCloudShadowNode,
  DEFAULT_SHADOW_RADIUS,
} from 'three-clouds-webgpu'
import type { CloudSunlightProvider } from './cloudsSunlight.ts'

/*
 * The port's cloud shadow as the page's materials read it.
 *
 * The port answers the sun's transmittance at a world point through its
 * cascades (`createCloudShadowNode`), built over a descriptor of the atlas
 * and its matrices and over the march's frame uniforms. Built over a rig's
 * own, every material that reads it would hold that rig's nodes, and a
 * served body of another air (ADR-0077) would leave them reading a disposed
 * pass. So the function is built once a page over nodes of this module's
 * own, and the chain on screen copies its rig's values into them after the
 * port prepares the frame's atlas (`follow`). With no cloud drawn the
 * cascade count is zero, and the port's loop, guarded by that uniform at
 * run time, passes the whole beam.
 */

/** Where the shadow starts to fade, as a share of the cascades' reach. */
const REACH_FADE = 0.75

/** The port's cascade arrays are this long whatever the count (`MAX_CASCADE_COUNT`). */
const CASCADES = 4

/**
 * The atlas stand-in, with the real atlas's sampling contract: half float and
 * linear. three picks `textureSample` or `textureLoad` from the texture bound
 * when a program builds, and a value swap never rebuilds it.
 */
function standIn(): DataArrayTexture {
  const map = new DataArrayTexture(
    new Uint16Array(4 * CASCADES),
    1,
    1,
    CASCADES,
  )
  map.type = HalfFloatType
  map.minFilter = LinearFilter
  map.magFilter = LinearFilter
  map.name = 'clouds shadow stand-in'
  map.needsUpdate = true
  return map
}

interface MarchValues {
  readonly sunDirection: UniformNode<'vec3', Vector3>
  readonly bottomRadius: UniformNode<'float', number>
  readonly altitudeCorrection: UniformNode<'vec3', Vector3>
  readonly ecefToWorldMatrix: UniformNode<'mat4', Matrix4>
  readonly worldToUnit: UniformNode<'float', number>
}

/** The port's private uniform sets the shadow is sampled through, or null before its first build. */
interface PassPrivates {
  readonly _marchUniforms?: MarchValues | null
  readonly _parameterUniforms?: {
    readonly temporalJitter: UniformNode<'vec2', Vector2>
  } | null
}

export interface CloudsShadow {
  /** What a material's `cloudSunlight` builds. */
  readonly provider: CloudSunlightProvider
  /**
   * Copies `pass`'s shadow into what the materials read. Called after the
   * pass's `prepareShadow`, with this frame's camera and sun already set.
   * `worldToEcef` is render space to the port's ECEF this frame: a material
   * asks at a render-space point, and the port's own world is another
   * (`cloudsFrame.ts`), which its cascades and its view are read in from
   * ECEF on. `strength` is the share of its shadow the volume casts, the
   * composite's own: 1 unless the volume is fading out (`volumeShare`).
   */
  follow(pass: CloudsPassNode, worldToEcef: Matrix4, strength?: number): void
  /**
   * `pass` draws no cloud this frame, or is about to be disposed: when it is
   * the pass followed, every surface takes the whole beam, and no program
   * holds its atlas. Another chain's pass, followed since, is left alone.
   */
  release(pass: CloudsPassNode): void
}

export function createCloudsShadow(): CloudsShadow {
  const map = standIn()
  const intervals = Array.from({ length: CASCADES }, () => new Vector2())
  const matrices = Array.from({ length: CASCADES }, () => new Matrix4())
  const inverseMatrices = Array.from({ length: CASCADES }, () => new Matrix4())
  const mapSize = new Vector2(1, 1)
  const descriptor: CloudShadowDescriptor = {
    map,
    mapNode: texture(map),
    mapSize,
    // Nonzero at build, so the port builds its loop; the uniform gates it.
    cascadeCount: CASCADES,
    cascadeCountNode: uniform(0, 'int'),
    intervals: uniformArray(intervals, 'vec2'),
    matrices: uniformArray(matrices, 'mat4'),
    inverseMatrices: uniformArray(inverseMatrices, 'mat4'),
    far: uniform(0),
    topHeight: uniform(0),
    texelSize: uniform(new Vector2(1, 1)),
  }
  const frame = {
    viewMatrix: uniform(new Matrix4()),
    cameraNear: uniform(0.1),
    sunDirection: uniform(new Vector3(0, 1, 0)),
    bottomRadius: uniform(1),
    ecefToWorldMatrix: uniform(new Matrix4()),
    worldToECEFMatrix: uniform(new Matrix4()),
    altitudeCorrection: uniform(new Vector3()),
    worldToUnit: uniform(1),
    temporalJitter: uniform(new Vector2()),
  }
  const sample = createCloudShadowNode({
    descriptor,
    ...frame,
    resolution: cloudShadowAtlasResolution(descriptor),
  })
  const radius = float(DEFAULT_SHADOW_RADIUS)
  const jitter = float(0)
  /** The share of the shadow cast: the composite's. */
  const strength = uniform(1)
  let followed: CloudsPassNode | null = null
  const clear = (): void => {
    followed = null
    descriptor.cascadeCountNode.value = 0
    descriptor.mapNode.value = map
  }

  return {
    /*
     * Faded out over the last quarter of the cascades' reach from the eye.
     * The port's last cascade has no far edge (`fadedCascadeIndex.ts`), and
     * under a high sun its atlas, fitted to the view's first 200 km, lies on
     * the ground below the eye: from 600 km up it drew a rectangle of
     * shadow in the middle of the disk with a hard edge. Past the reach
     * nothing casts, and a descent fades the shadows in.
     */
    provider: (position) =>
      mix(
        float(1),
        mix(
          sample(position, radius, jitter),
          float(1),
          smoothstep(
            descriptor.far.mul(REACH_FADE),
            descriptor.far,
            length(position.sub(cameraPosition)),
          ),
        ),
        strength,
      ),
    follow(pass, worldToEcef, share = 1) {
      strength.value = share
      const march = (pass as unknown as PassPrivates)._marchUniforms
      const parameters = (pass as unknown as PassPrivates)._parameterUniforms
      // Before the port's first build its uniforms do not exist yet.
      if (march == null || parameters == null) {
        clear()
        return
      }
      followed = pass
      const from = pass.cloudShadow
      const camera = pass.cloudsContext.cameraUniforms
      descriptor.mapNode.value = from.map
      descriptor.cascadeCountNode.value = Math.min(from.cascadeCount, CASCADES)
      for (let k = 0; k < CASCADES; k += 1) {
        intervals[k]!.copy(from.intervals.array[k] as Vector2)
        matrices[k]!.copy(from.matrices.array[k] as Matrix4)
      }
      descriptor.far.value = from.far.value
      descriptor.topHeight.value = from.topHeight.value
      descriptor.texelSize.value.copy(from.texelSize.value)
      frame.viewMatrix.value.copy(camera.viewMatrix.value)
      frame.cameraNear.value = camera.cameraNear.value
      frame.sunDirection.value.copy(march.sunDirection.value)
      frame.bottomRadius.value = march.bottomRadius.value
      frame.ecefToWorldMatrix.value.copy(march.ecefToWorldMatrix.value)
      frame.worldToECEFMatrix.value.copy(worldToEcef)
      frame.altitudeCorrection.value.copy(march.altitudeCorrection.value)
      frame.worldToUnit.value = march.worldToUnit.value
      frame.temporalJitter.value.copy(parameters.temporalJitter.value)
    },
    release(pass) {
      if (followed === pass) clear()
    },
  }
}
