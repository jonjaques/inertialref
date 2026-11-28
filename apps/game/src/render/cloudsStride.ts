/*
 * How far the port's march steps, by how high the eye stands over the clouds.
 *
 * The port's march sizes its first step from the distance to the layers,
 * `minStepSize + (perspectiveStepScale − 1)·distance`, so a step is about a
 * pixel's footprint wherever the layers are. That suits the ground, where a
 * pixel's footprint across a cloud is meters. From orbit it is the wrong
 * yardstick: at 400 km the first step is 4 km, an empty step is up to
 * `maxStepSize`, and a cumulus a kilometer across in a layer two deep is
 * mostly stepped over. The disk drew a scatter of specks.
 *
 * So over the layers' top the stride eases to one measured against the
 * layers themselves: no growth with distance, and steps a fraction of a
 * layer's depth. On the M6 mini at G1, 400 km up at 1920 × 1080, the frame
 * cost 10.96 ms at `high`'s own stride with the disk all but empty, 22.13 ms
 * at steps of 200 to 300 m, and 34.64 ms at 100 to 150 m for the same
 * picture. The ease is continuous in the height, so no frame of a descent
 * steps.
 */

/** The four fields of the port's `clouds` that set its stride. */
export interface CloudsStride {
  readonly perspectiveStepScale: number
  readonly minStepSize: number
  readonly maxStepSize: number
  readonly maxIterationCount: number
}

/** The stride from orbit: steps of 200 to 300 m, not grown with distance. */
export const ORBIT_STRIDE: CloudsStride = {
  perspectiveStepScale: 1,
  minStepSize: 200,
  maxStepSize: 300,
  maxIterationCount: 300,
}

/** Meters over the layers' top by which the stride is orbit's. */
export const ORBIT_EASE = 50_000

const smoothstep = (x: number): number => {
  const t = Math.min(Math.max(x, 0), 1)
  return t * t * (3 - 2 * t)
}

const mix = (a: number, b: number, t: number): number => a + (b - a) * t

/**
 * The stride for an eye `over` meters above the layers' top: `base`, the
 * preset's or the author's, at or under the top, `ORBIT_STRIDE` from
 * `ORBIT_EASE` up, and a smoothstep between. The iteration count is never
 * lowered.
 */
export function cloudsStride(over: number, base: CloudsStride): CloudsStride {
  const t = smoothstep(over / ORBIT_EASE)
  return {
    perspectiveStepScale: mix(
      base.perspectiveStepScale,
      ORBIT_STRIDE.perspectiveStepScale,
      t,
    ),
    minStepSize: mix(base.minStepSize, ORBIT_STRIDE.minStepSize, t),
    maxStepSize: mix(base.maxStepSize, ORBIT_STRIDE.maxStepSize, t),
    maxIterationCount: Math.round(
      Math.max(
        base.maxIterationCount,
        mix(base.maxIterationCount, ORBIT_STRIDE.maxIterationCount, t),
      ),
    ),
  }
}
