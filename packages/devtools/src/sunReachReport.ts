import { type RenderScene, sunField } from '@inertialref/rendering'

/** One body's shadow on another this frame. */
export interface EclipseReport {
  readonly receiver: string
  /** Most first: what hides some of the star from somewhere on the receiver. */
  readonly by: readonly string[]
}

/** What the frame's surfaces are told about their star. */
export interface SunReachReport {
  /** The factor the surfaces draw, `off` for the picture, null with no renderer. */
  readonly view: string | null
  /** The share of the star the eye sees, null with no scene. */
  readonly eye: number | null
  /** Every surface with a body in front of its star, and each ring's own. */
  readonly eclipses: readonly EclipseReport[]
}

/**
 * Who shadows whom in a scene, from the field its materials are written from,
 * so what this lists is what the frame draws. A ring is listed under its
 * body's address with `rings` after it, and its body always stands in its
 * light somewhere.
 */
export function sunReachReport(
  scene: RenderScene | null,
  view: string | null,
): SunReachReport {
  if (scene === null) return { view, eye: null, eclipses: [] }
  const field = sunField(scene)
  const eclipses: EclipseReport[] = []
  for (const body of scene.bodies)
    for (const rings of body.rings === null ? [false] : [false, true]) {
      const by = field.over(body.address, rings)?.eclipsers ?? []
      if (by.length > 0)
        eclipses.push({
          receiver: rings ? `${body.address} rings` : body.address,
          by: by.map((one) => one.address),
        })
    }
  return { view, eye: field.at({ x: 0, y: 0, z: 0 }), eclipses }
}
