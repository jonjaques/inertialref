import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { openSession } from '@inertialref/devtools'
import { engineStore } from '../state/engineStore.ts'
import {
  CAMERA_LENS,
  RENDER_LENS_FLARE,
  RENDER_PICTURE,
  RENDER_SENSOR,
  RENDER_THRUSTER_VARIATION,
  write,
  read,
} from '../state/preferences.ts'
import { LensSection } from './LensSection.tsx'
import type { DevContext } from './context.ts'
import { ErrorBoundary } from './ErrorBoundary.tsx'
import { GraphicsPanel } from './GraphicsPanel.tsx'
import { KeymapProvider } from '../input/KeymapProvider.tsx'
import { devPanels } from './registry.tsx'
import { TargetRow } from './TargetRow.tsx'
import { NavCluster } from './NavCluster.tsx'
import { formatSpeed } from './navCluster.ts'
import { type Connection, DISCONNECTED } from '../net/health.ts'
import { OUTPUT_PREFERENCES } from '../render/output.ts'
import { CLOUD_QUALITIES } from '../render/cloudQuality.ts'
import {
  PICTURE_AA,
  PICTURE_SCALES,
  PICTURE_SHARPNESS,
  PICTURE_LABELS,
} from '../render/picture.ts'
import { SHIP_IDS } from '../render/ships.ts'
import {
  GROUND_DETAILS,
  SEA_DETAILS,
  TERRAIN_DETAILS,
} from '../render/quality.ts'
import {
  lensForFov,
  CAMERA_MODES,
  ExposureMeter,
  histogram,
} from '@inertialref/rendering'
import { FOCAL_MAX, FOCAL_MIN } from './controls.ts'

/** Whether a slider thumb is named, through `aria-labelledby`, by this word on screen. */
function namedSlider(markup: string, label: string): boolean {
  const id = new RegExp(`id="([^"]+)"[^>]*>${label}<`).exec(markup)?.[1]
  return (
    id !== undefined &&
    new RegExp(`role="slider"[^>]*aria-labelledby="${id}"`).test(markup)
  )
}

/**
 * Every switch and slider thumb in the markup that has no accessible name.
 *
 * The static half of the shell plan's name audit: a control counts as named
 * when it carries a non-empty `aria-label`, or an `aria-labelledby` whose every
 * id is an element in the same markup. What a browser computes from that — and
 * whether the referenced text is the word on screen — is the live audit's.
 */
function unnamedControls(markup: string): string[] {
  const ids = new Set(
    Array.from(markup.matchAll(/ id="([^"]+)"/g), (m) => m[1]),
  )
  return Array.from(
    markup.matchAll(/<[a-z]+ [^>]*role="(?:switch|slider)"[^>]*>/g),
    (m) => m[0],
  ).filter((tag) => {
    if (/aria-label="[^"]+"/.test(tag)) return false
    const labeledBy = /aria-labelledby="([^"]+)"/.exec(tag)?.[1]
    return (
      labeledBy === undefined ||
      !labeledBy.split(' ').every((id) => ids.has(id))
    )
  })
}

// Static markup is the DOM-free renderer for these mounted client instruments.
// Their saved preferences and published engine samples belong after hydration;
// state/hydration.test.ts separately verifies the server's default preferences.
vi.mock('../state/hydration.ts', () => ({ useHydrated: () => true }))

/*
 * A smoke test for the author's instruments, in Node, with no DOM.
 *
 * It exists because the alternative is no test at all: vitest deliberately runs
 * without a browser environment, so nothing else in this repository would
 * notice a panel that throws on its first render. Static markup is enough to
 * catch that — and to prove the panel is reading a real `HarnessStatus` and a
 * real target listing rather than props somebody hand-wrote to match.
 *
 * It says nothing about layout, and cannot: what it asserts is that the thing
 * renders and that the names in it came from the universe.
 *
 * These were five tabs in one dock and are now six panels in a workspace, so
 * the test goes through `devPanels` rather than through a component: the
 * registry is what `App` actually hands to a mode, and rendering a panel by
 * importing its component directly would prove nothing about whether it is
 * reachable.
 */

/** The context every instrument reads, minus whatever a test varies. */
function devContext(
  harness: unknown,
  overrides: Partial<DevContext> = {},
): DevContext {
  return {
    // The panels only ever reach the harness through the engine. Typing this
    // as the engine would be a lie about what is exercised, so the cast is
    // confined to one line with this comment on it.
    engine: { harness } as never,
    render: {
      preference: 'auto',
      output: null,
      onPreference: () => {},
    },
    connection: DISCONNECTED,
    onCheckConnection: () => {},
    commands: {
      togglePause: () => {},
      warp: () => {},
      realTime: () => {},
      walkingPace: () => false,
      toggleAssist: () => {},
      killRotation: () => {},
      save: () => {},
      load: () => {},
    },
    onNotice: () => {},
    ...overrides,
  }
}

/**
 * One instrument's body, rendered.
 *
 * Through the registry rather than by importing the component, because the
 * registry is what `App` actually hands a mode — a panel that renders perfectly
 * and is not in the list is a panel nobody can open. A missing id throws rather
 * than returning empty markup, so a renamed panel fails here instead of quietly
 * making every assertion below vacuous.
 *
 * No `ErrorBoundary` around it, deliberately: a boundary here would catch the
 * throw this test exists to see and report it as markup that merely fails an
 * assertion, with the stack gone.
 */
function panelMarkup(context: DevContext, id: string): string {
  const panel = devPanels(context).find((entry) => entry.id === id)
  if (panel === undefined) throw new Error(`no ${id} panel in the registry`)
  // Inside the provider, because a panel that prints a key reads the live
  // binding for it — the same tree `main.tsx` builds.
  return renderToStaticMarkup(
    createElement(
      MemoryRouter,
      null,
      createElement(
        KeymapProvider,
        null,
        createElement('div', null, panel.render()),
      ),
    ),
  )
}

describe('the author’s instruments', () => {
  // The live panels subscribe to the sampler's store rather than taking the
  // status as a prop, so a test that wants one showing data publishes a sample
  // the way `startEngineSampler` would — and clears it, so the tests that
  // assert the pre-first-frame rendering keep meaning what they say.
  afterEach(() => {
    engineStore.setState({ status: null, exposure: null })
    write(RENDER_SENSOR, RENDER_SENSOR.initial)
    write(RENDER_PICTURE, RENDER_PICTURE.initial)
  })

  it('renders the universe it is pointed at', () => {
    const session = openSession({ seed: 'inertialref', workers: null })
    const ir = session.harness

    engineStore.setState({ status: ir.status() })
    const markup = panelMarkup(devContext(ir), 'telemetry')

    // The overlay's whole justification is that the invisible state is visible.
    expect(markup).toContain(ir.status().world.stateHash)
    expect(markup).toContain('Debug One')
    expect(markup).toContain(session.system.name)
    session.dispose()
  })

  it('offers one panel per instrument, each with a pane to open into', () => {
    /*
     * What the tab strip used to assert, restated against the thing that
     * replaced it. A tablist could only be wrong about which of five was
     * showing; a registry can be wrong in the two ways that actually strand a
     * readout — a duplicate id, which makes `normalizeLayout` drop one of them
     * silently, and a zone that is not a pane, which puts a panel somewhere
     * with no drop target and no way back.
     */
    const session = openSession({ seed: 'inertialref', workers: null })
    const panels = devPanels(devContext(session.harness))

    const ids = panels.map((panel) => panel.id)
    expect(new Set(ids).size).toBe(ids.length)
    // No `navigate` any more, and its absence is a claim rather than an
    // omission. It was two things under one title: the product's navigation,
    // filed under the author's instruments, plus three sections nobody but the
    // author presses. Going places is the Catalog, which every mode's
    // workspace carries; the three are a Harness section on `controls`.
    expect(ids).not.toContain('navigate')
    expect(ids).toContain('controls')
    expect(ids).toContain('perf')
    for (const panel of panels) {
      expect(['left', 'right']).toContain(panel.zone)
      // The menu is icon-only, so the hint is the panel's name to anyone who
      // cannot see the glyph. An empty one is an unlabeled button.
      expect(panel.hint.length).toBeGreaterThan(0)
    }
    session.dispose()
  })

  it('reports being unable to reach a server without making it an error', () => {
    // The offline path is the normal one (docs/design/modes.md), so the overlay
    // has to state it plainly and the panel has to render it before the first
    // frame — which is exactly when a player on a plane will be looking.
    const offline: Connection = {
      state: 'unreachable',
      detail: 'Failed to fetch',
      health: null,
      drift: [],
      checkedAt: null,
      failures: 3,
    }
    const markup = panelMarkup(
      devContext(null, { connection: offline }),
      'telemetry',
    )
    expect(markup).toContain('no server')
    expect(markup).toContain('Failed to fetch')
    expect(markup).toContain('3 failed checks')
    expect(markup).toContain('the game does not need any of this')
    // The client build is half of "am I running the code I think I am"; the
    // other half only exists once a server has answered.
    expect(markup).toContain('Client Build')
  })

  it('renders the harness verbs without a world to poll yet', () => {
    // The first paint happens before the status poll has fired once. A panel
    // that only renders once it has data is a panel that crashes on load.
    const session = openSession({ seed: 'inertialref', workers: null })
    const markup = panelMarkup(devContext(session.harness), 'controls')
    // Scenario buttons come from the harness, not from a list written twice —
    // the claim the deleted Navigate panel made and this section inherits.
    for (const name of session.harness.scenarios())
      expect(markup).toContain(name)
    expect(markup).toContain('Self Test')
    session.dispose()
  })

  it('leaves every truncated readout recoverable', () => {
    /*
     * A pane is 19rem wide and a state hash, a frame chain and a canonical
     * coordinate are none of them 19rem long, so the rows that carry the
     * invisible state are exactly the rows that truncate. A value you can
     * neither read nor hover is a value the panel is not actually showing,
     * which is the one thing these readouts exist to avoid.
     */
    const session = openSession({ seed: 'inertialref', workers: null })
    const status = session.harness.status()
    engineStore.setState({ status })
    const markup = panelMarkup(devContext(session.harness), 'telemetry')
    expect(markup).toContain(`title="${status.world.stateHash}"`)
    session.dispose()
  })

  it('puts the clock, the attitude helpers and the save slot on one panel', () => {
    /*
     * The transport strip was a band under the dock's header that stayed on
     * screen whichever tab was showing. With no tabs there is nothing for it to
     * stay on screen over, so it is a panel — and the thing worth asserting is
     * that nothing was dropped on the way, because each of these is a verb with
     * a key binding it duplicates.
     */
    const session = openSession({ seed: 'inertialref', workers: null })
    const markup = panelMarkup(devContext(session.harness), 'controls')
    // Title case in the source, because `type-label` and `type-heading` carry
    // the `text-transform` and the strings have to read as language wherever
    // the CSS is not — a `title`, an `aria-label`, a copied string.
    for (const verb of ['Pause', 'Flight Assist', 'Stop Spin', 'Save', 'Load'])
      expect(markup).toContain(verb)
    // And the key beside each of them is the *live* binding, read from the
    // keymap. A key named as a string literal in a tooltip is a binding the
    // editor cannot move.
    expect(markup).toContain('title="Pause the simulated clock · Space"')
    session.dispose()
  })

  it('renders the graphics and camera panels with their controls', () => {
    /*
     * These two are pure controls over preferences, so the whole test is that
     * they render and show what the registry holds — written here through the
     * registry's own non-React path, which is what an import uses.
     *
     * Asserted through the ARIA state rather than through visible text, and
     * that is not a preference: the switch used to write the words `on` and
     * `off` beside the label, and `expect(graphics).toContain('off')` went on
     * passing after it stopped — because `off` is also one of the three
     * anti-aliasing levels, printed a few nodes away. A test that cannot fail
     * is worse than no test, so it now names the control it means.
     */
    write(RENDER_LENS_FLARE, false)
    write(RENDER_THRUSTER_VARIATION, false)
    const graphics = renderToStaticMarkup(
      createElement(GraphicsPanel, {
        render: {
          preference: 'auto' as const,
          output: null,
          onPreference: () => {},
        },
        onNotice: () => {},
      }),
    )
    write(RENDER_LENS_FLARE, RENDER_LENS_FLARE.initial)
    write(RENDER_THRUSTER_VARIATION, RENDER_THRUSTER_VARIATION.initial)
    expect(graphics).toContain('Lens flare')
    const variation = graphics
      .split('<label')
      .find((row) => row.includes('Thruster variation'))
    expect(variation).toContain('role="switch" aria-checked="false"')
    expect(variation).toContain(
      'Uneven valve timing and tiny settling puffs. Visual only.',
    )
    expect(graphics).toContain('Volumetric clouds')
    const clouds = graphics
      .split('<label')
      .find((row) => row.includes('Volumetric clouds'))
    expect(clouds).toContain('role="switch" aria-checked="true"')
    expect(graphics.match(/role="switch"/g)).toHaveLength(4)
    expect(graphics).toMatch(/role="switch" aria-checked="false"/)
    expect(graphics).toMatch(/role="switch" aria-checked="true"/)
    const quality = graphics
      .split('aria-label="Cloud quality"')[1]
      ?.split('</div>')[0]
    expect(quality?.match(/role="radio"/g)).toHaveLength(CLOUD_QUALITIES.length)
    expect(quality).toMatch(/aria-checked="true"[^>]*>High</)
    expect(graphics.match(/role="radiogroup"/g)).toHaveLength(9)
    expect(graphics.match(/role="radio"/g)).toHaveLength(
      SHIP_IDS.length +
        CLOUD_QUALITIES.length +
        PICTURE_AA.length +
        PICTURE_SCALES.length +
        PICTURE_SHARPNESS.length +
        OUTPUT_PREFERENCES.length +
        TERRAIN_DETAILS.length +
        GROUND_DETAILS.length +
        SEA_DETAILS.length,
    )
    // One checked per group.
    expect(graphics.match(/role="radio" aria-checked="true"/g)).toHaveLength(9)
    expect(graphics).toMatch(/aria-checked="true"[^>]*>MSAA</)
    for (const labels of Object.values(PICTURE_LABELS))
      for (const label of Object.values(labels))
        expect(graphics).toContain(`>${label}<`)
    // The extended-range override moved here from the transport strip. It is a
    // rendering preference and this is the rendering panel.
    for (const preference of OUTPUT_PREFERENCES)
      expect(graphics).toContain(`>${preference}<`)
    expect(graphics).toMatch(/aria-checked="true"[^>]*>auto</)
    // `auto` is the one state whose resolved answer can disagree with it, and
    // saying which way it went is the whole reason the override exists. With
    // no renderer yet there is nothing to report, so the line is absent rather
    // than reading "auto → null".
    expect(graphics).not.toContain('auto →')

    write(CAMERA_LENS, lensForFov(42))
    const camera = renderToStaticMarkup(
      createElement(KeymapProvider, null, createElement(LensSection)),
    )
    write(CAMERA_LENS, CAMERA_LENS.initial)
    // The lens section, which the planetarium's Camera panel and
    // `/settings/camera` both draw — one component, because the lens is a
    // persisted preference and two sets of sliders for one preference is how a
    // build ends up with two that disagree.
    //
    // The focal length is what it is about, and the angle rides beside it —
    // 42° is 31.3 mm on the 24 mm gauge.
    expect(camera).toContain('31.3 mm')
    expect(camera).toContain('42°')
    expect(camera).toContain('Reset')
    expect(camera.match(/role="radio"/g)).toHaveLength(CAMERA_MODES.length)
    expect(camera).toContain('aria-label="Camera mode"')
    expect(camera).not.toContain('aria-label="Peak luminance"')
    // All four channels are drawn, not just the focal length: an aperture the
    // depth-of-field readout depends on and no control for it is a readout
    // nobody can move.
    for (const channel of ['Focal length', 'Zoom', 'Aperture', 'Focus'])
      expect(camera).toContain(channel)
    // The travel is the scrub, not the value — a logarithmic slider whose
    // `aria` range was the millimeters would announce a position it does not
    // hold. `FOCAL_MIN`/`FOCAL_MAX` are the ends it maps onto.
    expect(camera).toContain('aria-valuemin="0"')
    expect(camera).toContain('aria-valuemax="1000"')
    expect(FOCAL_MIN).toBeCloseTo(8.4, 1)
    expect(FOCAL_MAX).toBeCloseTo(120.22, 1)
  })

  it('explains unavailable reconstruction choices on WebGL and prints actual pixels', () => {
    write(RENDER_PICTURE, {
      aa: 'temporal',
      scale: 'quality',
      sharpness: 'standard',
    })
    const graphics = renderToStaticMarkup(
      createElement(GraphicsPanel, {
        render: {
          preference: 'standard',
          output: {
            backend: 'webgl',
            mode: 'standard',
            preference: 'standard',
            headroom: 1,
            capability: {
              webgpu: false,
              core: false,
              dynamicRangeHigh: false,
              extendedCanvas: false,
            },
          },
          displaySize: { width: 1600, height: 900 },
          onPreference: () => {},
        },
        onNotice: () => {},
      }),
    )
    expect(graphics).toContain('Draws 1600×900 for a 1600×900 display.')
    expect(graphics).toContain('Temporal needs WebGPU.')
    const temporal = graphics.match(
      /<button[^>]*title="Needs WebGPU"[^>]*>Temporal<\/button>/,
    )?.[0]
    expect(temporal).toContain('disabled=""')
    for (const label of [
      'Quality',
      'Balanced',
      'Performance',
      'Ultra performance',
    ]) {
      const button = graphics.match(
        new RegExp(`<button[^>]*title="Needs WebGPU"[^>]*>${label}<\\/button>`),
      )?.[0]
      expect(button).toContain('disabled=""')
    }
    expect(read(RENDER_PICTURE)).toEqual({
      aa: 'temporal',
      scale: 'quality',
      sharpness: 'standard',
    })
    write(RENDER_PICTURE, RENDER_PICTURE.initial)
  })

  it('shows the URL picture and its integer render size without storing it', () => {
    const picture = {
      aa: 'temporal',
      scale: 'quality',
      sharpness: 'crisp',
    } as const
    const graphics = renderToStaticMarkup(
      createElement(GraphicsPanel, {
        render: {
          preference: 'standard',
          output: null,
          displaySize: { width: 1600, height: 900 },
          pictureOverride: picture,
          onPreference: () => {},
        },
        onNotice: () => {},
      }),
    )
    expect(graphics).toContain('Draws 1066×600 for a 1600×900 display.')
    expect(graphics).toContain(
      'The page link sets this picture for this visit.',
    )
    const pictureButtons =
      graphics.match(/<button[^>]*title="Set by the page link"[^>]*>/g) ?? []
    expect(pictureButtons).toHaveLength(
      PICTURE_AA.length + PICTURE_SCALES.length + PICTURE_SHARPNESS.length,
    )
    for (const button of pictureButtons) expect(button).toContain('disabled=""')
    expect(read(RENDER_PICTURE)).toEqual(RENDER_PICTURE.initial)
  })

  it('refuses reduced scales and sharpening for supersampling', () => {
    write(RENDER_PICTURE, { ...RENDER_PICTURE.initial, aa: 'supersample' })
    const graphics = renderToStaticMarkup(
      createElement(GraphicsPanel, {
        render: {
          preference: 'standard',
          output: null,
          displaySize: { width: 1600, height: 900 },
          onPreference: () => {},
        },
        onNotice: () => {},
      }),
    )
    expect(graphics).toContain('Draws 3200×1800 for a 1600×900 display.')
    const reduced =
      graphics.match(
        /<button[^>]*title="Supersampling uses native scale"[^>]*>/g,
      ) ?? []
    expect(reduced).toHaveLength(PICTURE_SCALES.length - 1)
    for (const button of reduced) expect(button).toContain('disabled=""')
    const sharpening =
      graphics.match(
        /<button[^>]*title="Choose temporal anti-aliasing or a reduced render scale"[^>]*>/g,
      ) ?? []
    expect(sharpening).toHaveLength(PICTURE_SHARPNESS.length)
    for (const button of sharpening) expect(button).toContain('disabled=""')
  })

  it.each(CAMERA_MODES)('shows the controls for the %s camera', (mode) => {
    write(RENDER_SENSOR, { ...RENDER_SENSOR.initial, mode })
    const markup = renderToStaticMarkup(
      createElement(KeymapProvider, null, createElement(LensSection)),
    )
    expect(namedSlider(markup, 'Shutter')).toBe(mode === 'manual')
    expect(namedSlider(markup, 'Gain')).toBe(mode === 'manual')
    expect(markup.includes('aria-label="Exposure compensation"')).toBe(
      mode === 'automatic',
    )
    // The comfort clamps are the person's, on the display page, in every
    // mode — never the lens's, where a second slider would be a second writer
    // of a value the display page restores.
    expect(markup.includes('aria-label="Adaptation rate"')).toBe(false)
    expect(markup).toContain('aria-label="White balance"')
  })

  it.each(CAMERA_MODES)(
    'keeps the comfort clamps on the display page in the %s camera',
    (mode) => {
      write(RENDER_SENSOR, { ...RENDER_SENSOR.initial, mode })
      const markup = renderToStaticMarkup(
        createElement(GraphicsPanel, {
          render: {
            preference: 'auto' as const,
            output: null,
            onPreference: () => {},
          },
          onNotice: () => {},
        }),
      )
      write(RENDER_SENSOR, RENDER_SENSOR.initial)
      // Drawn and live in every mode: a person sets their protection before
      // choosing the mode it applies in — from the menu there is no mode to
      // choose — and the line says when it applies.
      for (const label of ['Adaptation rate', 'Bright range', 'Dark range']) {
        const thumb = new RegExp(
          `<span[^>]*role="slider"[^>]*aria-label="${label}"[^>]*>`,
        ).exec(markup)?.[0]
        expect(thumb, label).toBeDefined()
        expect(thumb?.includes('data-disabled'), label).toBe(false)
      }
      expect(markup.includes('These apply in the automatic camera mode')).toBe(
        mode !== 'automatic',
      )
      // The peak is drawn whatever the output, and live only with headroom to
      // cap: hidden, a changed peak was a value the page's restore counted
      // while no row showed it. With no renderer yet there is no headroom.
      const peak =
        /<span[^>]*role="slider"[^>]*aria-label="Peak luminance"[^>]*>/.exec(
          markup,
        )?.[0]
      expect(peak).toBeDefined()
      expect(peak?.includes('data-disabled')).toBe(true)
    },
  )

  it('names every switch and slider thumb in the graphics and lens panels', () => {
    write(RENDER_SENSOR, { ...RENDER_SENSOR.initial, mode: 'manual' })
    const markup =
      renderToStaticMarkup(
        createElement(GraphicsPanel, {
          render: {
            preference: 'auto' as const,
            output: null,
            onPreference: () => {},
          },
          onNotice: () => {},
        }),
      ) +
      renderToStaticMarkup(
        createElement(KeymapProvider, null, createElement(LensSection)),
      )
    // Radix renders the name on the root span unless `components/ui/slider.tsx`
    // moves it, so a thumb with no name is the regression this catches.
    expect(markup.match(/role="switch"/g)?.length).toBeGreaterThan(0)
    expect(markup.match(/role="slider"/g)?.length).toBeGreaterThan(0)
    expect(unnamedControls(markup)).toEqual([])
    // A switch is named by its label alone; the sentence under it describes.
    const flare = markup
      .split('<label')
      .find((row) => row.includes('Lens flare'))
    const labelId = /id="([^"]+)"[^>]*>Lens flare</.exec(flare ?? '')?.[1]
    expect(flare).toContain(`aria-labelledby="${labelId}"`)
  })

  it('explains unavailable Automatic and exposes its manual fallback controls', () => {
    write(RENDER_SENSOR, { ...RENDER_SENSOR.initial, mode: 'automatic' })
    const exposure = new ExposureMeter().update(
      CAMERA_LENS.initial,
      { ...RENDER_SENSOR.initial, mode: 'manual' },
      0,
    )
    engineStore.setState({
      exposure: {
        ...exposure,
        requestedMode: 'automatic',
        automaticAvailable: false,
      },
    })
    const markup = renderToStaticMarkup(
      createElement(KeymapProvider, null, createElement(LensSection)),
    )
    expect(markup).toContain('Automatic needs WebGPU')
    expect(markup).toContain('Use manual')
    expect(namedSlider(markup, 'Shutter')).toBe(true)
    expect(namedSlider(markup, 'Gain')).toBe(true)
    expect(markup).not.toContain('aria-label="Adaptation rate"')
  })

  it('labels Automatic calibration, a measured exposure, hold, and a reset truthfully', () => {
    const settings = { ...RENDER_SENSOR.initial, mode: 'automatic' as const }
    write(RENDER_SENSOR, settings)
    const meter = new ExposureMeter()
    const renderExposure = (time: number, expected: string) => {
      engineStore.setState({
        exposure: meter.update(CAMERA_LENS.initial, settings, time),
      })
      const markup = renderToStaticMarkup(
        createElement(KeymapProvider, null, createElement(LensSection)),
      )
      expect(markup).toContain(`· ${expected}`)
    }
    renderExposure(0, 'Calibrating')
    meter.measure(histogram([0.3]), 1, CAMERA_LENS.initial, settings)
    renderExposure(1, 'Metered')
    write(RENDER_SENSOR, { ...settings, rate: 0 })
    renderExposure(1, 'Held')
    write(RENDER_SENSOR, settings)
    meter.reset()
    renderExposure(1, 'Calibrating')
  })

  it('reports an authored photographic exposure over an Enhanced preference', () => {
    engineStore.setState({
      exposure: new ExposureMeter().update(
        CAMERA_LENS.initial,
        RENDER_SENSOR.initial,
        0,
        1,
      ),
    })
    const markup = renderToStaticMarkup(
      createElement(KeymapProvider, null, createElement(LensSection)),
    )
    expect(markup).toContain('· Authored')
    expect(markup).not.toContain('title="HDR composite"')
  })

  it('renders every destination the harness offers', () => {
    const session = openSession({ seed: 'inertialref', workers: null })
    const targets = session.harness.targets({ lightYears: 6 })

    const markup = targets
      .map((target) =>
        renderToStaticMarkup(
          createElement(TargetRow, {
            target,
            selected: false,
            onSelect: () => {},
          }),
        ),
      )
      .join('')
    // React escapes text for the markup, and one of the nearest stars is
    // Barnard's — the apostrophe arrives as an entity.
    const text = markup.replaceAll('&#x27;', "'")

    for (const target of targets) {
      expect(text).toContain(target.name)
      expect(text).toContain(target.distanceText)
    }
    // The listing is a tree, and a tree that renders flat is a listing you
    // cannot read: a moon must be indented further than the planet it orbits.
    expect(text).toContain('pl-7')
    session.dispose()
  })

  it('gives a destination row its name and address to hover', () => {
    const session = openSession({ seed: 'inertialref', workers: null })
    const target = session.harness.targets({ lightYears: 6 })[0]
    if (target === undefined) throw new Error('the survey found nothing')
    const markup = renderToStaticMarkup(
      createElement(TargetRow, { target, selected: false, onSelect: () => {} }),
    )
    expect(markup.replaceAll('&#x27;', "'")).toContain(
      `title="${target.name} · ${target.address}"`,
    )
    session.dispose()
  })

  it('turns a thrown non-Error into something a panel can print', () => {
    // A boundary's whole value is that it renders instead of the tree, and
    // `throw 'boom'` is legal JavaScript that would otherwise reach
    // `error.message` as undefined and render an empty fallback.
    expect(ErrorBoundary.getDerivedStateFromError('boom').error.message).toBe(
      'boom',
    )
    expect(
      ErrorBoundary.getDerivedStateFromError(new RangeError('out')).error
        .message,
    ).toBe('out')
  })
})

describe('the navigation cluster', () => {
  afterEach(() => engineStore.setState({ status: null }))

  it('renders the ship’s figures from a real status', () => {
    const session = openSession({ seed: 'inertialref', workers: null })
    const ir = session.harness
    const status = ir.status()
    engineStore.setState({ status })
    // The ball reads the scene in an animation frame, which static markup
    // never runs; what this proves is that the readouts around it come from
    // the same status the strip reads, and that nothing throws on the way.
    const markup = renderToStaticMarkup(
      createElement(
        KeymapProvider,
        null,
        createElement(NavCluster, {
          engine: { harness: ir, scene: () => null } as never,
          onNotice: () => {},
        }),
      ),
    )
    expect(markup).toContain('Attitude indicator')
    expect(markup).toContain(formatSpeed(status.player?.localSpeed ?? null))
    expect(markup).toContain('Thrusters')
    expect(markup).toContain('Cut')
    session.dispose()
  })

  it('draws nothing before the first sample lands', () => {
    const session = openSession({ seed: 'inertialref', workers: null })
    const markup = renderToStaticMarkup(
      createElement(
        KeymapProvider,
        null,
        createElement(NavCluster, {
          engine: { harness: session.harness, scene: () => null } as never,
          onNotice: () => {},
        }),
      ),
    )
    expect(markup).toBe('')
    session.dispose()
  })
})
