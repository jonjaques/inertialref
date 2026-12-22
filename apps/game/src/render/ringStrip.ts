import type { RenderBody } from '@inertialref/rendering'
import type { Texture } from 'three/webgpu'
import { texturesFor } from './planetTextures.ts'
import { proceduralRingStrip } from './proceduralRings.ts'

/**
 * The strip a body's rings are drawn from: its photograph, or one generated
 * for it. Null for a body with none, and while a photograph is still on its
 * way.
 *
 * The one lookup, so what the rings are drawn from is what they shade the
 * body with: the sphere, the ground, the sea and the air all ask here. It is
 * by the *ring's* manifest key (`saturn-ring`), never the body's, whose own
 * set carries no ring map.
 */
export function ringStrip(
  body: RenderBody,
  anisotropy: number,
): Texture | null {
  const ring = body.rings
  if (ring === null) return null
  return ring.texture === null
    ? proceduralRingStrip(body.kind, body.address)
    : texturesFor(ring.texture, anisotropy).ring
}
