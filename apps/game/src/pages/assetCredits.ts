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
 * The maps' and the shapes' lines are written out here, and `pages.test.ts`
 * holds them equal to `data/textures/manifest.json` and
 * `data/shapes/manifest.json`. Neither manifest can be imported, even for its
 * `attribution` binding alone: this file is in the shell every page renders on
 * the server, a manifest is one module, and a module the shell and `App` both
 * read is moved out of `App` into a chunk they share — whole, because the
 * renderer reads every record of it. The maps' manifest becomes a 57th chunk
 * on the game's page, which `check-site-chunks.mjs` refuses, and the shapes'
 * 18 kB land in a chunk `Root` loads on every page. `render/planetTextures.ts`
 * and `render/shapeModels.ts` export the same arrays beside `three/webgpu` and
 * a glob of every map and model. `render/ships.ts` is a leaf that carries only
 * JSON the shell already holds.
 */

const MAP_ATTRIBUTION = [
  'Earth and Moon imagery: NASA Earth Observatory (Blue Marble Next Generation, Black Marble) and NASA Scientific Visualization Studio (LRO LROC color, LOLA topography). Public domain.',
  'Io, Europa, Ganymede and Callisto: NASA / JPL / USGS Astrogeology Science Center global mosaics, from Voyager and Galileo. Public domain.',
  'Pluto and Charon: New Horizons Team (NASA, Johns Hopkins University Applied Physics Laboratory, Southwest Research Institute, Lunar and Planetary Institute) — the LORRI and MVIC global mosaics (Schenk et al. 2018, https://doi.org/10.1016/j.icarus.2018.06.008 and https://doi.org/10.1016/j.icarus.2018.06.010), published by USGS Astrogeology Science Center. Public domain.',
  'Ceres and Vesta: NASA/JPL-Caltech/UCLA/MPS/DLR/IDA — the Dawn Framing Camera global mosaics (Preusker et al. 2016, http://www.hou.usra.edu/meetings/lpsc2016/pdf/1954.pdf; Roatsch et al. 2012, https://doi.org/10.1016/j.pss.2012.08.021), published by USGS Astrogeology Science Center. Public domain.',
  'Phobos: Mars Express HRSC Instrument Team, German Aerospace Center (DLR), Institute of Planetary Research — the Mars Express SRC global mosaic (Willner et al. 2008, https://doi.org/10.1051/0004-6361:200809787), published by USGS Astrogeology Science Center. Public domain.',
  'Bennu: NASA / Goddard / University of Arizona (OSIRIS-REx), via USGS Astrogeology — the OCAMS global color mosaic at 25 cm per pixel. Public domain.',
  'Mercury, Venus, Mars, Jupiter, Saturn, Uranus, Neptune and Saturn’s rings: Solar System Scope (https://www.solarsystemscope.com/textures/), licensed CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Modified: resized and re-encoded.',
]

const SHAPE_ATTRIBUTION = [
  'NASA / OSIRIS-REx / University of Arizona (PDS Small Bodies Node)',
  'P. C. Thomas, PDS Small Bodies Node (ast-sat.thomas.shape-models)',
  'P. J. Stooke, PDS Small Bodies Node (small_bodies.stooke.shape-models)',
  'PDS Small Bodies Node radar shape model compilation',
  'R. W. Gaskell, PDS Small Bodies Node',
]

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
    lines: MAP_ATTRIBUTION,
  },
  {
    id: 'shape-models',
    title: 'Shape models',
    note: 'Measured figures of the small bodies gravity never rounded off, from models archived at the NASA Planetary Data System Small Bodies Node. Public domain; the credit is whose measurement each one is.',
    lines: SHAPE_ATTRIBUTION,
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
