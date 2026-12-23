/*
 * The editorial table: which document belongs where, in what order, under
 * what name, and what the masthead is looking at while you read it.
 *
 * Separate from `routes.mjs` because the two answer different questions and
 * only one of them is mechanical. A route is derived from a path and cannot be
 * argued with; a *wing* is a judgement about who is reading and what they came
 * for — `getting-started.md` lives in `docs/guides/` and belongs at the top of
 * the first wing, because somebody who has never run this needs it before they
 * need anything about how the repository is organized.
 *
 * A page listed here is a page in the site. A markdown file under `docs/` that
 * is not listed is a file the build reports and does not publish, which is the
 * only way a new document can be added without silently ending up nowhere —
 * `build.mjs` fails on an unlisted file rather than guessing a wing for it.
 *
 * The plans are deliberately not here. They live in `design/`, outside the
 * published tree, because a plan describes what is not built yet and a reader
 * who reaches a documentation site expects the system to already behave the way
 * the page says. `docs/` is the finished account; `design/` is the working one.
 *
 * ## The masthead is looking at something real
 *
 * Each wing carries a framing: an address in the live simulation, the phase
 * angle to solve the camera against, and how far the swing is rolled out of the
 * star's plane. The scene above a documentation page is the same engine the
 * documentation is about, framed on a real body, and the strip says which body.
 * That is the one thing this project can put at the top of a page that a
 * screenshot cannot fake, and it costs a table.
 *
 * **The numbers are for a band, not for a frame, and that is why they look
 * wrong.** The observatory centers its subject in the whole canvas, and the
 * masthead is the top three hundred pixels of it — so a framing that fills half
 * the frame puts the entire body behind the reading plate, and what is left in
 * the band is the dark cap of a disk nobody can see. `fill` above 1 is the
 * answer: the body overfills the canvas, the band cuts a slice out of it near
 * the top, and what lands in that slice is a limb, an atmosphere and a
 * terminator rather than the top of a circle.
 *
 * The tilts are **negative**, which is the other half. Tilt rolls the camera
 * out of the star's plane, so a positive one puts the camera above it and the
 * lit face below — behind the plate. Negative, the star is above the camera and
 * the light falls on the part of the body the band actually shows. Measured at
 * 1600x900: at `+14` the arc across the masthead is Earth's night side, at
 * `-30` it is the terminator with the sun in frame beside it.
 *
 * The bodies are chosen, not cycled. `b:2` is Earth — the front door's own
 * subject, so arriving at the documentation from the menu is a continuation
 * rather than a cut. `b:5` is Saturn, whose rings are the clearest picture of
 * structure this system can draw. `b:3` is Mars, which is somewhere you would
 * go. `b:4` is Jupiter. `s:SOL` is the star itself, over the reference.
 */

import { readdir } from 'node:fs/promises'
import { join } from 'node:path'

import { DOCS } from './routes.mjs'

/** @typedef {{ address: string, phase: number, tilt: number, fill: number }} Framing */

export const WINGS = [
  {
    id: 'start',
    label: 'Start Here',
    blurb: 'What this is, what it is for, and how to run it.',
    framing: { address: 's:SOL/b:2', phase: -135, tilt: -30, fill: 2.2 },
    groups: [
      {
        label: null,
        pages: [
          ['docs/README.md', 'Overview', 'Documentation'],
          'docs/vision.md',
          'docs/architecture.md',
          ['docs/guides/getting-started.md', 'Getting Started'],
          'docs/roadmap.md',
          'docs/spikes.md',
          'docs/glossary.md',
        ],
      },
    ],
  },
  {
    id: 'concepts',
    label: 'Concepts',
    blurb:
      'The mechanisms that carry the architecture, and the decisions underneath them.',
    framing: { address: 's:SOL/b:5', phase: -122, tilt: -26, fill: 1.5 },
    groups: [
      {
        label: 'Mechanisms',
        pages: [
          'docs/concepts/coordinates.md',
          'docs/concepts/frames.md',
          'docs/concepts/determinism.md',
          'docs/concepts/identity.md',
          'docs/concepts/time.md',
          'docs/concepts/rendering.md',
          'docs/concepts/streaming.md',
          'docs/concepts/workers.md',
          'docs/concepts/persistence.md',
          'docs/concepts/observability.md',
        ],
      },
      {
        label: 'Decision Records',
        pages: [
          ['docs/adr/README.md', 'All Records'],
          ['docs/adr/0001-universe-coordinates.md', 'Universe Coordinates'],
          ['docs/adr/0002-reference-frames.md', 'Reference Frames'],
          ['docs/adr/0003-render-coordinates.md', 'Render Coordinates'],
          ['docs/adr/0004-entity-addressing.md', 'Entity Addressing'],
          ['docs/adr/0005-procedural-seeds.md', 'Procedural Seeds'],
          ['docs/adr/0006-simulation-clock.md', 'The Simulation Clock'],
          ['docs/adr/0007-persistence.md', 'Persistence'],
          ['docs/adr/0008-multiplayer-partitions.md', 'Multiplayer Partitions'],
          ['docs/adr/0009-issue-ordinal-addressing.md', 'Issue Ordinals'],
          ['docs/adr/0010-cinematic-director.md', 'The Cinematic Director'],
          ['docs/adr/0011-application-shell-and-modes.md', 'Shell and Modes'],
          ['docs/adr/0012-dockable-panels.md', 'Dockable Panels'],
          ['docs/adr/0013-measured-figures.md', 'Measured Figures'],
          [
            'docs/adr/0014-the-record-with-holes-in-it.md',
            'Holes in the Record',
          ],
          ['docs/adr/0015-terrain-level-of-detail.md', 'Terrain Detail'],
          ['docs/adr/0016-documentation-as-a-mode.md', 'Documentation'],
          ['docs/adr/0017-the-lens.md', 'The Lens'],
          ['docs/adr/0018-the-instrument.md', 'The Instrument'],
          ['docs/adr/0019-the-geology.md', 'The Geology'],
          ['docs/adr/0020-the-face.md', 'The Face'],
          ['docs/adr/0021-the-ground.md', 'The Ground'],
          ['docs/adr/0022-the-timeline.md', 'The Timeline'],
          ['docs/adr/0023-the-gpu-producer.md', 'The GPU Producer'],
          ['docs/adr/0024-the-type-system.md', 'The Type System'],
          ['docs/adr/0025-the-rails.md', 'The Rails'],
          ['docs/adr/0026-the-liquid.md', 'The Liquid'],
          ['docs/adr/0027-the-rings.md', 'The Rings'],
          ['docs/adr/0028-client-tasks.md', 'Client Tasks'],
          ['docs/adr/0029-the-sensor-spine.md', 'The Sensor Spine'],
          ['docs/adr/0030-three-r185.md', 'three r185'],
          ['docs/adr/0031-the-sensor-response.md', 'The sensor response'],
          ['docs/adr/0032-the-stellar-field.md', 'The stellar field'],
          [
            'docs/adr/0033-presets-hold-a-photographic-instant.md',
            'Portable presets',
          ],
          ['docs/adr/0034-the-drop.md', 'The drop'],
          ['docs/adr/0035-searching-the-volume.md', 'Searching the volume'],
          [
            'docs/adr/0036-the-pointer-holds-the-rope.md',
            'The pointer holds the rope',
          ],
          ['docs/adr/0037-the-enhanced-camera.md', 'The Enhanced camera'],
          [
            'docs/adr/0038-the-stars-and-the-diffuse-sky.md',
            'Stars and diffuse sky',
          ],
          [
            'docs/adr/0039-the-shell-before-the-scene.md',
            'The shell before the scene',
          ],
          [
            'docs/adr/0040-structures-keep-a-body-fixed-anchor.md',
            'Body-fixed structures',
          ],
          [
            'docs/adr/0041-the-guide-requests-the-view.md',
            'The Planetarium guide',
          ],
          [
            'docs/adr/0042-the-guide-speaks-in-one-voice.md',
            'The guide in one voice',
          ],
          ['docs/adr/0043-the-rivers-drain.md', 'The rivers drain'],
          [
            'docs/adr/0044-the-sensor-reconstructs-the-display.md',
            'The reconstructed display',
          ],
          [
            'docs/adr/0045-generated-terrain-is-a-disposable-cache.md',
            'The disposable terrain cache',
          ],
          [
            'docs/adr/0046-the-check-is-a-graph-and-the-pictures-are-the-fixture.md',
            'The check is a graph',
          ],
          [
            'docs/adr/0047-the-character-walks-in-a-body-fixed-frame.md',
            'The character walks',
          ],
          [
            'docs/adr/0048-accounts-are-clerks-and-the-worker-decides-who-is-asking.md',
            'Accounts are Clerk’s',
          ],
          [
            'docs/adr/0051-a-rock-stands-on-the-drawn-ground.md',
            'The rock and the deposit read the drawn level',
          ],
          [
            'docs/adr/0052-the-sea-mirrors-the-land.md',
            'The sea mirrors the land',
          ],
          [
            'docs/adr/0053-the-ground-erodes-and-the-macro-band-never-repeats.md',
            'The ground erodes',
          ],
          [
            'docs/adr/0055-a-long-lens-refines-what-its-frame-can-reach.md',
            'A long lens',
          ],
          [
            'docs/adr/0056-the-air-is-measured-and-its-gain-is-pi.md',
            'The air is measured',
          ],
          [
            'docs/adr/0057-a-gamepad-is-a-second-binding-on-every-action.md',
            'The gamepad',
          ],
          [
            'docs/adr/0058-settings-hold-the-person-and-the-viewport-holds-its-instrument.md',
            'Settings and the viewport',
          ],
          [
            'docs/adr/0059-the-planetarium-plays-music-anyone-may-share.md',
            'The soundtrack',
          ],
          [
            'docs/adr/0060-a-station-is-an-orbital-placement-with-frames-named-by-its-identity.md',
            'Stations',
          ],
          ['docs/adr/0061-telemetry-is-posthog.md', 'Telemetry'],
          [
            'docs/adr/0062-one-gpu-lock-for-every-job-and-a-rig-held-to-its-point-and-tree.md',
            'The GPU lock and the guard',
          ],
          [
            'docs/adr/0063-the-weather-draws-between-a-scene-pass-under-the-clouds-and-one-over-them.md',
            "The weather's frame",
          ],
          [
            'docs/adr/0064-the-clouds-march-the-field-and-the-suns-depth-is-a-grid-summed-through-the-volume.md',
            "The clouds' caches",
          ],
          [
            'docs/adr/0065-a-scene-unit-is-the-sun-above-the-air-and-the-sensors-white-is-half-a-stop-under-it.md',
            'The scene unit',
          ],
          [
            'docs/adr/0066-the-droplets-phase-is-lorenz-mie-at-one-narrow-width-generated-offline.md',
            "The droplets' phase",
          ],
          [
            'docs/adr/0067-a-preset-holds-its-weather-and-a-cornerstone-is-a-preset-no-list-shows.md',
            'The cornerstones',
          ],
          [
            'docs/adr/0069-a-genus-is-its-water-and-its-columns-fall-in-isccps-classes.md',
            'A genus and its water',
          ],
          [
            'docs/adr/0070-the-weather-is-a-bodys-own-and-a-layer-turns-with-its-world.md',
            'The weather per body',
          ],
          ['docs/adr/0075-three-r187.md', 'three r187'],
          [
            'docs/adr/0076-the-webgpu-cloud-renderer-is-takrams-port.md',
            'The cloud renderer',
          ],
          [
            'docs/adr/0077-the-port-draws-a-cloud-through-the-served-bodys-own-air.md',
            'The clouds in our air',
          ],
          [
            'docs/adr/0078-a-clouds-shadow-is-one-term-in-the-ground-the-sea-and-the-sphere.md',
            'A cloud’s shadow',
          ],
          [
            'docs/adr/0079-from-orbit-the-ports-march-steps-by-the-layers-depth.md',
            'The clouds from orbit',
          ],
          [
            'docs/adr/0080-the-port-draws-our-weather-through-its-own-map.md',
            'Our weather in the clouds',
          ],
          [
            'docs/adr/0081-the-native-cloud-march-is-retired.md',
            'The march retired',
          ],
          [
            'docs/adr/0082-earths-clouds-are-the-volumes-under-the-decks-ceiling.md',
            'Earth on the volume',
          ],
          [
            'docs/adr/0083-the-ports-world-is-the-anchors-frame.md',
            'The port’s world',
          ],
          [
            'docs/adr/0084-how-much-of-the-sun-reaches-a-point-is-one-product.md',
            'The sun’s reach',
          ],
        ],
      },
    ],
  },
  {
    id: 'game',
    label: 'The Game',
    blurb:
      'The design bible — what the player does, and why each mechanic is the shape it is.',
    framing: { address: 's:SOL/b:3', phase: -140, tilt: -30, fill: 2.0 },
    groups: [
      {
        // The bible's own chapter order, from `docs/design/README.md`. It is an
        // argued sequence — charter before loops before progression — and
        // re-alphabetizing it here would throw away the argument.
        label: 'The Bible',
        pages: [
          ['docs/design/README.md', 'Contents'],
          'docs/design/charter.md',
          'docs/design/loops.md',
          'docs/design/progression.md',
        ],
      },
      {
        label: 'Playing',
        pages: [
          'docs/design/flight.md',
          'docs/design/ships.md',
          'docs/design/galaxy.md',
          'docs/design/exploration.md',
          'docs/design/onfoot.md',
          'docs/design/combat.md',
        ],
      },
      {
        label: 'The World',
        pages: [
          'docs/design/content.md',
          'docs/design/world.md',
          ['docs/design/ux.md', 'Interface'],
          ['docs/design/art.md', 'Art Direction'],
          'docs/design/audio.md',
          'docs/design/modes.md',
          'docs/design/planetarium.md',
          'docs/design/cinema.md',
        ],
      },
      {
        label: 'Making It',
        pages: [
          ['docs/design/technical.md', 'Technical Requirements'],
          'docs/design/sustainability.md',
          ['docs/design/competitive.md', 'Competitive Analysis'],
          'docs/design/production.md',
          ['docs/design/risk.md', 'Risk Register'],
          'docs/design/appendix.md',
        ],
      },
    ],
  },
  {
    id: 'working',
    label: 'Working Here',
    blurb:
      'Commands, conventions, and the invariants a change has to leave standing.',
    framing: { address: 's:SOL/b:4', phase: -128, tilt: -34, fill: 2.0 },
    groups: [
      {
        label: 'Guides',
        pages: [
          'docs/guides/development.md',
          'docs/guides/client.md',
          'docs/guides/harness.md',
          'docs/guides/testing.md',
          'docs/guides/extending.md',
          'docs/guides/cinematics.md',
          'docs/guides/surface-structures.md',
          ['docs/guides/catalog.md', 'The Star Catalog'],
          'docs/hosting.md',
        ],
      },
      {
        label: 'For Agents',
        pages: [
          ['AGENTS.md', 'The Working Card'],
          ['docs/agents/README.md', 'Agent Handbook'],
          ['docs/agents/working.md', 'Working in the Repository'],
          ['docs/agents/invariants.md', 'Invariant Map'],
          ['docs/agents/driving.md', 'Driving the Simulation'],
          ['STYLE.md', 'House Style'],
        ],
      },
    ],
  },
]

/**
 * The reference is a wing with no markdown behind it.
 *
 * Its pages come out of TypeDoc rather than out of `docs/`, and they arrive as
 * a tree that changes whenever an export does — so listing them here would be a
 * table nobody could keep true. `api.mjs` builds this wing's groups; everything
 * else about it, including the framing, is a decision like any other wing's.
 */
export const REFERENCE = {
  id: 'api',
  label: 'Reference',
  blurb:
    'Every export of the twelve engine packages, generated from the source and its comments.',
  /*
   * Neptune, and not the star.
   *
   * `s:SOL` was the obvious choice and the wrong one twice over. A star has no
   * limb to cut a band out of — at any framing that keeps it off the plate it
   * is a point of light behind the plate, and the masthead is black — and at a
   * framing large enough to reach the band it is a wall of blown white behind
   * the title. Neptune is the outermost thing in the catalog with a real
   * atmosphere, and it is the one body in Sol whose color is this system's
   * own accent.
   */
  framing: { address: 's:SOL/b:7', phase: -104, tilt: -34, fill: 2.1 },
  /*
   * The one wing with a landing page of its own.
   *
   * The other four are a rail and nothing else — `Concepts` is not a document,
   * it is twenty-six of them — so their name points at their first page, which
   * `build.mjs` works out. This one has an index worth arriving at: twelve
   * packages, their descriptions, and how many exports each carries.
   */
  home: `${DOCS}/api`,
  groups: [],
}

/** Every wing, reference last — the order the navigation draws them in. */
export const allWings = (referenceGroups) => [
  ...WINGS,
  { ...REFERENCE, groups: referenceGroups },
]

/**
 * Every markdown file under `docs/`, as repository paths.
 *
 * Here rather than beside either caller, because there are two and they have to
 * agree about what a document is: `build.mjs` refuses to publish one this finds
 * and the table does not claim, and `routes.test.mjs` asserts the same thing
 * without running a build. Two walks is one of them quietly growing a rule the
 * other does not have.
 */
export async function documentsUnderDocs(root) {
  const found = []
  const walk = async (relative) => {
    for (const item of await readdir(join(root, relative), {
      withFileTypes: true,
    })) {
      const path = `${relative}/${item.name}`
      if (item.isDirectory()) await walk(path)
      else if (item.name.endsWith('.md')) found.push(path)
    }
  }
  await walk('docs')
  return found
}

/** The repository paths this table publishes, in reading order. */
export function listedPages() {
  const listed = []
  for (const wing of WINGS)
    for (const group of wing.groups)
      for (const entry of group.pages) {
        const [path, label, title] = Array.isArray(entry)
          ? entry
          : [entry, null, null]
        listed.push({ path, label, title, wing: wing.id, group: group.label })
      }
  return listed
}
