/*
 * The modules kept behind the canvas's renderer selection, named once for
 * the two checks that hold it: `check-chunks.mjs` in the gate, over an
 * in-memory build of `App.tsx`, and `check-site-chunks.mjs` in the bundle
 * stage, over the site Astro wrote.
 *
 * The clouds load behind `import()`. A static edge into one of these from
 * anything a page loads at startup puts it on every page: the port and its
 * atmosphere, or the weather field and through its genera the mie table
 * (190 kB gzipped). Nothing else fails: the build succeeds and the page
 * draws the same.
 */
import { relative, resolve } from 'node:path'

export const root = new URL('..', import.meta.url).pathname

export const CLOUD_MODULES = [
  // The WebGPU volume loads the port and its atmosphere behind these. The
  // tunables import the port too, and are the one of the two the engine
  // names, for a type: kept as a value, that edge is the port on every page.
  'apps/game/src/render/clouds.ts',
  'apps/game/src/render/cloudsTunables.ts',
  'packages/rendering/src/weatherField.ts',
  'packages/rendering/src/mieTable.ts',
  'packages/rendering/src/mieDroplets.generated.ts',
]

/**
 * A module id or a source map's source as a path from the repository root.
 * Vite marks a virtual module with a leading NUL and keeps an import's query
 * (`clouds.ts?raw`, `?worker`) in the id, and the module is the same file
 * either way: compared whole, `clouds.ts?review` reads as no cloud module.
 */
export function sourcePath(id, from = root) {
  const path = id.replace(/^\0/, '').replace(/[?#].*$/, '')
  return relative(root, resolve(from, path))
}
