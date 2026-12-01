import { readdirSync, readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { type Location, MemoryRouter } from 'react-router'
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { licenseOf } from '@inertialref/protocol'
import { shellPaths } from '../../astro/siteRoutes.ts'
import shapes from '../../../../data/shapes/manifest.json'
import textures from '../../../../data/textures/manifest.json'
import { SOUNDTRACK } from '../audio/catalog.ts'
import {
  ABOUT,
  AUTH_CALLBACK,
  CREDITS,
  HOME,
  isOverlayPath,
  KEYS,
  modeForPath,
  overlayBackground,
  QUERY,
  overlaySurface,
  PROFILE,
  PRESETS,
  resolvedLocation,
  SETTINGS,
  settingsSection,
  SIGN_IN,
  SIGN_UP,
} from './paths.ts'
import { KeymapProvider } from '../input/KeymapProvider.tsx'
import { SHIP_SPECS } from '../render/ships.ts'
import { AccountPage } from './AccountPage.tsx'
import { ASSET_CREDITS, creditParts } from './assetCredits.ts'
import { OverlayRoutes } from './OverlayRoutes.tsx'
import { SOFTWARE_CREDITS, TECHNIQUE_CREDITS } from './creditsData.ts'

/** Text as React writes it into markup, with its five characters escaped. */
const escaped = (text: string): string =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#x27;')

const CC_BY_4 = 'https://creativecommons.org/licenses/by/4.0/'

/**
 * The models no ship record describes, by the author their credit names.
 * `null` is InertialRef's own work, which owes nobody a line.
 */
const OTHER_MODELS: Readonly<Record<string, string | null>> = {
  'iss.glb':
    'NASA/JSC/Integrated Graphics, Operations, and Analysis Laboratory',
  'mars-pad.glb': null,
}

/**
 * The maps USGS asks to be cited by their authors: the primary authors its
 * page for the product names, and the reference the page gives.
 */
const CITED_MAPS: Readonly<Record<string, readonly [string, string]>> = {
  phobos: [
    'Mars Express HRSC Instrument Team',
    'https://doi.org/10.1051/0004-6361:200809787',
  ],
  pluto: ['New Horizons Team', 'https://doi.org/10.1016/j.icarus.2018.06.008'],
  charon: ['New Horizons Team', 'https://doi.org/10.1016/j.icarus.2018.06.010'],
  ceres: [
    'NASA/JPL-Caltech/UCLA/MPS/DLR/IDA',
    'http://www.hou.usra.edu/meetings/lpsc2016/pdf/1954.pdf',
  ],
  vesta: [
    'NASA/JPL-Caltech/UCLA/MPS/DLR/IDA',
    'https://doi.org/10.1016/j.pss.2012.08.021',
  ],
}

/**
 * Whether a credit line names the body a map record is of. A record's key is
 * the body's lowercase name, but for the Moon's, and the rings' is Saturn's.
 */
const names = (line: string, body: string): boolean => {
  const key = body.split('-')[0] ?? body
  const name = key === 'luna' ? 'Moon' : key[0]?.toUpperCase() + key.slice(1)
  return new RegExp(`\\b${name}\\b`).test(line)
}

const linesOf = (id: string): readonly string[] =>
  ASSET_CREDITS.find((section) => section.id === id)?.lines ?? []

/*
 * The routed dialogs, in Node, with no DOM — the same bargain `hud/hud.test.ts`
 * makes and for the same reason.
 *
 * What it is really guarding is the *stack*, not the markup. A page pulls in
 * four things nothing else in this repository used before it: the `@/` alias,
 * a shadcn/ui component, a lucide icon and Motion. Any one of them failing to
 * resolve or throwing on first render is a black overlay in the browser and
 * nothing anywhere else would notice — the alias in particular is configured in
 * three files (`vite.config.ts`, `apps/game/tsconfig.json`, `vitest.config.ts`)
 * that have no way of checking each other.
 *
 * The *mode* routes are deliberately not rendered here. Each one drives a live
 * engine — a camera, a worker pool, a WebGPU renderer — and a test that stubbed
 * all of that would be asserting against the stub. What is testable about them
 * without a browser is `modeForPath`, which is where that assertion lives
 * (`cinema/cinema.test.ts`).
 */

/**
 * The props a dialog receives, none of which it is asked to change here. The
 * graphics and camera knobs are not among them: the panels read those from
 * their definitions, and the registry's in-memory storage answers with the
 * defaults.
 */
const state = {
  render: {
    preference: 'auto' as const,
    output: null,
    onPreference: () => {},
  },
  onNotice: () => {},
}

/*
 * The keymap provider is part of the stack, so it is part of the render.
 *
 * A dialog claims the `dialog` context and takes `Escape` while it is up, which
 * means it calls `useKeyContext` — and a component that reaches for the
 * dispatcher outside a provider is a component that would throw in the browser
 * too. Stubbing the context instead would assert against the stub; this asserts
 * that the tree `main.tsx` builds is the tree these pages render in.
 */
const at = (path: string): string =>
  renderToStaticMarkup(
    createElement(
      KeymapProvider,
      null,
      createElement(
        MemoryRouter,
        { initialEntries: [path] },
        createElement(OverlayRoutes, state),
      ),
    ),
  )

describe('the routed dialogs', () => {
  it('keeps presets in the planetarium child route, outside the global dialogs', () => {
    expect(PRESETS).toBe('/planetarium/presets')
    expect(modeForPath(PRESETS)).toBe('planetarium')
    expect(at(PRESETS)).toBe('')
  })
  it('renders nothing at all while a mode is running', () => {
    // The fallback route is the whole game: a dialog table that put anything on
    // screen at `/` or `/planetarium` would be chrome nobody asked for, in
    // every screenshot.
    expect(at(HOME)).toBe('')
    expect(at('/planetarium')).toBe('')
    expect(at('/play/solo')).toBe('')
  })

  it('renders settings, with its sections and a way out', () => {
    const markup = at(SETTINGS)
    // The panels are the workspace's own components rather than a second copy,
    // so their own strings are the proof that the page reached them.
    expect(markup).toContain('Lens flare')
    // Title case in source — `type-title` does not shout for us.
    expect(markup).toContain('>Settings</h1>')
    // The design's claim about this page, stated on the page.
    expect(markup).toContain('The simulation keeps running')
    // shadcn/ui's Button and a lucide icon, both resolved through `@/`.
    expect(markup).toContain('data-slot="button"')
    expect(markup).toContain('lucide-x')
    expect(markup).toContain('aria-label="Close · Escape"')
    // Sections are routes, so each one is a real link somebody can send.
    expect(markup).toContain(`href="${settingsSection('interface')}"`)
    // And the lens is not one of them: it is the viewport's instrument, set
    // from the Lens panel beside the picture it shapes.
    expect(markup).not.toContain(`href="${settingsSection('camera')}"`)
    // A link somebody sends is a cold visit, and a cold visit is a file:
    // a tab whose route Astro does not prerender is the Worker's 404 page.
    const tabs = [...markup.matchAll(/href="(\/settings\/[^"]+)"/g)].map(
      (match) => match[1],
    )
    expect(tabs.length).toBeGreaterThan(0)
    for (const tab of tabs) expect(shellPaths).toContain(tab)
  })

  it('opens the section the URL names', () => {
    // The reason sections are routes at all: "turn off the lens flare" is much
    // easier to answer with a link than with three sentences of navigation.
    expect(at(settingsSection('interface'))).toContain(
      'aria-label="Menu bar position"',
    )
    // A link to the camera section from before the lens left settings opens
    // the display page, and nothing on it is a lens.
    const camera = at(settingsSection('camera'))
    expect(camera).toContain('Lens flare')
    expect(camera).not.toContain('Focal length')
    // A row per action, from the one table — and the chord beside it, which is
    // the half that could not exist while the bindings were string literals in
    // five files.
    const controls = at(settingsSection('controls'))
    expect(controls).toContain('Flight assist')
    // In the keymap's own groups, under a heading that says where they work —
    // not a flat list with the context appended to every label.
    expect(controls).toContain('aria-label="Time"')
    expect(controls).toContain('in the planetarium')
    expect(controls).not.toContain(' · global')
    // The controller's page is drawn from the same table: the picture's
    // callouts name the flight acts on the pad's controls before any pad has
    // been seen.
    const pad = at(settingsSection('controller'))
    expect(pad).toContain('Kill rotation')
    expect(pad).toContain('Thrust · Translate')
  })

  it('falls back rather than 404ing on a section it has never heard of', () => {
    // A section from a future build, or a typo. Opening settings is a better
    // answer than opening nothing.
    const markup = at(settingsSection('telemetry'))
    expect(markup).toContain('Lens flare')
  })

  it('draws the audio page: the levels, the soundtrack and the whole list', () => {
    const markup = at(settingsSection('audio'))
    expect(markup).toContain('aria-label="Repeat"')
    expect(markup).toContain('Play the soundtrack')
    // Every track has a row, by name, with a switch and a handle a keyboard
    // can reach — the reordering is not a pointer-only gesture.
    for (const track of SOUNDTRACK.tracks) {
      expect(markup).toContain(`aria-label="Play “${escaped(track.title)}”"`)
      expect(markup).toContain(`Move “${escaped(track.title)}”, position`)
    }
    // Server-rendered with no Cache Storage, so it says so instead of drawing
    // keep switches that cannot work.
    expect(markup).toContain('keeps nothing for offline here')
    expect(markup).toContain(`href="${CREDITS}"`)
  })

  it('renders the informational pages', () => {
    const about = at(ABOUT)
    expect(about).toContain('>About</h1>')
    expect(about).toContain('7,123')
    expect(about).toContain('Pre-alpha')
    expect(about).toContain('Source on GitHub')
    expect(about).toContain('href="https://github.com/jonjaques/inertialref"')
    expect(about).toContain(`href="${CREDITS}"`)
  })

  /*
   * CC BY's credit is the work, the creator, the license and the change, and
   * the catalog line carries all four; the page has to print it whole, with
   * the license and the source a click away, for every track the game plays.
   */
  it('credits every track it plays, with its license and its source', () => {
    const credits = at(CREDITS)
    expect(credits).toContain('>Credits</h1>')
    expect(isOverlayPath(CREDITS)).toBe(true)
    expect(shellPaths).toContain(CREDITS)
    for (const track of SOUNDTRACK.tracks) {
      expect(credits).toContain(escaped(track.credit))
      expect(credits).toContain(`href="${licenseOf(track).url}"`)
      expect(credits).toContain(`href="${escaped(track.licensor)}"`)
    }
  })

  it('credits the cloud port and links to the distributed license notices', () => {
    const credits = at(CREDITS)
    expect(credits).toContain('three-clouds-webgpu')
    expect(credits).toContain('John Fewell')
    expect(credits).toContain('href="/third-party-licenses.txt"')
  })

  it('renders the same software and technique credits as NOTICE', () => {
    const page = at(CREDITS)
    const notice = readFileSync(
      new URL('../../../../NOTICE', import.meta.url),
      'utf8',
    )
    for (const credit of [...SOFTWARE_CREDITS, ...TECHNIQUE_CREDITS]) {
      expect(page.includes(escaped(credit.name)), credit.name).toBe(true)
      expect(page.includes(`href="${escaped(credit.url)}"`), credit.name).toBe(
        true,
      )
      expect(notice).toContain(
        `${credit.name}\n  ${credit.authors}, ${credit.url}`,
      )
    }
  })

  /*
   * A model or a map is credited as a track is: the manifest's line printed
   * whole, with every address in it a link. The line is the credit, so a page
   * that printed part of one would be paraphrasing a licensor.
   */
  it('prints every model and map credit its manifests carry', () => {
    const credits = at(CREDITS)
    for (const { id, title, lines } of ASSET_CREDITS) {
      expect(credits, id).toContain(`id="${id}"`)
      expect(credits, id).toContain(`>${title}</h2>`)
      expect(lines.length, id).toBeGreaterThan(0)
      for (const line of lines)
        for (const { text, href } of creditParts(line))
          expect(
            credits.includes(
              href === null ? escaped(text) : `href="${escaped(href)}"`,
            ),
            `${id}: ${text}`,
          ).toBe(true)
    }
  })

  /*
   * What CC BY 4.0 asks of a credit is the author, the source, the license and
   * what was changed, and each is held here against the record the manifest
   * keeps of the file — so a hull or a map that arrives without a line, or a
   * line that drops one of the four, fails before it ships.
   */
  it('owes no model its credit', () => {
    const lines = linesOf('models')
    const notice = readFileSync(
      new URL('../../../../NOTICE', import.meta.url),
      'utf8',
    )
    const models = readdirSync(
      new URL('../../../../data/models/', import.meta.url),
    ).filter((file) => file.endsWith('.glb'))
    expect(models.length).toBeGreaterThanOrEqual(SHIP_SPECS.length)
    for (const file of models) {
      const ship = SHIP_SPECS.find((spec) => spec.file === file)
      const author = ship === undefined ? OTHER_MODELS[file] : ship.author
      expect(
        author,
        `${file} has no credit and is not recorded as InertialRef’s own`,
      ).not.toBeUndefined()
      if (author === null || author === undefined) continue
      const line = lines.find((candidate) => candidate.includes(author))
      expect(line, file).toBeDefined()
      expect(line, file).toMatch(/Used as published|Modified:/)
      expect(notice.includes(`\n  ${author}, `), file).toBe(true)
      if (ship === undefined) continue
      expect(line, file).toContain(ship.source)
      expect(
        notice.includes(`\n  ${ship.author}, ${ship.source}\n`),
        file,
      ).toBe(true)
      if (ship.license === 'cc-by-4.0') expect(line, file).toContain(CC_BY_4)
    }
  })

  // The page's map and shape lines are written out beside it, because the
  // shell cannot carry a manifest; what keeps them the manifests' is this.
  it('credits the maps and the shapes in their manifests’ own lines', () => {
    expect(linesOf('surface-maps')).toEqual(textures.attribution)
    expect(linesOf('shape-models')).toEqual(shapes.attribution)
  })

  it('owes no CC BY map its credit', () => {
    const lines = linesOf('surface-maps')
    const owed = textures.textures.filter((map) => map.license === 'cc-by-4.0')
    expect(owed.length).toBeGreaterThan(0)
    for (const map of owed) {
      // The line names the bodies its maps are of, and the licensor once; the
      // record names the licensor and then how to reach them.
      const licensor = map.credit.slice(0, map.credit.indexOf(' ('))
      const body = map.body.split('-')[0]!
      const line = lines.find(
        (candidate) =>
          candidate.includes(licensor) &&
          candidate.toLowerCase().includes(body),
      )
      expect(line, map.file).toBeDefined()
      expect(line, map.file).toContain(new URL(map.source).hostname)
      expect(line, map.file).toContain(CC_BY_4)
      expect(line, map.file).toContain('Modified:')
    }
  })

  /*
   * A public-domain map can still ask for a citation. USGS publishes these
   * five with the use constraint "Please cite authors", so each record and
   * each line names the authors as the product's page does, the reference the
   * page gives, and USGS as the publisher.
   */
  it('cites the authors of every map whose publisher asks for it', () => {
    const lines = linesOf('surface-maps')
    for (const [body, [authors, reference]] of Object.entries(CITED_MAPS)) {
      const record = textures.textures.find((map) => map.body === body)
      const line = lines.find((candidate) => names(candidate, body))
      expect(record?.license, body).toBe('public-domain')
      for (const credit of [record?.credit, line]) {
        expect(credit, body).toContain(authors)
        expect(credit, body).toContain(reference)
        expect(credit, body).toContain('USGS Astrogeology Science Center')
      }
    }
  })

  it('names every body it has a map of', () => {
    const lines = linesOf('surface-maps')
    const bodies = new Set(textures.textures.map((map) => map.body))
    expect(bodies.size).toBeGreaterThan(0)
    for (const body of bodies)
      expect(
        lines.some((line) => names(line, body)),
        body,
      ).toBe(true)
  })

  it('links an address in a credit without rewriting the credit', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.oneof(
            fc.string(),
            fc.webUrl(),
            fc.constantFrom(' ', '(', ')', '.', ', ', ' — '),
          ),
        ),
        (runs) => {
          const line = runs.join('')
          const parts = creditParts(line)
          expect(parts.map((part) => part.text).join('')).toBe(line)
          for (const { text, href } of parts) {
            if (href === null) continue
            expect(href).toBe(text)
            expect(href).toMatch(/^https?:\/\/\S*$/)
            expect(href).not.toMatch(/[.,;:]$/)
          }
        },
      ),
    )
    // A bracket belongs to the address that opened it, and to the sentence
    // otherwise.
    const station =
      'https://github.com/nasa/NASA-3D-Resources/tree/master/3D%20Models/International%20Space%20Station%20(ISS)%20(D)%20(IGOAL)'
    expect(creditParts(`From ${station}. Used.`)).toEqual([
      { text: 'From ', href: null },
      { text: station, href: station },
      { text: '. Used.', href: null },
    ])
    expect(creditParts(`CC BY 4.0 (${CC_BY_4}).`)).toEqual([
      { text: 'CC BY 4.0 (', href: null },
      { text: CC_BY_4, href: CC_BY_4 },
      { text: ').', href: null },
    ])
  })

  it('draws the account pages as pages of the menu, never as dialogs', () => {
    // Without an account provider they must say so, and must never render a
    // credential field that goes nowhere — people reuse passwords, and a form
    // that looks real is one they will type a real one into.
    for (const [path, page] of [
      [SIGN_IN, 'sign-in'],
      [SIGN_UP, 'sign-up'],
      [PROFILE, 'profile'],
    ] as const) {
      expect(at(path), path).toBe('')
      expect(isOverlayPath(path)).toBe(false)
      const markup = renderToStaticMarkup(
        createElement(
          MemoryRouter,
          { initialEntries: [path] },
          createElement(AccountPage, { page }),
        ),
      )
      expect(markup).toContain('no account provider configured')
      expect(markup).toContain('href="/"')
      expect(markup).not.toContain('type="password"')
      expect(markup).not.toContain('<form')
    }
  })

  it('handles an auth callback without leaving the code on screen', () => {
    // A code is a credential until it is redeemed. The page consumes the
    // parameters; it never prints them.
    const markup = at(`${AUTH_CALLBACK}?code=super-secret-authorization-code`)
    expect(markup).not.toContain('super-secret-authorization-code')
    expect(markup).toContain('Returning you')
  })

  it('shows a provider error, which is the only thing worth showing', () => {
    const markup = at(`${AUTH_CALLBACK}?error=access_denied`)
    expect(markup).toContain('access_denied')
    expect(markup).toContain('did not complete')
  })

  it('ignores a path it does not know rather than erroring', () => {
    // The URL is the only way to reach a page, so a typed one is a normal
    // event. The game behind it is unaffected and there is nothing to say.
    expect(at('/almanac/does-not-exist')).toBe('')
  })
})

/*
 * The background-location contract, as arithmetic.
 *
 * Only the pure half is reachable here — React Router does not serialize a
 * link's `state` into the anchor, so "every intra-dialog link carries the
 * background" has no observable in static markup and is checked by driving the
 * real app (`/drive`). What *is* checkable is the function everything else
 * agrees through, which is where the disagreement was.
 */
describe('the location a dialog is drawn over', () => {
  const location = (pathname: string, state?: unknown): Location =>
    ({
      pathname,
      search: '',
      hash: '',
      key: 'k',
      state: state ?? null,
    }) as Location

  it('resolves to the mode behind a dialog, not the dialog', () => {
    /*
     * The whole finding, as one assertion. `ModeRoutes` renders at the
     * background, so anything deriving "which mode is running" from the raw
     * pathname disagrees with the tree it is drawn over: from `/planetarium`,
     * opening `/settings` computed `menu` while `PlanetariumMode` was still
     * mounted. Over a cutscene the same disagreement unmounted the cinema
     * player, which stopped the scene, which remounted it — several times a
     * second.
     */
    const behind = location('/planetarium')
    const dialog = location(SETTINGS, { background: behind })
    expect(resolvedLocation(dialog)).toBe(behind)
    expect(modeForPath(resolvedLocation(dialog).pathname)).toBe('planetarium')
    expect(overlayBackground(dialog)).toBe(behind)
  })

  it('is the location itself on a cold load, which has nothing behind it', () => {
    // A fresh tab at `/settings` has no session behind it, and `menu` is the
    // honest answer rather than a fallback.
    const cold = location(SETTINGS)
    expect(resolvedLocation(cold)).toBe(cold)
    expect(overlayBackground(cold)).toBeNull()
    expect(modeForPath(resolvedLocation(cold).pathname)).toBe('menu')
  })

  it('survives history state written by something other than a link', () => {
    // `location.state` is whatever the history entry carries — a scroll
    // restoration key, a value from another app on the same origin, or null.
    for (const junk of [undefined, 42, 'planetarium', { background: null }]) {
      const odd = location('/cinema/tng-intro', junk)
      expect(resolvedLocation(odd)).toBe(odd)
      expect(modeForPath(resolvedLocation(odd).pathname)).toBe('cinema')
    }
  })
})

/*
 * The key `AnimatePresence` swaps dialogs on.
 *
 * The leak it exists to prevent is not reachable from Node — it needs a real
 * DOM, a compositor and an exit animation that completes. What *is* reachable
 * is the arithmetic that decides when a dialog re-enters at all, and that is the
 * half that regressed twice: once into a leaked pointer-blocking scrim, once
 * into the scene flashing dark on every settings tab.
 */
describe('the surface a dialog belongs to', () => {
  it('treats every settings section as one surface', () => {
    // A section change must not be an exit and an entrance. Two scrims
    // cross-fading stack to 91% and the scene visibly darkens.
    expect(overlaySurface(SETTINGS)).toBe(
      overlaySurface(settingsSection('camera')),
    )
    expect(overlaySurface(settingsSection('display'))).toBe(
      overlaySurface(settingsSection('controls')),
    )
  })

  it('keeps distinct dialogs distinct, so one replaces the other', () => {
    const surfaces = [ABOUT, KEYS, AUTH_CALLBACK, SETTINGS].map(overlaySurface)
    expect(new Set(surfaces).size).toBe(surfaces.length)
  })

  it('collapses every non-dialog path to the absence of one', () => {
    // The `null` fallback route's key. A mode is not a surface, and two modes
    // must not look like two different dialogs closing.
    for (const path of [
      HOME,
      '/play/solo',
      '/planetarium',
      '/cinema/tng-intro',
      SIGN_IN,
      SIGN_UP,
      PROFILE,
    ])
      expect(overlaySurface(path)).toBe('none')
  })

  it('pins the query keys that are part of the public surface', () => {
    /*
     * These two are read from outside the app as well as inside it —
     * `scripts/drive.mjs` sets `presentation` on every URL it navigates to, and
     * `workers` is how the pool-size table in `engine/browserWorker.ts` gets
     * re-run on a machine that doubts it. The driver imports `QUERY` rather
     * than spelling either by hand, so a rename moves both together; this pins
     * the *strings*, because they are also in prose, in the skill card and in
     * two plans, and none of those move with a rename.
     */
    expect(QUERY.presentation).toBe('presentation')
    expect(QUERY.workers).toBe('workers')
  })

  it('answers for a path it has never heard of without throwing', () => {
    // The URL is hand-typed here; `/settings` is a prefix of nothing else.
    expect(overlaySurface('/nonsense')).toBe('none')
    expect(overlaySurface('/')).toBe('none')
    expect(overlaySurface(SETTINGS + '/audio')).toBe(overlaySurface(SETTINGS))
  })
})
