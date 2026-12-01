import { attribution as shapeAttribution } from '../../../../data/shapes/manifest.json'
import { attribution as textureAttribution } from '../../../../data/textures/manifest.json'
import { MODEL_ATTRIBUTION } from '../render/ships.ts'

/*
 * Who made the models and the maps, in the words the manifests carry.
 *
 * Each line is one entry of a manifest's `attribution`, printed whole: the
 * work, its author, where it came from, its license and what this build
 * changed are all in the sentence, which is what CC BY 4.0 asks to be findable
 * from the work itself. The same lines are in each data directory's
 * `LICENSE.md`, so the page and the repository cannot credit differently.
 *
 * The maps and the shapes are read from their manifests, not from
 * `render/planetTextures.ts` and `render/shapeModels.ts`, which export the
 * same arrays: those two import `three/webgpu` and glob every map and model,
 * and this file is in the shell every page renders on the server. Only the
 * `attribution` binding is imported, so the per-file records stay out of the
 * shell's chunk. `render/ships.ts` is a leaf that carries only JSON.
 */

interface AssetCredits {
  readonly id: string
  readonly title: string
  readonly note: string
  readonly lines: readonly string[]
}

export const ASSET_CREDITS: readonly AssetCredits[] = [
  {
    id: 'models',
    title: 'Ship and station models',
    note: 'The ships’ hulls and the station, each under the terms in its line. The ship designs belong to their rights holders; the hulls are fan-made models, used non-commercially.',
    lines: MODEL_ATTRIBUTION,
  },
  {
    id: 'surface-maps',
    title: 'Planetary surface maps',
    note: 'Surface, cloud and ring maps of the Solar System. NASA and USGS imagery is public domain; the rest is under the license its line names.',
    lines: textureAttribution,
  },
  {
    id: 'shape-models',
    title: 'Shape models',
    note: 'Measured figures of the small bodies gravity never rounded off, from models archived at the NASA Planetary Data System Small Bodies Node. Public domain; the credit is whose measurement each one is.',
    lines: shapeAttribution,
  },
]

/** A run of a credit line: plain text, or an address to link. */
export interface CreditPart {
  readonly text: string
  readonly href: string | null
}

const ADDRESS_RUN = /https?:\/\/\S+/g

const closesNothing = (text: string): boolean =>
  text.split(')').length > text.split('(').length

/*
 * The address inside a run of non-space characters.
 *
 * A credit is a sentence, so an address in it is followed by the sentence's
 * punctuation — a full stop, a comma, the bracket it was written in. A closing
 * bracket belongs to the address only when the address opened it: NASA's
 * `…%20(ISS)%20(D)%20(IGOAL)` keeps its three, and `(https://example.org/)`
 * gives its one back.
 */
const addressIn = (run: string): string => {
  let end = run.length
  while (end > 0) {
    const last = run.charAt(end - 1)
    const stray = last === ')' && closesNothing(run.slice(0, end))
    if (!'.,;:'.includes(last) && !stray) break
    end -= 1
  }
  return run.slice(0, end)
}

/**
 * A credit line as text and addresses, in order. The parts' text joined is the
 * line, so linking an address never rewrites what a licensor is called.
 */
export const creditParts = (line: string): readonly CreditPart[] => {
  const parts: CreditPart[] = []
  let at = 0
  for (const match of line.matchAll(ADDRESS_RUN)) {
    const href = addressIn(match[0])
    if (match.index > at)
      parts.push({ text: line.slice(at, match.index), href: null })
    parts.push({ text: href, href })
    at = match.index + href.length
  }
  if (at < line.length) parts.push({ text: line.slice(at), href: null })
  return parts
}
