# CONTEXT.md — InertialRef build log

A dated record of what landed, what was decided, what was measured, and which
bugs must not return. This is a diary, not a working guide.

- **How to work:** [`AGENTS.md`](AGENTS.md), then [`docs/agents/`](docs/agents/README.md)
- **How the system works:** [`docs/`](docs/README.md)
- **How to append an entry:** the `context-log` skill

Update this file when a package lands, a decision changes, or a defect is
worth not reintroducing. Do not treat it as a substitute for an ADR or a
concept page.

Scope and principles are in [`docs/vision.md`](docs/vision.md); remaining work
is in [`docs/roadmap.md`](docs/roadmap.md); foundational decisions are in
[`docs/adr/`](docs/adr/).

## Current state

Picture settings now select native rendering, spatial FSR or temporal FSR on
WebGPU without rebuilding the renderer; WebGL retains native rendering and
the saved preference. Disposable terrain tiles survive browser reloads in a
bounded IndexedDB cache and headless runs in SQLite. The five shipped
extrasolar photographic presets are the acceptance fixtures
([ADR-0044](docs/adr/0044-the-sensor-reconstructs-the-display.md),
[ADR-0045](docs/adr/0045-generated-terrain-is-a-disposable-cache.md)).

Milestone 1 — the vertical architectural proof — is **complete**: 12/12 capability checks pass in Node and in Chrome. Multiplayer is
deferred to a later phase; only the seams exist (ADR-0008).

Verified in Chrome, in **both dev and the production build**: the harness on
`window.ir`, terrain heightfields produced on the GPU with the worker pool as
canon and fallback, landing on a generated
surface, a sphere-of-influence frame transition mid-flight, and a save
round-tripping through IndexedDB to an identical state hash. With the preview
server **stopped**, the page still loads from the service worker and passes
12/12 — offline-first demonstrated rather than asserted. The browser runs
~1.25M simulation ticks/s for one integrated entity, and a coasting one is on
rails: a 100,000× frame over it is one jump, and 10⁷× is delivered in the
planetarium at 0.37 ms of engine (ADR-0025).

| Package         | Layer | State                                                                                                                                                                                                       |
| --------------- | ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `shared`        | 0     | done — units, brands, invariants, structured logging, the timing port (ADR-0022)                                                                                                                            |
| `spatial`       | 1     | done — UniverseVector, frame graph, floating origin                                                                                                                                                         |
| `procedural`    | 1     | done — PRNG, hierarchical seeds, noise, algorithm versions                                                                                                                                                  |
| `physics`       | 2     | done — Kepler, rigid body, atmosphere, thrusters, universal-variable propagation for any conic (ADR-0025)                                                                                                   |
| `universe`      | 3     | done — addressing, volume and sky catalogs, versioned luminosity population and dust field, terrain, frames, orbital placements (ADR-0060)                                                                  |
| `simulation`    | 4     | done — clock, entities, flight, surface characters, streaming, snapshots, rails for a coasting entity with a jumped frame (ADR-0025)                                                                        |
| `protocol`      | 4     | done — validation combinators, wire and save schemas, bounded guide contracts                                                                                                                               |
| `workers`       | 5     | done — typed tasks, ports, pool, seven shared tasks, the `HeightfieldSource` port the pool implements (ADR-0023)                                                                                            |
| `persistence`   | 5     | done — save/restore, migration chain, store port                                                                                                                                                            |
| `net`           | 5     | done — authority port, local authority; remote + channel are H4                                                                                                                                             |
| `rendering`     | 5     | done — camera and lens math, LOD, depth compression, terrain meshing, galaxy presentation                                                                                                                   |
| `devtools`      | 6     | done — inspection, twelve capability checks, harness, `openSession`, guide briefs and runner                                                                                                                |
| `apps/game`     | —     | done — React + R3F client on `WebGPURenderer`/TSL, every frame drawn through the sensor chain (ADR-0029), the GPU tile producer, worker pool, IndexedDB saves; `/docs` is the documentation site (ADR-0016) |
| `apps/headless` | —     | done — Node runner, ~100–105k ticks/s, `pnpm sim --self-test`                                                                                                                                               |

The default Enhanced camera composes detailed worlds and faint sky; Automatic
and Manual share photographic light and response. The active galaxy population
and diffuse field share luminosity bands and dust transport. GPU star projection
keeps ordinary camera motion to observer uniforms; a bounded V ≤ 8 sky query is
independent of travel selection. Physical sky cubes refine through 32², 128²
and 512², with a separate regenerable disk cache and 0.15 pc shared reuse
allowance. Live temporal history retains angular detail and caps its longest
edge at 960 pixels. The reversible Earth-to-disk journey keeps the player's
mode and lens. Field@5 replaces the maser-tracer height previously used for
all young stellar light; its V-band calibration and local density remain
within their original tests. [ADR-0038](docs/adr/0038-the-stars-and-the-diffuse-sky.md)
records the population, transport, versions and approximation limits;
[ADR-0037](docs/adr/0037-the-enhanced-camera.md) owns camera processing.

Astro pre-renders the public shell and documentation before the persistent
React runtime adds the live scene. Public content remains readable without
JavaScript; request-time rendering can use the same shell when needed.
[ADR-0039](docs/adr/0039-the-shell-before-the-scene.md) records that boundary.

Surface structures have durable body-fixed anchors, shared by flight,
planetarium, and Cinema. Save schema 5 carries placements and character state; World verbs place,
move, and remove them. Flat support disks participate in surface contact.
The Blender-authored Mars pad and its sunset Rocinante landing are the first
consumer. [ADR-0040](docs/adr/0040-structures-keep-a-body-fixed-anchor.md)
records the boundary; placement controls currently live in the harness.

Characters walk on canonical planetary terrain and flat support disks, with
local-gravity jumps and first-person or third-person cameras. Explicit pointer
lock enters gameplay from a landed ship; the planetarium has no walker.
Stepping out and back in are session verbs (`ir.onFoot`), so a headless
session walks too, and a walker steps back into the ship it left, which the
save records. Trusted session permission gates flight, reapplied by every
session on load. [ADR-0047](docs/adr/0047-the-character-walks-in-a-body-fixed-frame.md)
records the controller, save, and camera boundaries.

The application hosts also include `apps/ingest`, which builds committed
astronomical assets offline, and `apps/server`, the Cloudflare adapter. All
package layers match their `package.json` declarations in the 9 Sep 2026 review.

The 9 Sep 2026 Node self-test passes 12/12 and its save is 1,041 bytes.
Earlier browser figures above are recorded operating points, not a fresh
measurement of this review or a bound for every session.

## Decisions that are expensive to reverse

Full reasoning is in `docs/adr/`. The short version:

1. **Positions are sector + offset, not doubles.** int32 sector index per axis
   plus a double offset inside a 2^40 m sector. Sub-millimeter everywhere in a
   249,000 ly of the origin. The power-of-two sector size makes carrying exact, so
   crossing a sector boundary adds zero error.
2. **Frames are not a precision mechanism.** The coordinates already are.
   Frames carry the semantics of motion and give rendering a local origin. A
   frame-local `Vec3` is only precise near its own frame — there is a test that
   documents that limit rather than hiding it.
3. **Seeds derive down a path of labels**, never along a shared stream. Golden
   vectors lock the PRNG output; changing them is deliberate and comes with an
   algorithm-version bump.
4. **Identity is an address**, and the address is also the seed path and the
   text form used in saves, logs and the harness. A body's index is the ordinal
   it was **issued** at, not its orbital position (ADR-0009) — so a newly
   confirmed exoplanet can be added without renaming every world outward of it.
   Adopted in pre-alpha because it is a generator change now and an unresolvable
   migration once any save corpus exists.
5. **64 Hz fixed tick**, because 1/64 is exact in binary. Wall clock only
   decides how many steps to run.
6. **Orbits are analytic**, not integrated. Bodies have no interpolation error
   at any time warp, and an unloaded system can still answer where its planets
   are.
7. **Ships integrate only in non-rotating frames.** Landed ships are attached
   kinematically to a surface frame instead.
8. **Render compression keys off distance to the _surface_.** Keying off the
   center put a planet's datum sphere 30 km from the terrain it represents.
9. **A save is a reference, not a copy.** Size follows dynamic state and references,
   rather than how much terrain has been generated.

## Conventions worth knowing before editing

- **Axes: right-handed, +Y up.** System reference plane is XZ, forward is −Z.
  Textbook orbital mechanics is +Z up, so `physics/frameConvention.ts` converts
  once at that boundary and nowhere else.
- **SI internally.** Presentation units are branded and only exist for display.
- **Terrain is sampled in body-fixed axes.** Sampling it in inertial axes leaves
  the mountains behind as the planet rotates; this was a real bug.
- `packages/*` must run unchanged in the browser, a worker and Node. The root
  `tsconfig.json` gives them no DOM lib, which is how that is enforced.
- No TS project references: a referenced project may not disable emit. Five
  independent tsconfig projects — the portable core, the client, the Node
  runner, the Worker and the offline ingest — plus `pnpm graph` for the
  dependency layering.

## Commands

```bash
pnpm dev         # ONE command: Astro on 5173 and wrangler on 8787, /api proxied
pnpm dev:client  # just Astro      pnpm dev:server  # just wrangler
pnpm preview     # build, then the real Worker over the real dist — production
pnpm test        # vitest, node environment only
pnpm typecheck   # five tsconfig projects and Astro templates
pnpm lint        # oxlint
pnpm graph       # dependency layering + cycle check
pnpm brand       # re-render every brand artifact from design/brand/brandmark.svg
pnpm build       # optional media pull, docs:build, typecheck, Astro build and emitted HTML checks
pnpm check       # graph, brand:check, presets:check, format:check, lint, typecheck, test, test:slow, build
pnpm vitest run <substring>   # single test file
pnpm run deploy:worker        # pnpm build, then wrangler deploy

pnpm catalog:report           # build the star catalog and print the counts
pnpm catalog:build            # ...and write data/catalog
pnpm media:pull               # the cutscene audio, from R2 (never committed)
```

## The architecture pass (19 Aug 2026)

An architecture review found eight areas of friction; all eight were addressed.
The load-bearing changes:

- **`openSession` owns assembly** (`devtools/session.ts`). The seven steps of
  standing up a world, a ship, a pool, a store and a harness had five copies —
  the client, the headless runner, the capability checks, the harness's own
  target search and the devtools tests — and they had already drifted: the
  client spawned at 2.5 body radii, everything else at 3. `GameEngine` now takes
  its adapters as arguments instead of constructing `IndexedDbSaveStore`,
  a browser `WorkerPool` and a console sink directly, which is what makes
  `apps/game` testable in Node at all. It has tests now; it had none.
- **`HarnessHost` split** into `SimulationHost` and an optional
  `PresentationHost`. The headless runner used to stub three of eight members,
  one of them by throwing.
- **`BodyFixedDirection` is a branded type.** `surfaceRadius` cannot be called
  with inertial axes any more. See the bug list below.
- **`groundElevation` is the single owner of the sea clamp**, so physics and the
  terrain mesh cannot disagree about where the ground is.
- **The worker boundary decodes.** `host.ts` validates the envelope instead of
  checking a discriminant and passing `payload as never`; the save schema's
  `kind` is decoded as its four literals rather than cast.
- **Landedness is a consequence, not a parameter.** `teleport` lost its `landed`
  argument.
- **Player input goes through `World`** (`setControl`, `setFlightAssist`,
  `killRotation`) rather than `entities.update`, so the door that skips the
  interpolation and landed-set resets is no longer as wide as the one that
  does not.
- **`stateHash` hashes what it claims**: angular velocity, control and flight
  assist are in it now.
- Three speculative config seams in `rendering` (`SceneConfig`,
  `PlacementConfig`, `LodThresholds`) collapsed to constants — six signatures
  lost a parameter no caller ever supplied.
- **The two `WorkerPort` adapters agree.** The inline transport now
  `structuredClone`s messages and honors its transfer list; it did neither, so
  a payload holding a `Map`, a class instance or a function passed every Node
  test and threw `DataCloneError` in Chrome. Making it throw exposed a second
  gap: `WorkerPool` left the job in `#active` with nobody settling its promise,
  so the caller hung and the failure surfaced later as an unhandled rejection
  from `terminate`. Both are fixed and tested.
- **`pnpm graph` enforces the no-vendor-SDK rule.** It discarded every
  non-workspace edge before looking, so the rule was documented as enforced
  while nothing enforced it. It now rejects any third-party runtime dependency
  in `packages/*` — of which there are, and should be, none.

## Navigation and the dev dock (19 Aug 2026)

Milestone 1 proved the architecture and left the game unplayable in one specific
way: a session opened in orbit above the first landable body of Sol and there
was no way, from inside the running game, to learn that anywhere else existed.
Every driving verb took an address and nothing produced one.

- **`ir.targets()` is the missing question.** `packages/devtools/travel.ts` walks
  the loaded systems and the star survey into one flat listing — address, name,
  what it is, how far away, whether you can land on it — with a depth of 0, 1 or
  2 so the flat list renders as the containment tree the addresses already
  describe. A loaded system stays in the listing however far you fly, because a
  debug tool that drops the place you came from strands you.
- **`ir.goTo()` is the only lenient address parser in the codebase.** It takes
  `SOL`, `s:SOL/b:2` and `b:2`-relative-to-here, and dispatches to `orbit` or
  `goToSystem` rather than reimplementing either. `parseAddress` stays strict:
  an address whose meaning depends on who is asking is fine at a debug prompt
  and nowhere else.
- **The viewing altitude is one body radius, clamped to 0.9 of the sphere of
  influence.** A "circular orbit" placed outside the SOI is reframed to the
  parent — `stepFlight` leaves at 1.05 × SOI — so the verb that promised to park
  you somewhere would instead fling you across the system, and only for the
  small moons. There is a test that walks every body of a system and checks the
  frame still holds after a minute; it was confirmed to fail by raising the
  altitude to 40 body radii. Both numbers were settled by looking at the screen
  rather than by argument: a quarter radius fills the frame edge to edge with no
  limb visible, and half the SOI is _inside the surface_ of a planet orbiting at
  0.005 AU, which collapsed the clamp onto its floor and parked the ship 10 km
  up.
- **Arriving somewhere points the nose at it.** `orbit` aims along the track,
  which is right for flying and wrong for arriving: you teleport into orbit and
  see empty space, which reads as a planet that failed to load. Naming a _system_
  arrives at its first planet for the same reason — 40 AU out in the dark, a red
  dwarf is a sub-pixel point and traveling looks like a no-op. `distanceAu`
  asks for the hold-off explicitly.
- **The overlay became a dock.** Two tabs — navigate and telemetry — sharing one
  panel, every section collapsible and remembered in `localStorage`, and a
  toolbar so pause, time warp, assist and save/load are not keyboard-only. The
  panel calls the harness and nothing else, which is the rule that keeps a
  clicked maneuver reproducible in a test.
- **Flight input now ignores keystrokes aimed at a text field.** The address box
  is the first input in the game; without the guard, typing `SOL` fires the
  retro thruster. Buttons blur themselves on click for the same reason — a
  focused button eats Space, which is pause.
- `apps/game/src/hud/hud.test.ts` renders the dock to static markup in Node.
  It proves nothing about layout and cannot; what it catches is a HUD that
  throws on first render, which nothing else in the suite would notice.

## Bugs the tests found (worth not reintroducing)

- **A measurement stance inherited the lens the run before it left.** One
  page served every far-shore run of a size, `ir.visit` sets no lens, and the
  moon's rise fits the flight lens and keeps it, so every `cut`, `scrub`,
  `fly` and `pair-neighbor` row of the weather's campaign 2 measured another
  lens's frame. The clouds-off base gave it away, `ground` at 1080p at 5.87 ms
  steady and 6.92 to 7.29 after the rise. Every stance now starts from its
  preset's picture; `measure.test.mjs` runs a stance after the moon's and
  holds its lens to far-shore's (10 Nov 2026, below).
- **A quiet row with no figures finished its run.** A residual drawn under the
  other processing, a radiance capture that answered null and a stance whose
  scene never settled each came back without a throw, and a continued batch
  and the campaign counted the run done. `unfit` names what a row lacks, and
  only a quiet, fit row finishes (`campaign.test.mjs`).
- **A cloud frame that threw still composited the cloud.** The frame node put
  the renderer back and logged that the frame draws without the clouds, while
  the composite, already shown, drew the last good frame's history under the
  new camera. The driver's `failed()` makes it inert and resets the history;
  `cloudSystem.gpu.test.ts` throws in the trace after twenty clouded frames
  and reads back the clouds-off frame.

- **A refused `response.create` wedged the guide for the session.** The
  in-flight flag set at the create was cleared only by `response.created`, so
  a rate limit, a redelivery race or a configuration refusal left every later
  arrival queued and the status on "Thinking" until the visitor gave up. The
  create keeps its event id, an `error` naming it closes the chain, and 30 s
  with no answer does the same; `loop.test.ts` refuses the create through the
  fake and prompts again (7 Nov 2026, below).
- **An unknown completion started a billed response.** A continuation for a
  response the loop had no row for — pruned, or created before its
  `response.created` was lost — fired `response.create` at once. Finished ids
  outlive their rows and an unknown completion does nothing; a call that
  arrives before its creation holds a provisional row instead (7 Nov 2026,
  below).
- **Every boot against a fresh dev server ran out its hundred seconds.** The
  boot ladder held the frame to the navigation's own loader so the page being
  left could not answer `booted`, and a fresh Vite pre-bundles what the first
  load imports and reloads the page on its own, so the document that boots
  carries a third loader the check never matched. The ladder now waits for
  any loader but the one it is leaving; `drivePage.test.mjs` boots through a
  third loader in both modes (7 Nov 2026, below).
- **A playlist drag downward ended after one row.** The editor reordered its
  rows live under the pointer; React reorders keyed rows by moving their DOM
  nodes, and a node moved while it holds pointer capture loses it. Dragging up
  moves the _other_ rows, so it worked, and every drag down was cancelled at
  the first slot. The rows now keep their DOM order until the drop and step
  aside through `translate`; `reorder.test.ts` holds what a drag draws equal to
  what its drop commits, and trusted CDP drags in Chrome — three rows down,
  three up, ten down — each landed (7 Nov 2026).
- **An authentic lossless copy failed authentication at 22.05 kHz.** MP3's
  1105-sample decoder delay is half a sample at that rate, and the residual
  read −16 dB against a true match's −35 to −63. Compare at the native rate
  (6 Nov 2026, below).
- **The end of a playlist stuck.** One flag meant both "crossfading" and "the
  end was handled", and it stayed set after the last track, so Play from the
  end did nothing. `soundtrack.test.ts` plays to the end and back (6 Nov 2026,
  below).
- **The ground row of Ψ marched through the planet.** A ray aimed down from
  r = 1 starts on the sphere, so `distanceToSphere` takes the far root, and the
  bake integrated a chord of rock at the surface's density as sunlit air. At
  the shipped 16 steps the error was 7%, which no figure noticed; refined to
  1,024 steps Ψ at the ground grew sixfold. The convergence property in
  `atmosphere.test.ts` bakes the table twice and fails on it (30 Oct 2026,
  below).
- **A setting sun overflowed the half-float scene.** `diskThroughAir` draws the
  disk over the column's transmittance so the shell's gray mean can take it
  back off, and near a sea-level horizon that quotient passed 65,504. The
  property that held luminance under 1.02 compared against the table's
  bilinear transmittance, which near the horizon is not the march, and failed
  only once the column was physical: a scan put the worst at 97,000 times the
  vacuum disk. The law is now asserted against the exact transmittance, and a
  second property holds the ceiling (30 Oct 2026, below).

- **A level boundary was closed from one side.** The crack property held the
  finer patch fully morphed wherever a coarser one abutted it and stopped
  there; nothing asked whether the coarser patch was still drawing the grid
  the finer one had arrived on. A patch is wider than its own morph band, so
  it was not, and the level rings were dashed with slits of sky. The drawn
  ground test in `terrainPatch.test.ts` now builds a whole selection and
  compares every shared edge as both sides draw it, and the selection's
  property asserts the coarser side holds the edge (30 Oct 2026, below).
- **Case-only export paths overwrite each other on macOS.** The first Astro
  corpus build generated `BayerName.html` and `bayerName.html` into the same
  file. All 47 colliding pairs now have stable, distinct canonical paths;
  redirects and the client manifest preserve existing links. The site check
  reads each emitted document and compares its actual heading and metadata.
- **A rendered head can still contain no metadata.** Astro's special `head`
  handling dropped `set:html` on the element. A child `Fragment` renders the
  tags correctly. Testing only the string helper missed it; checking the
  production HTML caught it.

- **An axial GPU azimuth had the wrong sign.** On Metal, fast `atan2(-z, -x)`
  at exactly x = 0 reversed the warp at +Z and shifted the arm strength from
  0.064 to 0.98. Explicit axial values hold the TSL field and clipped rays to
  the CPU reference; near-axis and kink checks keep the correction narrow.
- **Depthless sensor passes warmed a depth attachment.** Three.js r185's
  `compileAsync` reads renderer depth/stencil flags even for offscreen targets.
  `warmSensorPass` now matches the target while issuing each compile and
  restores the renderer afterward. The GPU regression counted a second
  pipeline before the fix and none afterward.

- **One fact read for two histories.** `hasOcean` was both the sea standing on
  a world and the water that weakened its rock, so reading the sea against
  the ground temperature took the plates of every world whose ground boiled
  its sea — Proxima Centauri II from 20 to 1, 51 plate counts within 25 ly.
  `hadOcean` is a sea that stood, now or before the ground boiled it, and
  `hasOcean` the sea that is left; `geology.test.ts` holds Proxima at 20 with
  no sea, holds that a frozen sea is never one the world had, and holds that
  each fact moves only its own half of the grammar.
- **A cache keyed without the body, cleared without the queue.** `regionKey` is
  packed arithmetic over the region alone, so after a retarget a job still out
  for the discarded world names the same key the new body's roots do — and
  `#request` filtered the nearest-first head of the new list out until it
  settled. The ground arrived a heightfield's latency late on every retarget,
  silently. `clear()` empties `#inFlight` and cancels it, and the stale job's
  own `finally` is epoch-guarded so it cannot delete an entry the new body
  just made.
- **A session that reacts to an ending nobody is watching.** The cutscene
  session reopened an ended scene and paused the world clock from a sampler
  that runs whether or not the cinema is mounted, so a console `ir.play` left
  the world frozen for the rest of the session. Two tests in
  `cinema/session.test.ts` pin it: a scene the session did not open, and an
  ending that arrives in the same sample as the leave.

Each of these was invisible in a running browser and caught by a test or by
driving the harness. They are listed because the same mistake is easy to make
again in a neighboring system.

- **A generated filename that preserved case**, on a case-insensitive
  filesystem. The API reference exports `Vec3` and `vec3`, `Session` and
  `session`, and twenty-two more pairs that differ only in case; on APFS those
  are one file, so 904 pages produced 878 and the twenty-six that vanished were
  whichever of each pair was written second. On Linux — CI, and the deploy build
  — all 904 survived, so the two environments produced different sites from the
  same commit and neither reported anything. Page filenames are lowercase with a
  digest of the route appended, and the manifest carries the name so nothing has
  to re-derive it. `scripts/docs/routes.test.mjs` fails if either half is undone.
- **A performance sink that crashed the frame it was measuring.**
  `console.timeStamp` is not a function in the Node context a `GameEngine` test
  runs in, and an unguarded call threw straight out of the frame loop — a crash
  in a debugging aid, which is strictly worse than the aid being absent. The
  trap underneath it is that two questions look like one: whether the method
  _exists_ is a `typeof`, and whether it accepts the four custom-track arguments
  is a Chromium extension with **no capability query at all**. Guarding the first
  and assuming it answers the second is how Safari, Firefox and Node end up
  paying a hot path for entries that land nowhere. The level is the gate for the
  second; the `typeof` only covers the first.
- **An inertness test that could not fail.** The obvious shape — attach a
  recording sink, leave the level `off`, assert no entries arrive — is vacuous
  by construction, because a sink _is_ what "on" means, so attaching one opens
  every guard and the entries arrive correctly. The observable that means
  something is the count of `performance.now` calls: exactly two a frame when
  nothing is listening, which is what the frame loop read before any
  instrumentation existed. Written as an equality rather than a bound, because
  the claim is that the instrumented and uninstrumented builds do identical
  work. `apps/game/src/engine/timingInert.test.ts`.
- Terrain sampled in **inertial** rather than body-fixed axes: mountains stood
  still while the planet rotated under them.
- **No ground contact at all**: a ship dropped from orbit flew through the
  planet. Contact must be tested after integrating, against the new position —
  at 20 km/s a tick covers 300 m.
- Moons generated **outside their planet's sphere of influence**, i.e. not
  actually bound to the planet they claimed to orbit.
- **`AnimatePresence mode="wait"` never completed a dialog's exit**, leaving the
  scrim in the DOM at `opacity: 0` with `pointer-events: auto` — an invisible
  full-viewport layer over a running mode that swallowed every click. Nothing to
  see and nothing works is the worst shape a bug can take; it survived an
  accessibility audit because the audit opened dialogs and never closed one.
- **A glow as a selected state on a bright background.** The selected sky label
  was `sky-200` plus a sky-colored glow and measured 1.16:1 against a star:
  light added to light. Selection has to change hue or carry its own ground.
- Surface frame ids were **not idempotent**: `(-1e-9).toFixed(6)` is
  `"-0.000000"`, which re-parses to `-0`, which formats as `"0.000000"`.
- The frame's geometry used unrounded angles while its id was rounded, so a
  restored landing site sat half a meter from the original.
- **Control input was not persisted**, so a save taken mid-burn resumed
  coasting.
- Terrain patches carried **radial normals**, shading a mountain range exactly
  like a smooth sphere — real relief rendered and was invisible.
- The harness host **captured `world` by reference**, so loading a save left the
  debug overlay reporting on the discarded world.
- A property test was **flaky, correctly**: depth compression is non-decreasing
  everywhere but only strictly increasing while the separation survives double
  precision.
- **Terrain sampled in inertial axes, again.** The fix recorded above was
  applied to one of the two samples in `stepFlight`. The other — the
  pre-integration one, seventy lines above the comment explaining why you must
  not — is the altitude the _atmosphere_ is evaluated against, and its terrain
  gate (`radius * 0.25`, ~1,600 km) is far wider than any atmosphere ceiling
  (60–180 km), so every atmospheric pass in the game used it. Nothing rendered
  wrong and no test failed, because that number only ever reaches a drag
  coefficient. `BodyFixedDirection` now makes it unrepresentable.
- **`seaLevel` was honored by physics and ignored by the mesh.** It was carried
  from the generator through the worker to `terrainMesh` and dropped, so on a
  world with an ocean the landing pad sat on the water datum and the mesh drew
  the seabed underneath it.
- **`ir.land()` never landed.** It teleported the ship 3 m up and declared it
  landed; `stepFlight` short-circuits to `stepLanded` for an already-landed
  entity, so the contact test never ran and the ship hovered there permanently
  while `altitudeOf` reported 0. Dropping the flag was not sufficient — 3 m is
  inside `LANDING_CLEARANCE`, so it then "landed" at 3 m. A surface frame's
  origin _is_ the pad, so the answer was `Vec.ZERO`.
- **The starfield ignored the render origin's orientation.** It open-coded the
  projection over raw sector fields with `2 ** 40` inline, in the one directory
  vitest did not cover, while `placePoint` — written for the job — had no
  callers. Bodies were rotated into render axes and stars were not.
- **The terrain streamer resurrected pruned patches.** `update()` pruned to the
  ~9 visible patches and the caller then invoked `rebuild()`, which walked the
  whole 64-entry heightfield cache — one frame of off-screen geometry uploads on
  every origin rebase. `#ensure`'s generation check already covered it.
- **The normals test could not fail.** It asserted only that a normal was unit
  length, and a radial normal is also unit length — so it passed both before and
  after the fix for the bug it exists to guard.
- **The scene was lit by whichever star loaded first.** `stars[0]` is the key
  light, and `buildScene` emitted them in snapshot order — which is load order.
  Invisible while one system was ever loaded, and wrong the moment travel made
  two normal: arriving at Proxima left the scene lit by Sol, 4.2 light years
  behind, and the star overhead contributing nothing. They are sorted by
  apparent brightness now. Found by flying there and looking, not by a test —
  the test came after.
- **The ground slid out from under a landed ship, ten times a second.** Terrain
  patches were emitted in render space against the body's pose at build time and
  only rebuilt when the render origin rebased, so between rebases the ground was
  frozen at a pose the planet had already left — 865 m of slide per frame on a
  world orbiting at 52 km/s, snapping back on every rebase. Geometry is
  body-fixed and anchor-relative now, built once and placed per frame, which is
  what the datum sphere beside it had always done. A second cause of the same
  shape was hiding behind it: the streamer read `world.clock.time` while a
  snapshot presents the world one tick earlier, putting the ground 812 m ahead
  of everything standing on it. The regression test measures the invariant
  rather than either mechanism — a landed ship and the ground beneath it are
  both fixed in body-fixed axes, so their separation in render space is a
  constant — and it fails at 2,101 m and 90 m respectively.
- **The chase camera had no floor.** The offset is 14 m behind the ship in
  _ship_ axes, so pitching the nose up swings it down: 10° puts it at ground
  level and 40° puts it 7 m under. Underground, the near terrain vanishes to
  backface culling, stars show through the crust and the far terrain reads as a
  second band of land above the hole — it looks like broken geometry and it is a
  camera with no floor. `chaseCameraPosition` in `rendering` owns the rule now,
  because the three lines of vector arithmetic it replaces lived in a React
  component where nothing in Node could reach them.
- **Two clamps for one spiral.** The view clamped the frame delta to 0.25 s,
  which changed nothing (`SimulationClock.advance` already caps a step) and
  corrupted `droppedTicks`: a three-minute background stall was reported in the
  HUD as 8 dropped ticks instead of 11,520.
- **Every terrain triangle was wound clockwise seen from outside the planet**
  (20 Aug 2026), so the single-sided material culled the entire mesh from
  above, on every cube face, since the day it was written. The "ground" on
  screen was always the datum sphere 11 km below, dead flat; the only terrain
  ever drawn was the far slopes of ridges poking above eye level, leaking
  through as a thin terrain-colored band floating over the horizon — visible
  landed, gone by ~100 m up, which is what finally localized it. No
  distance-based test could catch it: winding is invisible to arithmetic about
  vertex positions, and the strobe test's invariant (constant ship–patch
  separation) holds in either order. Found by rebuilding the exact scene in
  Node and raycasting it — `THREE.Raycaster` honors `material.side`, so
  "FrontSide: no hit, BackSide: hit at 2.39 m" was the whole diagnosis. The
  regression test asserts the geometric normal of every triangle points out of
  the planet, on all six faces, because each face maps (s, t) to different axes
  and a one-face test could pass with hard-coded handedness.
- **A stale starfield survey could land in a replaced world** (20 Aug 2026).
  `#invalidateDerived` cleared the starfield but nothing stopped a survey
  already in flight from repopulating it after the load — a save loaded in
  another system briefly wore the old system's stars. Masked for as long as
  terrain tasks queued ahead of the survey delayed it past every observer, and
  surfaced the moment the streamer stopped requesting patches from orbit: the
  existing invalidation test failed on scheduling alone. The survey now carries
  the world generation it was asked about and a result from a gone world is
  dropped.
- **StrictMode registered every boot producer twice** (23 Aug 2026), and the
  second `track('building bodies')` returned a ticket the component never held
  and could therefore never finish. Boot sat at `building bodies 62/62` with the
  cover up, forever. Not findable in Node — the tests drove `createWarmup`
  directly, where nothing is double-invoked — and found on the first boot in
  Chrome. The census is idempotent by label now: two producers with the same
  label are the same work.
- **A warm-up deadline counted down against an occluded window** (23 Aug 2026).
  Chrome suspends `requestAnimationFrame` entirely for one, so a frame-driven
  producer there has not stalled — it has not been given a single frame — and
  the eight-second timeout abandoned the build-ahead for exactly the load with
  the most time to spare, then logged a stall that had not happened. It counts
  only while the document is visible, which is the rule the presentation
  watchdog next to it already followed.
- **`α Cen` resolved to nothing** (23 Aug 2026), though `designations.ts` says
  in as many words that it should — it is the form that gets pasted out of
  Wikipedia. Only `α¹ Cen` was indexed, because dropping the superscript keys
  `ζ¹ Reticuli` and `ζ² Reticuli`, two unrelated systems, to one string. The
  fix is not to relax that rule: it is a constraint on an _exact_ lookup, and a
  search box handed an ambiguous name should offer both stars. Splitting `find`
  from `search` is what made the two answerable separately.
- **The time-warp ceiling was a count of ticks per frame** (23 Aug 2026), so a
  saturated clock delivered the same 32 simulated seconds however long the frame
  took. Simulated time then advanced per frame rather than per second and every
  determinism test still passed, because determinism is a claim about the tick
  and this is a claim about the wall clock between ticks. See the entry below.
- **The observatory placed its camera at `clock.time` while the scene drew every
  body at `renderTime`** (23 Aug 2026), and so did the orbit traces' per-frame
  shift — found by review, in a file the invariant's own glob covers, the same
  day the invariant was written. Up to one tick apart, and sawtoothing —
  so the camera aimed at where the target used to be, by a different amount every
  frame. `observatory.test.ts` already asserted the standoff, and passed, because
  its own helper asked at `clock.time` too: the test and the code were wrong
  together. Two assertions agreeing is not two pieces of evidence when they share
  a mistake.
- **`parseSpectralType('D10')` returned a subclass of 10** (27 Aug 2026),
  against the field's 0–9.9 contract — the white-dwarf branch took whatever
  digits followed the class letters while the ladder branch below already
  degrades past 9.9 to null. The input is legitimate: a white dwarf's
  temperature index is 50400/Teff, which runs past 9 for the coolest ones.
  Found by the never-throws property on a fresh seed, months after the branch
  was written — which is the argument for properties over vectors, and for
  pinning the counterexample as a vector once one is found.
- **A stand-in texture at `DataTexture`'s nearest default.** The WGSL builder
  binds a nearest texture with no sampler, and the gradient sample names one
  anyway, so the ground's 1×1 white pixel was a shader module Tint refused —
  every mapless body's ground was a black frame, and the boot warm-up was
  compiling it and swallowing the rejection. Found by the first run of
  `materials.gpu.test.ts`, which now holds each stand-in and a real map to one
  program. Photographed bodies never showed it because a loaded map is linear.
- **One stand-in texture under two nodes.** A texture node's uniform hash is
  its texture's uuid, so two nodes over one stand-in compile to one binding
  owned by the first, and the second node's later swap binds nothing. The
  sphere's relief sampler read the reflectance that way, an icy moon's albedo
  was its sea mask, and every mapless moon in Sol was a dark disk under a
  sun-glint over a bake that read back correct. `materials.gpu.test.ts` counts
  the cube bindings in its signature and draws a bake through a program frozen
  over the stand-ins first. The ocean world it was verified on hid it, because
  a mask read out of a sea world's albedo is a plausible sea.
- **A throw inside `PostProcessing.render` leaves the renderer with no curve
  and a linear output, for good.** The quad draws with `toneMapping` and
  `outputColorSpace` swapped and two plain assignments put them back — no
  `finally` — and the scene renders inside the swap, through the pass. The
  sensor read the two as a mode signal and rebuilt its output for the poisoned
  state, and every later frame was one sRGB transfer too dark: 59/255 on a lit
  hull arriving at 15. `render/sensor.ts` restores both around the quad;
  `sensor.gpu.test.ts` throws from an `onBeforeRender` and holds the renderer
  and the next frame. The trigger was the next bug.
- **A frame drawn against a pipeline `compileAsync` is still building throws
  out of the whole render.** The warm-up's walk registers the pipeline and the
  promise fills in the GPU object later; `WebGPUBackend.draw` in r182 skips a
  pipeline that failed and not one that is pending, so `setPipeline` gets an
  undefined. The build-ahead materializes a body in view and warms it in the
  same task, so the next frame threw — twice at every boot, once per body in
  flight, one lost frame each without the chain and the picture with it.
  `patches/three@0.182.0.patch` skips the draw instead; `warmup.gpu.test.ts`
  draws the frame before the promise and holds it quiet and empty, and fails
  with the guard stripped.
- **A pass keyed on three's frame counter draws once per task.** `PassNode`
  is `NodeUpdateType.FRAME`, gated on `nodeFrame.frameId`, which only three's
  own animation loop advances. Forty `render()` calls in the GPU measurement
  were one scene and thirty-nine quads, and the harness — whose loop is a
  stub — drew a second frame through one chain over the first frame's pass and
  read it black. The sensor's pass is `NodeUpdateType.RENDER`;
  `sensor.gpu.test.ts` draws three frames in one task and counts six scene
  renders with the picture changing between them.
- **A group warmed whole compiles its second mesh against the wrong target.**
  r185's `compileAsync` builds its queue one object per turn, and
  `NodeMaterial.setup` reads the live render target to decide whether the
  program writes depth — so with the pass-shaped target bound around the
  call and put back on the next line, the first mesh compiles with
  `frag_depth` and every later one against whatever the frame loop left
  bound. Two meshes and a depthless target: two programs, and the chain's
  first frame building the pipeline the warm-up owed. `warmRenderer` hands
  one renderable at a time to `compileAsync`, all before the target goes
  back; `sensor.gpu.test.ts` warms two meshes with a depthless target bound.
- **An assertion that every chain pixel has alpha 1 was vacuous under an
  opaque clear.** With the pass's own alpha written through instead of the
  constant, the pass clears to 1, every pixel still reads 1, and the count
  holds. Under a clear of 0 the swap puts 0 under every sky pixel and, because
  `renderOutput` unpremultiplies first, black where the renderer's own path
  has stars: 2,412 of 9,216 at alpha 1, worst channel 0.934. The gate clears
  to 0 around the chain's frame alone.
- **A pipeline hold nothing consumed caught the next test's first pipeline.**
  `holdNextPipeline` was session state with no scope: a compile that walked
  nothing or hit the cache asked for no pipeline, the hold stayed armed, and
  the next test's first async build hung for its whole timeout — 3,001 ms
  against a 3 ms control. `release()` disarms an unconsumed hold, a second
  arm throws, `dispose()` clears it, and `release()` sits in a `finally`.
- **A warm-up dummy at the origin is culled like anything else.**
  `compileAsync` culls against the camera's frustum and resolves the same
  whether it built or culled, and the render origin is a snapped grid point
  the camera lags — so a mount-time dummy compiles only when the camera
  happens to be near the origin and facing it. The dresser's dummies set
  `frustumCulled = false`; `warmup.gpu.test.ts` compiles one behind the
  camera beside a plain mesh that builds nothing.
- **An orbit camera's basis mirrored through its own east–up plane.** Every
  orthonormality and round-trip property passes on a frame whose azimuth runs
  the other way about the pole; only a test that compares the _sign_ of a
  drag's swing with the other camera's catches it. `orbitOffset` is the
  planetarium's `observerOffset` in a local frame now, and `camera.test.ts`
  holds the sign for any up.
- **A bank measured against the wrong up.** `attitudeOf` read the roll's sine
  off the horizon's up, which is the level up only at zero pitch; the error
  is the cosine of the pitch and a round-trip property found it by failing
  at its own tolerance boundary. The level triad is built about the nose.
- **A save round trip can pass the hash and still restore a different
  ship.** The save reduced the thrust profile to a boolean, the restore put
  the debug ship's profile back, and the hash did not count the profile at
  all — so the equality check passed at the tick of the restore and the two
  worlds parted on the first tick under throttle. Every field that decides
  the next tick is one list, `CanonicalEntity`; the hash, the save and the
  restore read it, and the round-trip property varies the profile.
- **`JSON.stringify` writes `null` for NaN and for both infinities.** A cache
  key built through it collapsed four distinct sea levels to one, in the
  function whose docstring promises every field travels into the key — so a
  lookup could be answered with a tile generated from different arithmetic.
  Non-finite numbers are spelled out. `heightfieldCache.test.ts` asks for four
  keys from four sea levels.
- **A memoized promise memoizes its rejection.** The browser terrain archive's
  open carried a one-second budget, which is a guess about a busy machine and
  not a verdict on the host; holding the rejected promise retired IndexedDB for
  the rest of the visit and every later landing regenerated ground already on
  disk. A rejection clears the memo. `terrainStore.test.ts` times the first
  open out and requires the store to reach the second.
- **A loop whose exit and whose progress come from two places.** The disk
  archive's eviction read the triggers' running tally and made progress by
  deleting rows: an empty table makes the subquery NULL, the delete match
  nothing and the tally still say over budget — a synchronous spin inside an
  open `BEGIN IMMEDIATE`, which no test timeout can interrupt, so the test for
  it runs in a child process under a deadline and the defect reports ETIMEDOUT
  rather than hanging the job.
- **A cell with no coverage held cloud, and Earth was overcast from orbit.**
  The density blended a cell's resolved and unresolved pictures by mixing
  each number on its own, fraction and σ, so where coverage was 0 the mix
  still held `(1 − f)·f·σ_k·p̄` of extinction: a quarter of the mean density
  at a half-resolved footprint. The far atlas read 0.96 cloud at every texel
  of a face whose coverage was 0. Blend the mean extinction, fraction × σ,
  and take σ as the ratio (`d338623a`, 10 Nov 2026, below).
- **The trace classed every texel as sky, in the reciprocal of the
  composite's units.** `R·compression/1000` and `1000/(compression·R)` both
  compile. The blocked air then took the sky's beam on every surface texel.
  The conversions live once, in `cloudCompositeAir.ts`, and the test reads
  the class off the blocked air's band ratio, which no quadrature moves
  (`9f332134`).
- **An opaque cloud wore every kilometer of air behind it.** The march exits
  under 1% transmittance, the blocked air stopped where the march did, and
  the composite draws `(1 − T_c)·L_a(0, t₁)` to the span's end: the horizon
  haze laid over every opaque cumulus. After an exit, and past the handover
  to the far march, the air to `t₁` is still blocked and has to be summed
  (`216692f5`, `e2f7fbc7`).
- **The history's clip held a sum and let its terms run.** It held the
  luminance of the cloud's light plus its blocked air inside the neighbors'
  and scaled both by one factor. Beside an opaque cell that factor has no
  bound, and a thin texel's light grew up to 79 times: black specks under the
  identity, white under the thin form. Each term is clipped in its own window
  (`20696e12`).
- **The field moved against its own wind.** The noise was read at origin plus
  drift, which moves a feature at minus the wind, while the history
  reprojected and the composite wrote velocity at plus it: 2·wind·Δt apart
  every frame. Read the lattice at origin minus drift (`eda24bc1`).
- **A scrub redrew one block, and one face, forever.** A jump restarted the
  far atlas's cursor at block 0 and the weather cube's queue at the eye's
  face, and under a scrub every frame is a jump, so the other 44 blocks and
  five faces never baked. A restart owes the whole cycle without moving the
  cursor, and the longest-stale face bakes first (`6ba3820d`, `ce6c78a4`).
- **A narrow target warmed the wrong program.** `compileAsync` builds a
  program after an await, by when the warm-up has put its target back, and
  three takes a fragment's output type from the target bound when it runs:
  `vec4` with none, `f32` for R16F, `vec2` for RG8. Every four-channel bake
  warmed right by coincidence, and the R16F depth copy, the RG8 volume and
  the R16F grid each built a second pipeline on their first frame. A target
  with fewer than four channels warms by drawing (`warmByDrawing`,
  `cf16b1af`).
- **An overlay marked for a layer the camera did not yet test compiled
  nothing at boot.** `compileAsync` drops an object whose layers fail the
  camera's, silently, so a mask set in a frame callback leaves every marked
  overlay to compile on its first drawn frame. The camera tests the layer
  from its creation. A light on layer 0 alone is the same trap from the other
  side: the second pass is dark and each overlay builds a second, unlit
  pipeline (Rule 69).
- **A storage texture regenerated a mip chain nobody asked for.** Three's
  `StorageTexture` keeps `generateMipmaps` on: at 16 × 16 it has 5 levels,
  and a sampled draw after a compute write takes 5 passes, four of them
  regenerating the chain. Every storage texture the clouds hold is made by
  one helper that turns it off.
- **A plain `sample()` in a loop compiles on Chrome and returns anything.**
  Three turns WGSL's derivative-uniformity check off outside Firefox. Every
  read inside the march names its level, and the test compiles a variant
  with one plain read to show the assertion can fail.
- **One NaN in the history blacks out the frame, and stays.** The history
  guards its reads and its writes: a value that is not finite takes the
  current one, and a current one that is not takes clear sky. Without the
  write guard both NaN cases fail.
- **The glory's first ring was found on a hump at the antisolar point.** In
  white light a 10 µm drop's redness climbs from the antisolar point to a
  small maximum at 0.5° before it falls. Taking ψ = 0 as the first minimum
  put the "first ring" there, 76% inside Laven's 24/r. The first minimum lies
  strictly past ψ = 0 (`mie.test.ts`).

## The five spikes, measured (19 Aug 2026)

Full write-ups with method and numbers in [`docs/spikes.md`](docs/spikes.md).
What matters here is the handful of facts that will otherwise be rediscovered
expensively.

- **`renderer.info.render.timestamp` lies on the canvas path.** It reported
  14.615 ms for a frame whose true GPU cost is 7.27 ms — it double-counts when
  three renders an output pass. Wall clock across `queue.onSubmittedWorkDone()`
  and a raw `timestamp-query` both agree with reality; that instrument does not.
  The first run of the TSL spike concluded "TSL is 2× slower" on the strength of
  it, which was false. This will bite the benchmark harness.
- **TSL costs nothing.** Generated WGSL ran at 1.000× hand-written, pixel-identical,
  in an interleaved same-harness comparison. The generator inlines every `Fn` and
  hoists every intermediate to a function-scope `var`; Metal removes the
  difference.
- **HDR output is one constructor parameter.** `WebGPURenderer({ outputType:
HalfFloatType })` sets both the `rgba16float` canvas format and
  `toneMapping: { mode: 'extended' }`. Setting `outputColorSpace` alone does
  nothing — `ColorManagement.getToneMappingMode()` has no caller in three r182.
- **`(dynamic-range: high)` is not a display test.** Chrome and Safari report true
  for an ordinary 2×-EDR laptop panel; Firefox reports false for the same display
  and cannot configure an `rgba16float` canvas at all. Detection has to be a
  capability probe.
- **Gaia is CC BY-NC 3.0 IGO.** Non-commercial, verified against ESA's license
  page — not "open with attribution", which is what the design bible said. It
  stays out of any shipped bundle until ESA says otherwise in writing.
- **The catalog is 12× cheaper than estimated.** 150 ly of HYG plus every
  confirmed planet inside it packs to ~159 KB brotli, against an estimate of
  ~2 MB. Size was never the constraint; HYG's completeness is — it holds ~52% of
  CNS5 within 25 pc.
- **HYG moved to Codeberg** and the GitHub copy is frozen at v4.1. The files are
  git-lfs pointers, so a `raw/` fetch silently returns 133 bytes of pointer text
  instead of data. Use the `media/` path and assert on the row count.
- **The Gamepad API caps at 16 axes / 32 buttons**, and on macOS Chromium indexes
  buttons by HID usage and _silently drops_ any usage above 32. WebHID has no such
  cap but exists only in Chromium.

## The horizon gap (resolved 20 Aug 2026 — it was the triangle winding)

**Standing on a world, there was a band of empty space at the horizon with
stars through it.** Three separate bugs were found and fixed while chasing this
(the sliding patch set, the render-time mismatch, the camera with no floor) and
the band survived all three, because the actual cause was the terrain winding
bug above: the mesh was culled from above everywhere, so the "ground" was the
datum sphere and the wedge between its limb (5.121° below the horizontal) and
eye level was open sky. With the winding fixed, the streamed terrain occludes
that wedge from the ground, exactly as real terrain should — a headless raycast
down the screen's center column now crosses from sky to terrain at eye level
and never reaches the sphere.

What remains true, and still matters from altitude: the datum sphere is drawn a
full relief below the datum, so once the camera is high enough that the edge of
the streamed set dips below the sphere's limb (~150 m at this site), the sunken
sphere shows beyond the terrain's edge again. That seam is the real "terrain to
the horizon" work — [the terrain quadtree](docs/roadmap.md#terrain) the roadmap
already names as the next milestone. From orbit the winding fix exposed the
other end of the same seam — the 3×3 window read as a lone tile floating on
the sphere — so `terrainOpacity` in `lod.ts` now fades streamed terrain out
entirely above one octave of the full-detail altitude (solid below ~16 km on
this body, gone above ~32 km, a transparency ramp between); the streamer stops
requesting patches at zero, and the sphere alone represents the planet up
there until the quadtree can do better. The measurements below are kept because
they are correct and the next milestone needs them — all from `s:SOL/b:0`,
landed at 0.35, −1.1:

| Quantity                                                | Value                                    |
| ------------------------------------------------------- | ---------------------------------------- |
| Body radius                                             | 2,864,333 m                              |
| `surface.maxElevation` (= `relief`)                     | 11,133 m                                 |
| Datum sphere drawn radius (`radius − relief`)           | 2,853,200 m                              |
| Camera height above that sphere, standing on the ground | 11,436 m                                 |
| Sphere's limb, below the horizontal                     | **5.121°** (≈ 64 px at 65° FOV / 812 px) |
| Streamed terrain, edge to edge                          | 5.2 km (3×3 patches at level 12)         |
| Farthest terrain vertex from the camera                 | 4.3 km                                   |

So the ground you stand on is a 5 km mesa floating 11 km above a featureless
sphere. From the ground the mesa now hides the sphere entirely; from altitude
the wedge of sky between the mesa's edge and the sphere's limb reappears. The
sink is deliberate — `scene.ts` explains that a sphere at the datum hides every
valley on the planet — and it is the _right_ call from orbit and the wrong one
near the ground.

Approaches considered and not taken for that remaining seam, with the
arithmetic:

- **Blend the sink to zero near the surface.** Shrinks the band from 5.1° to
  ~1° (64 px to 13 px). Cheap, but a mitigation: any sphere below your feet has
  its limb below your horizon, so the band never closes.
- **Sphere at the local ground radius.** Closes the band exactly, and submerges
  every near patch that dips below it — an ocean without water.
- **Terrain to the horizon.** The only one that removes it rather than shrinking
  it, and it is [the terrain quadtree](docs/roadmap.md#terrain) already named as
  the next milestone. The true horizon from 2 m up on this body is 3.4 km, so
  the streamed set is already within a factor of two of covering it.

## The WebGPU and TSL migration (20 Aug 2026)

`docs/design/technical.md` § The WebGPU migration, carried out. The renderer is
now `WebGPURenderer` with TSL node materials; WebGL 2 is retained as
`WebGPURenderer`'s own fallback backend, so there is one set of node graphs and
no second material path. `packages/rendering` did not change and could not — it
emits plain data and has never imported Three.js, which is the whole reason the
swap was confined to `apps/game/src/render/` and `apps/game/src/scene/`.

Verified on the real GPU rather than only in CI: WebGPU backend, extended-range
output resolved on a display reporting `dynamic-range: high`, 60–70 fps in orbit,
on the surface and on approach, zero GPU validation errors.

What is genuinely new rather than ported: a capability probe and the three-state
HDR override `docs/design/art.md` calls mandatory; a tone curve that _is_ stock
ACES at headroom 1 and lifts only above the shoulder beyond it; an analytic
atmosphere with a real path integral; and a star field of instanced sprites.

### Four things that must not come back

- **WebGPU has no point size.** `PointsNodeMaterial.sizeNode` is ignored on a
  `Points` object under the WebGPU backend — every point renders at one pixel —
  and honored on the WebGL fallback. The star field is a `Sprite` with an
  instanced position attribute and `Sprite.count` for exactly this reason. A bug
  visible only on the _primary_ backend is the worst shape a rendering bug has.
- **A `vec3` clamped against `float` bounds renders black, silently.**
  `clamp(graded, 0, headroomUniform)` generated a WGSL `clamp` whose arguments did
  not agree on a type: no warning, no exception, no console output, an entirely
  black frame. `graded.clamp()` gets away with plain numbers because a const is
  converted where a uniform node is not. Both bounds are `vec3(...)` now.
- **React Three Fiber cannot release a `WebGPURenderer`.** Its unmount path calls
  `renderLists.dispose()` and `forceContextLoss()`, both WebGL-only and both
  optional-chained, so both are silent no-ops. Two renderers then share one canvas
  and disagree about its size — `depthBuffer` at 300×150 against attachments at
  1800×1026 — and every frame submits an invalid command buffer until Chrome kills
  the tab. StrictMode's double mount reaches it in development and the HDR toggle
  reaches it by design. `releaseRenderer()` in the factory owns this now.
  **It does not reproduce at devicePixelRatio 1**, where the two renderers happen
  to agree, so headless verification reported it fixed while a Retina display was
  losing the tab on every load.
- **Never share the probe's `GPUDevice` with the renderer.** `requestDevice` is
  honored once per adapter, so a renderer that later wants its own gets a device
  that is already lost, and a device shared with something that outlives its
  creator has no owner. The probe destroys its own; three requests its own from a
  fresh adapter.

### And one instrument that lies

R3F sets `outputColorSpace` and `toneMapping` itself, in `configure()`, which runs
_after_ the async `gl` factory resolves — so it lands on top of the custom tone
curve and reverts the renderer to stock ACES with its clamp to [0, 1]. Invisible
on the sRGB path; on the extended path it discards the entire range the migration
exists for. `commitToneCurve` in `onCreated` puts it back.

## Time warp, and the overlay that found it (20 Aug 2026)

`SimulationClock` capped every frame at `DEFAULT_MAX_STEPS = 8` ticks. At 60 fps
that is 480 ticks per second, which is **7.5× real time** — so of the seven
detents the dev dock offers, 1× through 100,000×, everything past 5× ran at
exactly the same speed and every tick above it was counted into `droppedTicks`
and never shown. The cap had been there since the clock was written.

The mistake was one budget doing two jobs. Eight ticks is the right guard against
a _stalled_ frame — a backgrounded tab returning after a minute must not try to
run 3,840 ticks — and the wrong one for a _deliberate_ frame, and the clock could
not tell the difference. The budget now scales with the requested time scale,
bounded by `MAX_WARP_STEPS = 2048`, so 1× behaves exactly as it always did and
warp gets what it asks for up to a ceiling. Measured after: 1×, 5×, 25×, 100× and
1000× all deliver in full; 100,000× delivers 1,927× and says so.

`ClockStatus.achievedTimeScale` is the "says so". It is a ratio of ticks wanted
to ticks run, not a sampled rate, so it reads exactly `timeScale` when the clock
is keeping up and does not wobble at 1×.

### The perf overlay

Dock tab three, `P`. `Series` in `packages/devtools` is the ring buffer and its
statistics — pure arithmetic, property-tested in Node against a plain array,
because a wrapped index and a nearest-rank percentile are three chances to be off
by one and none of them would look wrong on a plot. `apps/game` supplies what to
sample. `push` allocates nothing; `clock.achievedTimeScale` and `pool.queued`
exist as getters so the per-frame sample does not build two throwaway objects to
read two numbers.

Measured on an M5 at 1000×760, dpr 2, extended HDR — 60 fps in orbit, on approach
and on the surface; engine 0.19–0.23 ms; GPU 1.85–2.70 ms/frame; 10–17 draw
calls; 66–74 MB heap.

### Three more things that must not come back

- **`renderer.info` is reset by three's own rAF loop, not by the render.**
  `Info.autoReset` is honored inside `Animation`, a `requestAnimationFrame`
  three starts for itself and keeps running whether or not anything uses it. With
  R3F driving the renderer instead, that reset lands at a moment unrelated to any
  frame R3F draws: `info.render.drawCalls` read from the frame loop was reliably
  **0** while the identical field read from the console was **11**. A counter
  that is right when you inspect it and wrong when you record it is worse than no
  counter. `autoReset` is off and `GameEngine.frame` resets it after sampling.
- **React Compiler froze the entire overlay on its first render.** Every input to
  the panel is a `GameEngine` that never changes identity, so
  `metrics.period.summarize()` looks like a pure call on a stable object and is
  computed once. It is not pure — it reads a ring buffer the frame loop is still
  writing to. The panel showed its first frame's numbers for the rest of the
  session, reporting `starting…` for a renderer that had been live for minutes.
  `'use no memo'` is the documented opt-out and those three components carry it.
  This will happen again to anything that renders live mutable state.
- **A frame _period_ is not a frame _budget_.** The budget is 16.6 ms of work;
  the plot samples the interval between animation frames, and on a vsynced
  display that interval is pinned near 16.67 ms no matter how little work
  happened. Coloring the plot on the budget alone marked a comfortable 60 fps as
  over budget permanently. The dashed rule is the budget; the warning fires at
  25 ms, which jitter cannot reach and a missed vsync always does.

## Hosting: the client is on a URL (20 Aug 2026)

`docs/hosting.md` H0 and H1, plus half of H2. Live at
<https://inertialrefd.jaquers.workers.dev>, served by `apps/server` — one
Cloudflare Worker holding the static bundle, `/api/health`, and `/ws` reserved
behind a deliberate 501. No Durable Object, no D1, no socket: everything stood
up, nothing load-bearing.

- **The whole change is above `packages/`, and that was the point.** Standing up
  an origin, an API and a versioned handshake required no change to the
  simulation core at all. The two things that did move below `apps/` were a
  decoder loop that belonged in the combinators and the H0 fix — the seams held.
- **H0 first: the debug overlay was computing partition keys itself.**
  `inspect.ts` scanned an entity's frame chain for an `s:` prefix and returned
  the frame id, which matched `partitionForAddress` only because the frame
  grammar and the partition grammar spell a system the same way. The frame
  grammar's owner now supplies the inverse (`systemOfFrameId`), and the overlay
  composes it with `partitionForAddress`. The test that guarded this asserted the
  literal `'s:SOL'` — which passes for both the right answer and the coincidence
  — so it now compares against the router's own output.
- **A 200 is not a server.** `/api/health` is decoded, not trusted:
  `decodeServerHealth` plus `incompatibility()` in `packages/protocol/src/net.ts`.
  A captive portal answers every request cheerfully with an HTML login page, and
  status-checking alone cannot tell that from a healthy server. Verified in the
  browser against the live deployment, along with a version mismatch, a dead
  server, and the browser's own offline event.
- **An algorithm one side has never heard of is a mismatch, not a default.** The
  tempting behavior — ignore unknown keys in the generation manifest — makes the
  handshake pass in exactly the case it exists to catch, because a generator the
  server runs and the client does not is a universe the client cannot derive.
- **The service worker cached `/api` for the lifetime of the cache.** Fixed in
  three layers, because the failure is silent, survives reloads and looks exactly
  like an outage: the worker returns early for `/api` and `/ws`, the Worker sends
  `no-store`, the client's probe asks for `no-store`. Two adjacent bugs went with
  it — cache-first pinned the _unhashed_ files in `public/` forever (now
  stale-while-revalidate; only content-hashed `/assets/*` stays cache-first), and
  a hand-bumped cache name meant dead chunks accumulated across deploys (now
  named after the build id, which arrives on the registration URL because
  `sw.js` is copied verbatim and never compiled).
- **The service worker is now tested, in Node.** `serviceWorker.test.ts` loads
  the real file, installs its real handlers against stubbed globals and asks it
  what it would do. A mirror of the policy would have passed while the policy
  drifted — the same trap as the terrain-normals test. It asserts the bypass
  covers exactly the paths `net.ts` declares, which is the one duplication that
  could not be removed.
- **`Date.now()` in a Worker is not the time.** It returns the time of the last
  I/O and does not advance during execution — a Spectre mitigation. The health
  record deliberately carries no timestamp; a clock read there would be
  authoritative-looking and wrong.
- **pnpm 11 wants `allowBuilds`, not `onlyBuiltDependencies`.** `workerd` ships a
  native binary and its postinstall was being skipped, which fails at
  `wrangler dev` rather than at install.
- The bundle grew 2.2 KB gzip (503.9 KB by Vite's reporter). The figure recorded
  under **Known gaps** and in `docs/design/technical.md` predates this and was
  taken with an unrecorded instrument; refreshing it wants one deliberate
  measurement pass, not five edits.

## The authority port (20 Aug 2026)

`docs/hosting.md` H3. `packages/net` (layer 5) holds `AuthorityPort` and
`LocalAuthority`; `openSession` takes one and defaults to local. **Nothing about
the simulation changed** — capability check 12 still reports state hash
`804b2d58` at tick 513, and a session opened with an injected authority produces
a byte-identical hash to one opened without.

- **The seam is the default, not a branch.** `openSession` has no `if (online)`
  anywhere: it always joins an authority, and the one it constructs when nobody
  passes another is a `LocalAuthority` over its own world. That means the
  single-player path is what the browser client, the headless runner, the
  capability checks and every test exercise by default — which is the only
  mechanism that reliably keeps it from rotting into a stub, and the reason it
  is worth building before there is anything remote to talk to.
- **`LocalAuthority` is degenerate, not fake, and the tests say so.** The
  temptation with an implementation that mostly does nothing is to assert that
  it does nothing, which passes equally well once it has quietly stopped doing
  the things it should. So the tests assert true statements instead: which
  partition, refused on what grounds, and that it never emits an `entities`
  update however much intent it is handed. An authority echoing a client's own
  ship back at it would fight the local simulation every tick.
- **`status().partition` is recomputed, never remembered.** A remembered one is
  right until the first frame transition and quietly wrong afterward. Flying
  Sol → Alpha Centauri moves the reported authority from `s:SOL` to
  `s:HIP71683` with nothing driving it, so ADR-0008's open handoff question is
  now something you watch on the overlay rather than discover inside a Durable
  Object.
- **Refusal is a `Result`, not a rejection.** A version mismatch is an answer;
  the save loader treats a newer schema the same way and for the same reason.
  `LocalAuthority` runs the same `incompatibility()` check a remote one will, so
  the two cannot drift into different rules for the same question, and it
  additionally refuses a hello carrying a different seed — the seed _is_ the
  universe, so a replicated position would refer to a planet only one side has.
- **`incompatibility()` compares two peers, not a server and a client.** It was
  typed `(ServerHealth, ClientVersions)`, which made the local authority — a
  server to its own client — read as if it were borrowing the client's type.
  Now `(server: Versions, client: Versions)`, and the message reads in argument
  order: `terrain 1≠2` is server 1, client 2.
- **The port takes `() => World`, not a `World`.** Loading a save replaces the
  world wholesale; a holder of the reference goes on reporting about the
  discarded one. `openSession` already learned that (its `world` is a getter for
  exactly this reason), so the port was built with the same shape rather than
  relearning it.
- **`partitionForFrames` moved into `universe`.** Two callers now need "which
  partition owns this ship" — the overlay and the authority — and two
  open-codings of it is the bug H0 had just finished fixing. One implementation,
  in the package that owns both grammars.
- Not built, deliberately: `remote.ts`, `channel.ts`, and any caller for
  `submit`. Intent has no recipient until there is a socket, and shipping a
  transport that transports nothing is how a seam becomes fiction. `submitted`
  is on the overlay reading `0`, which is the first number worth having at H4.

## Real astronomy (20 Aug 2026)

The catalog stopped being 18 hand-transcribed stars and became an ingest.
`data/catalog/stars-150ly.irsc` is **7,123 real systems and 702 confirmed
planets** out to 150 light-years, built by `apps/ingest` from HYG v4.4 and the
NASA Exoplanet Archive, committed at 458 KB (179 KB brotli), and fetched at
runtime as its own asset. Operating it is
[`docs/guides/catalog.md`](docs/guides/catalog.md); the design it implements
is [`docs/design/galaxy.md`](docs/design/galaxy.md).

The old `catalog.ts` said its shape was chosen "so that swapping the source does
not change anything downstream". It was right — the swap changed three function
signatures and no architecture — but "downstream" turned out to include four
things that were not obvious.

### The catalog is a second generation input, and it has to be an argument

`docs/design/galaxy.md` Rule 1 says the catalog version is an explicit input to
generation. The cheap implementation is a module-level singleton the generator
reads, and it would have been wrong in the specific way this project cannot
afford: the catalog changes when astronomy publishes, and a universe that
changes silently underneath a save invalidates every address in it.

So `resolveSystem`, `systemsWithin` and `new World({ … })` all take it. Five call
sites, one line each. `SaveGame` records `catalog` beside `generation` — it is a
string and `generation` is a map of numbers, which is the only reason it sits
beside rather than inside.

### Workers cannot have it, so tasks take what they need

Every worker task used to take a system id and resolve it, which now needs a
458 KB table in every worker in every pool to answer a question the caller
already knew the answer to. Two changes, both narrowing:

- `generateCell` takes a `CellContext` — how many cataloged stars are in this
  cell, and the radius inside which the catalog is complete. Those two scalars
  are the whole of what procedural generation needs from the catalog.
- `surveySystemTask` takes the resolved stub instead of an id. The caller had
  already resolved it; passing the id was asking for the work twice.

### Procedural fill has to subtract, and then stop

The density model says how many stars there **are**. The catalog says how many
of them somebody has written down. Those are different numbers and the difference
is the whole quantity:

- Generating the full expected count _on top of_ the catalog doubles the solar
  neighborhood — 7,123 real systems within 150 ly plus the ~40,000 the density
  model expects in the same volume.
- Generating none leaves it five times too sparse, because HYG holds about 59% of
  the known stars within 25 pc and none of the brown dwarfs.

So the fill is `expected − cataloged`. That was still wrong near the Sun: the
first run put a procedural M dwarf **3.4 light-years away**, closer than Proxima
Centauri, which would have been the astronomical discovery of the century. The
density model is right about how many stars there are and says nothing about how
many are _unknown_, and within a few parsecs that is all of the difference. Fill
is now suppressed inside `completeRadiusLightYears` (25 ly) and
`ingest.test.ts` asserts it.

The cost, stated rather than hidden: RECONS counts 462 objects within 10 parsecs
where HYG has 324, so the inner volume is now slightly under-populated with what
would be brown dwarfs and close companions. Under-populating with L and T dwarfs
is a smaller lie than over-populating with front-page news.

### Addresses had to become issue ordinals

`b:2` used to mean "the third planet". With confirmed planets arriving from a
catalog that gains entries, it has to mean "the third body ever issued in this
system" — or confirming a hot Jupiter interior to everything else renumbers the
system and every save pointing at those worlds is silently wrong (ADR-0009,
Rule 2). Confirmed planets are issued first in discovery order, which the
exoplanet letters already encode; projected ones fill after, and any projection
landing within a factor of 1.5 of a confirmed orbit is dropped rather than moved.
`orbitalOrder(system)` sorts for display. Earth is `b:2` and stays `b:2`.

## What the data itself taught (20 Aug 2026)

Four things that were measured rather than assumed, and one that reversed an
assumption.

**The spectral classification beats the color index.** B−V is the obvious
temperature source — 89% of the catalog carries one — and it is worse: 4.7%
mean absolute error against 17 published temperatures, versus 2.8% for the
classification, and 18% at the worst case against 5%. Ballesteros' fit bends
badly at the red end, which is where three quarters of the neighborhood lives.
The measured exception is giants, where B−V wins because the classification ladder
is coarse exactly where a giant's temperature moves fast.

**Two defensible tables are not interchangeable inputs to one calculation.** The
first version paired Pecaut & Mamajek bolometric corrections with an older
temperature scale. Each is standard. Together they put Proxima Centauri at a
third of its real luminosity, because the correction was being read at a
temperature the correction's own authors would not have assigned. Everything is
on one calibration now: **T 1.3%, L 12%, R 6%** mean absolute error.

**The published bolometric correction polynomial is wrong where most stars are.**
Flower (1996) with Torres' (2010) corrected coefficients is the usual reference
and is fine above ~4,000 K. Below that it extrapolates past its calibrators: it
returned −3.11 for Barnard's Star where the published luminosity implies −2.36,
putting the star at **twice** its real luminosity. M dwarfs are three quarters of
the solar neighborhood, so the polynomial was wrong about most of the sky.

**`spect[0]` is wrong about 13% of the catalog and never says so.** `dM4` is an
M dwarf, `sdM4` is a subdwarf, `DA2` is a white dwarf, `A0m...` is an A0 with a
peculiarity, and 571 entries within 150 ly are the single lowercase letter `m`.
The parser now has a golden vector for every one of those shapes and leaves 2 of
7,123 unread.

**An id is not a name, and a name is not stable.** Three jobs, and conflating
them is how a star gets displayed as `HIP71683`. The id ladder is ordered by how
_stable_ each designation is, because nobody reads an id and everything depends
on it not moving; the name ladder is ordered by how _familiar_ it is. Two clauses
in the naming rule were arrived at only by looking at the output:

- **α Centauri's components are named Rigil Kentaurus and Toliman**, and neither
  names the system. When more than one component carries a proper name, the
  shared designation is the only name that refers to the whole thing. Sirius is
  the opposite case and must keep its proper name, which is why the rule counts
  named components rather than preferring designations for every multiple.
- **HYG's proper names contain both `Sirius` and `Ran`**, and nobody has ever
  called ε Eridani "Ran". The IAU's 2015–2018 assignments largely went to fainter
  stars whose designations were already the name in use, so a proper name loses
  below naked-eye prominence (magnitude 3). Alcor at 4.0 is the known miss.

Expanding Bayer and Flamsteed designations through the constellation genitive is
what turns `Tau Cet` into `Tau Ceti`. Only 214 systems within 150 ly have an IAU
proper name; 649 have a Bayer or Flamsteed designation, so one 88-row table
roughly quadruples the number of stars with a name a human recognizes.

**Completeness, not size, is the constraint.** 178 confirmed planets around 117
hosts are dropped because HYG does not contain the host at all — TRAPPIST-1 among
them, at V = 18.8. That is not a matching failure; it is the horizon of knowledge,
and the star map is supposed to draw it.

**A version has to digest what ships, not what was downloaded.** The catalog
version is a generation input, so it must change exactly when the data changes.
Hashing the source files fails that in both directions — the NASA archive's TAP
service returned two different digests an hour apart for a query whose 702
matched planets were identical. It digests the packed output instead, with the
metadata excluded because the metadata contains the version.

**Flux is not brightness.** The starfield now carries a per-star blackbody color
and an apparent brightness instead of one hard-coded blue-white, and the first
attempt normalized linear flux against the brightest star in view. Measured in
Chrome at Alpha Centauri: a 40 ly sweep spans **20.7 magnitudes** — a factor of
10^8 — with the median at 13.2, so the median star came out at 10^-5 of the
maximum and the sky rendered black. Converting to apparent magnitude and mapping
that onto a ramp is what a magnitude scale is _for_, and it is roughly how the
eye responds. Both size and intensity keep a floor, because a sprite that is only
smaller stops reading as fainter once it is down to a pixel. Only reproducible in
a browser: this is a shader path, and there is no CPU backend to evaluate a TSL
graph in.

## The Solar System, rendered (20 Aug 2026)

Sol stopped being eight generated planets around a real star and became the
Solar System: **eight planets and twenty moons**, with measured radii,
oblateness, axial tilts, rotation periods, albedos, ring geometry and
atmospheres, from the NASA/JPL fact sheets. And they are drawn from photographs —
19 surface, elevation, cloud and ring maps, 10.7 MB, built by `apps/ingest` from
NASA, USGS and Solar System Scope imagery.

Operating it is [`docs/guides/catalog.md`](docs/guides/catalog.md#planetary-surface-maps);
the shading is [`docs/concepts/rendering.md`](docs/concepts/rendering.md#planetary-surfaces).

### Sol is the one special case in the generator, and it earns it

`generateSystem` branches on `stub.id === SOL` and delegates to
`solar/system.ts`. Every other system in the game is a real star with projected
bodies around it; this is the only one where the whole system is known and the
player has seen the photographs, so a generated substitute is not merely
unverifiable, it is visibly wrong. The Solar System's data moved _out_ of the
packed catalog in the same change: eight rows in a planet table cannot carry
twenty moons, oblateness, axial tilt and ring geometry, and none of it is
catalog data. They are facts, and they live in source.

The Sun itself is built from the IAU's defining constants rather than from its
own catalog row. The photometric pipeline reads Sol back as 0.973 L☉ and 0.987
R☉, which is a fair measure of how well the method works and is the best
available answer for every _other_ star. For this one there is a defined answer,
and using the estimate would make the one object every player can check the only
one that is knowably wrong.

### Planetary surfaces are not Lambertian

The largest single change to how a body looks, and it is a physics correction
rather than a style choice. The full Moon is _flat_ — no limb darkening at all —
because regolith backscatters. A Lambertian moon has a bright center and a dark
rim, which is what a standard material produces and what nobody has ever
photographed. The diffuse term is now the lunar-Lambert blend of Lambert and
Lommel-Seeliger, weighted per body by whether it has an atmosphere.

Everything else follows from taking that seriously: the tangent frame is built
from the body's spin axis rather than a UV channel, shadowing decisions use the
geometric normal rather than the mapped one (or normal-mapped slopes catch the
sun across the terminator and float as lit specks in the dark), and rings
scatter through the standard slab result rather than a Lambert stand-in.

### Bugs worth not reintroducing

**`toColorspace('b-w')` downcasts 16-bit elevation, silently.** libvips calls
8-bit grayscale `b-w`, so it truncated LOLA's 16-bit product; a following
`raw({depth:'ushort'})` widened the container back to two bytes without restoring
the range. Every gradient came out 256× too small and the Moon's normal map was
_perfectly flat_ — a valid file, a plausible pipeline, and no error anywhere.
`grey16` is the one that preserves it — a libvips interpretation nickname, which
is why it keeps the British spelling; sharp accepts `gray16` and silently leaves
the pipeline in three-channel sRGB16. The meters-per-value scale now
calibrates itself against the field's own range so a unit bug of this class
cannot recur.

**GEBCO_08 has no bathymetry.** 77.5% of it is exactly zero. The ocean mask is a
threshold rather than a sign test, which was found by looking at the histogram
rather than at the filename. It comes out at 69% ocean coverage against a true
71%.

**Meshes added imperatively must be removed imperatively.** Bodies are mutated
rather than reconciled — deliberately, and the header of `SceneView.tsx` says
why — but that means React knows nothing about them. A hot reload left the
previous mount's objects parented to the scene with nothing updating them, and a
stale Saturn ring forty thousand kilometers wide hung across the Moon as a set of
dark horizontal bands that read convincingly as a texture bug. The textures were
fine. There is an unmount effect now.

**Two tests were spawning ships underground.** Both landing tests placed the ship
relative to the _datum_, which is a sea-level convention with terrain either side
of it. They passed only because the generated planet they happened to land on had
low ground at that longitude; against the real Venus, whose terrain reaches
6.9 km, "hovering 30 m up" is nearly seven kilometers below the surface. They
spawn against `surfaceRadius` now. The hard-landing test also moved to an airless
body: Venus's surface air is 65 kg/m³ and 400 m/s becomes a few meters per second
long before the ground arrives, which is the drag model working and not what that
test is about.

**Phobos cannot be orbited.** Its sphere of influence is 7.2 km and its radius is
11.3 km, so there is no altitude above it that is still bound to it. Parking
there and being handed back to Mars is the correct outcome, `canHoldOrbit` is how
the harness and the test agree on which case they are in, and the test asserts
that at least one such body exists so the check cannot quietly stop testing it.

**The two-body parameter is `G(M + m)`.** The frame graph propagates a body
relative to its primary's center, and the relative orbit obeys `G(M+m)`, not
`G·M`. Fine to a part per million for a planet around a star; for the Moon, which
is 1.2% of Earth, it is the difference between the published 27.3217-day sidereal
period and 27.45.

## The camera as an instrument (21 Aug 2026)

The pass that made the render answerable to photographs. Reference frames live
in `design/inspiration/`; every change below was iterated against them in the
browser, shot by shot.

**Camera bookmarks** (`packages/devtools/src/shots.ts`, `ir.shot(name,
address?)`, dock → shots). Seven named compositions — full-face, gibbous, half,
crescent, glint, sunset, oblique — each placed by phase angle, distance in body
radii, and an aim (center, sunward horizon, or the specular point). The debug
orbit parks one radius up, where a planet fills a 65° view with a magnified 60°
cap of itself; that is why the continents looked too big. Blue Marble is a
~4.5-radii shot, and the bookmarks put the ship where the photographs were
taken. Placement is pure geometry in the body frame, property-tested; the first
implementation rotated about the pole and got the phase wrong whenever the sun
left the equatorial plane, which the exact-phase assertion caught. `engine.
showShip` hides the debug hardware, because a gray cone parked dead center
defeats the point of composing.

**Aerial perspective on the surface** (`render/planet.ts`). The atmosphere
shell only survives the depth test _outside_ the planet's silhouette, so
everything the air does in front of the ground has to happen in the surface
material: a blue lift at nadir thickening to a white-blue wash at the limb,
sunlight reddening near the terminator (keyed to geometric incidence — the
sun's altitude, not any hill's slope), and night lights dimmed under slant air.
This is the term that turned the disk from a map on a sphere into something
photographed through weather.

**Water is a material, not a color.** The ocean mask (normal-map alpha)
flattens the albedo 65% toward deep-ocean blue — the map's ocean is
bathymetry, which no photograph shows — and carries the sun-glint: two Blinn
lobes (core in a wide skirt, the wave field being in no map) under a Schlick
Fresnel, so the glint is a modest white spot under a high sun and a blown
white-gold sheet toward the limb, into the HDR headroom.

**The shell got density and a twilight ring** (`render/materials.ts`). Optical
depth is now weighted by an exponential of the altitude at the ray's closest
approach — clamped to the segment, so it degrades to the camera's own altitude
for a sky viewed from the ground — which replaced the hard-edged halo band with
a limb that thins by e-folds to space. Color comes from that depth: thin air
stays the zenith color, thick air whitens (multiple scattering), and dense air
near the terminator warms to the limb color, concentrated toward the sun's
azimuth — the ISS dusk stack, orange under white under blue, falling off to
steel blue along the limb. A two-lobe forward-scatter term stretches the ring
around a crescent's dark limb.

**`HazeLayer.thickness`** (0..1, Earth = 1) is what keeps one shader honest
across nine atmospheres: Mars at 0.15 stays a translucent butterscotch that can
never scatter its way to white, the giants at 0.3–0.45 wear a whisper of limb
haze rather than Earth's glowing ring, and procedural worlds derive it from
their generated surface density. Authored per body in `solar/bodies.ts`;
rendering with one constant painted Mars with Earth's white halo.

**The lens flare** (`render/flare.ts`, `flareMath.ts`). Seven additive quads in
camera space — PSF glow, streak, three coated-iris ghosts, a sunward ghost, and
the red aperture ring from the ISS sunset frame — strung on the sun→center
axis. Occlusion is analytic against the scene description rather than a depth
readback, which is what lets the flare fade smoothly and redden as the star
slides behind a limb; the math is pure and tested in Node. Ghosts fade when
they overlap the star's own image (a centered sun otherwise wears them as a
targeting reticle). One trap worth remembering: disposing a `useMemo`'d GPU
resource in an effect cleanup empties it for good under StrictMode's
mount–cleanup–remount — `Starfield` was already the precedent for not doing so.

**The alpha rectangles** (21 Aug 2026), because the diagnosis will be wanted
again. The flare's quads rendered as hard, dim rectangles on an EDR display,
with the stars inside them dimmed — and every plausible suspect was innocent.
The radial profiles reach zero before the quad edges; `debug.getShaderAsync`
proved the compiled WGSL was exactly the authored graph; and the blend factors
for `AdditiveBlending` are the textbook `(SrcAlpha, One)`. The killer was the
channel nobody was looking at: the preset _also_ blends alpha `(One, One)`,
the renderer clears to **alpha 0**, and the `rgba16float` canvas is composited
premultiplied — so each quad stamped its footprint into the alpha channel, and
Chrome's compositor turned that stamp into visible brightness structure
(un-premultiplying by an alpha of 2 is what dimmed the stars). The fix is two
halves, and both are needed: the clear is opaque black (`createRenderer.ts` —
space is black, not transparent), and every additive material — flare and
starfield — uses `CustomBlending` with the preset's color factors but alpha
factors `(Zero, One)`, so nothing additive touches dst alpha again. Silencing
alpha _without_ the opaque clear inverts the failure: additive color over
alpha-0 sky is discarded whole by the compositor, which is its own hour of
confusion.

**The startup race** (21 Aug 2026): about half of all page loads came up
permanently black — HUD alive, world ticking, renderer built, tone curve
selected, framebuffer full-size, and not one line in any console. StrictMode
invokes the async `gl` factory once per doubled mount, and the two builds ran
_concurrently_: two `WebGPURenderer`s, each with **its own `GPUDevice`**, both
configuring the one canvas context. A context belongs to the device that
configured it last, so whenever that was the corpse's, the surviving
renderer's every present targeted a foreign device's swapchain texture —
invalid command buffers, dropped silently by Dawn, forever. The fix is one
invariant: **one build per (canvas, preference)**. The factory memoizes, so
the StrictMode re-invocation adopts the same renderer; a real rebuild (the
HDR preference remounting the canvas) queues behind whatever is in flight, so
release-then-configure is atomic and the last build always belongs to the
mount that survives. The App-level cleanup effect that also called
`releaseRenderer()` is gone — under StrictMode its cleanup fires between the
doubled mounts and could dispose the renderer the memo was about to hand out;
the factory is the sole owner of disposal now. Two false trails worth
remembering: serializing the builds _without_ the memo made the kill
deterministic instead of fixing it (the second build disposed the renderer
the live root had already adopted), and a page loaded in a hidden tab shows
the same black symptom benignly — R3F defers canvas creation until the
ResizeObserver fires, which a hidden document does not do until it becomes
visible. That one recovers on focus and is the browser, not a bug.

**Graphics and camera panels** in the dock (21 Aug 2026). `graphics` holds
render-feature switches — lens flare only, so far — and `camera` holds a field
of view slider (20–110°, default 65°): the knob that separates the flying
frame from the photographic one. Both write plain presentation fields on
`GameEngine` (`lensFlare`, `fov`), persisted like the HDR override;
`CameraRig` applies the FOV because the R3F camera is rebuilt whenever the
canvas remounts, and `SunFlare` reads the toggle per frame. Turning a feature
off to isolate an artifact is how the alpha bug above was pinned to the flare
rather than the tone curve.

**Shots and orbits take their sun from the system, not the frame parent**
(21 Aug 2026, `devtools/harness.ts` `#toStar`). The sun direction fed to
`placeShot` and `orbit` was the direction of the frame's _parent_ — the star
for a planet, the **planet** for a moon — so every bookmark on a moon was
composed against its primary: `full-face` on Luna framed the earthlit side at
whatever phase Earth was in. The regression test measures the actual
sun–moon–camera angle of a `half` shot on Luna and demands 90°; it failed at
82° before the fix. A system frame's origin is its star, which is the one fact
the helper needs.

**Traveling to a star means the star** (21 Aug 2026). `goTo` with a system
designation used to arrive at `planets[0]`; it now parks in the _system_ frame
in a circular orbit of the star itself — eight stellar radii, where the disk
subtends ~14° — with the nose on it, and `orbit` accepts a system address the
same way. The star has no `Body` and no frame of its own; it _is_ the system
frame's origin, which is why none of the body machinery applied and the case
needed its own `#orbitStar`.

**Framed compositions hold** (21 Aug 2026, `#trackOrbit`). A teleport leaves
angular velocity at zero — a nose fixed in inertial space — so the body a shot
had framed slid out of the picture as the orbit proceeded. Every arrival that
promises "looking at it" now spins the ship at its own orbital rate,
`ω = r × v / |r|²`, written in **body axes** because that is what the
integrator composes; twenty minutes of Luna's gibbous orbit drifted 10° off
target before, and holds to a fraction of a degree now. Flight assist is
switched off with it, deliberately: assist reads the tracking spin as tumble
and damps it away within seconds.

**The hidden-load black screen** (21 Aug 2026, `App.tsx`). R3F sizes its
canvas from a ResizeObserver, and Chrome does not deliver the initial
observation to a hidden document — which this page _is_ during every Vite
full-reload triggered from an editor in front of the browser. Becoming visible
again does not replay the lost observation: the canvas sat at the default
300×150 with no renderer built, a black screen with a healthy HUD that only a
manual window resize revived. The measurement hook also listens to window
`resize`, so App replays a synthetic one on `visibilitychange`; verified live
— the stuck canvas went from 300×150 to full size and built the WebGPU
renderer the moment the window surfaced.

**Normal maps are lossless, and the ocean mask moved to blue** (21 Aug 2026,
`ingest/textures.ts`, `render/planet.ts`). Two compounding artifacts, one
autopsy. Lossy WebP block-quantized the smooth slope fields: whole 8-pixel
rows of the Moon's green channel offset ±39 around neutral — bands of surface
tilted ~15°, invisible face-on, black latitude-parallel scratches under the
grazing light at every full-phase limb. Re-encoding losslessly then erased the
maps _entirely_: libwebp's lossless encoder "cleans" RGB under transparent
pixels, and the ocean mask lived in alpha — the Moon has no ocean, so its
alpha was 0 everywhere and its RGB went with it. The mask now rides the blue
channel (the shader reconstructs Z as √(1 − x² − y²), exact for a unit
normal), the maps ship as 3-channel lossless VP8L, and nothing in the pipeline
has opinions about a color channel. Measured: the Moon's worst adjacent-row
jump fell from 58.6 to 9.7, and what remains is terrain.

**Giants stopped wearing gaskets** (21 Aug 2026, `render/materials.ts`,
`SceneView`). The atmosphere shell was a sphere around an oblate planet: at
Saturn's 9.8% flattening the shell floated a tenth of a radius off each pole,
and the analytic "ground" — a sphere of the _equatorial_ radius — drew air
over ground the planet never fills, a detached gray ring around the whole
limb. Both ray endpoints are now mapped into a space stretched 1/flattening
along the spin axis, where the ellipsoid is the sphere the intersection math
assumes, and the mesh is scaled oblate to match. The density also gains a
`(1 − altitude)` factor so the shell ends by vanishing: the exponential alone
left ~1% at the ceiling, which the HDR canvas rendered as a hard hairline
ring.

**Giants got limb darkening, chroma and moving weather** (`render/planet.ts`,
tuning in `SceneView`). A deep atmosphere reflects from optical depth ~1, so
a grazing view sees higher, thinner, darker gas — `pow(μ, 0.55)` blended at
0.72 for giants, and the flat decal became a ball. The published maps are
near-true-color, paler than any released photograph; giants get the same
chroma stretch every press image has had (1.3 gas, 1.15 ice). And the bands
shear: a zonal-jet UV warp at the _real_ magnitudes (~110 m/s gas, ~400 m/s
ice) — invisible at 1×, visible differential rotation at high warp, exactly
like the real thing.

**Mapless rings are generated, not slabs** (`render/proceduralRings.ts`).
The opaque-white fallback drew Uranus's ring system as a cyan charcoal
compact disc four radii across. A mapless ring now gets a strip generated
from the owning body's kind, seeded from its address: ice giants get sparse
near-black threads with an ε-ring analog near the outer edge, gas giants a
banded sheet with gaps. The same strip feeds the ring slab and the
ring-shadow projection on the planet, so the shadow bands match the rings
that cast them; procedural strips keep their own grays (the body tint is what
dyed Uranus's threads cyan).

**The star has a surface** (`render/materials.ts`). Worley-noise granulation
— bright convection cells draining into dark intergranular lanes — over a
fractal mottling octave, churned by presentation time so a held star simmers
under warp; a chromosphere-orange warm-up at the limb. Visible because the
disk now _stops down_: at the authored radiance 8 every lane clips to the
tone ceiling and the surface work is one white circle, so `exposure` ramps
from 1 to 0.1 as the disk grows from 0.015 to 0.1 rad — a camera exposed for
the sun once the sun is the picture — and the lens flare fades on the same
ramp rather than repainting the stopped-down photosphere back to white. From
afar nothing changes: the star stays the reference white the HDR path is
built on.

**The atmosphere is precomputed scattering now** (21 Aug 2026,
`packages/rendering/src/atmosphere.ts`, `render/atmosphereLuts.ts`,
`createAtmosphereMaterial`). The analytic shell's named successor, delivered:
per-atmosphere transmittance T(r, μ) and Hillaire multiple-scattering
Ψ(r, μs) tables, baked on the CPU in **planet radii** — the one unit that
survives distance compression — from coefficients derived off the authored
`HazeLayer` (the zenith color _is_ the scattering spectrum; the limb color
tints the aerosol; `thickness` scales the column, calibrated so Earth's split
lands within a few percent of the real (0.046, 0.108, 0.265) optical depths).
The shader is a 12-sample march — two table reads per sample against spike
2's measured 256-sample/7.27 ms budget — compositing as L + T·background via
premultiplied custom blending, so night air genuinely dims the stars behind
it. Nothing asserts a color any more: the sunset ring is the table reddening
low-sun light, twilight is Ψ, Mars keeps butterscotch _and_ its blue dusk
from its own authored haze, and the first daytime blue sky ever drawn from a
planet's surface fell out for free. The bake is pure arrays in
`@inertialref/rendering`, property-tested in Node — monotonicity, horizon
extinction, sunset reddening, Ψ past the terminator — because the TSL graph
that consumes it cannot be.

Two traps for whoever touches it next. **TSL statements need a function
body**: `Loop` and `toVar` accumulators built at material scope compile
cleanly, log nothing, and render a vacuum — the march must live inside the
`Fn(() => …)()` that owns its stack, and the first unmistakable symptom was
a black noon sky over a sunlit ground while every limb still looked vaguely
atmospheric (the _surface_ material's veil was doing all the work). And
**ground rays need a forward test**: `step(impact², 1)` alone counts the
backwards extension of an up-ray as meeting the ground, which zeroes the
zenith sky from the surface; the `step(0, closest)` beside it is
load-bearing.

## A real hull, and the canvas that would not present (21 Aug 2026)

The debug cone is now the fallback rather than the ship. `data/models/` holds
glTF hulls with a manifest naming each one's file, true length and nose axis —
built as a registry because one ship was never going to stay one ship — and
`apps/game/src/render/shipModels.ts` loads, recenters, yaws nose-to−Z and
scales each to true meters (the Enterprise-D is 642.5 m; render space is
1 unit = 1 m and stays that way). The asset is “Star Trek Online | USS
Enterprise D” by LoganRolphh, CC BY 4.0, ~50k triangles with PBR maps and
emissive windows; provenance rides in the glTF's own `asset.extras` and in
`data/models/LICENSE.md`. Two rules fell out of it:

- **GLTFLoader is the one sanctioned crossing of the never-import-`three`
  rule**, and only because nothing it builds reaches the renderer: every
  classic material is rebuilt as a `MeshStandardNodeMaterial`, carrying maps,
  factors and `KHR_materials_emissive_strength` across. The shared classes —
  `Mesh`, `BufferGeometry`, `Texture` — are `three.core.js` either way, so
  identity holds.
- **The chase camera is a ratio, not a distance.** `chaseOffsetFor(length)`
  keeps any hull subtending the same angle; the hand-tuned 14 m offset remains
  as the debug-cone fallback. The meter/foot/inch props slide out past the
  active hull's beam, because ±4 m from the origin is now inside the saucer.

The same session killed the black-open bug for real. The earlier fix replayed
the canvas measurement on `visibilitychange`, which cured the hidden-reload
path and missed the other one: **the mount-time kick races
`createRenderer`'s async device probe and `init()`, and a measurement kicked
before R3F has a backend is lost with nothing scheduled to replay it** — a
focused fresh load could come up 300×150 and black until a manual window
resize. Two changes, both in `App.tsx`: the mount kick is unconditional
(dispatching `resize` sizes the canvas even in a hidden document — verified
live), and the renderer-ready callback kicks again one macrotask later, the
first moment a re-measure provably cannot be too early. `setTimeout`, not
`requestAnimationFrame`, because rAF never fires in a hidden tab and a
background load must still size its canvas for the frame that draws when
focused.

## The cinematic director, and a title sequence as a test target (21 Aug 2026)

The engine can now play scripted scenes over the live world — ADR-0010 — and
the proving scene is a shot-for-shot study of the 1987 television title
sequence, chosen because a frame-analyzed reference exists for it: 2742 frames
at 24000/1001 fps with measured shot boundaries, title fade windows, an
alternating 65/67-frame credit grid, and camera-hold constraints, all of which
are now asserted by tests. `ir.play('tng-intro')`, the dock's cutscene section,
Esc to skip; a transport bar carries play/pause/restart and a frame scrubber,
and `ir.seekCutscene(frame)` with the clock paused gives frame-exact stills for
the numeric verification loop. The boot path is untouched — the whole system is
one null check when idle.

Shape: pure cinematic arithmetic in `packages/rendering/cinematic.ts` (easings,
fade envelopes, the 4/7/4 warp-flash shape, Catmull-Rom routes over
`UniverseVector` beats, one- and two-target composition solvers), the director
and script in `packages/devtools` (`prepare(world)` resolves the stage against
live ephemerides once; `sample(frame)` is pure), the application in the host
(`buildScene` grew an eye override so LOD, star brightness and flare occlusion
follow the cinematic camera; `CameraRig`/`ShipModel`/warp effects/DOM overlay
prefer `engine.cinematic` when non-null). Stopping restores the player's
captured state through the same verbs a save-load uses.

What the recreation taught, at cost:

- **Relative choreography must stay relative.** The hero ship was first
  authored as absolute world beats anchored to the camera's position at each
  beat's own frame; the cruise camera covers ~1000 km per frame, the two
  splines ran through beats tens of thousands of kilometers apart, and they
  diverged mid-segment by tens of kilometers — the flyby rendered as a dot on
  the wrong side of the sky. Scene A's ship is now offset beats, interpolated
  in offset space and added to the camera at sample time.
- **Never track a hull crossing meters from the lens.** Per-frame look-at
  through the overhead pass whipped the camera through the vertical and
  rubber-banded after the receding ship. The pass is authored aim beats that
  pitch over the top once and freeze in a held stern view — and the ship then
  recedes along the held view's own axis, so the hold frames it by
  construction.
- **Light is staging.** The cruise runs down-sun so the approaching hull is
  lit full-face and the warp-out is backlit glare; the credits stage looks
  ~130° off the sun line so the fly-bys catch front light while the sun stays
  outside both the frame and the flare's edge fade. The first cruise direction
  was arbitrary and rendered the entire flyby as black-on-black.
- **The whiteout is a scene change, honestly.** Both the f240 match cut and
  the first warp flash swap stage under full cover — the same trick the
  reference plays.
- **The transit obeys the ephemeris.** The eclipse planet's moons are
  auditioned by how close their orbit lies to the camera's standoff sphere
  (Deimos at 6.9 Mars radii beats Phobos at 2.8, whose detour ballooned the
  eclipsed disk), each candidate's detour is checked for clearance against the
  planet, and when nothing fits the edit degrades to a plain eclipse.

The blank-boot bug also finally fell. Measured: a wedged boot submits the full
scene — 16 draw calls, 800k triangles, every frame — while the canvas never
presents, so `renderer.info` cannot detect it; the watchdog
(`render/presentationWatchdog.ts`) samples the canvas bitmap itself
(native-resolution strips, so a lone star still counts as lit) and climbs a
ladder: replay the measurement, then a _real_ one-pixel layout nudge (a
synthetic `resize` event never fires a ResizeObserver — which is why the old
fix lost to a human dragging the window edge) plus a swap-chain reset, and
finally — the only cure for the deep state, verified live against it — a
canvas remount via an epoch in `canvasKey`, at most once per load. Checks run
only while the document is visible; an occluded window legitimately never
presents.

The TNG fonts: `TNG_Credits.ttf` is a 1994 Macintosh TrueType with only a
(1,0) MacRoman cmap and no OS/2 table, which Chrome's sanitizer maps to
nothing; the build's WOFF2 gets a synthesized (3,1) Unicode cmap and OS/2
(fonttools; script in the session scratchpad, output committed). The reference
audio is a local MP3 the overlay discovers at `/tng-intro.mp3` and syncs to
the playhead within 80 ms; the path is gitignored because the track is
copyrighted music and must never enter the repository — publishing a render of
the full sequence would raise the same questions, which is why the demo stays
a demo.

## The title sequence, re-cut against its own frames (21 Aug 2026)

The first pass at `tng-intro` was written against the reference analysis's
_prose_. This one was written against its 2742 frames, and almost everything
the prose said about motion turned out to be a paraphrase of something else.
Every number below was measured — hull bounding boxes tracked frame by frame,
title masks row-banded, the two logotype words tracked through their throw —
and the ones that matter are now assertions in `cutscene.test.ts`.

**It is an edit, not a camera move.** The analysis calls f240–f1084 "one
unbroken 35 s camera move"; its own frames disagree. Jupiter is absent at f370
and fills the right half at f382. Saturn is gone by f530 and the screen is
empty until f691. Those are cuts, hidden by an empty starfield, and authoring
them as one spline is what produced a camera crossing five astronomical units
between beats and aiming at whatever it was between. `tngIntro.ts` is now a
shot list — eight shots, each with its own camera placed against its own
subject — and `CUTS` is the single table both the script and its tests read, so
a boundary cannot drift out of agreement with the assertion guarding it. Three
of the eight cameras do not move at all, which is not a simplification: a
starfield sits on the star shell, so camera _translation_ moves nothing in
frame, and once the hull is authored camera-relative there is nothing left for
the camera to do.

**Choreography is authored in the frame.** Ship beats are
`(frame, screen x, screen y, range)` through `screenOffset`, because that is
what a tracked bounding box gives you — a center and a width, and a width _is_
a range once the hull's length and the lens are known. Beats in this language
can be read straight off the analysis and diffed against it; the previous ones
were meters and resembled nothing in it. Range interpolates in **log** space:
an approach list spans four decades, and a Catmull-Rom over those knots in
meters overshoots through the camera and out the other side, which is why the
hull vanished for twenty frames before each warp-out.

What the frames actually show, against what the analysis had said:

- The hull does **not** approach as a dot dead ahead. It enters at the
  bottom-left _corner_ at f688, climbs across the frame, is barely closing
  between f760 and f792 (both measure 0.40 of the frame wide), then rushes in,
  fills the frame at f976 and banks away up-right without ever passing behind
  the lens.
- The main title is **not** a fade with a settle. Two words are thrown in from
  opposite sides at 2.25× size and decelerate onto their marks over 27 frames.
  The curve is a fit, not a taste: remaining offsets of 0.271 / 0.181 / 0.107
  at f1140 / f1144 / f1148 give p = 1.93, and that exponent then predicts f1137
  to a thousandth on all six channels — two positions and a scale, per word.
  What the analysis recorded as a "small settle over f1154–1162" is the tail of
  that throw.
- A **lens spike** bridges into both cards: a vertical anamorphic spindle,
  24 frames, rising over 11 and dying over 13, anchored where the ship went
  rather than on the frame's center. It is new vocabulary
  (`CinematicEffects.spark`) and it is what the title emerges from.
- Every credit is centered at x ≈ 0.50. The per-credit centroids in the old
  analysis drifted left only because they were pixel-weighted and the label
  line pulled them. A label sits 0.1056 of the frame height above its name and
  is flush _left_ with it, so it now rides the name's own element — the name's
  width is a property of the typeface, not a number a script can supply.
- Wipes one and three are the **same animation** 247 frames apart, to three
  decimal places; the middle one is its mirror in x. One function, an offset
  and a flag.
- Neither warp flash is a whiteout. f1090, the brightest frame in the piece,
  means 95 of 255 — a mid-blue field with a hot core. Driven at the old 3.5 the
  wash cleared the tone curve's shoulder on every channel and fifteen frames
  rendered as a white rectangle.

Two renderer capabilities came out of it, both useful outside a cutscene. The
flare now draws a **corona** when a body occults the star: visibility is zero
at totality, which is exactly when the ring is the entire shot, so gating the
whole group on it left a total eclipse as an unlit disk on an empty starfield.
And the cinematic camera is a **cleaner lens** — `artifacts` scales the ghost
chain to 0.05 while a script is playing, because the reference's optics put a
warm ball beside a planet and nothing else, and three gray iris ghosts marching
across an empty half-frame read as breakage.

Lessons with teeth:

- **Ask the font.** The overlay divided measured cap heights by guessed
  cap-height-to-em ratios (0.72, 0.7). `measureText().actualBoundingBoxAscent`
  says 0.80 and 0.595, which had every credit 19% too large and the logotype
  15% too small — and once the sizes were right, the tracking that had been
  compensating for them fell out at zero.
- **A light's screen position is a product.** With `lookAlong` leveling
  against the pole, the star lands at `−dot(toStar, forward)·dot(pole, forward)`
  for anything near the ecliptic, so _both_ terms must carry the right sign.
  The first cruise had the second one negative, put the key 32° below the axis,
  and lit the hull's belly through a four-hundred-frame approach in which the
  reference shows nothing but a brightly lit dorsal.
- **A shot lookup needs a fallback that is near, not last.** Frames are
  fractional, so one lands in the sliver between a shot's `to` and the next
  `from`; falling back to the last shot in the list teleported the camera five
  AU for a single frame.
- **The reference is not physically consistent, and that is allowed.** Its
  opening has broadly lit terrain _and_ the sun in frame beside the planet;
  those contradict — the star's measured screen position puts it 72° from the
  disk's center, which for a camera 1.2 radii up means the whole visible cap
  is past the terminator. Its key light and its sun sprite were placed
  independently. Staged against a real ephemeris you get one or the other, so
  the phase ramps instead: 78° at f125 where the cap is lit and the star is
  behind the lens, opening to 164° by f239 where the disk is the thin crescent
  the match cut needs and the star has swung into frame beside it.

## The verification loop, closed (22 Aug 2026)

The reference analysis was built to be diffed against, and now it is. Three
scripts in `~/Developer/tng-inertial/scripts/` close the loop:
`capture_render.mjs` drives this engine over the Chrome DevTools Protocol and
dumps 2742 frames at 1920×1080 in about five minutes, `compare_render.py`
measures the same three channels in both dumps and ranks the disagreements, and
`compare_sheets.py` stacks reference over render for the ones that need eyes.

Two things about the capture are worth knowing before anyone rebuilds it.
**A WebGPU canvas reads back blank**: `drawImage`/`toDataURL` from page script
returns mean luminance 0.0 on a frame that visibly shows Saturn, because the
swap-chain texture is invalidated at the end of the task that drew it.
`Page.captureScreenshot` takes the composited image instead — which also picks
up the DOM title overlay, so a canvas dump could never have been run through
`detect_titles.py` anyway. And **a capture must boot the page itself**: a tab
that has survived a session of hot reloads has a dead renderer, draws its HUD
happily, and waits forever for an `engine.gl` that is not coming back.

What it found, in one pass, that eyes had not:

- **Every credit was exactly four frames late** — nine of them, plus five on
  the Roddenberry card. The cause is that the reference's `firstVisibleFrame`
  is a _threshold crossing_, not a fade start: text at RGB (64,138,230) only
  clears the analysis's B≥195 floor at 85% opacity. `fadeEnvelope` now leads
  the measured frame by `THRESHOLD_FRACTION`, and the lag is +1 across the
  board. On the **rise only** — the same capture showed the trailing edges
  already on time, and applying it symmetrically left the logotype at 70%
  opacity nine frames after the reference had lost it.
- **The flashes were twice as bright as measured**, again: mean 176–186 across
  the peak against the reference's 81–100, after an earlier correction had
  already taken them off white. The mean is the number that settles this, and
  it is cheap to compute and impossible to eyeball.
- **The close pass was running at 6–14 mean luminance against 40–59**, and the
  reason was not the framing. The reference lights the hull's dorsal through
  the approach and its _ventral_ through the close pass; one directional light
  cannot do both. The cruise is now two shots with the key swung under the ship
  at f938 — the first frame where the hull is wider than the lens, so the cut
  is behind a wall of spaceship. Cruise exposure error fell from 11.0 to 4.9
  and its width error halved.
- **The nacelle glows were the brightest objects in the frame**, big enough to
  carry a mean of 86 while the hull under them sat at 11. Capping them at a
  fifth of that size revealed how dark the hull actually was, which is how the
  lighting problem got found at all.
- **The Venus cutaway had to go.** It stood in for the reference's f254–259
  foreground pass, which cannot be staged on Mars's anti-sun line; the capture
  measured it at mean 97 against the reference's 7–19 — the reference's body is
  a dark limb, not a lit cloud deck — and a cutaway loses the eclipse pair that
  the reference keeps on screen throughout. Seven frames of missing subject
  reads as a glitch, not a beat.

The titles and credits, meanwhile, came back at Δcx 0.008–0.021 and Δcy
0.002–0.021 of the frame, first try. Measuring the layout against the font's
own metrics had already done that work; the loop confirmed it rather than
correcting it, which is what a regression check is supposed to feel like.

## The overlay, hardened (22 Aug 2026)

The dock was built to be read, not to be survived, and a pass over it for the
inputs and failures a real session produces found one route to a black screen
that no watchdog can see, two silent-failure paths, and two arithmetic bugs.
`pnpm check` is green: 442 tests, 35 files.

### A HUD throw takes the canvas with it

React unmounts the whole tree when a render throws, and in this app the tree
contains the `<Canvas>`. So a body with no name, a `HarnessStatus` shaped like
last week's, or a series divided by its own zero length does not produce a
broken row — it produces a black screen with a healthy console, which is
exactly the symptom `render/presentationWatchdog.ts` exists to recover from,
arriving by a route that watchdog cannot observe. Verified by injecting a throw
into `harness.shots()`: before, the scene went; after, the navigate panel is
replaced and the tick keeps advancing behind it.

`hud/ErrorBoundary.tsx` is five small boundaries rather than one — per dock tab
(keyed on the tab, so leaving and returning **is** the reset), and one each
around the dock, the flight strip and the cutscene layer. One boundary around
the whole layer would take the dock down with whichever piece failed, and the
dock is how the simulation is driven. The fallback takes a `className` applied
to itself only, because the chrome it wraps positions _itself_ and a bare
fallback lands at the origin of a `pointer-events-none` layer with an
unclickable retry.

**Error boundaries do not work under `renderToStaticMarkup`.** React's string
renderer never calls `getDerivedStateFromError`, so `hud.test.ts` can assert the
boundary's error _normalization_ and nothing else; recovery is a browser check.
The same test file also cannot render the perf tab, because `fakeEngine` is a
harness in a trench coat and `PerfPanel` reads `engine.metrics`.

### Before the first commit there was nothing on screen

`main.tsx` awaits the packed catalog — a generation input, so the world cannot
be built without it — and until that resolved `#root` was empty. On a slow link,
or behind a service worker holding a bundle that no longer parses, that is an
indefinitely black page indistinguishable from a broken one, shown to the
audience that forms its impression in about a minute.

`index.html` now carries a boot line at the flight strip's own anchor, which
**React clears on its first commit** — the disappearance is the handoff, and the
10 s stall notice keys off exactly that (`document.getElementById('boot')`
returning null means the app is up). Its recovery unregisters service workers
before reloading, because a plain reload served by the same worker returns the
same broken bundle. `main.tsx` adds React 19's `onUncaughtError` plus a
DOM-built fatal panel appended to `document.body`, never to `#root`: after an
uncaught error React has unmounted the tree and still owns that container.

### Four things that must not come back

- **The navigation panel's error lived inside a collapsible section.** Every
  verb in `NavPanel` reported through one `error` state that was rendered inside
  `Section id="nav.go"` — whose open state is _persisted_. With that section
  collapsed, a failed `land`, `burn`, `generate` or scenario reported into a
  closed box and the button read as having done nothing. The banner is now above
  every section and names which verb failed.
- **"surveying…" was also the empty state.** Fly past the 8 ly survey radius and
  the destination list said it was still working, forever. Only one of those two
  answers has a next step, and it was the one being hidden.
- **The time-warp buttons were an index step over `WARP_STEPS`.** That only
  behaves when the clock's time scale is already one of them, and the clock is
  not only driven from the dock — `ir.warp(3)` from the console, or a save from
  when the ladder had different rungs, puts it between detents or past the top.
  From a console-set 200,000×, "slower" answered 1× and "faster" answered 5×.
  `hud/warp.ts` searches instead of indexing, and `warp.test.ts` checks that the
  result is always a rung and always moves the way it was asked to.
- **`usePersistentState` guarded `JSON.parse` and nothing else**, which is the
  failure that was never going to happen. `localStorage` outlives the code that
  wrote it: a `dock.tab` of `"nav"` from before the five tab names existed parses
  cleanly, matches no tab, and renders an empty dock with no active tab and no
  way back that is not devtools. A `camera.fov` of `NaN` or `5000` reaches the
  projection matrix. Every caller now passes an `Accept<T>` predicate and an
  unrecognized value is treated exactly like an absent one.

### The focus contract, which is subtler than it looks

Every control called `event.currentTarget.blur()` for a real reason: flight
input is a window-level keydown handler, so a clicked button that keeps focus
swallows Space — the pause key — and turns it into a second click on itself.
Blurring unconditionally solved that by making the dock untraversable; a
keyboard user who activated anything was returned to the top of the document.

`hud/focus.ts` blurs only when `event.detail > 0`. A click synthesized from
Enter or Space on a focused button reports `detail === 0` in every engine, so a
pointer keeps the old behavior exactly and a keyboard keeps its place — and a
focused button swallowing Space is correct there, because Space is what
activated it. `useShipControls` gained the matching half: `Tab` declines when
`event.target.closest('.hud-layer')` is non-null, so Tab still collapses the
dock from the canvas and moves between controls once you are inside it. Same
shape as `isTyping`, and for the same reason.

All four paths were checked in Chrome: mouse click → focus returns to `BODY`;
Space after one still pauses; Enter keeps focus on the control; Tab from the
canvas still collapses the dock. **Do not "simplify" this back to an
unconditional blur.**

### Smaller, but real

Unbounded joins (`loadedSystems`, `terrainCandidates`) are capped with a stated
`+N more` rather than silently cut — a list quietly truncated at eight reads as
a list of eight. Every truncating row, target row and header summary carries its
value as a `title`, because a value you can neither read nor hover is a value the
panel is not actually showing. Scenario buttons and `save`/`load` take busy
guards; ten impatient clicks were ten concurrent scenarios teleporting the same
ship. `flash()` held one timer instead of orphaning one per call, which is why
notices raised in bursts used to vanish early. Selection, caret and scrollbars
are themed from the palette — the dock scrolls internally and on any platform
without overlay scrollbars that gutter was the one bright rectangle in a
dark-adapted interface.

### What the colorize pass found before it started

Not built — recorded so the archaeology is not repeated. `SystemStub`
(`packages/universe/src/galaxy.ts`) already carries `temperature`, a computed
blackbody `color`, `cataloged` (which is provenance) and the confirmed
`planets`. **`TravelTarget` in `packages/devtools/src/travel.ts` carries none of
it** — the destination list gets a pre-formatted `detail` string and a boolean.

That matters because PRODUCT.md commits that "every body states whether it is
`observed` or `projected`" and the built list does not, and because the row you
scan for is the star, whose real color the canvas is already painting from the
same measurement. The tension is DESIGN.md's **One Accent Rule**: the proposal
was a second Named Rule beside it — chrome stays graphite plus one blue plus
four status hues, and _data_ may carry its own measured color, scoped to the
star glyph only so the Scarcity Rule holds at roughly six rows. It needs a
DESIGN.md amendment and a `TravelTarget` extension, and PRODUCT.md's "no
information by color alone" means provenance needs a glyph as well as a grade.

Separately, DESIGN.md already names the perf chart's budget rule at `#f87171`
(red-400) as drift that should converge on rose rather than spread, and the
plots encode "over budget" by stroke color alone.

### One thing the tooling cannot do here

`impeccable`'s mechanical detector runs **degraded** on this machine —
`htmlparser2`, `css-select`, `css-tree` and `domutils` are unavailable, so it
falls back to regex, does not evaluate custom properties or computed contrast,
and its empty result is an undercount rather than a clean bill.

## The UI foundations (22 Aug 2026)

Four libraries landed in `apps/game` at once, because they are one decision:
the dock is scaffolding, `docs/design/ux.md` specifies a cockpit and a set of
overlay pages, and every one of those needs the same four things. Nothing below
`apps/*` gained a dependency — `pnpm graph` still reports zero third-party
dependencies across the twelve packages, and that is the invariant that matters.

| Added                                    | For                                                             |
| ---------------------------------------- | --------------------------------------------------------------- |
| `lucide-react`                           | icons, tree-shaken per import                                   |
| `radix-ui` + `cva` + `clsx` + `tw-merge` | shadcn/ui's ten base components, vendored into `components/ui/` |
| `motion`                                 | enter/exit animation for anything conditionally rendered        |
| `zustand`                                | the engine-to-React subscription seam                           |
| `react-router`                           | overlay pages on real URLs                                      |

### The store is a snapshot publisher, not a second source of truth

`state/engineStore.ts` holds the most recent `HarnessStatus` and nothing else.
The rule it is written against is unchanged — canonical state never lives in
React — and a store that held the world would be that violation wearing a
library. What it changes is who does the reading: `App` used to hold the whole
status in `useState` and pass it down, so every panel re-rendered eight times a
second whether or not anything it displayed had moved. `useStore` is
`useSyncExternalStore` with a selector, so a panel can subscribe to the tick and
wake for the tick.

Two things worth writing down:

- **`harness.status()` allocates a fresh object graph every sample.** So
  `Object.is` on the root is always false and a consumer that selects the whole
  thing gains nothing; the win is entirely in narrow selectors, and `useShallow`
  is the answer for a selector that returns two fields. `engineStore.test.ts`
  pins this property, because if a future sampler starts caching, the advice in
  `useEngine`'s own docstring silently becomes wrong.
- **It makes React Compiler safe for these reads.** The compiler assumes what a
  component derives is a pure function of its inputs, which is false for a
  component reading mutable engine fields — that is why `PerfPanel` carries
  `'use no memo'`. A snapshot read through a selector satisfies the assumption.
  This is an argument for pointing panels at the store, not license to point
  them at live engine fields.

The sampler takes a **port** (`EngineSource`), not the engine, which is why its
test builds no world, no DOM and no renderer.

### `@/` is the one non-relative import, and it is not a style choice

shadcn/ui's registry writes `@/lib/utils` and `@/components/ui/*` into every
component `pnpm dlx shadcn add` generates. Without the alias, each added
component is a file to hand-edit before it compiles, and re-adding one to pick
up an upstream fix reverts the edit. It is configured in **three** files that
cannot check each other — `apps/game/vite.config.ts`, `apps/game/tsconfig.json`
and the root `vitest.config.ts` — which is why `pages/pages.test.ts` renders a
page through it in Node: a disagreement between the three is otherwise a black
overlay in the browser and nothing else notices. `tsconfig` carries `paths` and
no `baseUrl`; TypeScript 6 deprecates `baseUrl` outright and errors on it.

### The design tokens are the instrument's, not the generator's

`shadcn init` would have written a light and a dark palette in its own neutral
hues. Those are not this interface. `index.css` keeps the registry's vocabulary
— `bg-background`, `border-border`, `ring-ring` — and points every token at the
slate/sky values already in `hud/`, each line naming the Tailwind step it is.
One palette; `class="dark"` on `<html>` with a `@custom-variant` keyed to it, so
the `dark:` utilities inside registry components still resolve without the OS
preference deciding anything. `--radius` is 0.375rem so that shadcn's
`rounded-md` lands on the 0.25rem `rounded` every existing control wears.

`tw-animate-css` is imported for a reason worth knowing: the `animate-in` /
`fade-in-0` / `zoom-in-95` utilities every shadcn overlay references are not
Tailwind v4 core. Without it those components mount with no transition and
nothing errors.

### Pages render inside the HUD layer, never above the canvas

`<BrowserRouter>` wraps the tree, but the route table is mounted inside
`.hud-layer`, which is a **sibling** of `<Canvas>`. A router that owned the view
would remount the canvas on every navigation and rebuild the `WebGPURenderer`
with it. Pages therefore also inherit `dynamic-range-limit: standard` for free.

`useTransitions={false}` on the router is deliberate and documented upstream:
React Router v8 wraps state updates in `startTransition` by default and says to
opt out for applications built on `useSyncExternalStore`, which this one now is.

The offline path already worked without a change — `public/sw.js` falls a failed
navigation back to the cached `/index.html`, and the Worker's assets config is
already `not_found_handling: "single-page-application"`, so `/settings` typed
cold resolves both online and off.

### `/settings` is a real page, not a demo

It renders the dock's own `GraphicsPanel` and `CameraPanel` — the same
components, the same props, the same engine fields. `docs/design/ux.md` puts
settings in an overlay over a running simulation rather than behind a pause, and
says there is no pause menu at all; the eventual move is out of the dock and
into this page. Both render today and neither is a copy.

The scrim was measured in front of Earth, not picked. `bg-slate-950/70` with a
`backdrop-blur-sm` obliterated the planet, which makes the page's own subtitle a
claim the frame contradicts. Dropping to 55% with no blur went too far the other
way, and the reason is the interesting half: **on the extended-range path the
canvas carries a sunlit planet well above diffuse white, so 45% of that is still
about diffuse white and the scrim barely registers.** A scrim over this scene is
read against what is behind it, not against a swatch. 70% with no blur is the
answer.

### Measured cost

`pnpm build`, before and after, same machine:

|     | before                     | after                      | delta             |
| --- | -------------------------- | -------------------------- | ----------------- |
| JS  | 1,937.7 KB / 555.6 KB gzip | 2,139.8 KB / 622.8 KB gzip | **+67.2 KB gzip** |
| CSS | 25.8 KB / 5.9 KB gzip      | 51.4 KB / 9.5 KB gzip      | **+3.6 KB gzip**  |

Roughly 71 KB gzip for all five libraries, against a bundle that is already over
budget and uncode-split. That is the number to hold the eventual splitting work
against, not a reason not to have done this.

### Known, and left for the refactor

- **shadcn's overlays portal to `document.body`**, which is outside
  `.hud-layer` — so a `Tooltip`, `Popover`, `Select` or `Dialog` escapes the
  standard-range clamp and would wash out against a star. Radix's `Portal`
  takes a `container`; wiring it is a change to the generated components, which
  is the refactor turn's job. Nothing uses one yet.
- **`TooltipContent` ships inverted** (`bg-foreground` / `text-background`),
  which in this palette is a light chip in a dark-adapted interface — the exact
  thing the scrollbar rules in `index.css` were written to stop.
- `.oxlintrc.json` turns `react/only-export-components` off for
  `components/ui/*.tsx`. Those files export `buttonVariants` beside `Button`,
  and the rule's remedy is an edit the next `shadcn add` reverts.

## Five modes, a shell, and a mode with no ship (22 Aug 2026)

The client stopped being one screen. It is now a **persistent shell** — the
`<Canvas>` and `.hud-layer`, owned by `App` forever — with two route tables over
it: _modes_, which decide who owns the camera, and _dialogs_, which open over a
mode and leave it running. Five modes exist: the menu, three flight routes, the
**planetarium** and the **cinema player**.
[ADR-0011](docs/adr/0011-application-shell-and-modes.md) and
[ADR-0012](docs/adr/0012-dockable-panels.md) hold the arguments;
`docs/design/planetarium.md` and `docs/design/cinema.md` are the design pages.

### A whole mode cost a nullable field, because ADR-0010 had already paid

The planetarium's camera is the _second_ producer of a presentation eye. The
first was the cutscene director, and the seam it needed — `buildScene` taking an
optional eye override so LOD, apparent star brightness, `up` and flare occlusion
all follow the camera that is actually on screen — is exactly the seam this
needed. `GameEngine.#step` gained six lines of precedence:

```
cutscene ?? observatory ?? the ship
```

and `CameraRig` gained a `??`. Nothing else in the renderer knows the
planetarium exists. That is worth recording because it is the payoff of a
decision made for a different reason a day earlier: **a seam built for one
consumer is worth building properly, because the second consumer arrives
sooner than you think.**

### The observatory writes nothing, and the test says so

`packages/devtools/src/observatory.ts` resolves an address, asks the world where
that is _this tick_, and returns a pose. No teleport, no clock, no entity write.
The test compares `world.stateHash()` before and after a session of dragging and
zooming, and that assertion is the design promise rather than a nicety: the
moment the planetarium can move the ship, the survey game has a free mode that
plays it for you.

It differs from `CutsceneDirector` in one deliberate way: **its `sample` touches
the world.** A script resolves its stage once and is pure afterward because a
scene must be reproducible frame for frame; the observatory is _following_
something that moves, and one that resolved Jupiter's position once would orbit
where Jupiter used to be within a minute of time warp.

### Distance is logarithmic in nineteen decades, or it is a cut

From a kilometer above a moon to a hundred light years. Interpolated linearly, a
fly-to spends 99.9% of its time in the last decade and reads as a teleport — the
same trap `screenRoutePosition` documents for a four-decade cinematic approach,
met again two orders larger. Every zoom is a multiply; every ease is over
`log(distance)` with `1 - exp(-dt/tau)`, so 30 Hz and 144 Hz agree.

**The zoom-out ceiling is absolute, not a multiple of the target's radius.** The
radius-relative version put Luna's at 0.003 ly and a star's at 0.3 ly, so "zoom
out until the neighboring stars appear" — the single most planetarium-shaped
gesture there is — worked at a star and refused at a moon, for a reason no user
could ever infer.

### Orbit traces: two ways to draw a curve that is not there

Affordable at all because ADR-0006 made orbits analytic: a period is 96
closed-form evaluations rather than 96 integration steps.

1. **A trace is relative to its primary, re-anchored to now.** Sampling a moon's
   _absolute_ position over one of its months also sweeps the planet through a
   twelfth of its year, so the trace is an open corkscrew that ends where the
   moon has never been.
2. **Each point is placed with the body's own radius.** Render compression keys
   off an object's radius (`placement.ts`), so a path placed as a radius-zero
   point is drawn _six times nearer_ than Jupiter is at Jupiter's range — the
   planet floats visibly off its own orbit. Measured, not guessed.

They are also **contextual**: what is drawn is the subject's siblings and the
things going round it. Everything at once, in a system seen from inside, is a
dozen ellipses edge-on — a fan of near-straight lines that says nothing.

### Four things that must not come back

- **A mode without `pointer-events-auto`.** `.hud-layer` is
  `pointer-events: none` so the scene stays reachable, and `ErrorBoundary`'s
  `className` styles its _fallback_, not a wrapper — so nothing between a mode
  and the layer turns them back on. The symptom is silent and total: the hit
  target at every pixel is the canvas, and the planetarium ignores every drag
  with nothing in the console. This cost an afternoon.
- **A ref-guarded "run once" effect.** `opened.current !== id` plus a cleanup
  that clears the target: React re-runs effects while refs survive, so the
  cleanup wins and the effect never fires again. The planetarium came up with
  the camera on nothing. **Reconcile against the state's actual owner** —
  `observatory.target?.address === wanted` — which is idempotent by
  construction.
- **A non-functional setter for derived state.** One pointer gesture can deliver
  more than one drop, and two `movePanel` calls composed against the same
  captured snapshot silently discard the first. `usePersistentState` now takes
  an updater and writes _inside_ it, so the string on disk is derived from the
  state React committed rather than from whatever the caller had in scope. The
  rendered layout and the stored one drifted apart before that, which is a bug
  that only shows after a reload.
- **A second transport on screen.** The cutscene overlay's scrubber and the
  cinema player's are two playheads a person can disagree with; the overlay's
  now rides the debug flag.

### The debug UI is off by default

The dev dock — navigate, telemetry, perf, graphics, camera — is the author's
instrument, and `docs/design/ux.md` specifies a cockpit that is nothing like it.
It is now hidden unless `` ` `` (or the shell bar's toggle) asks for it. Its
keybindings are unchanged when it is on.

### The gesture arithmetic is in Node, because every version of it is wrong once

`planetarium/gestures.ts` and `pick.ts` are pure and tested:

- **Wheel normalization.** Chrome reports ~100 px per detent and Firefox reports
  3 lines; a handler that trusts `deltaY` zooms about thirty times faster on one
  than the other.
- **Pinch spread is the mean distance from the centroid**, not the gap between
  touches 0 and 1. The pair version leaps discontinuously the instant a third
  finger lands or the first lifts.
- **A drag with no previous sample contributes nothing.** Treating a missing one
  as the origin swings the camera by the pointer's absolute screen position — a
  full turn, from one frame.
- **Picking prefers what the pointer is inside, largest first**, and falls back
  to proximity. Distance alone lets a three-pixel point source beat the planet
  filling a third of the frame; size alone lets the largest body swallow every
  click.

### React DnD is an input device, and that is the whole design

`dock/layout.ts` owns every move and preserves one invariant — _every known
panel is in exactly one zone, exactly once_ — property-tested over random
sequences, because the ways to break it are combinations a test author does not
think to write. `hidden` is a zone rather than an absence, which is what makes
the invariant expressible.

The backend is chosen **once** at mount from `(pointer: coarse)`: `DndProvider`
builds its manager from the backend and cannot be handed another, so swapping it
is a remount of every panel. A user who has just plugged in a mouse can reload; a
user whose workspace resets because they brushed a trackpad cannot understand
what happened.

Because the algebra has no dependency on the library, replacing React DnD is
replacing two hooks in one file.

### Custom icons, drawn to Lucide's own rules

Lucide covers this interface almost completely — `Orbit`, `Telescope`, `Radar`,
`Clapperboard`, `PanelLeft` — and where it does, using it is the point: a set
drawn by one hand reads as one instrument. What it lacks is this game's own
physics, so `apps/game/src/icons/` adds seven through `createLucideIcon`, which
gives them the same props and the same stroke behavior: three moon phases, a
sphere of influence, an interstellar span, a flip-and-burn profile, delta-v and
an observatory dome. 24 × 24, 2 px stroke, round caps and joins, and **2 px of
clear space between distinct elements** — the last is the rule that decides
whether an icon survives being drawn at 16 px.

### Mobile is real for looking, and honest about piloting

The planetarium and the cinema player work on a phone: one finger orbits, two
pinch, a tap focuses, and the panels become a bottom sheet with a tab strip over
a full-screen sky. Verified at 500 px wide. Docking is deliberately not offered
there — "left" and "right" have no meaning on a 390 px screen, so a drag with an
invisible effect is worse than no drag — and the stored panel _set_ is untouched,
so rotating a tablet back restores the columns.

Piloting on a touchscreen is not designed and the menu says so rather than
letting someone find out.

### The URL is the product's surface

`/planetarium?at=g:milky-way/s:SOL/b:5` opens on Jupiter.
`/cinema/tng-intro?t=1150` opens on that still. Both rewrite the address bar as
they go — the planetarium on every focus, the player only while paused, because
a router update twenty-four times a second is not a feature. Frames rather than
seconds in the cinema link: `t=48.2s` rounds to a different still on a 24 fps
scene than on a 30 fps one, and the whole point of a shareable frame is that two
people see the same picture.

`/auth/callback` is reserved now because a redirect URI is registered with an
identity provider ahead of time and changing it later is a coordinated deploy.
**No account page renders a credential field that goes nowhere** — people reuse
passwords, and a form that looks real is one they will type a real one into.

## The invariants got a loader (22 Aug 2026)

`AGENTS.md` holds thirty invariants, each one there because violating it is a
rewrite rather than a refactor — and **nothing loaded it**. `CLAUDE.md` says
"read AGENTS.md first", which is a request, not a mechanism; a session that
never read it operated with none of them. That is the whole reason `.claude/`
now exists in the repository rather than in a developer's home directory.

### The split, and why not one file

Nine path-scoped rules mirror the invariants into `.claude/rules/`, each with
`paths:` frontmatter so it enters context only when a matching file does —
editing `dock/layout.ts` brings the one-panel-one-zone invariant with it, and
editing the catalog does not.

The tempting simplification is to move the invariants there and delete the
duplication. It was rejected twice over. `AGENTS.md` is vendor-neutral and is
what a human reads, so it stays canonical; and a rule is read on **every** touch
of its directory, where the thing it competes with for attention is the code.
So the rules carry only the _imperative_ — the one line that has to be in
context to prevent the mistake — and point at the section or ADR that says why.
The imperatives are the stable half, which is what keeps the duplication from
rotting. The contract for keeping the two in step is in
[`.claude/rules/README.md`](.claude/rules/README.md), and `AGENTS.md` now names
it in both directions, because a mirror that has drifted is worse than no
mirror: it fires with authority at the moment of the edit and states the
previous rule.

### The definition of done is executed rather than described

A `Stop` hook runs `graph → lint → typecheck → test` — measured 0.19s, 0.19s,
3.27s and 2.16s on an M5, so about six seconds — and a failure returns as work
still to do rather than a task reported complete.

`pnpm build` is out of it, and the number that argument was first written around
was wrong: the note claimed it added 5.3s, when `pnpm build` is
`typecheck && vite build` and the typecheck is already in the gate. The real
marginal cost is 1.66s. It stays out on the honest reason instead — bundling
proves nothing about the source that `typecheck` has not, and the failures it
does catch alone are resolution and asset ones, which are worth catching at the
commit. That is what `/ship` runs.

Three properties of the hook mattered more than the checks:

- **It only fires when a source file actually moved this turn**, off a marker
  the format hook leaves. A `Stop` hook has no other way to know what the turn
  did, and a turn that answered a question should pay nothing.
- **It blocks at most three times per prompt.** Exit 2 on `Stop` means "do not
  stop, here is why" — the feedback loop wanted, and exactly the shape of an
  infinite loop when the failure is one the agent cannot fix, such as a test
  that was already red. After the cap it reports and lets go.
- **It runs in the session's own cwd, not `$CLAUDE_PROJECT_DIR`.** Inside a
  worktree those differ, and gating the main checkout while an agent edits a
  worktree tests the wrong tree and passes for the wrong reason.

### What a worktree may carry

`.worktreeinclude` copies gitignored files into new worktrees, and the test for
belonging is: gitignored, **and not reconstructible from a command**. Almost
nothing passes it, which is the point — a worktree silently carrying state the
main checkout has is a worktree that passes tests the branch would fail.

`node_modules/` is the instructive exclusion. pnpm's is a symlink farm into
`.pnpm`, so copying it dereferences the links into roughly 640 MB per worktree;
`pnpm install --frozen-lockfile --prefer-offline` rebuilds it from the
machine-global store in about three seconds. The one real inclusion is the
cutscene's reference audio, which is copyrighted, must never enter the
repository, and which no command can fetch — so a worktree doing cutscene work
would have no way to get it back.

### Cloud sessions need Node 26, and a hook cannot supply it

Cloud images ship Node 20, 21 and 22. This repository runs the TypeScript
sources directly through type stripping with no build step, so an older runtime
does not degrade — `pnpm sim`, vitest and the headless runner fail at the first
import. **A `SessionStart` hook cannot fix it, because a hook cannot change
`PATH` for the commands that run after it.** So
[`scripts/cloud-setup.sh`](scripts/cloud-setup.sh) is committed to be pasted
into the environment's Setup script field, where it runs once as root and is
snapshotted. It resolves the current v26 patch from `SHASUMS256.txt` rather than
pinning one that goes stale, and it exits zero on every failure path — a
non-zero exit there means the session does not start at all, and an image with
the wrong Node is more useful than no session.

## Twenty-two findings the gate could not see (22 Aug 2026)

A multi-agent review of the `tng` branch — 145 files, 22,273 lines, too large
for one pass — against a tree where `pnpm check` was green and all 542 tests
passed. Every finding was a runtime or behavioral defect, which is the useful
fact about the whole exercise: **the gate proves the code compiles, lints,
type-checks and satisfies the assertions somebody thought to write. It says
nothing about the ones nobody did.** Four of these left the session
unrecoverable without a reload.

The findings themselves are in the commit and in the tests. What is worth
keeping is the _shape_ of them, because most repeated.

### The same bug, twice, in two files

Two wrappers around one cutscene director — the cinema player and the debug
overlay — were each a 100 ms poll driving a range input, written out
independently. Both latched `scrubbing` on `pointerdown` and cleared it only on
`pointerup` **on the input**, so a drag released anywhere else froze the
readout for the life of the player; touch never cleared it at all, because a
canceled gesture fires `pointercancel` and nothing else. And they disagreed
about the other half: the player guarded its seek against a scene that had
already ended, the overlay did not, so the same click was safe in one and threw
in the other — out of an event handler, where a React error boundary cannot
see it, which is why the `ErrorBoundary` around the overlay caught nothing and
the interaction was lost with only a console line. `hud/useScrubber.ts` is both
rules in one place now: release at the window (`pointerup`, `pointercancel`,
`blur` — three different ways a gesture ends), and a seek that declines rather
than throws.

The general form: **two components that poll the same object will grow the same
bug, and then disagree about it.**

### A readout that could not name a frame

`timecode` derived seconds from the true rate and the frames field from
`Math.round(fps)`. At 24000/1001 those disagree once a second: frames
1006→1007→1008 read `0:41:22` → `0:42:23` → `0:42:00`, so the counter ran
_backwards_ inside a second, twenty-one times over the title sequence. A
timecode is a _name_ for a frame and a name that occurs twice names nothing —
which defeats ADR-0010's "two people see the same picture". Both fields come
from one rate now.

The instructive part is the test. `cinema.test.ts` exercised `fps = 24` and
`fps = 0` and never the 23.976 the product ships, and the first property test
written for the fix **passed against the broken implementation**: 21 bad
transitions in 1500 frames, and a property that samples single frames at random
almost never lands on one. It only went red once each case swept a _window_ of
400 consecutive frames. A property test over a sparse defect needs to sample
runs, not points.

### The background location was a contract two files kept

Opening a dialog over a mode records the mode's location in
`location.state.background`; `ShellBar` wrote it and `routes.tsx` read it, and
nothing else in the PR knew it existed. So the shell derived its mode from the
raw pathname and disagreed with the tree it was drawn over; the settings
section tabs dropped the state and tore the mode down mid-dialog; and all three
ways of closing a dialog navigated to `/`, which unmounted the planetarium, ran
`observatory.clear()` and threw away the `?at=` address — a close button that
returned the player to the main menu.

Over a running cutscene the first of those compounded into a loop: the gate
keeping the cinema player mounted is `mode === 'cinema'`, so navigating to a
dialog unmounted the player, whose cleanup stopped the scene, which republished
`cinema: false` 125 ms later (`PANEL_HZ = 8`), which mounted it again — a
mount/unmount flap several times a second that re-teleported the player, with
the requested dialog never rendering at all.

`resolvedLocation` (pure, in `paths.ts`) and `useOverlay` (the React half) are
the contract as code rather than as a convention. The invariant in `AGENTS.md`
now says the raw pathname is the wrong thing to read.

### Layers stacked by accident

Nothing in `apps/game/src` set a `z-index` except a Radix tooltip, so every band
of `.hud-layer` painted — and hit-tested — in DOM order. That was fine until a
mode covered the viewport: `PlanetariumMode`'s input surface is
`absolute inset-0 pointer-events-auto` and is emitted after the dock, so in the
planetarium every button, tab and drag handle in the dock was unclickable and
the surface silently took the click. The five bands are now numbered 0/10/20/30/40
on inert `pointer-events-none` wrappers — inert because `ErrorBoundary`'s
`className` styles its _fallback_ rather than a wrapper, so there was otherwise
nothing to hang the index on. Confirmed by A/B in the live DOM:
`elementFromPoint` on the dock's header returns the planetarium surface with the
bands stripped and the dock's own span with them.

### Two handlers, one key, no error

`useShipControls` is mounted in every mode and its `axes` option gated only the
axis branch, so `Space` still reached `onPause` in the cinema player — which
binds `Space` to its own transport. Both are on `window`, and `preventDefault`
in one does not stop the other (only `stopImmediatePropagation` would), so one
press flipped `clock.paused` twice and the documented play/pause control did
nothing at all. `axes` had the same argument and had been applied; `Space` was
missed because it is not an axis.

`Tab` was worse, because its guard could never open. It toggled the dock unless
focus was already inside `.hud-layer` — but on load `document.activeElement` is
`<body>`, whose `closest` returns null, so the guard was false, the dock
toggled, and `preventDefault` canceled the browser's focus move. With no
`tabIndex` on the canvas there was nothing outside the layer to bootstrap from:
**focus could never enter the overlay at all**, and every focus ring,
`role="tab"` and `aria-expanded` in the PR was unreachable by keyboard. There is
no version that keeps both — Tab is how a browser moves focus and a window-level
`preventDefault` always wins — so Tab went back to the browser and the collapse
is `H`. `Space` is now declined when the keystroke is aimed at a control inside
the layer, which is what makes `hud/focus.ts`'s "a focused button swallowing
Space is correct: Space is what activated it" true; before the guard the button
never saw the key.

`F5` and `F9` were reported alongside and deliberately left as they are. No
control in the overlay responds to either, so declining them would activate
nothing — it would hand the key back to the browser, and F5 is Reload. Losing
the session because focus happened to be on a dock button is worse than the
thing it would fix.

### One frame without a player latched the whole session

`#step` returned early on `player === null`, and the cutscene sample sat below
that return. A load or an authority hand-off leaving `session.player()` null for
a single frame meant the director was never sampled again: it kept `#active`,
`engine.cinematic` kept its last non-null value, `engineStore` published
`cinema: true` forever, and every piece of chrome unmounted — including the
control that stops a cutscene. The camera precedence is
`cutscene ?? observatory ?? ship` and **only the last arm needs a player**; the
sample moved above the returns and the scene build stayed below them. The
regression test runs a scene to its end while there is no player, which is
exactly the frame the old order could not reach.

### Two more of the same family

- **`focus()` never re-clamped distance into the new target's band.** It carried
  `#state.distance` across a change of target and `approachState` log-lerps it,
  clamping elevation on the way and never distance — so Luna (settled ~3.2e6 m)
  to the Sun (band minimum 7.1e8 m) put the eye 695,700 km inside the
  photosphere for the second the ease took. Nothing surfaced it because
  `status().altitude` is `Math.max(0, distance - radius)`, so a negative
  clearance reads as zero. The property — every intermediate state of any ease
  is legal for the current target — reproduces it at 2.19e6 m against a 7.096e8 m
  minimum.
- **`#arrived()` compared raw azimuths while `approachState` converges via
  `shortestAngle`.** Azimuth accumulates unbounded as you drag, so after two
  turns the ease settles at a difference near 2π — the same heading, a whole
  turn apart numerically — which never falls below `ARRIVED_LOG_EPSILON`.
  `traveling` then stayed true for the rest of the session, which is the exact
  failure that constant's docstring says it exists to prevent. The same fact
  about azimuth produced the panel's `-327° az` for a heading of 33°, because
  JavaScript `%` is a remainder and keeps the sign.

### An impure updater, and why "derived from what React committed" was wrong

`usePersistentState` wrote to `localStorage` _inside_ the state updater, on the
argument that the string on disk should then be derived from the value React
actually committed. An updater is called during render, must be pure, and is not
the commit: StrictMode double-invokes it, and React may discard a rendered value
whose `setItem` has already landed — persisting a preference nobody chose. It
also made an FOV slider a synchronous `setItem` per input event. The write is an
effect on the committed value now, seeded so that an untouched default is never
written back — turning "never chose" into "chose the current default" would mean
a later change of default reached nobody.

### The two tests that pinned bugs

Both were caught by reading the tests rather than the code, which is the pass
worth doing on a branch this size. `planetarium.test.ts` had a case titled
"picks a moon in front of the planet it is against" that asserted the _planet_ —
the behavior is deliberate and documented in the case body, but the title and
`pick.ts`'s docstring both described the opposite of what the code does, and a
docstring that claims largest-first "makes clicking a moon against its planet
work" is an invitation to "fix" the comparison. Both now say what the rule costs
and point the design question at `docs/design/planetarium.md`. The other is the
23.976 gap above.

One reported finding was checked and rejected: `.claude/hooks/gate.mjs` reading
`input.prompt_id` is correct — it is a documented common hook payload field
(Claude Code ≥ 2.1.196) with a `?? 'noprompt'` fallback for older versions.

## Readable with a star in the frame (22 Aug 2026)

The system's own standing test — "would this still be readable with a star
filling the frame behind it?" — had never been run. It has now, against pixels
sampled off the running renderer with the Sun framed to fill the viewport, and
it answered in two halves.

The panel material is **vindicated**. The solar disc composites to
`srgb(209,208,206)`, and behind `bg-slate-950/85` with its backdrop blur that
becomes `srgb(33,36,50)` — so `slate-300`, the primary readout value, holds
**10.34:1** with a star behind it. Translucency chosen for legibility rather
than for looks was the right call and the numbers now say so.

The **label ramp was never legible, anywhere**, and no amount of alpha was going
to fix it. `slate-500` — the left column of every readout row — measures 3.23:1
on the dock over a star and 2.43:1 on the flight strip. The decisive number is
that on a **fully opaque** `slate-950` panel it still reaches only **4.24:1**,
and on pure black 4.41:1; `slate-600` tops out at 2.66:1. There is no ground
this system would ever use from which either clears 4.5:1, so raising panel
opacity cannot help and only a lighter ink can.

That closes a design question rather than opening one: **the legible ramp is
200 / 300 / 400 and nothing below it.** Labels and secondary values now share
`slate-400` and are separated by position and case instead of brightness, which
is what the Case Rule was already doing. `slate-500` survives in exactly one
place, `hud/connection.ts`, where the pip is a non-text indicator held to 3:1
and where `checking` and `offline` are two grays that must stay distinguishable.

The flight strip is the one surface where the **alpha** moved rather than the
ink: at `/75` its bottom line was 2.43:1 and the line above it cleared 4.5:1 by
0.01, so it went to `/85` and its four-line ladder was respaced onto
sky-300 / 200 / 300 / 400. `docs/design` had already sanctioned exactly this —
alpha is functional here and loses every argument against contrast.

**The worst offender was not in a panel at all.** Sky labels are drawn directly
onto the one thing in the frame guaranteed to be bright, and measured **2.07:1**
(SOL) and 1.59:1 (EARTH) against the disc. Discounting their text-shadow, the
fill color alone was **1.03:1**. A _selected_ label was worse — `sky-200` with
a sky-colored glow measured **1.16:1**, because a glow can only add brightness
and the failing case is already bright. They now carry the panel material as a
plate and select with hue and a hairline: **10.41:1** and **11.62:1** measured
the same way. A dark shadow under light text only ever worked while the scene
was dark.

The transient notice had the same shape of bug and was found the same way:
`bg-sky-500/20` is 80% scene, so over a sunlit planet it composited to
**1.33:1** — on the element that echoes back whatever was just typed into the
address field. The accent is the edge now and the panel ground carries it.

## The dialog nobody could tab to, and the scrim that stayed (22 Aug 2026)

Two keyboard findings, one of which turned out to be much worse than the
accessibility audit that went looking for it.

**Targets.** 73 of 79 interactive targets measured under 24 px. Most passed
WCAG 2.2's spacing exception on luck of layout, but the destination rows did
not: 19.9 px tall and directly stacked, so consecutive targets sat 19.9 px
apart, inside the 24 px circles the exception measures. That is the one way an
undersized target cannot be excused. Everything is now ≥24 px with zero spacing
violations, measured across all five dock tabs. `measure gpu` in `PerfPanel`
turned out to be a hand-rolled copy of `Action` with byte-identical classes,
which is why it silently did not inherit the fix — invisible drift, and the
reason it is now the shared component.

**Focus.** Opening a dialog left `document.activeElement` on `<body>` and the
dialog is the last band in `.hud-layer`, so its first control was measured at
**79 tab stops** behind the rest of the chrome. The panel now takes focus on
open rather than its first control — a dialog that opens announcing "Close" is
announcing the one thing the reader did not ask for — and restores to the opener
on close. Two things about the restore are not obvious: React runs a deletion's
destroy around the same commit that detaches the node, so `activeElement` is
**not** reliably `<body>` at cleanup and checking only for that skips the
restore about half the time; and a mode can unmount behind an open dialog, so
the opener is checked with `isConnected` before being focused.

**And the bug none of that was looking for.** Verifying the focus fix turned up
that closing _any_ routed dialog left the scrim in the DOM at `opacity: 0` with
`pointer-events: auto` — a full-viewport invisible layer that swallowed every
click on the mode behind it. The scene kept rendering perfectly behind a sheet
of glass nobody could see. It reproduced on `HEAD`, so it predates the focus
work; the audit never found it because the audit never closed a dialog.

The cause was `<AnimatePresence mode="wait">` keyed on the full pathname in
`OverlayRoutes`. `mode="wait"` stopped the exit from completing, so the node was
animated out and then orphaned. Dropping it releases the node — but the outgoing
and incoming children then render together, and keyed on the pathname every
settings tab became a fresh entrance: **two 70% scrims stack to 91%**, so the
scene flashed dark on every tab click. The key is therefore the dialog's
_surface_ rather than its path — `/settings/display` and `/settings/camera` are
one panel showing different content. `overlaySurface()` is the pure half, in
`paths.ts`, with four tests; the leak itself needs a DOM and this vitest is
node-only, so what is tested is the arithmetic that regressed rather than a
claim that cannot be executed.

Live regions existed nowhere in the client and now exist in three places: the
transient notice (`status`, polite — it is the only confirmation most commands
give and it is gone in 2.5 s), the nav panel's failure report and the error
boundary's fallback (both `alert`).

## One component per file, and the registry underneath (22 Aug 2026)

The overlay was hand-rolled on top of a component library that had been
installed and used once. This is the rewrite `docs/roadmap.md` planned, plus the
lint rule that stops it happening again.

**The rule first, because it is what makes this stick.** oxlint implements
`react/no-multi-comp`, and turning it on found **57 violations** across
`apps/game`. It is now an error. The remedy is mechanical — a file named after
the component — and the reason it is worth enforcing is not tidiness: Vite's
Fast Refresh gives up on a `.tsx` that exports anything besides components, and
a full reload in this app rebuilds the `WebGPURenderer` and loses the camera.
That is the most expensive thing an edit loop can do here, and it was being paid
silently. `SceneView.tsx` was 1,390 lines and eleven components; the drop
indicator and the starfield shared a module on no stronger grounds than both
being drawn.

The exemption is `components/ui/*.tsx`. A Radix wrapper set communicates through
a context declared in its own module and is useless split, and `pnpm dlx shadcn
add` rewrites those files anyway — the same argument the `only-export-components`
override already made there.

Where a component needed a constant or a type as well, that went to a sibling
`.ts`: `hud/controls.ts`, `hud/perfFormat.ts`, `hud/cutsceneText.ts`,
`planetarium/presets.ts`, `pages/modes.ts`, `scene/debugMaterials.ts`. Two of
those closed real duplication — the field-of-view range was written out in three
places (`App`, `CameraPanel`, the planetarium's view panel) and is now
`FOV_MIN`/`FOV_MAX` in one, and `isColumn` moved into `dock/layout.ts`, which is
the tested module, because four components were each deriving the dock's axis.

**Then the controls.** `docs/roadmap.md` has the full table of what became what.
Three of its rows were wrong and are now corrected there:

- The anti-aliasing `Cycle` was listed as having no registry form. That is true
  of a cycle-through control and false of the problem: `off · 2× · 4×` is a
  closed set of three, which is a radio group. `ToggleGroup` renders it as
  `role="radiogroup"`, puts all three on screen, and reaches a specific level in
  one press instead of up to three.
- `ScrollArea` was listed for the dock body and the destination list. It must
  not be used there: Radix's viewport wraps content in a `display: table` box
  that grows past 100% to fit the widest line, and every readout in the dock is
  `truncate` inside a 27 rem column — the ellipsis would simply stop happening.
  `index.css` already paints the native gutter in this system's colors.
- Tooltips were listed as **blocked** because shadcn overlays portal outside
  `.hud-layer` and so outside `dynamic-range-limit: standard`. They are not
  blocked. The clamp exists because the dock and the flight strip are
  `backdrop-filter` surfaces and a backdrop filter samples what is behind it —
  which on the extended path includes a star's disc above diffuse white.
  `TooltipContent` is an opaque `bg-foreground` box with no backdrop filter, so
  it has nothing to sample. They are used only where a control is icon-only and
  the hint is therefore the label; everywhere text is visible the `title` stays,
  because there it is recovering a value that truncated, which is a different
  job.

**Two deliberate abstentions.** `Button`'s `default` variant is a solid
`bg-primary` plate and is wrong for the primary tone — `index.css` is explicit
that the accent is a material and never a fill behind text, which is why
`--accent` is `sky-500/15`. So `hud/Action.tsx` is `outline` plus that wash, in
one place rather than at sixty call sites. And `OverlayPage` keeps its
hand-rolled dialog: Radix's `Dialog` with `modal={false}` is genuinely the shape
it wants, and the sixty lines it would replace are the ones carrying the
focus-restore rules, the scrim's drag-release exception and the
`AnimatePresence` keying — every one of them written against a bug that shipped,
and three of them recorded in the entry above this one. That swap deserves those
cases as its acceptance criteria rather than a refactor's coat-tails.

**A test that could not fail.** `expect(graphics).toContain('off')` was asserting
that the lens-flare toggle read "off". The toggle stopped printing the word when
it became a `Switch` — and the assertion kept passing, because `off` is also one
of the three anti-aliasing levels a few nodes away. It now names the control:
`role="switch" aria-checked="false"`, and the anti-aliasing group by
`role="radio"`. Verified by reintroducing the state it guards against and
watching it go red, per the testing rule. The dock's tablist assertion moved the
same way — it named `id="hud-tab-camera"`, which Radix now owns and generates
per mount, so it asserts the contract instead: one selected tab, it is the one
asked for, and exactly one of five panels is not `hidden`.

**Verified in the browser**, not only in Node: all four modes, all five dock
tabs, the five planetarium panels, the settings dialog's three sections, and the
cinema player seeked to frame 1150. The two things most likely to have broken
silently both hold — a switch toggled in the view panel still writes through to
the scene (labels and orbit traces appeared), and a dialog opened over the
planetarium still closes back to `/planetarium?at=…` with the mode mounted, the
camera where it was, and no scrim left behind.

## A condensed voice, and the front door's lens (22 Aug 2026)

A design pass over the three surfaces a visitor actually meets. Everything below
was driven from a review of the running build rather than from the source, and
the two largest items are typographic.

**The display face is a condensed grotesque, and there is no serif in the
system.** Two serifs were tried in that slot in one sitting and both were the
same mistake in different clothes: Instrument Serif reads as a title page from
1780 over a live render of the Milky Way, and Spectral — lower contrast, more
technical — still puts a _book_ voice on an instrument. What this interface has
always been is signage. It is **Archivo Variable** now, run at 70% width and 700
weight for the name, 80%/600 for a title.

**It took the label steps with it, and that is the larger half.** The uppercase
micro-labels were Instrument Sans, a humanist face with generous sidebearings,
so at 10px with 0.15em of tracking they were loose and soft — which is how "the
labels look ugly" happens to an interface made almost entirely of labels.
Condensed at 78%, both steps grew a pixel (`type-heading` 11 → 12, `type-label`
10 → 11) while fitting _more_ characters per column, and the tracking came down
to 0.08em/0.1em because it had been compensating for sidebearings a condensed
face does not have. `type-ui` and `type-body` stay Instrument Sans: structure is
the grotesque, prose is the sans, data is the mono.

**Case is typography.** Every label in the source is title case and the step's
`text-transform` decides what is shouted, because a label is read in four places
CSS never reaches — a `title`, an `aria-label`, a screen reader, a copied
string — and `'PLAYABLE'` in a constant is a shout none of them can turn off.
About sixty strings moved.

**The corona was firing off-script.** The ring around an eclipsed limb was drawn
from occlusion geometry alone, so it appeared wherever a camera sat on a body's
anti-sun line: one press of `crescent` in the planetarium, and a third of every
slow orbit on the front door, as a gold halo filling the frame in a mode that
had never asked for an eclipse. At those ranges the physical corona is a
fraction of a degree past the limb and the drawn one is nearly a disc radius
thick. It is `CinematicEffects.corona` now — a script drive like `blackout` and
`flash` — and `tng-intro`'s eclipse shot (f240–356) is the only thing that sets
it.

**The front door orbits in phase, not in azimuth, and that is why the star
crosses the frame.** The old drift dragged the azimuth at 0.4°/s, which orbits
the world's pole; where the star ends up in that circle depends on how Sol's
ecliptic lies against the galactic plane, and it never reliably entered the
frame at all. `anglesForPhase` solves against the _star line_ and is continuous
through 360°, so the menu ramps phase at 1.8°/s from −112°. Measured on the
running page: on the positive arc the star's image sits at NDC x = −0.58, dead
center of the poster's black gradient with its ghost chain out over empty sky;
negated it is at +0.58 and the composition is a bright rim on the left, the star
clear of it two thirds across, and the anamorphic streak running the full width
under the type. `engine.flareArtifacts` is the new dial that lets the menu run a
near-clean lens — at 1.0 the red aperture ghost is a 260px hoop on the
paragraph.

**The catalog is measured from the camera.** `travelTargets` took the
_player's_ position, so in the planetarium — whose only verb is `look` — the
list opened at Alpha Centauri still ordered by distance from Earth: Sol's moons
at the top, and the star filling the frame reported as 4.4 ly away twenty rows
down. `targets({ origin: 'observer' })` centers the survey and the sort on
`Observatory.eye`. Systems sort by distance; bodies stay in orbital order under
their star.

**The clock has a date.** Every orbit is solved from J2000 elements at
`epoch: 0`, so simulation time has always been seconds after a real instant and
the readout has never said so — it was `formatDuration(clock.time)`, "15.23 s",
a stopwatch reading in a mode whose subject is _when_ you are looking.
`SIMULATION_EPOCH_UTC_MS` in `@inertialref/shared` is noon UTC on 2000-01-01 and
does not pretend to model TT−UTC; the panel formats it in the reader's own zone.
The transport is Stellarium's: slower, play/pause, faster, and the rate readout
doubles as the way back to 1×. **There is no reverse**, and it is not an
omission — `SimulationClock` counts fixed ticks forward, `setTimeScale` refuses
anything not positive, and ship state is integrated rather than derived, so
running it backwards is a re-simulation from a snapshot rather than a sign flip.

**On a phone the workspace had no way out of itself.** `Workspace` rendered the
IR menu only in the desktop arrangement, so the mark, the place and the settings
did not exist below 900px: the browser's back button was the entire navigation
model. The compact strip is a nav bar now — the same three questions at thumb
scale — and the panels moved into the sheet they open, where they wrap onto as
many rows as they need instead of scrolling the fourth name off the edge of one.
`openPanels` in `dock/layout.ts` is the census, pure and tested, because the
picker lives inside a sheet that opens closed and a static render could never
reach it.

**Cinema: three defects, one cause each.**

- The end of a scene cut to whatever the chase camera saw — the debug hull in
  front of Earth, arriving as a hard cut on the last beat of a title sequence —
  with "scene ended" in the display face over a sunlit planet at about 1.6:1.
  The player reopens two frames short of the end and pauses, so the last shot
  holds, and the card is a real surface with three ways out including one home.
  Two frames rather than one: the director reports `done` _on_ the final frame,
  so seeking to it loops.
- The transport sat under the IR menu at the bottom center. It is at
  `bottom-14` now, above it, which is the same stacking the notice already used.
- The menu stayed on screen through the entire title sequence while the
  transport faded. `useTransportIdle` is one timer in `CinemaMode` and both bars
  fade together; the wrapper uses `visibility` alongside opacity so an invisible
  bar does not keep taking clicks.

**`TooltipContent` was the registry component `DESIGN.md` said not to ship.** It
was inverted — a white chip over a starfield — and portalled to `document.body`,
outside `.hud-layer` and therefore outside the standard-range clamp. Both are
fixed in the file rather than at ninety call sites, along with a 350ms delay:
at the registry's 0 it is not a hint, it is a popover following the pointer, and
crossing the seven glyphs of the menu fired seven of them.

**Smaller, all from looking at it:** panel headers carry a pin whose rotation is
the state and which tips under the pointer to the state pressing it would
produce, and their three controls lost their hover cards; the graphics panel's
icon is a monitor rather than an aperture, which belongs to the camera panel
next door; the extended-range override and the anti-aliasing level are one
generic `OptionGroup` instead of a cycling button and a bespoke toggle group,
with `auto → extended` stated underneath only when `auto` is what is selected;
the planetarium's presets lost their "tour" — five buttons that were a second,
worse catalog — and gained six named compositions; sky labels dropped the
boxed plate for a text halo and a fading leader, keeping a ground only on the
selected one; and `SwitchRow` puts its detail on a second line, because beside
the label it truncated to "Show the Ship the hull the …", which reads as a
rendering fault rather than as a hint.

**Two new invariants, both with a regression test behind them.** _An effect is
staging, so a script turns it on_ — `cutscene.test.ts` walks all 2,742 frames
and asserts `effects.corona` is 1 inside f240–356 and 0 everywhere else; and
_labels are title case in the source, the type step decides the case_.
`observatory.test.ts` guards the catalog's origin: after `ir.look('HIP71683')`
the player-centered listing still leads with Sol — the hull has not moved, which
is the mode's whole guarantee — and the observer-centered one leads with Alpha
Centauri. Both tests were checked against a reintroduced bug and go red.

**One frame-index trap, found by that test.** `frame` reaches the effects
function as `(renderTime - epoch) * fps`, and at 24000/1001 the round trip
through a float lands the last frame of a shot at 356.00000000000006 as often as
at 356 — so an inclusive comparison against the shot table read it as the _next_
shot and dropped the corona a frame early. `coronaAt` floors first. A frame is
an integer index; the fraction is sub-frame interpolation and no shot boundary
is a function of it.

**One detector finding is a knowing false positive.** `hud/OptionGroup.tsx`
trips `gray-on-color` because `data-[state=off]:text-slate-400` and
`data-[state=on]:bg-sky-500/15` are in one class string; they are mutually
exclusive states and never composite.

## The front door as a public surface (23 Aug 2026)

Everything a person or a machine meets before the canvas does. The site is now
**<https://inertialref.jonjaques.com>** — a Cloudflare custom domain declared in
`wrangler.jsonc`; `inertialrefd.jaquers.workers.dev` still answers and is
deliberately not canonical, because it is the address a deploy gets checked on
before DNS is trusted. `docs/hosting.md` H-7 and H-8 are the record.

**One dev command.** `scripts/dev.mjs` runs Vite and `wrangler dev` as two
children with one lifetime — prefixed output, and one exiting stops the other.
The two-process split was never the problem; the second terminal was, because
forgetting it makes every `/api` call fail in a way indistinguishable from a
broken client. `pnpm preview` is the new production emulation: build, then
`wrangler dev` alone, so the assets come through the real static asset store,
the real `run_worker_first` and the real SPA fallback, with the service worker
actually registering. Reach for it when a bug is about how something is
_served_. `@cloudflare/vite-plugin` is still declined and still for the same
reason — it takes over a tuned client build — and that is now written down in
one place instead of two.

**The brand is generated from one drawing.** `design/brand/brandmark.svg` is the
mark; `pnpm brand` renders `favicon.svg`, `favicon.ico` (hand-written ICO
container around three PNGs), `apple-touch-icon.png`, `icon-192`, `icon-512`,
`icon-maskable-512`, the 1200×630 `og.png`, `manifest.webmanifest`,
`robots.txt`, `sitemap.xml` and `src/icons/brandmark.ts`. `pnpm brand:check`
is in `pnpm check`. Before this there were three hand-kept copies of the same
three paths with comments on each asking the next person to keep them in step.

Two things in that pipeline cost real time and must not be rediscovered:

- **sharp's `text` input silently ignores `fontfile` for a WOFF2.** Measured:
  byte-identical 447×75 output for Archivo, Martian Mono and no font at all. A
  share card that renders in whatever the build machine happens to have looks
  fine locally and wrong everywhere else.
- **fontkit's `getVariation()` throws on a WOFF2.** It rebuilds a `TTFFont` from
  the _compressed_ stream, so the table directory is garbage and the first
  `cmap` lookup dies on `Cannot read properties of undefined (reading 'tables')`.
  `wawoff2.decompress()` first, then `fontkit.create()`, and the width axis
  works. That matters here because `type-display` is Archivo at `wdth 70%` — the
  condensed voice _is_ the wordmark, and the default 100% instance is a
  different brand.

The mark's content box is **measured** by rasterizing and asking sharp to trim,
not declared — and `trimOffsetLeft`/`trimOffsetTop` are the negative of the crop
origin, which taken at face value mirrors the mark about its viewBox. The only
symptom was a favicon two units off center, which reads as a rendering artifact
rather than a sign error.

**The static head is the card, and it is hand-kept on purpose.** No social
scraper runs JavaScript, and `not_found_handling` is `single-page-application`,
so one document is the card for every path. `index.html` carries the full Open
Graph and Twitter set plus a JSON-LD `@graph`; `pages/DocumentMeta.tsx` updates
`<title>`, the description and the canonical link per route for the readers that
_do_ execute scripts. `src/site.ts` is what both are written from, and Node runs
it directly so the generators import it rather than keeping a third copy.
Per-route Open Graph needs `HTMLRewriter` on every navigation, which turns a
free asset request into a billed invocation; that is recorded as a seam, not an
oversight.

`DocumentMeta` is the one place in the client that reads `location.pathname`
raw. Everywhere else that is the bug AGENTS.md names — but this is about the
_URL_, not about what is on screen, and the address bar is exactly what a tab,
a bookmark and a canonical link are describing.

**Analytics is a gate, not a snippet.** GA4 loads only in a production build,
only on the canonical host, and only without Global Privacy Control — so
localhost, `pnpm preview`, a Wrangler preview URL and the `workers.dev` address
all measure nothing. `send_page_view: false` plus an explicit `page_view` per
navigation, because GA4's automatic collection depends on an enhanced-measurement
setting in a web console this repository cannot see. The measurement id is
`VITE_GA_MEASUREMENT_ID` in `apps/game/.env.production` — a build-time _public_
variable, committed because it ships in the bundle anyway. `site.test.ts` states
the rule; the failure is silent in both directions.

**Installable, and honest to agents.** The manifest was the only missing half of
a PWA — the service worker and a universe that is a pure function of a seed were
already there. `/llms.txt` is prose for a reader that is not a person, and the
`<noscript>` block is the same courtesy for one who is; both existed as a black
page and a boot message about a catalog before this.

**The reference audio left the working tree, and R2 is bound.** It lives in
`r2://inertialrefd-storage/dropbox/tng-intro.mp3` and reaches the browser two
ways from one table (`apps/server/src/media.ts`): `pnpm media:pull` copies it
into the gitignored `apps/game/public/media/` so it ships as a static asset —
free, never wakes the script, `Range` handled by the asset server — and the
Worker's `MEDIA` binding serves it when a credential-less build did not. Two
transports, one object, so there is nothing to drift.

`run_worker_first` now covers `/media/*`, which costs an invocation on a path
that was free. It buys two things: the response is `immutable`, so it is roughly
one invocation per client rather than one per play, and an **unlisted** name now
404s where the SPA fallback used to answer a request for an `.mp3` with
`index.html` and a 200 — an `<audio>` element handed a page of markup fails as
though it could not decode the file. The miss is detected by content type
because there is no status code to test, and `/media/*` is an **allow-list**
rather than a key prefix: that bucket is the site's general storage, and a
prefix rule would have made all of it world-readable and turned `/media/../`
into a bucket read.

Two workerd traps, both found by running it and neither by reading:

- **`R2Range` is published as a union of three exclusive shapes**, so the
  obvious implementation narrows with `'suffix' in range`. The object workerd
  hands over has all three keys present with two of them `undefined`, so that
  test is true for a range with no suffix and the arithmetic runs
  `size - undefined`. Everything came out `NaN`, the runtime quietly replaced
  `Content-Length` from the real body size, and the only visible symptom was
  `Content-Range: bytes NaN-NaN/2747091` on a response whose bytes were
  correct. **Narrow on the value.** `routes.test.ts` has the regression, and it
  was checked by reintroducing the bug.
- **`stored.range` is populated whether or not the request carried a `Range`
  header** — an unranged get reports the whole object as its range — so keying
  the status off it answers every plain GET with `206 Partial Content`.

Verified against a local workerd with the bundled copy removed: 200 for a plain
GET, 206 with a correct `Content-Range` for explicit / suffix / open-ended
ranges, 304 on `If-None-Match`, 404 for an unlisted name and for `/media/../`,
405 for a POST — and the first 1024 and last 500 bytes byte-identical to the
source.

A third thing turned up on the deployed review app rather than locally:
**`env.ASSETS` does not serve ranges.** `Range: bytes=0-1023` came back 200 with
all 2.7 MB. A browser copes by buffering the whole track and seeking locally,
but the overlay drives `currentTime` against a reference clock, so on a slow
connection every seek waits for a download a 206 would have avoided. The handler
now treats "a range was asked for and the asset store answered 200" as a miss
and lets R2 answer — the one case where the second transport is better rather
than a fallback. The service worker treats `/media/` as immutable for a second reason:
stale-while-revalidate would re-fetch 2.7 MB in the background on every load.

**The service worker was never registering on a first visit, and that is older
than this change.** `main.tsx` awaits the packed catalog at module scope, and
that await resolves _after_ the load event — measured on a cold visit to a
review app: load at 761 ms, the 458 KB catalog at 969 ms. The registration was
inside `window.addEventListener('load', …)`, so it was a listener for an event
that had already been and gone.

It looked fine because a registration persists across visits: the _second_ visit
to an origin serves the catalog out of the HTTP cache, the await resolves
before load, and a worker is registered for good. What was broken was the first
visit to any origin — precisely the visit where "install it and it works on a
plane" has to be true. It surfaced now only because a review app is the one
origin nobody had ever opened twice. `document.readyState === 'complete'` is
checked first now.

**The GA measurement id is not in the repository.** It is not a credential — it
ships in the bundle and is visible in every request the tag makes — but this
repository is public, and an id committed in it is an id every fork measures
into. `.env*` is gitignored, `apps/game/.env.example` is the committed
documentation, and the real value is a Workers Builds **build variable**; a
deploy run from a developer's machine reads the same name from a local
`.env.production`. Vite gives a real environment variable precedence over a file
of the same name, verified by building with each in turn.

Also removed: `public/icons.svg`, a starter-template sprite sheet of Bluesky,
Discord and GitHub glyphs in `#aa3bff` that nothing referenced and the service
worker had been precaching.

## Documentation, one voice (23 Aug 2026)

The docs were rewritten so a human and an agent are not reading the same file
for different jobs.

- **Technical writing** lives under `docs/` — vision, architecture, concepts,
  ADRs, guides, the design bible. House voice is [`STYLE.md`](STYLE.md):
  American English, present tense, the fact first, session diary kept out.
- **Agents** have a handbook at [`docs/agents/`](docs/agents/README.md).
  [`AGENTS.md`](AGENTS.md) is the auto-loaded working card (invariants and
  definition of done). [`CLAUDE.md`](CLAUDE.md) is Claude Code machinery only.
- Toolchain facts moved from `CLAUDE.md` into
  [`docs/guides/development.md`](docs/guides/development.md). Client shell and
  cutscene authoring moved out of `AGENTS.md` into
  [`docs/guides/client.md`](docs/guides/client.md) and
  [`docs/guides/cinematics.md`](docs/guides/cinematics.md).
- The prose conversion deliberately excluded identifiers, stored keys, and
  filenames for a separate rename.

## The first look was the expensive one, so everything loads at boot (23 Aug 2026)

Measured (M-series, WebGPU, dev build, frames driven through R3F's `advance` so
an occluded window could not suspend the measurement): steady state was never
the problem — menu, planetarium and cinema all idled at p50 ≤ 0.8 ms of main
thread per frame, 3.04 ms of GPU at the heaviest view (Saturn, rings, moons,
22 draw calls / 530 k triangles), a locked 60 fps. Every stutter was a first
encounter. The first look at a cold body was one 98–119 ms frame — ~50 ms
atmosphere LUT bake, the rest material-graph construction, first-use pipeline
work and texture upload — followed by 6–16 ms frames as each surface map's
decode landed. Saturn arriving with seven moons clustered ~18 new material
instances into a single ~495 ms frame. A cross-system jump cost 77 ms (26 ms
of that is `loadSystem`'s synchronous generation, which remains). On the WebGL
fallback all of the pipeline half is synchronous program linking, which is why
Safari and Firefox stuttered hardest — confirmed by a hard hitch at `tng-intro`
f1085, the frame the warp quads first drew.

The shipped set is small enough to stop streaming: 19 maps / 14 bodies / 19 MB
compressed, a few hundred MB decoded. So boot now pays for everything, behind a
loading overlay, in `render/preload.ts`: every manifest texture fetched **and**
`initTexture`d (the upload is the other half of the stutter), every atmosphere
in the loaded systems baked (`render/preloadPlan.ts` recomputes `buildScene`'s
sunk-sphere ratio; `preloadPlan.test.ts` holds the two formulas together by
key equality — a one-rounding-step drift is a silent full cache miss), one
compile per body-material archetype, and the hull's converted materials via
the same promise `ShipModel` awaits.

Three things the obvious version of that gets wrong, all hit here:

- **An archetype twin does not warm an instance.** The backend builds shader
  source per material _instance_ before it can discover the pipeline is
  cached; with every texture, LUT and pipeline warm, Saturn's arrival still
  cost 88 ms of instance builds (~5 ms each). The fix is building the real
  instances ahead of need: `Bodies.tsx` now materializes every body of the
  loaded systems one per frame — compiled at creation, hidden after — which
  drains behind the boot overlay at startup and during the flight after a
  jump. `WarpFx` and `TerrainPatches` compile their own mounted instances the
  same way (terrain compiles both `transparent` variants, because the fade-in
  flips the flag and each is its own pipeline).
- **Three's pipeline cache is refcounted.** `Pipelines.delete` releases a
  pipeline at zero use, so disposing a warm-up material evicts exactly what
  was just compiled. The warm meshes are held for the session.
- **`compileAsync` walks visible objects only, and its traversal is
  synchronous.** Warm objects toggle visible around the call and never reach
  a drawn frame.

The overlay (`hud/BootOverlay.tsx`) continues `index.html`'s `#boot` corner
verbatim and fades only when two facts hold: the warm-up resolved, and pixels
provably presented. On WebGPU the second fact is the watchdog's probe
(`onPresented`, new). On WebGL that probe is a lie — `drawImage` of a WebGL
canvas without `preserveDrawingBuffer` may legally read back black between
frames, and gating on it left Firefox at "first light…" forever; two visible
rAFs are that backend's signal instead, and a watchdog that exhausts its
ladder now releases the fade rather than hide a possibly-fine scene forever.

After: first look at any shipped body is spike-free (worst main-thread frame
2.3 ms across a warm Saturn approach, zero frames over 8 ms), and the warp
reveal plays clean. One measurement trap worth keeping: driving frames
back-to-back through `advance` with no vsync produces 400–800 ms "main
thread" stalls that are really GPU queue backpressure — the instrumented
device showed zero shader modules, zero pipelines, zero uploads in those
frames. Pace with `queue.onSubmittedWorkDone()` before believing any number.

## American English in copy, comments, and docs (23 Aug 2026)

User-facing copy, labels, comments, and documentation adopted American
English. The pass deferred identifiers, panel ids, JSON keys, enum values and
filenames to a programmatic rename. [`STYLE.md`](STYLE.md) supplied the policy.

## Twelve shallow modules, deepened (23 Aug 2026)

[The architecture review](design/plans/arch-review.md) is the plan; this is what
implementing it found. The thread through all twelve is the same: a module was
shallow because its interface was `Env`, or a component, or a convention nobody
owned — so the behavior behind it could only be reached by running the whole
application, and every bug in it shipped.

**The Worker's media path had four fix commits and no test file.** Not for want
of trying: `media()` took `env: Env`, a whole workerd binding object, so nothing
could call it from Node. `serveMedia.ts` takes a `MediaStores` structural type
instead — three methods, restated rather than imported from the generated
workerd types, which is what lets a fake satisfy it. Seven tests, each a shipped
bug: the SPA fallback answering HTML with a 200, `env.ASSETS` ignoring `Range`,
the 304 with no body, the plain GET that must not be a 206, the 416 that needs a
second `head()` to name a length, that same `head()` failing too, and the HEAD
rule — which is now written once instead of on both the 200 and the 206 branch.

**The datum sphere was typed twice and agreed by luck.** `buildScene` computed
`max(radius * 0.9, radius - relief)` and the boot preloader computed
`max(radius * 0.9, radius - surface.maxElevation)`, and the two matched only
because `snapshot.ts` assigns one from the other — a three-hop identity nothing
asserted, whose failure mode is a silent full cache miss at boot. It is
`packages/rendering/src/datum.ts` now, called by both, and the guard is a
`fast-check` property rather than a test that built a `GameEngine` to compare
two six-line formulas. The property reaches the case the engine test could not:
relief above a tenth of the radius, where the clamp bites — no body in Sol comes
near it, so the clamp was typed twice and exercised never.

**One verdict on "is this the same universe?"** Two manifests — the generation
versions and the catalog version string — met in three places under three
disciplines: a comparator that had never heard of the catalog, a string
interpolation on a save's _failure_ path, and a caller that received both and
discarded them. `versionDrift` in `packages/protocol` is the one function all
three read. The handshake sends the catalog now; the save loader returns the
drift on **success**, which is the case that had nowhere to be reported — a save
whose catalog moved usually loads, and the only symptom is that a star is a few
light years from where it was. The Worker states its catalog version from
`data/catalog/manifest.json`, and `apps/headless/src/catalog.test.ts` holds that
manifest to the packed file beside it, because they are now read by different
things. `docs/roadmap.md`'s open square closes.

**`TravelTarget` dropped `cataloged`,** so a real star and an invented one
rendered identically — against a PRODUCT.md commitment — while `loaded`, a
streaming fact about this session, sat in the slot the epistemic fact belonged
in. One field forward, mapped to the domain word (`observed` / `projected`) at
the projection rather than carrying the storage boolean.

**`pnpm brand --check` never opened `index.html`,** which is the one artifact a
scraper parses and the only one nothing derives. `scripts/brand/checkHead.mjs`
is a check rather than a generator — generating the head was argued and
declined, and `build.mjs` records why it fights `pnpm format`. It holds the
title, the canonical, `theme-color`, `og:image` and the descriptions to
`src/site.ts`, holds every absolute URL to an allow-list of hosts, and holds
`sw.js`'s `PRECACHE` to files something actually ships. **Strip the comments
before extracting anything**: the head's own commentary quotes the tags it
explains, so the first `<title>` in the file is inside a comment, and the first
version of the checker read four hundred words of prose as the page title. The
tag _count_ is asserted too, because a regex extractor that stops seeing a tag
reports it as correct.

### The boot pair, and two bugs only the browser had

`warmup.ts` owns the compile-ahead recipe — make visible, `compileAsync`, put
the visibility back, swallow the rejection — which was written out three times
in the scene components, each making its own `as unknown as WebGPURenderer`
cast, each re-explaining in prose the measured fact that the backend builds
shader source per material _instance_. `rg 'as unknown as WebGPURenderer'
apps/game/src` now finds nothing. The second layer is the census: producers
register, and the progress total is the sum of what registered rather than the
running step's own count. Live, the status line reads `baking atmospheres
28/62` and then `building bodies 46/62` — 62 being every producer, and
`building bodies` being the per-instance drain that used to be invisible while
the line said "compiling the sky…".

Two things the Node tests could not have found, both found on the first boot:

- **StrictMode registers everything twice**, so `useState(() => trackAtMount(…))`
  returned a _second_ ticket the component never held and could never finish.
  Boot sat at `building bodies 62/62` with the cover up, forever. `register` and
  `track` are idempotent by label now — two producers with the same label are
  the same work, so the label is the identity.
- **The deadline burned against an occluded window.** Chrome suspends
  `requestAnimationFrame` entirely for one, so a frame-driven producer there is
  not stalled — it has not been given a single frame — and timing it out
  abandons the build-ahead for exactly the load with the most time to spare. The
  deadline only counts while `document.visibilityState === 'visible'`, which is
  the rule the presentation watchdog already followed.

`firstLight.ts` took the boot gate out of `App.tsx` — four `useState`s, five
effects, and a backend split that `presentationWatchdog.ts` documented and then
handed to its caller to enforce. "Provably presented" means a pixel probe on
WebGPU and two visible animation frames on WebGL, because `drawImage` of a WebGL
canvas without `preserveDrawingBuffer` may legally read back black; a module
that states an invariant it does not own is one edit from being untrue
elsewhere, which is how Firefox came to sit at "first light…" indefinitely. It
is a `PresentedSignal` with two adapters chosen by backend, inside the module.
`hasLitPixels` is exported and tested directly for the first time — including
the case its own comment warns about, a single lit pixel in a strip of empty
sky, which a downscaled thumbnail would average to black and "fix" by rebuilding
the renderer under a perfectly healthy starfield.

### The shell's reading side

The engine store's header always said panels should subscribe rather than be
handed props. Nothing did, because the snapshot carried two fields and every
panel needed a third — so the engine was read by four other mechanisms at four
rates: an 8 Hz sampler, `usePolled` at 6/4/3 Hz, bare `setInterval`s at 100 ms
and 250 ms, and raw animation-frame loops. `usePolled` is deleted. What is left
is two polls that are not field reads at all: the travel survey (a star sweep)
and the sky labels' projection (geometry over the camera and the viewport).

**The cutscene player was guessing.** `cutsceneStatus()` goes null for three
different reasons and the player reconstructed which from a half-second window
around the final frame — so `stopCutscene` from the console read as an ending,
because a stop near the end produces identical evidence, and the reopen undid
the stop within 100 ms. The director records how a scene left now
(`lastOutcome`: `ended` / `stopped` / `abandoned`), which is additive and leaves
`sample(frame)` exactly as pure as ADR-0010 requires. `cinema/session.ts` is the
one reader; three components polled it at three rates and each reached around it
into `world.clock.paused` for itself. `toggle` was implemented twice,
identically. The scrubber's drag latch stays in `useScrubber` — it is the
pointer — but what the latch _means_, that the published frame stands still,
moved to the session, because both transports needed the rule and neither owned
it.

**"Restored by whoever lowered it" was a convention with no owner.**
`GameEngine` named it; three modes implemented it three ways. The menu captured
and restored; the planetarium restored to hard-coded literals, so leaving it
after arriving from the menu put `showShip` back to `true` — a value it had
never held in that session; flight set and never restored, its own comment
calling it "belt and braces".

Designed twice, as the plan asked. A **mode-to-stance table** is tidier on paper
— the mode is already derived from the URL, so a table read by the frame loop
eliminates restore entirely, which fits ADR-0011 more tightly than anything
does. The deciding constraint is `NavPanel`'s in-planetarium ship toggle: a user
override on top of the mode's stance. The table needs a second channel for it
and then a rule for what happens to that channel on a mode change, which is a
restore rule wearing a hat. A **stack** gets it free — the toggle is another
push, and `release()` means "whatever was under me". Released by identity rather
than by position, because React interleaves one route's cleanup with the next
one's mount and popping the top would take somebody else's layer. The whole
round trip is a Node test with no React, no renderer and no world.

### Two the review caught

An `ultrareview` on the PR found two things the tests did not, both worth the
shape of the finding rather than just the fix.

**The end card was suppressed by an ordinary pause.** `dismissed` in
`cinema/session.ts` conflated two meanings — "hide the card that is showing"
and "suppress any future card" — because transport verbs set it and only `open`
cleared it. Pausing part way through a scene and carrying on therefore cost that
scene's ending its card, and with it the Replay button that lives there. The
same conflation had a second head: the reopen was guarded on the scene's _id_,
so a card that was dismissed and then played to the end again neither restored
the final frame nor came back. It is two states now — `carded` is whether a card
is up, raised by an ending and lowered by the person reading it; `handled` is
whether this session has reacted to the ending it can see, reset when a scene
starts, which is what lets one scene end twice and what bounds a reopen that
throws.

**A `useState` initializer is a factory, not a constructor.** `createFirstLight`
registered a `visibilitychange` listener on its way out, and it is called from
`useState(() => …)` — which StrictMode double-invokes. Two instances, two
listeners, and only the one React kept could remove its own, so every mount
cycle leaked a handler that dispatched a resize on each visibility change. The
same root cause as the boot census two sections up, arriving through a different
door: there the answer was idempotence, here it is that the factory does nothing
and `start()` returns its own teardown. Dev-only — StrictMode does not
double-invoke initializers in production — and worth fixing anyway, because the
rule had just been written down.

### Width, edges, and the measurement

`openSession` was accreting width: `presentation` and `onWorldReplaced` folded
into one `host` parameter — they are both the host's render side and always
traveled together — and, more to the point, the render answers are _named_
rather than spread. The spread landed last in the session object, so a stray
`world` key would have shadowed the getter the module exists to protect. That
bug class is unrepresentable now rather than commented against. `shipName` had
zero callers and is gone.

The service-worker registration was 36 untested lines beside a well-tested
worker, and it is where the shipped bug was: it listened for a `load` event that
had already fired, because `main.tsx` awaits the catalog at module scope and
that resolves _after_ load — measured on a cold review app at 761 ms and 969 ms.
The seam between "the page is ready" and "install the worker" was implicit in
module evaluation order, which is the thing that broke.

**The catalog index gate, measured.** The plan said to measure decode with and
without index construction before building. The answer is that the exact-name
index already existed — the decode loop calls `searchKeysFor` for every star —
so a _searchable_ one costs **0.18 ms** marginal, because the only extra work is
keeping the pairs instead of discarding all but the first. Decode is 22 ms for
7,123 stars; a query over all 16,537 keys is **0.14–0.30 ms**, which is
per-keystroke, and a 150 ly star sweep is not and never could be. Built eagerly,
parallel arrays rather than an array of pairs.

Splitting `find` from `search` bought something unplanned. `α Cen` is what gets
pasted out of Wikipedia and nothing could resolve it: dropping the superscript
keys `ζ¹ Reticuli` and `ζ² Reticuli` — two unrelated systems — to one string, so
the exact map cannot hold it without answering an ambiguous name arbitrarily.
That is a constraint on `find`, not on a search box, which should simply offer
both. The un-superscripted Bayer forms go into the search index and stay out of
the exact map. Gacrux, at 88.6 ly, is findable by name; under the old
survey-and-filter arrangement it was not merely hard to find but unexpressible.

## Five phone-shaped bugs, and the one that was not (23 Aug 2026)

Reported from an iPhone, mostly. Four of the five are about a viewport that is
not a desktop's; the first is about arithmetic, and it was reported as a fact
about two moons.

**Phobos and Deimos vibrated in their orbits, and nothing else did.** The
compression in `placeAt` is radial, so the point it is measured _from_ is the
one place in the image that stays honest — and that point was the render origin,
which is not the eye. The origin is ADR-0003's snapped grid point: it lags the
camera by up to `REBASE_THRESHOLD` and then jumps a whole 1024 m step to catch
up. Measuring compression from there gives every compressed body a parallax
error of `eyeOffset · (1/compressed − 1/true)`, and because the offset sawtooths
as the camera drives the rebase, so does the error.

The error is a fixed _angle_ whatever is being drawn, so what decided whether
anyone saw it was how big the object was on screen. Measured live, with the eye
2,045 m off the origin: Earth filling the frame was displaced by 0.0002× its own
angular radius; Mars, a point at 0.8 AU, by 0.57×; Mercury by 5.0×. From a
camera 25,000 km off Mars the two moons came out at 0.86× and 1.60× their own
radii, which is a body oscillating through more than its own width — and Mars
itself, in the same frame, by a millionth of its. Nothing about the bug was
about small bodies; everything about _noticing_ it was.

`placeAt` takes the eye in render space now, `buildScene` computes it once from
the same presentation eye the origin was maintained from, and the near-field
branch still returns the origin-relative offset unchanged so the datum sphere
and `terrainMesh.patchPlacement` cannot part company. The property is stated as
an angle rather than a coordinate, because the coordinate is deliberately a lie:
the drawn direction from the eye is the true direction from the eye, at any
separation. A second test says a rebase is a rigid translation and nothing else,
which is the deeper repair — the two mechanisms in ADR-0003 were not independent
while compression was measured from the origin, and could not be reasoned about
separately.

The eye had to become a _required_ argument rather than a defaulted one. A
default of `Vec.ZERO` is exactly the bug, silently, at whatever call site
forgets — and one call site outside `buildScene` does place geometry in the
compressed shell: the orbit traces, which have to be given the same eye or the
curve parts from the planet on it.

**The canvas stopped short of the screen on an installed PWA.** `viewport-fit`
was never set, so iOS insets the document by the safe areas and paints the
letterbox in the body's own color: black bands above and below a black sky, on
the one device where the app is full-screen. `viewport-fit=cover` fixes that and
creates the second half of the problem, which is that the insets then have to be
respected by hand.

They are spent in exactly one place. `index.css` names the four as `--safe-*`
and puts them on `.hud-layer` as its four **offsets**, which makes the layer the
containing block of every absolutely positioned piece of chrome in the interface
— so every readout, panel, dialog and menu is clear of the notch and the home
indicator without being told, including one written next year.

The first version of this used **padding** and was a no-op, which is worth
writing down because the reading behind it is the one every reference invites:
an absolutely positioned element does resolve `inset-0` against its ancestor's
_padding box_ — and the padding box's edge is the **outside** of the padding, not
the inside. Padding there shrinks a content box nothing in this layer uses and
moves nothing. The same trap is one level down in `hud-bleed`, whose padding
reaches an **in-flow** child only: the boot overlay's corner readout is
`flex items-end` plus a margin now rather than `absolute bottom-3 left-3`, which
would have resolved against the bled-out edge and sat on the home indicator
through the whole of boot. It was caught by review rather than by a test,
because the failure is a rectangle in a browser and every check in this
repository runs in Node — what did catch it, in the end, was overriding the four
custom properties in a live page and measuring the rectangles, which is a thing
worth doing again the next time one of these is written. Surfaces that are _picture_ rather than chrome opt back out with
`hud-bleed`, which offsets out and pads back in so its own children stay inside:
the cutscene blackout, the dialog scrim, the boot cover, and the transparent
surface a mode listens for drags on — that last one because a drag starting in
the 44 px a landscape phone keeps at each side is still a drag. The phone's nav
bar is the fifth case and takes `hud-bleed-bottom`, which bleeds the ground
without the padding, because the padding has to land on the row that draws it.

**Nothing is sized in `vh` or `vw` any more.** On iOS Safari `100vh` is the
height the page would have with the toolbars _hidden_, so a shell sized in it
runs a toolbar's worth of itself underneath the browser chrome — which is where
the bottom nav was ending up. The document is `100dvh` and `overflow: hidden` on
`html` and `body` both; inside `.hud-layer` a percentage now means "of the safe
area", which is what the `calc(100% − …)` caps became. `maximum-scale=1` because
this is a simulator with its own pinch gesture and the browser's own was racing
it, and `interactive-widget=resizes-content` so a soft keyboard cannot push a
fixed, unscrollable layout off screen.

**The pinch also spun the camera.** `useObserverInput` drove the orbit from the
centroid whatever the finger count was, which is right for a symmetric pinch —
both fingers moving apart equally leaves the centroid still — and wrong for the
pinch a thumb and forefinger actually make, which anchors one finger and moves
the other. That moves the centroid by half the travel, so a 200 px pinch also
swung the camera through half a radian at `DRAG_RADIANS_PER_PIXEL`. One finger
orbits; two or more zoom, and only zoom. Nothing is lost: this camera orbits a
target it cannot pan away from, so a two-finger drag never meant anything a
one-finger drag did not.

The decision moved into `gestures.ts` as `gestureStep`, beside the rest of the
gesture arithmetic, because that is the half that can be tested in Node — the
hook keeps only the bookkeeping a browser has. It also stopped calling
`getBoundingClientRect` on every `pointermove`: that forces a layout flush, once
per finger per frame, which on a phone at 120 Hz was 240 synchronous layouts a
second on top of the scene that was already the reason the gesture felt bad. The
surface cannot move under a gesture in a viewport that cannot scroll.

**The planetarium could fly inside a planet's atmosphere.**
`MIN_DISTANCE_RADII` was 1.02 — two percent of a radius of clearance, and
Titan's haze shell is drawn at **1.155 radii**: 400 km of tholin smog on a
2,575 km moon, which is what makes it a featureless orange ball in every
photograph before Cassini's radar. The camera could sit well inside that, and
level with Venus's shell and Earth's at ~1.016. That is the worst place this camera can be: the shell covers the
whole viewport, the march's near end clamps to zero so every pixel integrates
the full chord, and the picture is the inside of a ball of fog. A phone runs out
of fragment budget there first, which is how it was reported. It is 1.5 radii
now — a clearance from the air, from the altitude the terrain streamer starts
asking for patches at (about 1.011 radii), and from the framing below which the
planetarium is showing _less_ the closer it gets. The test states it over every
atmosphere in the model rather than over Titan alone, so vendoring a thicker one
fails there rather than in the renderer.

**The phone's bottom bar named the wrong thing.** The toggle that opens the
sheet took the open panel's title, so pressing a button marked _Panels_ left a
button marked _Catalog_ where it had been: a toggle whose label is the state it
produced rather than the thing it toggles, and no label anywhere for the way
back. It says "Panels" in both states now, with the chevron, the accent ground
and `aria-expanded` carrying open-versus-shut — which panel is open is answered
where the panel is. The sheet also grew the grabber every other sheet on the
platform has, and reopening returns to the panel that was last being read rather
than to `available[0]`, remembered for the mount and not persisted.

**What is guessed rather than measured.** The drawing buffer's pixel-ratio
ceiling is 1.5 on a coarse pointer against 2 elsewhere, and the argument for it
is sound — close to a planet the picture is three stacked, alpha-blended,
full-screen shells, blending defeats a tile-based GPU's hidden-surface removal,
and the atmosphere marches twelve samples with two table reads each — but the
number is a judgement, not a profile. `render/measure.ts` on the device is what
would turn it into one.

## The cloud image shipped Node 26 and forgot the rest (23 Aug 2026)

This morning's Cursor Cloud Dockerfile pinned Node 26.7 and pnpm 11, which is
the whole reason it exists — type stripping fails on the Node 20–22 images
Cursor otherwise ships. It did not install what Cursor actually runs _inside_
the container. A local `docker build` of that image is green and `node -v` is
right, so the next failures look like product bugs.

Three things were missing, each with a different symptom:

- **`tmux`.** `environment.json` starts `pnpm dev` as a named terminal. Those
  terminals run in a tmux session Cursor shares with the agent. The binary was
  not on the image.
- **`git-lfs`.** `*.glb` is LFS. Git itself is on `node:bookworm`, so clone
  succeeds; without the smudge filter the hull is a 133-byte pointer and the
  renderer silently falls back to the debug cone. `git lfs install --system`
  is what makes the checkout real.
- **`locales`.** `LANG` was empty and the locale was POSIX. Cursor's session
  init expects `en_US.UTF-8`; a custom image missing the `locales` package is
  a documented way to build successfully and then fail to open.

`xz-utils` was already on the fat bookworm image. It is declared anyway, next
to `git`, so a later `-slim` tag cannot drop them quietly. The image still
does not `COPY` the repository.

## Phobos and Deimos, still vibrating — and the clock was the second cause (23 Aug 2026)

The rebase-parallax fix on 22 Aug was real and is not the whole story. Both moons
still jittered, and the remaining cause was not in `packages/rendering` at all.

`SimulationClock.advance` capped time warp at `MAX_WARP_STEPS = 2048` ticks per
frame. Above about 1,920× that cap is always reached, so the clock ran 2048 ticks
— exactly 32 simulated seconds — on every frame regardless of whether the frame
took 14 ms or 19 ms, and dropped the rest. Simulated time therefore advanced per
_frame_ instead of per _second_, and frame-time noise became time-base noise:
±2 ms at 60 fps is ±12% of the delivered rate, every frame. The warp ladder is
`1, 5, 25, 100, 1000, 10000, 100000`, so both of the top two detents sat in that
regime permanently.

Why only two bodies. The visible amplitude is the time-base error times a body's
speed **in units of its own radius**, and that quantity is not close to uniform:

| Body      | v/R (own radii per second) |
| --------- | -------------------------- |
| Deimos    | 0.218                      |
| Phobos    | 0.190                      |
| Mimas     | 0.072                      |
| Enceladus | 0.050                      |
| Miranda   | 0.028                      |
| Io        | 0.0095                     |
| Luna      | 0.00059                    |

Measured in Node against the real clock and the real `buildScene`, camera 30,000
km from Mars, 60 fps with ±2 ms of jitter and one doubled frame in fifteen,
angular error against a local quadratic fit so genuine orbital curvature is not
counted, in units of each body's own angular radius:

| Body   | 1×     | 10,000× before | 10,000× after |
| ------ | ------ | -------------- | ------------- |
| Phobos | 3.3e-7 | 0.42           | 8.4e-4        |
| Deimos | 1.5e-6 | 0.42           | 8.9e-4        |
| Luna   | 3.6e-4 | 0.015          | 2.6e-5        |
| Mars   | 3.4e-8 | 2.4e-8         | 2.4e-8        |

At 1× nothing moves — the delivered rate is exact to 1.3e-14, and it always was.
The two smallest bodies in the model were being thrown most of a body width back
and forth at frame rate while everything around them held still, which is exactly
the report.

The fix is to make the warp ceiling a **rate** rather than a count:
`MAX_WARP_RATE = 1920` simulated seconds per wall second, spent as
`rate × this frame's duration`. A count fixes the delivery per frame; a rate
makes it proportional to the wall clock, which is the property the renderer
actually depends on. The 1× path is untouched and still a count — there the cap
is a stall guard, the frame has already gone wrong, and dropping the minute a
backgrounded tab was away is the honest answer rather than a throughput
question. Above 1× a frame longer than `MAX_WARP_FRAME = 100 ms` is likewise
treated as a stall, which keeps the rate honest down to 10 fps and bounds a
stalled frame's catch-up at 12,288 ticks (~10 ms of work at the 1.25M ticks/s
measured in-browser).

Confirmed in Chrome at 10,000× with the frame callback instrumented. Frame
durations ranged from 9.7 ms to 93.5 ms — a 9.6× spread — and the delivered rate
held between 1918.5× and 1920.0×, a spread of 0.078%. The same frames under the
old code would have run from 342× to 3,299×.

Two things are worth keeping from how long this took to find. The first is that
every determinism test passed throughout, and correctly: determinism is a claim
about state at a given tick, and this was a defect in how wall-clock time maps
onto ticks — a dimension the suite had no assertion in. The second is that
`droppedTicks` was reporting the fault loudly the whole time (39.8M of them in
the browser session above) and nothing connected a drop count to a visual
symptom.

## The moons of Mars were vibrating because the camera was a tick behind (23 Aug 2026)

Third attempt at this one, and the first two were both real bugs that were not
_the_ bug. Worth recording in that order, because the wrong turns are the useful
part.

The rebase-parallax fix (#12) was correct: compression must be measured from the
eye. The time-warp ceiling fix earlier today was correct: a saturated clock
delivered simulated time per frame rather than per second. Neither was what was
being reported, and the tell was there from the beginning — **it happened at 1×**,
where Phobos takes 7.65 hours to go round and is therefore, for rendering
purposes, standing still. A stationary object cannot be jittered by a defect in
how fast time runs. That should have ended the warp theory before it started.

The actual fault is one line. `Observatory.#targetPosition` asked

```ts
world.frames.pose(target.frame, world.clock.time).position
```

while `snapshot` places every body at `renderTime` — `time − (1 − alpha)·TICK`.
The camera was therefore anchored to the target's position _at the tick_, and the
target was drawn at a fractional instant up to one tick later. Worse than a fixed
offset: alpha sweeps 0→1 between ticks and resets, so the gap sawtooths, and at
60 fps against a 64 Hz tick it beats. The camera aimed at where the moon used to
be, by a different amount every frame.

Magnitude, and why only two bodies. The error is the target's **universe**
velocity times up to 15.6 ms — for anything riding Mars around the Sun, a flat
~377 m. What decides visibility is that distance in units of the body's own
radius, because the planetarium frames every subject to the same fraction of the
viewport:

| Body   | radius   | error / radius | vibration at 55% fill |
| ------ | -------- | -------------- | --------------------- |
| Deimos | 6.2 km   | 6.6%           | 19 px                 |
| Phobos | 11.3 km  | 3.5%           | 11 px                 |
| Mimas  | 198 km   | 0.2%           | 0.5 px                |
| Luna   | 1,737 km | 0.03%          | 0.11 px               |
| Mars   | 3,396 km | 0.01%          | 0.04 px               |

Measured by replaying `GameEngine.#step` headlessly and projecting through a
65° FOV at 1970 device px, framing each body in turn. After the fix every row is
**bit-exactly zero** — once both sides name the same instant the framing vector
is the constant standoff, so the projected position is identical frame to frame.

Confirmed in the real client through the path that was reported: Planetarium →
catalog → Phobos, 1×, drawn at 448 px of radius, real rAF frames from 1.2 ms to
47.3 ms. Worst standoff error 0.1 mm, which is 4e-6 px. The same geometry before
the fix: 377 m, 15 px.

`renderTime` now lives on `SimulationClock` rather than inside `snapshot`, which
is the actual repair — the arithmetic had exactly one writer and no _reader_, so
anything else wanting "now" for presentation found `clock.time` instead and took
it. `terrainStreamer` had already been bitten by this and carries a comment about
it ("terrain that disagrees with the ship about what time it is drifts from under
it by 800 m at orbital speed"); the cutscene director gets it right because it is
handed `shot.renderTime` explicitly. The observatory was the third consumer and
the one nobody wired up. It is now an invariant in `AGENTS.md`.

The test lesson is sharper than the code lesson. `observatory.test.ts` had
**two** assertions that the camera sits at its stated standoff, and both passed
throughout, because the helper they measured against — `originOf` — also asked at
`clock.time`. The test was wrong in exactly the way the code was wrong, so they
agreed, and the agreement read as confirmation. Both now say `renderTime`, and
both fail if the bug returns. The new test adds what neither could see: it runs
sixty frames so alpha wraps four times, because a single sample cannot detect a
sawtooth no matter which instant it asks about.

## The Cloud Agent that was supposed to rebuild from #15 did not (23 Aug 2026)

The test plan on #15 was: after merge, start a new Cloud Agent so it rebuilds
from the Dockerfile rather than from the previous snapshot, then confirm `pnpm
dev` is in tmux and `data/models/enterprise-d.glb` is a real GLB.

This agent is that follow-up. It booted from snapshot
`bld-20260823-8f2a6585-8181-4c0a-9ead-01cf98aad959` (`gitSetup: reuse`,
`warmFork: warm_fork`). That snapshot predates the merge. The first recurring
build after merge, `bld-20260823-6c5f7e0b-edef-414f-8924-32d1ecfaf161`, is
`SKIPPED`. So the new Dockerfile is on `main` and this pod is still the old
image.

Measured on this pod:

| Probe                          | Result                             |
| ------------------------------ | ---------------------------------- |
| `git-lfs`                      | not installed                      |
| `tmux`                         | not installed                      |
| `LANG` / locale                | empty / POSIX                      |
| `data/models/enterprise-d.glb` | 133-byte LFS pointer, `ASCII text` |
| Game and Worker terminal       | not running                        |

Node 26.7 and pnpm 11.22 are present — those were already on the image #15
amended. The three things #15 added are the three things still missing. A new
agent is not a rebuild when Cursor reuses a snapshot; the next green Build of
this environment is what would actually pick up the Dockerfile.

## The share card was a cyan marble (23 Aug 2026)

`scripts/brand/og.mjs` drew a sky-gradient disk with no surface. At 300 px —
the size a chat client actually shows — that disk is a glow, not a world, and
it does not look like the front door, which is Earth.

The card is still a drawing. A screenshot of `b:2` would be the honest picture
and the wrong artifact: it would move with the camera and it would need a GPU
in the build. Continents, clouds and a terminator that share one mask are how
a drawing reads as a world without becoming a second renderer.

Two things that look obvious and are wrong:

- **Darker land on the same hue is maria.** Sky-900 continents on a sky-700
  ocean read as craters. Land is slate-400, and it is painted _after_ the
  day-side wash, because the wash on top of land turns continents back into
  more cyan.
- **The anamorphic streak was behind the type panel.** The front door is
  composed around that blade of light; under an opaque panel it is a decoration
  on the planet. It is drawn after the type now, in the gap between the mark
  and the title.

`pnpm brand --check` still does not pixel-diff the PNG — sharp is not
byte-stable across versions. `og.test.mjs` holds the SVG: 1200×630, the same
markup twice, a seeded starfield of unequal dots, and the ids that would vanish
if a rewrite dropped the planet, the terminator mask or the streak.

## The title sequence measured again, and the ship flies straight lines (23 Aug 2026)

Planning the next fidelity pass over `tng-intro` produced three findings worth
more than the plan itself ([the tng-intro plan](design/plans/tng-intro.md)).

**The committed diff is the current diff.** The shot names in
`analysis/render-diff.csv` predate the last re-cut (`veil`, `eclipse-in/out`),
which made it look stale — so a fresh 2742-frame capture was taken
(`~/Developer/tng-inertial/.data/render2`) and re-diffed. Every per-shot number
came back identical. The names are just `compare_render.py`'s own reporting
buckets, which were never updated; the render had not changed since the last
loop. Verifying that cost six minutes and turned an assumption into a baseline.

**The reference ship flies straight lines and throttles.** Fitting 3D lines to
the measured screen tracks (positions recovered through the script's own lens
math): the cruise approach f676–896 is straight to 109 m over a 4.0 km path
(2.7%, a sixth of a hull length), the credit descent f1775–2100 to 134 m over
6.9 km (2.0%), and the wipe approach f1288–1316 to 19 m over 35.9 km — 0.05%,
a line to measurement precision. A _constant-velocity_ fit was tried first and
rejected by the reference's own numbers: f760 and f792 both measure w ≈ 0.40
(the hull holds range) before it rushes in, so speed varies while direction
does not. Only the skim f2180–2380 is genuinely curved (5.5% residual,
non-monotone advance). The staging consequence is in the plan: straight
`linePath` plus an advance profile, orientation derived from the line, authored
bank only where the reference maneuvers.

**The subject channel conflates lighting with geometry.** The single largest
defect in the current render is not choreography: the hull fails to register as
a bright mass for ~215 frames of the credit descent (f1770–1984) and at the
wipe entries, while the reference keeps a lit, readable ship at w 0.06. Until
that is fixed, subject-width errors in those bands measure the _lit region_,
not the hull — the close-pass band's dw −0.19 and the late descent's dw −0.43
are part geometry, part key. Fix the light first, then trust the channel. The
same capture pinned the warp-outs as a staging difference, not an intensity
one: at f2397 the reference still shows the hull at w 0.68 mid-streak; the
render has hurled it to a dot and drawn a lens line where a stretching ship
should be.

## The plan met the frames, and half of it was wrong (23 Aug 2026)

[The tng-intro plan](design/plans/tng-intro.md) was written from measurements and
then implemented against the same frames. Its timings and its structure held. A
good deal of its _causation_ did not, and the corrections are worth more than
the work they interrupted — they are summarized here.

**The instrument was reading the wrong thing, in three separate places.**
`compare_render.py`'s subject box is truncated wherever it touches a frame edge,
saturated wherever the subject fills the frame — 84 frames of the close pass sit
at w ≥ 0.995 against all four edges — and inflated wherever a second lit
component crosses its 400-pixel floor, which is the whole of the f752 → f754 →
f756 width step that looked like closing and was a filter threshold. In those
bands its width is not a range. What survives all three is a rigid landmark on
the subject: the pair of Bussard collectors, 265.5 m apart, whose separation is
immune to clipping and whose centroids are immune to glow. Every refit beat in
this pass is measured on that channel and spliced to the box only where the box
is interior.

The same class of error produced the plan's Earth "contradiction". Its claim
that the reference is physically self-contradictory — sun in frame beside a
broadly lit planet — rested on a 7.2° sun-to-limb clearance measured to the lit
mask's bounding-box _corner_, which sits at mid height rather than on the limb.
Fitting the visible limb as a cone gives 16.7°, recovers the standoff on every
frame instead of the one unclipped one, and predicts the reference's own frame
luminance to ±2.6 across f140–200. There was nothing to stage around. The shot
is now derived — fix the star's mark and the disk's and the phase follows — and
its orientation error fell from 50.3° to 12.7°, its limb from 0.056 to 0.013,
with the star inside 0.010 of its measured mark where it used to be off-frame.

**And the plan's line fits were fits to the script's own beats.** Refitting them
against the reference gives a cruise path of ~730 m rather than 4.0 km at a 9.5%
residual, a descent of ~800 m rather than 6.9 km at 5.0% and strictly monotone,
a wipe of ~9.5 km at **0.13%** — and a skim that is not measurable at all, 217
of its 282 frames saturated and 273 touching an edge. So the plan's instruction
to prove `linePath` on the cruise "because it is already near-perfect" is
backwards; the wipe is the clean case by two orders of magnitude.

**Orientation was the largest single defect and nobody had measured it.** The
credit descent's hull was authored at `vec3(-0.02, 0.30, 0.95)` and fits
`vec3(-0.039, -0.605, 0.796)` — 57° out, with the wrong sign in y. The hull
descended 0.6 of the frame over 340 frames with its nose tipped up: flying
backwards down its own track, which is exactly the "sliding" the plan describes
and which no channel in the diff could see. The cruise was 24° out and the wipes
were authored nose-down where all three fit level to within 0.22° of each other.
Fitted directions replace them, and `withAttitude` carries the two places the
attitude genuinely differs from the flight path — a nose-down cruise, and the
banks the reference really does roll.

**Fixing the attitude moved the lighting bug into view.** With the hull pointing
the right way, the credit descent's camera sits on the face the star lights, and
the "camera underneath the key" defect a fill rig was being built for turned out
to be an artifact of the wrong attitude. What was left was smaller and worse:
`CameraRig`'s fill light had been a hardcoded world-space constant
`[0.4, 1, 0.8]` while `SceneView`'s comment called it camera-mounted, for its
whole life. Whether the near field was readable came down to which way a shot
happened to face. Aimed — back down the lens minus 0.85 of the key, so its `N·L`
is negative wherever the key already reaches and positive only where it does not
— it is provably a no-op on anything already lit, and 205 missing hull frames
became 4.

**Two smaller findings of the same shape.** The mirrored fly-through wipe's
offset is **126, not 128**: reference against reference, mirrored in x, the
second wipe's boxes agree with the first's to a thousandth on every frame at 126
and are two frames early at 128 — a perfect mirror on the wrong beat, which
reads as a bad mirror. And the titles shot had **no warp-out beats at all**:
from the f1092 cut the hull held at the first wipe's entry knot, a 0.012-wide
dot, and did not move for twenty-six frames, because `SHIP_CRUISE`'s exit beats
belong to a shot that has already ended.

**The camera was inside the ship, and no channel could see it.** Through the
skim the beats put the camera 125–170 m from the hull's origin — inside a
saucer 467 m across. Decoding the glTF's vertex positions in Node and reducing
them to a per-column height field in hull axes puts it _within the surface
envelope_ for forty-eight frames, f2234–2281, by up to 3.5 m, and within a
meter either side of that; at f2188 the shot is the inside of the saucer with
the engineering hull's battle bridge showing through the plating. The reference
diff is structurally blind to this — its subject channel scores the largest lit
mass, and an interior wall is a large lit mass — so it was found by eye and is
now held by `apps/headless/src/hullClearance.test.ts`, which walks every frame
the hull is on stage and asserts 15 m of daylight. Deliberately a test rather
than a runtime clamp: a director that quietly pushed the camera out would make
an authoring mistake invisible. The skim's ranges open from 125–170 m to
190–220 m, which is the least that clears it, and a knot at f2355 stops a
log-range spline undershoot that had put the camera back within 11 m of the rim
in the middle of a stretch whose authored knots were all clear.

**Read the signed table, not the mean-absolute one.** Two large errors of
opposite sign average to a small one. The Saturn pass scored a respectable +3.1
of exposure error across f413–470 while running −26.5 through its entry and
+18.7 through its exit: the whole pass was arriving eight frames late and then
not leaving. Re-fit as a flyby — closest approach 2.4 radii at f425, a straight
line at a varying throttle, 0.17 radii per frame closing and 0.09 opening — it
now runs −14.4 and −1.1. The residual entry error is physics: Saturn is at 9.5
AU against Jupiter's 5.2 and receives 30% of the light, while the reference lit
its Saturn like its Jupiter.

**Clipped is not bright, it is shapeless.** The eclipse corona was driven so
hard its ring saturated at 250 of 255 and read as a uniform cream annulus out to
the quad's edge; metered down and given a sunward bias that vanishes at
alignment, its window went from +29.8 of exposure error to +4.6. Both warp
flashes were the same story and had the same fix, plus one the titles already
knew: f1085 and f2382 are _threshold crossings_, not the frames the light
begins, so the envelope now opens before its start frame and its top is round
rather than flat — a constant carries nothing for a host to shape.

## The ship warped out twice, and a review found it (23 Aug 2026)

The fidelity pass shipped with three defects its own tests could not see, and a
`/code-review` pass over the branch is what surfaced them. Two share a cause
worth writing down, and it is now an invariant.

**A shot's exit beats are not dead.** `SHIP_CRUISE` carried three beats past
f1091 — the shot's last frame — hurling the hull to `atWidth(0.0008)` by f1120,
on the reasoning that a shot that has ended cannot render them. It does not
render them; it renders the segment they _shape_. A Catmull-Rom reads the knot
past a segment's far end to set its tangent, so those beats flew an entire
warp-out across f1080–1091 while `cruise-close` was still on screen: 431.9 m and
w 1.010 at f1080, 17.4 km and w 0.025 by f1091 — with `effects.flash` at 0.009,
so it happened in the clear — and then the titles stage's own f1092 knot put the
hull back at 568.0 m, thirty times larger, in one frame. Two warp-outs twelve
frames apart. It is one handover knot now, repeating `WARP_OUT_1`'s own f1092
entry, and f1076–1092 is the continuous recede the reference measures. The two
shots share the knot: change one and change the other.

**And the same cut had no attitude carried across it.** `routeOrientation`
holds its first beat before that beat's frame, so a `FACING_TITLES` beginning at
f1280 pinned the now-visible warp-out hull to the _wipes'_ fitted heading, which
points back down the lens. The attitude snapped 164.40° in the single frame
f1091→f1092 — 0.32°/frame either side of it — and the nose then sat 146.1° off
its own velocity at f1092 on a hull 0.768 of the frame wide. The ship flew
tail-first out of its own warp point, which is the defect the pass before it
existed to remove, one shot along. Its first two beats are `FACING_CRUISE`'s
last two verbatim; slerp is segment-local, so the two lists agree exactly over
f1035–1120 and the worst swing across the handover is now 0.350°/frame.

Neither was visible to anything. The chord test never samples the warp-out, and
the 2°/frame swing test excludes [1085, 1125] as an authored maneuver — the
exclusion that was covering it. `cutscene.test.ts` now asserts the handover
directly, in both channels, and the assertion names the frame: reverting the
script fails it with "cruise exit opens 47.54%/frame at f1085".

**The hull height field aliased outside ±32.8 km.** `hullField`'s packed column
key, `(floor(x/cell)+4096)*8192 + floor(z/cell)+4096`, is injective only for
|x|,|z| under 32.8 km, and the clearance sweep queries it with camera positions
up to 968 km out in hull axes. Against the shipped `enterprise-d.glb`,
`depthInside({z: 65536})` returned +32.77 — "the camera is 32.8 m inside the
hull" — for a point 65.5 km astern. 39 frames of the current sweep already fall
outside the key's domain; the test passed only because no aliased key happened
to land on an occupied column. `columnKey()` returns null outside its domain
now, and the test asserts far-field points read clear. The clearance test also
passed vacuously when the sweep found no frame at all — `-Infinity` satisfies
`toBeLessThan(-15)` — and now asserts it staged some.

Smaller, same review: `normalize` of the zero vector wrote a NaN into the
framebuffer at the exact center of the eclipse corona (`mix(1, NaN, 0)` is NaN,
so perfect alignment did not save it, and additive blend put it on screen);
`cutscenePeek` answered from a world the host had already replaced, because it
was copied from `sample`'s preamble minus the world-identity check; and the
warp stretch rasterized 13–24% of the frame with additive blend for ~2,600
frames it should have been invisible for.

And CI went red on the one finding the review had deferred as a policy call.
`hullClearance.test.ts` is the first test here to read git-lfs content, and
`.github/workflows/check.yml` checked out with `actions/checkout@v5` and no
`lfs: true` — so `enterprise-d.glb` arrived as a 130-byte pointer, `readHullField`
threw "is not a binary glTF" while vitest was still collecting, and the run
reported one failed _suite_ with no test names. The policy call is fail, not
skip: the asset is in the repo and the invariant is the whole point of the file,
so a skip would leave "a scripted camera clears the prop it stages" unchecked in
the only place it is checked automatically. Three things changed. The workflow
fetches LFS. `readHullField` recognizes a pointer and says `run \`git lfs pull\``rather than blaming the model, the courtesy`ingest/sources.ts`already extends
to a pointer served over HTTP. And the decode moved out of the`describe` body
behind a memo, so a missing asset fails three named tests instead of erasing the
suite.

The quieter half is the build. `shipModels.ts` pulls the hull in through
`import.meta.glob`, so `pnpm build` bundles whatever is on disk and Vite does not
care whether it is a glTF — a pointer checkout produces a _green_ build that
ships a 130-byte file where the hero ship should be. This is the second time LFS
has cost something: 6dea1c7 fixed the same gap in the Cloud Agent image, where
the symptom was the renderer silently falling back to the debug cone. Every
environment that checks this repository out needs the smudge filter, and the
failure looks different in each one — GitHub Actions threw during test
collection, and Workers Builds, which `vite.config.ts` already reads
`WORKERS_CI_COMMIT_SHA` from, would not have complained at all. So rather than
fix them one CI at a time, the build itself now declines: a `buildStart` hook
reads the first four bytes of every `data/models/*.glb` and fails unless they
are the ASCII magic `glTF`. Verified by building against a pointer — the build
stops and names `git lfs pull`. Production was checked and is unaffected: the
deployed `enterprise-d-ByumsAL0.glb` begins `glTF` and its length field reads
13,928,924, matching the local asset byte for byte.

Two things were left as they are, deliberately. `warpFlashEnvelope` still has a
flat top — `min` of two saturating smoothsteps is exactly 1.0 for t in
[5.5, 9] — which three comments and a test title claim it does not; reshaping it
moves output this pass tuned against the reference, so the comments were
corrected to the truth instead. And `hullWidth` divides by the live
`camera.aspect` while every threshold around it was metered at 16:9, so the
stretch's on and off frames move with the window's shape. That one is a real
reproducibility hole in a pipeline built on reference diffs, and it is a design
change rather than a repair.

## The share card stopped being a drawing (24 Aug 2026)

Yesterday's entry above ends "the card is still a drawing," with the reasoning
that a screenshot would need a GPU in the build and would produce a different
picture every regeneration. Both halves of that are true and neither is an
argument about the _picture_ — they are arguments about the _build_. A frame
captured once and committed answers both: `design/brand/og-plate.png` sits
beside `brandmark.svg` as the second thing the brand is drawn from, `sharp`
composites the type over it, and re-shooting it is a deliberate commit rather
than a build step. The drawing it replaced was six bezier continents and a
hand-built anamorphic blade, and at 300 px it read as gray amoebas on a blue
ball.

**The plate is a real orbital sunrise, not a beauty pass.** Earth at 1.16 body
radii (~1020 km), phase 95° so the ground under the camera is at dusk, rolled
6° so the limb climbs to the right and leaves the type column open sky. The
star is aimed to (0.865, 0.205) of the frame, which puts its streak above the
wordmark where the old drawn blade was. Captured at 3200×1680 and reduced to
1200×630 — the reduction is the only antialiasing the limb gets, and at 1× the
terminator stairsteps.

**Shot at `flareArtifacts = 0.35`, which is the menu's stance and not the
flight camera's.** `GameEngine.flareArtifacts` already documents why: the
ghosts march along the line from the star through frame center, so a star on
the right of a poster puts the red aperture ring squarely on the paragraph on
the left. The first plate was shot at 1 and had a 150 px hoop behind the rule.
The value that was already correct for the front door was already correct for
the front door's photograph.

Three things about compositing type over a photograph rather than over a
drawing:

- **A partial rectangle has an edge.** The bottom-left scrim started as a
  vertical gradient inside a 672-wide box, and the box's right side was a
  straight vertical seam running down through the terminator. It is a radial
  that reaches zero before it reaches anything, painted across the whole
  canvas.
- **The scrim can be nearly nothing, because the framing did the work.** The
  drawn card needed a slab across 78% of the width to have anywhere to set
  type; this one ends at 68% and never reaches opaque, because the plate was
  framed with the column empty. A slab wide enough to cover the old planet
  would erase the sunrise.
- **The streak is the render's now.** Drawing a second one on top would be two
  blades of light from one star.

`pnpm brand --check` still does not pixel-diff the PNG. `og.test.mjs` holds the
overlay — 1200×630, the same markup twice, the scrim and floor ids, and the
assertion that the scrim's last stop is transparent and no stop is opaque,
which is the slab creeping back. It also reads the plate's IHDR and asserts it
is exactly the size the card is composited at, which is the one thing about a
captured frame a test in Node can know.

## 25 Aug — the Solar System stops being eight planets, and the renderer stops drawing spheres

Sol had eight planets and twenty moons. It has **129 bodies**: nine dwarf
planets, fifty asteroids and comets, and forty-two more moons — twenty-one of the
planets' that are rocks, and twenty-one going round something that is not a
planet — on top of what was there. Ninety-two of them are not spheroids,
twenty-five of those carry a **measured shape model**, and the renderer had to
learn what a shape is.
[ADR-0013](docs/adr/0013-measured-figures.md) is the decision; this is what it
cost and what it found.

### The reference is fetched and committed, and it is what caught the typos

`packages/universe/src/solar/` is a hand-transcribed table of about fourteen
hundred numbers. A table that size has typos in it — that is not a worry, it is
the base rate — and a transposed digit in a semi-major axis produces a Solar
System that runs, renders, and is wrong until somebody looks up Deimos.

So `pnpm solar:fetch` writes `data/reference/solar-system.json` straight out of
JPL: the planetary and satellite tables from Solar System Dynamics, and one
Small-Body Database query per asteroid and comet. It is _committed_ rather than
fetched at test time, because a test that reaches the network fails on a plane
and a reference that changes between two runs of one commit is not a reference.
`apps/headless/src/solarSystem.test.ts` builds Sol through the engine and checks
it row by row — **297 assertions**.

Half of what it compares is _derived rather than stored_, which is what makes it
worth more than a diff of two tables. The engine does not store an orbital
period; it computes one from `G(M+m)` and the semi-major axis. Matching JPL's
published period to four figures says the axis is right, the Sun's mass is right,
the body's mass is right and `orbitalPeriod` is right, in one assertion, because
there is no way for two of those to be wrong and still produce it.

What it found, in the order it found it:

- **Mercury's radius was the mean, not the equatorial.** 2,439.7 against JPL's
  2,440.53. 830 m, on the field whose contract is the equatorial radius and
  whose neighbors in the same file are all equatorial.
- **Deimos's mass was 2.4% high** — an older value than the GM the MAR097
  ephemeris fit gives.
- **Nix's and Hydra's masses were double.** JPL's GM for both is small and badly
  constrained; the literature values that were transcribed are not the same
  numbers.
- **The ingest's own cell parser read `n/a PLU060` as sixty.** Styx and Kerberos
  have no measured GM and the cell says so and then names the ephemeris; a regex
  hunting for digits finds the `060` and reports a five-kilometer moon's
  gravitational parameter as half Charon's. Nereid's GM cell is a literal
  `0.00000`, which is JPL writing "unmeasured" in a numeric column. Both are
  fixed by taking the _first token_ rather than the first thing that looks like a
  number.

And four disagreements that are not errors, each named in the test with its
citation rather than tolerated by a loose bound:

- **Eros is `34.4 × 11.2 × 11.2` km as an ellipsoid and 35.1 × 17.2 × 12.1 as a
  bounding box.** Both are right; the body is bent like a banana. The shape
  model is what the game draws, so it is what the data file carries, and the
  check that keeps it honest is the volume — which agrees to 1%.
- **Haumea is 715 km to Spitzer and 798 to the 2017 occultation.** Two
  measurements, and the newer one is used.
- **Hartley 2 is 1.6 km in SBDB and 1.16 to EPOXI**, which flew past it.
- **Pluto's four small moons come out 6 to 10% slow.** They orbit the
  Pluto–Charon barycenter and the engine is a patched-conic hierarchy that
  propagates them about Pluto alone, so `sqrt(1 + M_Charon/M_Pluto)` = 5.9% of it
  is the engine's and the rest is a resonant six-body system that a two-body
  relation describes to a few percent whoever computes it. The test asserts the
  _sign_ and a bound, and says which part is whose.

### The comets broke the Kepler solver, silently

Nothing in the game had an orbit more eccentric than 0.95 until C/2020 F3
(NEOWISE) arrived at **0.99913**. Newton–Raphson from a Danby guess diverges
above about 0.999 — the derivative `1 − e·cos E` goes to a thousandth near
periapsis, the first step overshoots by three orders of magnitude, and the loop
returns whatever it has after thirty passes.

Measured: residual 8.9e-16 up to e = 0.995 and **1.5 radians** at 0.9991. Not a
slightly wrong answer; a body on the wrong side of the Sun, with nothing to say
it had failed. `solveKepler` now falls back to a bracketed solve — `f` is
strictly increasing on `[0, 2π]` so the root is always bracketed by the interval
itself, and a Newton step that leaves the bracket is replaced by a bisection.
Reached only where the fast path already gave up, so every orbit that solved
before solves identically. The property test's bound went from 0.95 to 0.9999.

### Twenty-five shape models, and the star-shaped question

`pnpm shapes:build` pulls from the PDS Small Bodies Node — Thomas's satellite
grids, Stooke's small-body atlas, Gaskell's stereophotoclinometry, the radar
inversions, and the OSIRIS-REx SPC model of Bennu at 6.32 m — and resamples each
to a latitude/longitude grid of radii. 937 KB for the set.

The representation cannot hold an overhang, so the ingest **measures** whether it
had to: it computes the reconstructed volume and compares it against the source
mesh's own, and refuses anything outside ±6%. Every one of the twenty-five came
back between 99.8% and 100.6%, **including Kleopatra**, whose waist is a saddle
rather than a roof. A dog bone is star-shaped about its own centroid, which was
the open question and is now a number.

Two bugs the volume check found on the way:

- **Longitude 0 extrapolated backwards across the whole table.** The interval
  search used `<=` at the low end, so the output's first column — which is
  longitude 0, which is the axis's first sample — took the wrap branch and
  interpolated with `t = −119`. Every body came out with one meridian several
  times its own radius long. The check saw it; the eye would have read it as a
  shape model of something else.
- **The reported half-extents were the equatorial maximum, twice.** `shapeExtent`
  computed the largest radius in the equatorial plane and the largest along the
  pole, then reported three axes as `[eq, eq, polar]` — so no body ever had a
  distinct intermediate axis and Eros came out 17.6 × 17.6 × 6.1.

Measured against JPL afterward, the reconstructions land: Phobos's
volume-equivalent radius is 11.115 km against a published 11.08, Epimetheus's is
58.32 against 58.2, Amalthea's 81.8 against 83.5.

### The generated case is the same case

A body with a `figure` and no model gets a radius grid out of its own address
seed, on its measured half-extents, through the same mesh builder. That is what
makes the change reach the rest of the galaxy rather than just Sol: generated
moons below 200 km — which is most of them, the mass draw runs from 10¹⁸ kg —
are now rocks, and generated systems have belts.

Both distributions are measured rather than chosen, off the twenty-five models:

```
                                     min    median      max
  b / a                             0.43      0.74     0.99
  c / b                             0.71      0.87     1.00
  rms(r) about the fitted           0.023     0.090    0.61
    ellipsoid, over the mean
```

The one clear trend is the threshold. The two bodies above 200 km — Vesta and
Proteus — have `a/c` of 1.21 and 1.09; everything below is scattered from 1.05
(Mathilde, a ball) to 2.89 (Eros) with no strong size dependence inside the
range. So the model is a threshold plus a spread rather than a formula. A tidy
monotonic function of radius would fit the data worse and look more scientific.

**The noise had to be calibrated to mean what it said.** Asked for 0.18 it
delivered 0.03, because an fBm's standard deviation is a sixth of its range and
nothing divided it out — every generated small body in the galaxy was a very
slightly dented ball. The displacement is now log-normal about a measured
`NOISE_SIGMA` of 0.167, clamped to an exponent range that caps the max/min
radius ratio at 4.5 (Ida, the worst measured, is 9.4 — the rest of that comes
from the half-extents, which is where a body that shape gets it from anyway).

### A belt in every system

Generated systems had planets and moons and nothing else — a tidy diagram of a
system rather than a system. They now get six to eighteen small bodies, and three
things about them are measured:

- **The size ladder is Dohnanyi's**, sampled from the top. `dN/dD ∝ D^-3.5`
  means the k-th largest goes as `k^-0.4`, so a belt is parameterized by its
  largest member rather than its smallest. Drawing fourteen bodies at random from
  a Dohnanyi population gives fourteen kilometer-sized rocks, which is correct
  and useless.
- **The spin barrier is real and is the floor.** `T = sqrt(3π/Gρ)` — 2.13 h at
  an asteroid's density, 4.26 h at a comet's. Across 300 generated systems,
  **the only body in the game below its own barrier is 1998 KY26**, which is real
  and is the textbook exception: eleven meters across, below the size where
  cohesion stops mattering, turning once every 5.4 minutes.
- **The composition gradient is the frost line.** Inner-belt bodies are S-type
  at a fifth reflectance, outer ones C- and D-type at a twentieth, and the
  transition is where volatiles survive.

`SYSTEM_ALGORITHM` went to 3. Nothing a save could already point at moved —
that is what issue ordinals are for — but a system contains things it did not.

### What the renderer had to be told

Three changes, and only one of them is in the draw loop.

- **`Bodies.tsx` branches once.** A body with no `figure` is drawn exactly as it
  was: a unit sphere, squashed by `flattening`. A body with one takes a mesh from
  `shapeModels.ts` and scales by a single number, because the mesh already
  carries all three half-extents. Applying `flattening` on top would squash it a
  second time by a ratio the geometry has already spent.
- **`MAX_BODIES` went from 64 to 160.** The cap counts every visual, and the
  star takes one: Sol was 29 and is 130. At 64 the arrivals past the cap
  silently stopped rendering.
- **Orbit traces learned what rubble is.** The planetarium drew a subject's
  siblings for context, which was eight ellipses and became a hundred and
  twenty-nine lines with Bennu somewhere behind them. `OrbitPath` gained a
  `kind`; a small body's orbit is drawn when it _is_ the subject or goes round
  it, and the planets stay because "where is this relative to the planets" is
  the question a planetarium exists to answer.

### The photometry, measured in the planetarium

The first pass made the dark bodies too bright, and the measurement is the
interesting part. The tint for a body with no map was `0.18 + 1.6·p`, which is a
guess, and it compresses a 6-to-1 range of real albedos into 2.3-to-1 of rendered
brightness. Shot at matched framing against the Moon, whose map is real and whose
rendering is the reference at sRGB 83:

| body     | geometric albedo | before | after |
| -------- | ---------------- | ------ | ----- |
| Deimos   | 0.068            | 155    | 71    |
| Phobos   | 0.071            | 147    | 97    |
| Amalthea | 0.090            | 85     | 63    |

Deimos was rendering _twice as bright as the Moon_ at half its albedo. It is now
the physical relation — a geometric albedo `p` comes from a Lambert reflectance
of `1.5 p`, on a hue normalized to its brightest channel so the color is not
multiplied in twice. Phobos additionally needed its tint halved because the Mars
Express SRC mosaic is a contrast-stretched product: its mean linear luminance is
0.30, about the same as the Moon's LRO map, on a body with half the Moon's
albedo.

**Nothing in `bodies.ts` above the small bodies was touched.** The eight planets
and the twenty original moons render exactly as they did.

The other half is an _exposure_, and it has a precedent in this file. The star
material already stops **down** as a star fills the frame — "a sun that fills the
frame is exposed for its surface, not for the scene it lights". A body reflecting
4.4% of the light that reaches it is the same decision at the other end: a camera
that spends a minute looking at Bennu from five hundred meters adapts to it, and
a renderer with one exposure for the whole scene cannot. `adaptationFor` in
`Bodies.tsx` opens `albedoScale` up toward a 0.12 target, scaled by how much of
the frame the body covers, and **returns exactly 1 above 0.12 geometric albedo**
— which is below Mercury at 0.142 and the Moon at 0.136, so no planet and no
major moon ever sees anything but 1. Bennu's boulder field is legible at close
range and it is still the darkest object in the frame.

The reference was OSIRIS-REx's published full-rotation animation of Bennu — the
one everybody has seen, and a _contrast-stretched_ OCAMS product: it is what the
instrument team put out to be read, not what an eye would see. It is not in
`design/inspiration/` with the rest, because it is fourteen megabytes of GIF and
git history is permanent. The render matches its silhouette, its equatorial ridge
and its boulders, and is honestly darker.

### One O(bodies) scan per tick, found by a test timing out

`considerFrameChange` walks every child of the entity's current frame looking
for a sphere of influence to descend into. For a ship in the system frame the
children are every body orbiting the star, which was eight and is now sixty-six
— and the loop body was a Kepler solve _plus_ a full canonical-position
resolution, per child, per tick. The approach test in `world.test.ts` went from
comfortably inside vitest's five seconds to 6.3 s and failed.

Two changes:

- **The entity's canonical position was recomputed inside the loop** and does
  not depend on the child. That was already wrong and merely cost eight times
  less.
- **A child is skipped unless the entity's distance from the parent overlaps
  the child's own orbital band.** `periapsis` and `apoapsis` come off elements
  the body already carries, and the test is exact rather than conservative: by
  the triangle inequality a body outside that band cannot be within `soi` of the
  entity.

**6,339 ms to 84 ms** on the same 13,836 ticks, entering the same frame at the
same tick — 2,180 ticks/s to 164,700, which is faster than the eight-body
version ever was. The cost is now proportional to the bodies plausibly nearby
rather than to the size of the system, which is what it should always have been;
sixty-six heliocentric bodies are what made it worth noticing.

### What the review caught

`/code-review max --fix` over the diff. Fifteen findings; the ones worth
recording because they were wrong in a way that would not have shown up:

- **A module cycle that only worked by luck.** `smallBodies.ts` imported
  `ROUNDING_RADIUS` as a _value_ from `system.ts`, and `system.ts` imports
  `solar/system.ts` which imports `smallBodies.ts` — with `SOLAR_SMALL_BODIES`
  built eagerly at module scope, so the constant is dereferenced before
  `system.ts`'s body has run. `import('packages/universe/src/system.ts')`
  directly threw a TDZ `ReferenceError`. It worked in the app only because
  `index.ts`'s `export *` list happens to name `solar/system.ts` first. Now a
  leaf `rounding.ts` with no imports of its own.

  The regression test is the interesting part. `pnpm graph` structurally cannot
  see this — it discards every intra-package edge before it starts. Neither can
  a vitest test: vitest evaluates modules through its own runner, which resolves
  the graph without the temporal dead zone Node's ESM linker enforces, and the
  first attempt **passed with the bug deliberately reintroduced**, which would
  have been worse than no test. `apps/headless/src/moduleGraph.test.ts` spawns
  one `node` per entry point instead, which is the only way to make each module
  the _first_ in its own graph. Verified failing, then passing.

  It also came back within the hour on the way there: `smallBodies.ts` is
  emitted from a script, and re-running that script to add a missing body
  restored the old import. The fix belongs in the generator, not the output.

- **The collision datum became the longest half-extent.** `surfaceRadius` was
  `body.radius + groundElevation(...)`, and `radius` is `a`. Ground contact is
  gated on having a spin frame, not on `isLandable`, so a ship can touch down on
  Haumea — 513 km above the pole, with the altitude readout at zero, and
  `frames.ts` anchors the saved site at the same wrong radius so it survives
  save and load. Phobos was the small version of the same thing and a genuine
  regression: its datum was the 11.27 km mean radius until it gained a figure.
  `surfaceRadius` now evaluates the measured ellipsoid. Spheroids are untouched
  — Earth's own 21 km of polar flattening has always been ignored there and
  changing it would move the ground under every save.
- **The generated field was up to 37% too big.** `NOISE_SIGMA` was measured on
  `broad + cut` and the code uses `broad + 1.6·cut`, and the analytic
  `exp(−k²σ²/2)` correction does not survive the clamp or the folded `cut` term
  — neither is the Gaussian that identity assumes. Measured: volume 1.004× the
  ellipsoid at the median roughness and **1.37×** at the top. Replaced with a
  uniform rescale to the ellipsoid's own volume, which is exact, costs one pass,
  and changes no shape at all. The property test that should have caught it
  asserted `exp(0.6)` while its comment claimed 30%, so it could not fail for
  any input in its own range.
- **The generated field was rebuilt at every LOD tier**, 23 ms of noise
  synchronously inside `useFrame`, because the cache key included the stride and
  the field does not depend on it. **The geometry cache was unbounded** and
  `disposeShapeGeometries` had no callers — one pass through Sol built 70–80 MB
  and every system jump added its own.
- **Comet traces were sampled uniformly in time.** By Kepler's second law a
  near-parabolic body spends nearly all its period near aphelion, so for
  NEOWISE consecutive samples were sixty-nine years apart and the two bracketing
  perihelion sat at 38 AU on opposite sides: the trace was a flat-ended lens
  through the middle of the Sun. Sampled in _eccentric anomaly_ now — the same
  96 points spread along the curve rather than along the clock, starting at the
  body's own anomaly so the pre-existing "the trace starts where the body is"
  invariant still holds. NEOWISE's innermost sample went from 38 AU to 0.41
  against a true perihelion of 0.295.
- **The pole was `across` copies of one point with `across` different normals**,
  so shading pinwheeled at both ends of any body whose pole faced the camera.
  `SphereGeometry` gets away with the same layout because its pole normal is the
  axis whichever face you ask; a lumpy body's is not.
- **`toutatis` shipped, was preloaded, and no body referenced it** — the entry
  was lost from the emitter's group list. And the Phobos map shipped in every
  bundle while the Phobos entry never set `texture: 'phobos'`, so the tint that
  had just been halved _to compensate for that map_ was landing on nothing.
- **`system.planets.length` beside the literal word "planets"** in four display
  sites, now that the array holds every body orbiting the star: the catalog
  row read "Sol · 66 planets".
- **`Set<string>` in three files** for the same "which kinds are worlds"
  partition, so a ninth `BodyKind` would compile against all three and land in
  the wrong half of each while both tests kept passing. Typed
  `Record<BodyKind, boolean>` tables now; a ninth kind is a compile error.

Not fixed, and named in the gaps below: `radius` means the bounding box for a
measured body and the reference ellipsoid for a generated one, which cannot be
reconciled without giving up either the mass or the silhouette.

### The suite outgrew a five-second timeout

Worth writing down because the symptom pointed at the wrong tests. After the
Solar System quadrupled, `pnpm check` started failing intermittently — and the
tests it killed were mostly _not_ the new ones: an Rng uniformity property, an
atmosphere transmittance sweep, the catalog's own "inside a keystroke" search
bound. All pre-existing, all green standalone, all around a second of pure CPU.

Vitest's default is five seconds per test and it runs sixty-four files across
every core at once. Several things now legitimately take a second or more — a
129-body Solar System stepped for thousands of ticks, a fast-check property over
a quarter of a million noise samples — so under that contention the timeout had
stopped measuring the code and started measuring how busy the machine was.
`testTimeout` is 20 s now, which is still an order of magnitude below any of
them, and the two per-test overrides that were compensating for the low default
are gone.

The one place the new work was genuinely at fault: `moduleGraph.test.ts` began
as ten `it.each` cases, each spawning a Node process that type-strips the whole
universe package. Ten of those fanned out in parallel starved everything else.
It is one test with six serial spawns now, 1.3 s in total.

### Textures

Six new maps, all public-domain USGS Astrogeology mosaics: Pluto and Charon from
New Horizons at 300 m, Ceres and Vesta from Dawn, Phobos from Mars Express SRC,
and Bennu from OSIRIS-REx OCAMS at **25 cm per pixel** — a global map with
individual boulders in it, and the highest-resolution map of anything anywhere.
About 900 MB of download into `.data/` for 6 MB of shipped WebP; the whole
texture set is 25 maps and 25 MB.

Deimos, Eros, Itokawa and Ryugu have no global mosaic in a public archive and
fall back to their measured albedo and color. That matters less than it sounds:
a body a few kilometers across is a silhouette long before it is a texture, and
three of those four have their silhouette vendored.

### Where the rest of this ended up

This entry is the narrative. The durable parts are distributed, and each of
these carries a different half of it:

| Document                                                           | Carries                                                                                                                         |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| [ADR-0013](docs/adr/0013-measured-figures.md)                      | Why a radius grid and not a mesh, and the four alternatives that were rejected                                                  |
| [`AGENTS.md`](AGENTS.md)                                           | The two invariants: never flatten a body that has a figure, never read `figure: null` as "unknown"                              |
| [Rendering concepts](docs/concepts/rendering.md)                   | Two shapes and which one is not a rendering choice; shape models as radius grids; exposure at both ends                         |
| [Determinism](docs/concepts/determinism.md)                        | Why `system` went to 3, and "draw, then override" as a numbered rule                                                            |
| [Identity](docs/concepts/identity.md)                              | Why Ceres is `b:8`: issue ordinals are what let fifty-nine small bodies land after the eight planets without moving an address  |
| [Art direction](docs/design/art.md)                                | A body's figure is on the "never negotiable" list; the shape _below_ the published axes is licensed                             |
| [Galaxy](docs/design/galaxy.md)                                    | Provenance is per **field**, not per body — the refinement the Solar System forced                                              |
| [Content](docs/design/content.md)                                  | Dohnanyi, the spin barrier and the measured elongation spread, as content targets                                               |
| [Planetarium](docs/design/planetarium.md)                          | The four orbit-trace rules, including sampling in eccentric anomaly                                                             |
| [Exploration](docs/design/exploration.md)                          | A figure is a Tier 2 scan yield, and on a small body it is the headline one                                                     |
| [Roadmap](docs/roadmap.md#small-bodies-and-their-figures)          | Photometric normalization, the archives the ingest cannot reach, what `radius` means, polyhedral gravity, belts as a population |
| [Catalog guide](docs/guides/catalog.md#shape-models)               | `pnpm shapes:build`, `pnpm solar:fetch`, and the volume check that refuses a model the format cannot hold                       |
| [Testing guide](docs/guides/testing.md)                            | Three ways a regression test failed to fail; timeouts as hang guards; distributions; derived quantities                         |
| [Extending guide](docs/guides/extending.md)                        | Adding a body kind; calibrating a generator against a measurement; intra-package cycles                                         |
| [Architecture](docs/architecture.md#where-the-universe-comes-from) | The generation inputs, and that the observed/generated split runs per field                                                     |
| [Glossary](docs/glossary.md)                                       | figure · rounding radius · shape model · irregularity · star-shaped · spin barrier · Dohnanyi · datum radius · adaptation       |
| [`NOTICE`](NOTICE)                                                 | Provenance for twenty-five public-domain shape models and six new surface maps                                                  |

The **known gaps** below are the short form of the roadmap section. Where the two
differ, the roadmap has the seam and this has the measurement.

## The session setup learns what the transcripts already knew (25 Aug 2026)

Ten sessions of transcripts are the input to this one. Each change is a cost
those sessions paid more than once.

### A watch that could only report success

`gh pr checks` documents one extra exit code — `8: Checks pending` — and
returns `1` once a check has failed. The `/ship` watch guarded its poll with
`|| { sleep 30; continue; }`, so every iteration that had something to say
skipped the parse and slept. A red CI and a CI still working are the same
thing to that loop: thirty minutes of silence, then a timeout.

The loop keys on a non-empty body now, not on the exit code. `--json
name,bucket` returns the array whatever the exit status, which is what makes
the body a usable signal. This is the shape of the bug worth remembering: a
guard written for "the command failed" firing on "the command has news".

There are two checks on a PR here — `pnpm check` from
`.github/workflows/check.yml` and a Cloudflare `Workers Builds` deployment —
so ready means both, and `all(.[]; .bucket!="pending")` is what says so.

### The template was searched for once per session and never existed

`.github/pull_request_template.md` was absent. Measured across the project's
transcripts, counting tool invocations whose input names it:

| Sessions searching for it | Searches per session | Times it was found |
| ------------------------- | -------------------- | ------------------ |
| 10                        | 1                    | 0                  |

The GitHub tooling looks for a template before every PR regardless of what
any instruction says, so the fix is the file rather than another instruction.
It asks for what review here needs: the invariants a change touches,
screenshots, and verification with numbers. The issue forms ask for the seed,
the address and the tick — generation and simulation are deterministic, which
makes a reproduction that replays headlessly cheap to write and worth more
than a description.

### The hook was talking to the wrong reader

`SessionStart` emitted everything as `systemMessage` under a comment
asserting that channel reached the model. It reaches the human. "pnpm install
FAILED, no test result from this tree can be trusted" was going to the one
reader who was not about to run a test.

Facts go through `hookSpecificOutput.additionalContext`; the subset a human
must act on also goes through `systemMessage`, because only a human decides to
stop and fix the environment. Cursor's `sessionStart` has no
`additionalContext`, so its payload is detected by `conversation_id` — the
same discriminator `gate.mjs` already uses — and gets everything on the one
channel it has.

### The branch is cut at the first commit, not at session start

The hook fetches `origin` and fast-forwards local `main` through `git fetch .
origin/main:main` — no checkout, no second network round trip, and it refuses
a non-fast-forward. It reports the branch, the uncommitted count and the
distance from `origin/main`.

It deliberately does not create a branch. At session start the work has no
name, so a hook that made one produces `wip-3` on every session that turns out
to be a question. The first commit is where the work has been described, and
the branch is cut there off `origin/main` rather than off `HEAD`: a branch
based on a branch that merged last week produces a diff containing work that
already shipped, and that is discovered at review.

A dirty tree at session start is a question for the human, not a decision for
the agent.

### Draft first, and the slow verification goes where the time already is

`pnpm sim --self-test` leaves the pre-push gate for CI, where it already ran.
Holding the push for it bought nothing. The window while CI works goes to what
CI cannot do — a screenshot, a before/after pair, `invariant-auditor` and
`docs-curator`, both read-only, both slow, and both previously at zero
invocations across the transcripts.

A PR opens as a draft, because one opened ready-for-review announces a verdict
CI has not reached. `gh pr ready` is the last step rather than the first.

`git commit` moves from ask to allow. A commit is reversible and costs
nothing; a session that ends with forty files in one lump is neither
reviewable nor bisectable.

### Two rules load with no `paths:`

Path-scoped rules fire when a matching file enters context, which is too late
for two of them. `branching.md` governs the first commit, which happens before
any rule about a directory is relevant. `writing.md` governs prose written
into files no glob predicts — including the commit message, which is not a
file in the tree at all. Both are held to a tighter length limit than the
scoped rules for the same reason: they are in context for every session,
including the ones that only answer a question.

These two mirror `docs/agents/working.md` § "Starting work" and
[`STYLE.md`](STYLE.md) rather than `AGENTS.md`, because what they
carry is not a property of the code. `AGENTS.md` stays canonical for the code
invariants, and `docs/agents/invariants.md` maps those to their technical
pages; process rules are deliberately not in that table.

The ADR count was hardcoded in the `adr` skill and in `/ship`, and went stale
on every ADR. Both read the directory now.

### What the audit caught, and one bug worth a name

`invariant-auditor` and `docs-curator` ran against the branch while CI worked.
Between them they found five things a green `pnpm check` cannot see, because
none of them is a link, a type or a test.

The one worth remembering is **reparenting by insertion**. `### Avoid` was a
subsection of `## Voice` in `STYLE.md`. Three new `##` sections landed
between them, and nesting alone moved that block under `## Commit messages` —
so a code invariant ("interface copy is title case in source; CSS decides what
is shouted") ended up filed under commit-message guidance. **Not one line of the
moved block appears in the diff.** Markdown nesting is positional, so a heading
can change meaning without changing text, and neither review nor Prettier nor a
link checker has any signal to fire on. Adding a `##` to a page means checking
what `###` now sits under it.

The other four are ordinary drift, each introduced by this branch:

| Claim                                               | Reality                                               |
| --------------------------------------------------- | ----------------------------------------------------- |
| Every rule is a path-scoped mirror of `AGENTS.md`   | Two carry no `paths:` and mirror other pages          |
| Unscoped rules are held to a tighter length limit   | `writing.md` was 33 lines against a ~30 cap           |
| Force-push and push to `main` are "denied outright" | Four matchers; `git push -u origin HEAD` matches none |
| `SessionStart` states the branch                    | Silent in a linked worktree, by design                |

The deny-list one is the pattern to watch: a rule that asserts a mechanical
guarantee stronger than the mechanism gives makes an agent _less_ careful,
because it stops checking what it believes is enforced. `git push:*` in `ask` is
what actually catches the push `/ship` runs.

`git commit` moving from ask to allow leaves "never commit to `main`" with no
mechanical enforcement at all. The main checkout sits on `main`, and the
`SessionStart` report does run there — so the guard is a branch line in context
and a rule that reads it. That is deliberate and it is behavioral.

## The planetarium panels stop describing the telescope (25 Aug 2026)

Four panels, and each was answering a question next to the one it was being
asked. The mode's subject is the sky; three of its five panels were about the
instrument, the list, or nothing in particular.

### Four rows about the telescope and one about Mars

The object panel led with the range from the camera to the subject, the
fraction of the frame the disk filled, the two orbit angles and the address
string. Two of its five readings were about the body — a name and a radius —
and the rest were about where you were standing.

Meanwhile `packages/universe` already held a mass, a density that follows from
it, elements at J2000, a rotation period, an axial tilt, an atmosphere as a
surface density and a scale height, a geometric albedo, three measured
half-extents for anything gravity never rounded off, and a discovery record for
every confirmed exoplanet. None of it was on screen.

`packages/devtools/src/dossier.ts` is the projection onto a page, and it lives
there rather than in the panel for the reason `travel.ts` does: it is a query
over the world, and every derivation in it deserves a Node test rather than a
component that has to be rendered to be checked. Earth comes out at 1.01 bar
from `p = ρgH`, a 24.00 h solar day against a 23.93 h sidereal one, 1,361 W/m²
of insolation, and a Sun 0.533° across — all four of which are the published
figures, from arithmetic over what the generator already stored.

Two derivations were wrong the first way they were written, and both are
properties now.

**The synodic day takes the period about the _star_, not about whatever the
body immediately orbits.** Luna is tidally locked, so its rotation period and
its month are equal and the difference of their reciprocals is zero — an
infinite day, for a body whose sunrises are 29.5 days apart. What moves the Sun
across a moon's sky is its planet's year, and against Earth's 365.25 days the
same subtraction gives the synodic month exactly.

**The sign of the rotation is kept.** Dropping it puts Venus's solar day at
2,802 days instead of 117 and looks entirely plausible in a panel.

### An unmeasured field is a row

Writing that page forced the question this project had not had to answer: what
does the interface do about the astronomy it does not have? The list is long
and none of it is obscure — composition, surface temperature as opposed to
equilibrium temperature, magnetic field, atmospheric chemistry, age, proper
motion, metallicity, orbital resonance.

Omitting the row destroys information. An absent "Atmosphere" cannot
distinguish _this body has no atmosphere_ from _nobody has measured this body's
atmosphere_, and those are opposite claims about the same world.

So `Fact.value` is nullable, a null draws as **no data** with the reason behind
it, and the header counts them: _12 unmeasured_ on Earth.
[ADR-0014](docs/adr/0014-the-record-with-holes-in-it.md) is the whole argument.
The part worth repeating here is the voice rule: **the reason is written in the
universe's terms and never in the engine's.** "No spectrometer has resolved
this body's interior" and "the generator does not produce a composition" are
the same fact and only the first may be shown. A projected world is _real_ —
`projected` is a claim about the record, not about the place — and a row
reading "not modeled yet" tells the reader the sky is a program, on the one
screen whose entire subject is that it is not. A test greps every reason on
four representative pages for `generator`, `procedural`, `not modeled`, `this
build`, `engine` and `TODO`.

### The catalog could not be folded, and its order was not an order

Sol is a hundred and twenty-nine bodies. The panel listed all of them, flat, in
the order the addresses were issued, with three glyphs across nine classes.

Three separate bugs came out of that shape.

**Issue order is not orbital order.** ADR-0009 says `b:2` is the third body
ever _issued_, and the two agree in Sol by historical accident. The tree is
sorted outward now, over the `parent` field the survey already answers.

**A promoted moon sorted by its own orbit.** Turning off "Asteroids" orphans
their moons, and the design keeps an orphan rather than dropping it — losing Io
because "Planets" is off would be a filter deciding what a moon is. But sorted
by its own semi-major axis, a moon of an asteroid orbits at a kilometer or two
and lands _above Mercury_: nine rocks nobody asked for at the head of the list,
measured in kilometers in a column of AU. The sort key for a promoted body is
its parent's axis now, taken from the run before the filter.

**`searchTargets` was interpolating a parsed record into a string.**
`CatalogStar.spectralType` is a `SpectralType`, not the string, so every search
result for a star that was not loaded read `[object Object] · 0.12 M☉`. The
loaded branch reads `system.star.spectralType`, which _is_ the string, and the
two looked identical in the source.

### A brightness floor is desaturation

The neighborhood rail and the catalog's star glyphs carry each star's own
color, which `docs/design/art.md` puts on the list of things this game may not
invent — "a K dwarf is orange, it does not get to be a nicer orange". The first
version lifted every channel toward white by 0.45 so a saturated M-dwarf red
would be legible at 12 px over slate. It turned the whole neighborhood into
pale peach and Sirius into off-white: a rail of nine identical dots.

It did not need one. `blackbodyColor` normalizes the brightest channel to 1,
so every star already has a channel at full and no glyph can come out dim. What
the floor was buying was already there, and the hue was what was being spent
for it. The transfer function stays — linear to gamma-encoded sRGB, because an
M dwarf's blue channel is 0.16 linear, which is 111 encoded and 41 not.

### Year zero is not a year

`SolarBody.discoveryYear` uses `0` for the bodies known since antiquity, and
rendering it as a number produced `First observed 0` on Earth. It is not an
empty field either: "nobody wrote down when this was first seen" is a stronger
answer than a date. It reads **Antiquity** now, and Uranus still reads 1781.

The same class of bug, one clause along: `starSummary` divides by the Sun's
luminosity and quotes a distance from Sol, so without a branch for the Sun
itself it wrote "cataloged at 0.00 light years, putting out 1.000 times
fainter than the Sun" — wrong twice, about the one star every reader looks at
first.

### Two banks of word-buttons that were the same kind of thing

`Framing` had three buttons and `Compositions` had six. A framing is a
composition that happens not to move the light, so they were one list badly
split — and either way they were nine identical rectangles of type, when the
only two things separating any two shots are how much of the frame the body
fills and where the terminator falls. Both are pictures.

They are drawn now, to the geometry the solver uses: the disk's radius is
`fill × half the frame height`, which is what `frameTarget` solves a distance
for, and the terminator is a half-ellipse of projected width `r·cos φ`, which
is why it collapses to a straight line at exactly 90°. Checked against the
running app: pressing **Backlit** put Earth on screen as a dark disk inside a
thin warm ring of its own atmosphere, with the night-side city lights showing —
which is the thumbnail, at full size.

### What is now a stance field

`orbitScope` — the subject's context, or every orbit in the system — is the
fifth field on `Stance`, because the frame loop reads it and a presentation
switch has no carve-out for the ones that look like preferences. It arrived
after the stack existed, which is what the stack is for: a panel's override is
a one-field push and `release()` restores the mode's.

Label density and the minor-body filter did _not_ become stance fields, and the
line is worth stating: they are read by a DOM layer that already owns its own
projection pass, not by `GameEngine.#step`.

## The terrain rig, and the three defects it found on its first run (26 Aug 2026)

Phase 0 of [the terrain plan](design/plans/terrain.md): the instrument every later
phase is judged through, built before any of them so the phase that triples the
per-sample cost has something to be a regression against. No generator changes.

### What it is

**A second observer arm.** `packages/rendering/src/surfaceStance.ts` is five
numbers about a point _on_ the ground — where, how high, which way — against the
orbit arm's three about a point in space. Its ceiling is
`(MIN_DISTANCE_RADII − 1)` radii, which is exactly the orbit arm's floor, so the
two meet with no band that is both or neither. The height scrub is logarithmic
because the band is 2 m to 3,186 km on Earth: a linear slider puts its midpoint
at 1,593 km, above the altitude terrain is drawn at at all, so the control that
exists to reach two meters would be the one control that cannot. The default
pitch tracks `acos(r / (r + h))` rather than zero — from 400 km the horizon is
**19.79°** below level (the small-angle `√(2h/r)` gives 20.30°, 2.6% wrong and
growing), so a level camera at the top of a descent is a picture of empty sky.

**The selection rule left the browser.** `terrainWindow` is the streamer's
request set as a pure function of (radius, distance, direction). Same rule, both
of its limits intact and now named: `windowRadius`, and a `clipped` count for
the patches a cube-face edge drops — five of nine over a corner. Nothing about
the streamer's behavior changed; what changed is that "what would this camera
ask for?" no longer needs a GPU, which is why the 1.0 ms terrain line in the
frame budget has been a designed figure rather than a measured one.

**Sites are derived, not authored.** A beam search over the field finds four —
`summit`, `basin`, `shore` and `rough`, the last of them an escarpment search
scored on gradient — and two are chosen outright for the renderer
rather than the geology: `corner`, where three faces of the addressing cube meet,
and `pole`, where the east/north basis is singular. A survey of _interesting_
ground would never wander into either. 2,100 samples, ~20 ms, memoized per body.
A hand-written latitude is stale the moment the generator moves; "the highest
ground on this body" survives regeneration by construction.

**A descent is arithmetic.** `ir.descend()` flies orbit → 2 m over a site and
reports level churn, peak burst and cache behavior with no world, no pool and no
renderer, so a console, `pnpm sim --terrain-baseline` and a Node test all get the
same numbers.

### The three defects, which share one cause

`terrainLevelFor` and `terrainOpacity` are handed `distance − radius`. For a
camera standing on the ground that is `groundElevation + height`, not `height`.
**The streaming rules measure altitude from the datum**, and on a body with real
relief the datum is kilometers from the ground.

- **A mountain can be too tall to draw.** `terrainOpacity` fades out one octave
  above `radius · 2^(4.5 − maxLevel)`. On Miranda that is **2,605 m**; the summit
  the survey finds is **4,826 m**. Standing on it the streamer requests nothing,
  draws nothing and leaves the datum sphere on screen — at every altitude,
  including zero. Verified in Chrome: `ir.terrain()` reads
  `level 10, opacity 0, patches 0` with Miranda at `surface` tier filling 70° of
  the frame. Two of Miranda's six survey sites are ground that cannot be looked
  at. Any body whose relief exceeds `2^(5.5 − maxLevel)` of its radius has this
  hole somewhere, and Miranda's 4.2% is Verona Rupes rather than an exotic case.
- **A summit streams at half resolution.** Two meters above Iapetus's highest
  ground the streamer asks for level 11; two meters above its deepest basin it
  asks for 12. Same body, same height above the ground.
- **A level pass re-requests the world.** Flying level across Iapetus at fixed
  height coarsens and re-refines as the ground beneath rises and falls. Nine
  patches today; a few hundred once the quadtree covers the disk.

None is fixed here — Phase 0 measures the build that exists, and the fix is
already in the plan, because a screen-space error metric measures against the
patch rather than against the datum. The tests pin the numbers so the fix is a
diff rather than a rediscovery.

### The baseline, measured

`pnpm sim --terrain-baseline`, Node 26 on an M5, main thread. Zoo members are
found rather than written down — Gliese 1061 d and b for the rocky archetypes,
Iapetus and Miranda for the icy ones.

| Measurement                         | Figure                                                        |
| ----------------------------------- | ------------------------------------------------------------- |
| Patch generation, 65×65, 14 octaves | **12.7–13.5 ms/patch**, 0.31–0.33 M samples/s, steady over 48 |
| Descent orbit → 2 m, 128 steps      | 558–838 patch requests, 7–8 level changes                     |
| Peak burst                          | **9** — one window, however the camera arrives                |
| Cache hit rate, 64 heightfields     | **< 5%** on a tracked descent; the working set is hundreds    |
| Terrain drawn                       | on the last **two levels only**; the rest is the datum sphere |
| Patches on screen at level 12       | 9 patches, 38,025 vertices, 73,728 triangles                  |

The generation figure is the one that matters and it **exceeds the documented
budget by 60%**. `docs/design/technical.md` carried "≤ 8 ms per patch per
worker — Measured; within" with no machine and no date beside it; every
neighboring row names both. It is 12.8 ms here, before a single band of geology
is added, and the plan's own estimate is that the band stack is 3–5× today's
fourteen octaves. That moves Phase 5 (the GPU producer) from "adopt only if the
measurements say so" to a condition the measurements have already met once.

Not measured, and the summary says so rather than inventing them: frame cost,
draw calls and the worker queue's real depth are browser facts and this is a
Node process.

### Two findings from building the zoo

**No generated system within 25 ly of Sol contains an `icy-active` body.**
Generated moons come out on orbits too circular for the eccentricity tide to
register, so the zoo is a set of bodies rather than one system. Sol supplies both
icy archetypes from unmapped moons — Iapetus and Miranda — and neither has a
shipped map, so both are squarely inside the milestone's scope.

**Every unmapped rocky body in Sol is generated with `maxElevation` of zero.**
Eris, Makemake, Quaoar, Haumea and the rest are perfectly smooth spheres. That is
why the rocky archetypes have to come from outside Sol, and it is a gap in the
small-body generator rather than in the search.

### Corrected while measuring

Phobos reads **1.64 g/cm³** here, not the published 1.88, and the cause is data
rather than arithmetic: the vendored half-extents are 13.3 × 11.9 × 9.8 km
against a published 13.0 × 11.4 × 9.1, which is 13% more volume for the same
mass. `volumetricMeanRadius` is right — it fixes the 1.52× volume error a sphere
of `a` makes — and the test asserts that ratio rather than a figure this data
cannot reach.

### What the plates show

Standing at Iapetus's north pole at two meters, in the planetarium, with no ship
anywhere: Sol on the horizon with its lens ghosts, and a flat tilted plane of
ground. That is today's three-band field at level 12 and it is the honest "before"
plate — the last octave of noise is the smallest thing that exists. At 40 km the
same camera sees a perfectly smooth limb, because the streamer has faded out
entirely.

## Source maps in every mode, and four editor debug configurations (27 Aug 2026)

Vite's defaults are JS maps in `pnpm dev` only, nothing for CSS, and
`build.sourcemap: false`. A production deploy — and `pnpm preview` — therefore
shipped minified bundles the debugger could not map, while the editor's launch
configs looked as if they could. `hidden` would have written the `.map` files
and omitted the `sourceMappingURL` comment, so DevTools would never fetch them:
a deployed site that looked debuggable from the asset list and was not.

`build.sourcemap: true` and `css.devSourcemap: true` are the switches. A
writeBundle check fails the production build if any hashed JS asset —
including the universe worker — lacks the comment or its sibling `.map`.
Copied `public/` files are not compiled and are not in `assets/`. Production
CSS has no map: Vite 8 minifies it with lightningcss and does not expose
`sourceMap` on those options, so the gate does not claim otherwise. The
service worker lets `.map` requests through: they sit next to hashed chunks,
so `/assets/` would otherwise cache-first megabytes of original source in
every player's Cache Storage, and DevTools asks the network when a breakpoint
needs them.

Wrangler's inspector defaults to 9229, which is Node's `--inspect` default.
`pnpm sim` now binds that port; Attach Node is aimed at it. workerd listens on
9230 so the two can run together. `upload_source_maps` is the Worker script
half — client maps ride with the asset store.

Four configurations in `.vscode/launch.json`, shared by VS Code and Cursor.
Launch Browser is first, so the play button starts the game: a background task
runs `node scripts/dev.mjs --ensure`, which reuses 5173 if something is already
answering and does not kill a server it did not start. Launch Node runs the
headless runner. Attach Browser is Chrome on 9222.

## The quadtree covers the disk, and three things it had to learn first (27 Aug 2026)

Phase 1 of [the terrain plan](design/plans/terrain.md). A 3×3 window at one level
becomes a restricted, morphing quadtree walked from the six cube faces.
[ADR-0015](docs/adr/0015-terrain-level-of-detail.md) is the decision record.

### What it closed

The horizon is terrain rather than the datum sphere. Cube-face edges are not
holes — there is no neighborhood to fall off, because the traversal starts at
all six faces and a patch samples one row past its own edge into whichever face
owns it. Patch boundaries have no seam, because two rings of border make every
normal a central difference. And **all three of the datum defects the rig found
are gone**: every one of the zoo's twenty-four survey sites now bottoms out at
its own detail floor, where two of Miranda's could not be drawn at any altitude
including zero.

The tests that pinned those three now assert their opposites, which is what the
rig was built for.

### Three measurements that changed the design

**The deep levels were an upsample.** On Mercury a level-9 patch differs from
the bilinear interpolation of its parent by **12 cm**, and levels 10 through 12
by nothing a float can hold — the shipped three bands have no content below
about 11 km on an Earth-sized body. The old rule saturated at level 12, which is
sixteen times the patches of level 10 for identical output at 12.8 ms of worker
apiece. `surfaceDetailFloor` measures the residual from the field itself — 24
golden-angle probes, five samples each, memoized, ~5 ms — and lands between
level 7 and 10 across the zoo. It sits beside `elevationAt` so Phase 2's bands
move it without anybody raising a constant.

**Per-node distortion and neighbor consistency are incompatible.** Measuring
each region's true span describes a patch better than its level does, and
correcting for it is what Zucker & Higashi is about. It also breaks the no-crack
argument: a patch and its coarser neighbor are measured at different points on
the cube face, where the gnomonic scale differs by up to **22% at level 2**,
which leaves the finer patch 15% short of its neighbor's grid. The metric is
nominal per level; the distortion costs over-tessellation near the cube's eight
corners instead of a seam.

**A coarse patch costs more per sample than a fine one.** 20.69 ms at level 1
against 14.33 at level 12 for the same 4,761 samples — 0.23 against 0.33 M
samples/s — because a level-1 patch's consecutive samples land in different
noise lattice cells and a level-12 patch's share one. The window never saw this;
a whole-disk selection generates the coarse shell too. The border itself costs
exactly the 12.7% it should: 12.80 ms unbordered, 14.46 bordered, same rate.

### Three defects the browser found, and one only a per-frame sample could

**The morph closes one level and nothing wider.** A patch slides onto its
_parent's_ grid, so a level L patch meeting a level L+1 patch arrives exactly on
its vertices — and meeting a level L+2 patch arrives on a grid the coarser one
has no vertex on. Unrestricted, standing on Miranda, **30 of 468 patch edges had
a gap of two or more and the worst was six**, drawn as dashed black arcs along
every level ring. The plan said "neighbor levels unconstrained for geometry (the
morph handles it)"; that is the one line of it that was wrong. The tree is
restricted to 2:1 now, in packed integer keys with no allocation in the ancestor
walk, because the readable version cost 1.8 ms — sixteen times the traversal it
was correcting.

**Terrain was painting over the photographs.** Extended to the sphere tier, the
level 0–2 shell drew Earth at two and a half radii as five flat tinted patches
with the map underneath. Terrain is now gated on a body's relief covering more
than eight pixels: past that the mesh and the datum sphere are the same picture,
and the sphere already carries a normal map and, on four bodies in Sol, a
photograph. Earth draws its map to 2,000 km of altitude and its ground below;
Miranda keeps terrain to eight thousand kilometers, because there the relief is
the shape of the body. The plan's unconditional shell wants Phase 3's per-face
albedo bake under it, and this threshold is where that goes.

**`buildPatch` was 6.26 ms.** Six frames of terrain budget for one patch, on the
main thread, during a descent that wants four hundred — and all of it
allocation: a `Vec3` per direction, per scaled position, per difference, and two
three-element arrays per normal, about forty thousand short-lived objects per
patch. Written in scalars against flat arrays it is **0.250 ms**, 25× faster,
with the morph-endpoint and shared-edge properties unchanged.

**A cache smaller than the working set does not degrade, it oscillates.** The
terrain strobed at every altitude, and one `ir.terrain()` sample per frame says
why in a line: `cached` pinned at exactly 512 while the draw set swung between
19 patches at level 3 and 356 at level 9. 512 heightfields was sized against a
3×3 window; a quadtree holds two selections at once — the drawn one and the
request one, taken from where the eye is going — and together they are six
hundred to twelve hundred regions. Every frame evicted ground the next frame
wanted. **A still could not have shown this**; the sample could.

### What the invariant audit found afterward

Three, and the first is the one worth remembering. **`surfaceDetailFloor`
memoized on `radius * 1e6 + resolution + tolerance`**, which folds three numbers
additively — so (65, 0.5) and (64, 1.5) collided and whichever call ran first
won for both. A pure function of the seed whose answer depended on the order it
was asked in, which is the one thing generation may never do. Nothing in
production passed a non-default, so it was a trap rather than a bug; the four
tests that referenced it used it as the expectation _and_, through
`simulateDescent`'s default, as the input, so they would have passed had it
returned a constant.

**Refinement gated on the heightfield cache while drawing needs geometry.** The
traversal drops a node the moment it refines, so a region whose field had
arrived but whose mesh had not was covered by nothing — not itself, not the
parent that had given way to it. 138 of 266 selected regions on arrival at a
landable body. It gates on the mesh now.

**A docstring argued an ordering the code did not produce**: `#request` claimed
nearest-first inside a grouping kept by a stable sort, and there was no sort —
the first eight regions a cold frame asked for on Earth at two meters were
470–750 km away rather than the ground underfoot.

### The numbers

`pnpm sim --terrain-baseline`, Node 26 on an M5, and the browser through a CDP
driver at 1600×900.

| Measurement                         | Figure                                                                             |
| ----------------------------------- | ---------------------------------------------------------------------------------- |
| Patches selected, whole disk at 2 m | 236 Earth · 435 Miranda · 474 on an 11,536 km world; 623 at a descent's worst step |
| Selection cost                      | **0.11–0.31 ms** against the plan's 0.5 ms line                                    |
| Mesh build                          | **0.250 ms** a patch, four a frame                                                 |
| Patch generation, bordered 65×65    | **14.5 ms**, 0.33 M samples/s — 80% over the documented ≤ 8 ms                     |
| Frame, standing on Miranda's summit | **2.04 ms at 63.9 fps**, 438 patches, 1.85 M vertices, 3.59 M triangles            |
| Steadiness, 200 consecutive frames  | 440 patches and level 9 every frame, nothing starved, nothing pending              |
| Vertex buffers                      | 203 KB a patch, so **45–126 MB** for a disk                                        |

The memory is the number to watch and the levers are named rather than pulled:
packing the four attributes below float32 is worth about half, and frustum
culling the selection about half again.

### Two departures from the plan, deliberate

**Mapped bodies keep streaming.** `surfaceRadius` is one function and the
contact test lands a ship on procedural elevation whether or not the body has a
photograph — Mars's is ±14.7 km against a sphere drawn 29.4 km under the datum,
so a mapped body with no streamed ground is a ship parked fifteen kilometers
above a smooth planet. The carve-out is about what may be claimed of a mapped
surface, not about whether the ground under the landing gear is drawn. Phase 3
owes those patches a material that wears the published map.

**Terrain rides the body's render compression.** The opacity fade was hiding
that the surface tier reaches more than eight radii while `NEAR_LIMIT` is two
thousand kilometers, so patches at true meters against a compressed sphere are a
different object at a different distance. `RenderPlacement` grew a dimensionless
`compression` for it: `scale` is the drawn _radius_, and multiplying a patch's
anchor by that put it 10^12 m away.

### What the plates show

Standing at two meters on Miranda's summit — the site that could not be looked
at — a terrain horizon with a distant peak, ground unbroken from underfoot to
the limb, no seam at any of the seven level boundaries on screen. At 3 km, the
same ground graded from level 9 underfoot to level 2 at the horizon in one
surface. Earth from two and a half radii is its own photograph again.

## The review of the disk — keys that named too little, constants that had to agree (27 Aug 2026)

An xhigh review read PR #27's whole diff from twelve angles and came back with
fifteen verified findings, all fixed in one commit. Most of them are five
mechanisms, each worth recognizing on sight in a neighboring system.

**A cache key must name everything the value depends on, and three did not.**
The patch mesh cache keyed on `face.level.i.j` with no body, so a retarget
served Miranda's vertex buffers as Iapetus's ground for every colliding key.
Worker heightfields committed with no generation guard, so results in flight
across a `clear()` landed under keys the next world reuses — and sat in the
drawn set's keep list, unevictable. The survey-sites hook keyed on
`[engine, address]` when sites are a function of the seed, so a world
replacement at the same address kept serving the old world's summits. Fourth
face of the same die: `stand()` committed `focus()` before validating the
site id, so a typo'd site moved the planetarium and then refused.

**The detail floor believed the sea.** `surfaceDetailFloor` stopped at the
first quiet level, and the sea clamp makes submerged stencils exactly flat —
so an ocean world whose ~6 aliased level-0 face-center probes all land at sea
reported floor 1, and the streamer capped the whole body there, silently,
forever. `rootSeed('d')`'s Earth: seaLevel 0.55, 9.9 km of relief, 23–34%
land, reported floor 1 against a true 9; 7 of 112 sampled ocean worlds trap
the same way. The walk carries past sea-flattened levels now and that seed is
pinned.

**Extrapolate in the frame you sample in.** The prefetch pushed the eye
forward in universe coordinates and converted with the body's current pose,
so the body's orbital velocity — which a hovering camera shares — displaced
the request set by v × 2 s: ~94.7 km east on Mercury, a phantom pyramid
refined forever at 12.8 ms a patch while a real descent prefetched along the
orbit instead of the ground track. This is the velocity form of "never sample
terrain in inertial axes", which has now shipped three times in three
disguises. Its sibling in the same commit: the streamer gated on
`hasSolidSurface` alone, so figured bodies streamed patches on the spherical
datum while the contact test, `surfaceRadius` and the stance camera use the
measured ellipsoid — ground ~3.5 km above the eye on Phobos, and from orbit a
spherical terrain shell floating around the shape model.

**Two constants that must agree will drift; make one the other.**
`GEOMETRY_KEPT` said it matched the streamer's cache and was 512 against 896
— under the 623 patches a whole-disk drawn set reaches, so mesh retention was
permanently inert on large worlds. The descent baseline's `DEFAULT_CACHE`
copied the 512 the same PR retired for 2,304, so every regression figure
described the oscillating configuration the change removed. `PITCH_LIMIT`
restated `ELEVATION_LIMIT`'s argument with its own number. Each is now the
other constant, or derived from it.

**`Number.MAX_VALUE` rounds to Infinity in a float32 uniform**, and
`Inf − Inf` is a NaN in the morph denominator — WGSL leaves `max(NaN, 1)`
indeterminate, so "level-0 patches never morph" held by driver luck on the
hardware at hand. A sentinel that must survive f32 has to be finite there:
`NO_MORPH_DISTANCE = 1e30`.

The rest, briefly: eviction called `geometry.dispose()` on geometries holding
the session-wide shared index — three r182 destroys attribute GPU buffers
with no refcount, so every eviction past the retention cap killed the 98 KB
index under ~450 live meshes; the evictor kept less than the requester
re-asked for every frame, a 12.8 ms-per-patch regeneration treadmill at the
cache cap; `#forget()` reset three of seven selection mirrors, so
`ir.terrain()` reported stale counters in exactly the states it exists to
explain; and `harness.sites()` offered six clickable survey sites on Saturn,
each of which threw.

**The 2:1 test could not fail.** The crack property looked the coarser
neighbor up by the parent key, which skips exactly the two-level mismatch
`balance()` exists to prevent — deleting `balance()` left the whole suite
green. The replacement pins a deterministic Miranda-radius case and was
watched go red under that mutation. Third regression test here to fail the
"can it fail" check, for a third reason.

One found and deliberately left: `installSurfaceFrame`
(`packages/universe/src/frames.ts`) negates east; the PR's `localTriad` is
the correct increasing-longitude one. Flipping the old one rotates every
restored landed save a half turn, so it wants its own change with a
migration story, not a line in a fix pass.

## The browser gets a driver, and shipping stops at the pull request (27 Aug 2026)

Three changes to how work is done here, none to what the code does.

### The browser is `scripts/drive.mjs`, and nothing else

Agent browser sessions ran through the Claude-in-Chrome extension, which drives
the _human's_ Chrome. Its screenshot takes focus, and focus is the resource the
page needs: `requestAnimationFrame` is suspended while a window is occluded, so
the tab it just took focus from stops rendering and the one it gave focus to is
whichever of the two `localhost:5173` tabs it guessed at. Recovering that needed
AppleScript to raise a window, which then fought whoever was using the machine.

The driver launches its own Chrome on its own profile and debugging port and
needs no focus at all, because `Emulation.setFocusEmulationEnabled` plus
`Page.bringToFront` makes the page render while occluded. Three other things it
has to do, each of which cost a round trip when they were discovered:
`Page.captureScreenshot` rather than a canvas readback, because the renderer is
WebGPU and the swap-chain texture is invalidated at the end of the task that drew
it — `toDataURL` returns transparent black on a frame showing two-thirds of a
planet; readiness on `window.engine.gl` rather than `window.ir`, which appears
seconds earlier; and a real window rather than `--headless`, because headless
macOS Chrome falls back to a software WebGPU adapter.

**Boot is the cost, so Chrome is left running.** A cold start is the dev server
plus about ten seconds of shader warm; a second invocation attaches to the booted
page and returns in **86 ms**. That is what makes a step list worth having —
`--js`, `--wait`, `--shot`, `--sample`, `--reload` and `--logs` run in the order
written, in one process, so a whole verification is one command. `parseArgs`
returns a map and loses that order; `tokens: true` gives it back.

Two smaller decisions. A `--shot` is downscaled to 1568 px on its long edge,
because that is where the reader downsamples anyway and beyond it a larger file
is bytes spent on pixels nobody sees; `--max-px 0` keeps the native capture for a
plate. And a `--url` the attached page is not already showing forces a re-boot
rather than attaching: the mode is a function of the path _and the query_, so a
booted page on `/` is not a booted page on `/planetarium`, and one on
`?at=…/b:5` is not one on `?at=…/b:2`. Attaching regardless screenshots the
wrong subject under the right caption, which is the failure a capture rig must
not have. The comparison is over the keys the URL **asks for**, never the whole
search string: `CinemaPlayer` rewrites `t` on every frame and `PlanetariumMode`
rewrites `at` on every target, so an exact match would miss on a page already
showing exactly what was asked for and turn every warm attach into a re-boot.

**A CDP command timer holds the event loop open.** Every request armed a
two-minute timeout and none of them were cleared on the reply, so an invocation
that printed its answer in one second still took two minutes to exit — which
reads as a hung driver and is a forgotten timer. `clearTimeout` on the reply, and
`unref` besides.

### The pull request opens ready, and review is a separate command

`ship` opened a draft and marked it ready once CI was green, which put the
invariant audit, the documentation audit and the screenshots in the window
_after_ the PR existed, to overlap them with CI. They are now all before it: a PR
that opens ready is one whose evidence is already attached, and the overlap it
gave up was never real — `check.yml` runs `on: pull_request`, so no CI exists to
overlap with until the PR does. The gate and the two read-only audits still run
concurrently with each other, which is where the minutes actually are.

**The checks are scoped to the diff.** Running all of them on every change is
not thoroughness; it is a slower way to reach the same PR, and it teaches the
reader that the verification section means nothing. A prose-only diff is verified
by `pnpm format:check` and by having been read while it was written — the browser
cannot say anything about a paragraph and `pnpm build` cannot say anything about
a heading. Config and tooling get the full gate and no browser, because there the
thing that broke is the thing that runs the gate. Source gets everything, and
anything visible gets a picture. The two calls the table cannot make: prose that
states a fact about the code is verified by running that one thing, and a diff
that looks like documentation but carries a `.ts` file is a source change with
documentation in it.

Reviewing is deliberately not part of shipping. `/code-review --fix` is invoked
on the finished PR, by hand, which is also what makes the cloud `ultra` variant
reachable.

### Rebase, never merge

`main` carries a ruleset with `required_linear_history` and the repository allows
squash merges only, so a merge commit cannot land — a branch behind `origin/main`
is rebased or it is not mergeable. `ship` rebases **first**, before the gate:
`pnpm check`, an audit and a screenshot are evidence about one specific tree, and
taken against a stale base they describe a tree that will never exist.

The deny matcher on `Bash(git push --force:*)` also matched `--force-with-lease`
by prefix, which is the ordinary end of a rebase, so the flow it was protecting
would have stalled on its own guardrail. It is narrowed to `git push -f`;
everything else falls to the existing prompt, and `main` stays protected by the
`git push … main` matcher and by the ruleset's own `non_fast_forward` rule.

## A hundred and twenty thousand words go inside the application (27 Aug 2026)

`docs/` had been readable in exactly one place — GitHub, by somebody who already
knew the repository existed. `/docs` is now a mode: 904 pages, of which 71 are
the markdown in this repository and 820 are exports of `packages/*` rendered
from TypeDoc's reflection tree. [ADR-0016](docs/adr/0016-documentation-as-a-mode.md)
carries the decision and the four alternatives it beat; what follows is what the
building measured.

**The masthead is where all the surprises were.** The design is a band of live
simulation across the top of every page, and the observatory centers its subject
in the _whole canvas_ — so a framing that fills half the frame puts the body
entirely behind the reading plate and leaves the dark cap of a disk in the band.
Every intuition about `fill` is therefore backwards here: the working values are
**above 1**, so the body overfills the canvas and the band cuts a slice out of
it near the top, where there is a limb, an atmosphere and a terminator instead
of the top of a circle.

The tilts are negative for the same class of reason. Tilt rolls the camera out
of the star's plane, so a positive one puts the camera above it and the lit face
below — behind the plate. Measured at 1600x900 on Earth: `phase -135, tilt +14`
is the night side across the masthead, and `phase -135, tilt -30` is the
terminator with the sun in frame beside it and the anamorphic streak running the
width of the band. The five wings frame Earth, Saturn, Mars, Jupiter and
Neptune.

**`s:SOL` cannot be a masthead subject.** A star has no limb to cut a band out
of: at any framing that keeps it clear of the plate it is a point of light
behind the plate and the band is black, and at a framing large enough to reach
the band it is a wall of blown white behind the title. Neptune took the
reference wing instead.

**The presentation watchdog fires on a legitimately dark scene.** Cold-loading
`/docs` on a framing whose visible slice is a planet's night side sampled as
black, so `render/presentationWatchdog.ts` climbed its whole ladder, rebuilt the
renderer once and gave up — correctly, by its own design, and for nothing. The
framings above are bright enough that it no longer fires, but the interaction is
worth knowing: a _dark by intent_ first frame is indistinguishable from a
canvas that never presented.

**Numbers.** The build takes about eight seconds, almost all of it TypeDoc
converting twelve packages under the root `tsconfig.json`. The staged output is
6.2 MB: a 180 KB manifest fetched before the navigation can be drawn, a 572 KB
search index fetched on the first keystroke and not before, and 904 page bodies
of which the largest is 100 KB (`hosting`, which is mostly Mermaid and shell).
Mermaid code-splits into its own chunks and is imported only on a page with a
diagram.

**The reading plate is `slate-950/92` over a blur, and that alpha is measured.**
`.hud-layer` clamps the canvas to standard range, so the brightest thing that
can be behind a paragraph is diffuse white; 8% of it composites to about
`#202428`, where `slate-300` body text is 9.9:1. The contents drawer on a phone
is the one **opaque** surface in the interface: at 97% the article behind it was
still legible as text, because prose is high-frequency in a way a starfield is
not, and 3% of `slate-300` reads as a second column of words while measuring as
nothing.

**Two things tried and dropped.** The masthead carried the document's own lead
under its title, which reads well in a search result and badly on the page it
came from — `concepts/coordinates` stated its opening sentence in the masthead
and again eight lines below it, where the author put it. And the API index rows
carried a kind column, which under a heading that already says `Interfaces`
repeats the word fourteen times and carries nothing.

**A stop list has to travel with the index it was applied to.** The matcher
requires every term, and the build drops `the`, `and`, `for` and forty more from
every page's vocabulary — so a query keeping one of them requires a term nothing
can satisfy and returns nothing at all. "The harness" found it. `search.json`
now ships its own list and `tokenize` filters against it.

## The camera gets a lens, and every terrain number is re-measured through it (28 Aug 2026)

The engine stated its field of view in nine places and three values, and the
predicate that spends the number hardest read none of them. `selectTerrain`
refines while one grid cell subtends more than 16 px, and the pixels came from
`DEFAULT_VIEWPORT` — 60° over 1080 — which is neither the flight lens (65°), nor
the cinematic one (45°), nor anything the field-of-view slider's 20–110° passes
through except in transit. [ADR-0017](docs/adr/0017-the-lens.md) carries the
decision and the five alternatives it beat; this is what the building measured.

**The lens is 848 px/rad against the guess's 935, and it costs 2–10% fewer
patches.** Standing at two meters, 1920×1080, 16 px a cell, on the terrain zoo:

| Lens            | px/rad | Earth | Zoo, standing | Zoo, descent peak | Saturated steps |
| --------------- | ------ | ----- | ------------- | ----------------- | --------------- |
| 60°, the guess  | 935    | 300   | 336–444       | 415–460           | 0 of 128        |
| **65°, flight** | 848    | 294   | 330–438       | 385–449           | 0 of 128        |
| 110°, wide end  | 378    | 264   | 300–408       | 334–415           | 0 of 128        |
| 20°, telephoto  | 3062   | 665   | 529–642       | 687–742           | **77–108**      |

**The plan's own arithmetic overstated the telephoto end by an order of
magnitude, and why is the useful part.** It predicted 21× the patches at 20°,
from `scale²` — the honest reading of the predicate in isolation. Measured, the
uncapped demand is 808 to 1,418 patches, 1.9× to 3.2×. Refinement runs out of
_levels_ before it runs out of budget: `surfaceDetailFloor` puts the zoo's floor
at level 9 or 10, and a balanced whole-disk tree has a floor of its own. A
predicate bounded above by the field's own detail cannot spend the square.

**The 768-patch cap binds at the telephoto end and nowhere else**, on 60–84% of
a descent's steps, reported as `saturated`. It is left where it is: 1,418
patches is 6.0 M vertices and 288 MB of vertex buffers, on a lens the player has
deliberately narrowed and where one level coarser is a four-pixel error rather
than a two-pixel one. The number is written down so the next person to want it
raised knows what they are buying.

**The angle survives the conversion, and the bound is stated rather than
claimed.** `lensForFov` on a 24 mm gauge puts the flight lens at
18.836226925409882 mm and the cinematic one at 28.970562748477143 mm. The round
trip through `atan(tan(θ/2))` is bit-exact for 70% of the slider's range and
never worse than 2.9e-14° across it; the cinematic 45° round-trips exactly and
the flight 65° is one ulp out. Carried into `framingDistance`, which goes as
`1/tan(fov/2)`, that is 7.5 nanometers at Earth's radius. Rounding to a tidy
19 mm would have moved it 0.85%, which is every `SHOTS` bookmark and every
`tng-intro` beat, so `compositions.test.ts` holds the bound.

**A body's tier now follows the lens it is looked at through.**
`LOD_THRESHOLDS.billboard` was 2e-4 of angular radius under a comment reading
"~0.2 mrad is roughly a pixel at a 60 degree FOV on a 1080p display" — a pixel
there is `atan(1/935)`, 1.07 mrad, five times larger. It is now a third of a
pixel of _diameter_, 1.97e-4 at the flight lens over the baseline, and in the
browser Atlas at 104,146 km draws as a `point` at 110° and a `billboard` at 20°.
The 1.7% shift in the shipped constant moves where a distant star becomes a
billboard, which is a plate review rather than a unit test; it was done at both
ends of the slider.

**Three fallbacks fired exactly when they were most wrong.** `flare.ts`,
`warpEffects.ts` and `planetarium/project.ts` read `camera.fov ?? 65` or `?? 45`
— and the `??` branch is taken precisely when the camera is not a
`PerspectiveCamera`, which is when the picture is least like the one the number
assumes. Two of them disagreed with each other by 20°. All three now take
`engine.lens`, which resolves the camera's own precedence.

**The planetarium's lens copy described a coupling nobody had wired.** The panel
said narrowing the lens "pulls the camera back rather than magnifying" and that
"the subject stays the same size"; `setFov` recorded an angle and nothing
re-solved the standoff until the next `focus`. Zoom, dolly and framing are three
acts with three controls now, and the browser confirmed each does its own: a
zoom moved the field and left `desired.distance` bit-identical, `Out` took
Saturn from 196.3 Mm to 273.8 Mm — exactly 1.18², the wheel's own notch — and
Hold Framing re-solved to 196.7 Mm, easing back toward the 0.55 fill it solves
for.

**The dolly buttons were wired backwards and the browser is what found it.**
`applyZoom` takes a multiplier on distance and `ZOOM_PER_NOTCH` is 1.18, so a
positive notch _retreats_. `In` was `+2`. Nothing in Node could have caught it —
the arithmetic is correct in both directions and only the label is wrong.

**The terrain viewport is display pixels now.** `App.tsx` multiplies the device
ratio by `aaDprFactor`, so at 4× AA the drawing buffer is twice the display in
each axis; supersampling raises the sample count, not the detail a viewer can
resolve, and feeding the raw buffer height into the predicate asks for 6.5× the
patches to draw geometry the resolve filter averages away. The engine divides
its own factor back out, and a `gameEngine.test.ts` property pins it: the same
window at 1× and 4× resolves to the same viewport.

**Two derived numbers settle scope on sight.** The hyperfocal distance is 5.37 m
at the flight lens on a 1520 px buffer, so everything at planetary range is at
infinity and sharp — depth of field can never affect terrain, which is why the
defocus _pass_ can be deferred while the _parameters_ cannot. And the circle of
confusion is a display pixel rather than a film convention: 23.7 µm on a 24 mm
gauge over 1520 px, against the 29 µm full-frame print rule, close enough to be
a sanity check and moving with the display the way the blur it predicts does.

## The instrument the lens is operated from (28 Aug 2026)

[ADR-0017](docs/adr/0017-the-lens.md) gave the camera a lens and the terrain a
predicate that reads it. What nothing had was a hand on either: the planetarium
is the mode whose whole subject is looking, and its controls for looking were on
three surfaces, two behind the author's disclosure. The aperture, the focus and
the exposure were behind the console key.

Phase 1.6 of [the terrain plan](design/plans/terrain.md), in full.
[ADR-0018](docs/adr/0018-the-instrument.md) is the record.

**Two grep-able claims, and they are the point.** One
`addEventListener('keydown'` in `apps/game/src` outside tests, where there were
nine; one `localStorage` call site, where there were five. Neither is tidiness —
`input/keymapStore.ts` can arbitrate a chord only because it sees every one, and
the preference export exists only because one file knows the whole set.

**The `Space` bug, as an ordering.** `Space` was the global pause key and the
cinema player's transport. Both listeners were on the window, `preventDefault`
does not stop the other (only `stopImmediatePropagation` would), so one press
flipped `clock.paused` twice: the documented play/pause control did nothing at
all, with nothing in the console. `LIVE_SETS` enumerates every set of contexts
that can be live at one moment, and the check runs against those rather than
per-context — because `global` is live beside everything, and a rule phrased as
"conflicts within a context" misses exactly this pair. Four shadows total, all
deliberate, pinned in a test: `Space` (cinema over pause), `Escape` twice (a
dialog and a running scene over the cinema library), and `/` (the reading room's
search over the catalog's).

**Three shell flags disappeared into contexts.** `axes: mode === 'flight'`,
`pause: mode !== 'cinema'` and `mode !== 'docs'` were booleans threaded through
`App` that turned parts of a listener off. They are a context claim, a
specificity, and a mute declared where the reading room is.

**The rise geometry, and the 0.28° that decides it.** `riseStance` takes a
_displacement_ to the parent rather than a direction. Read as a direction the
answer is wrong by `asin((R + h)/d)` — 0.28° for Earth from Luna, against a
clearance being solved for of 3°, so 9% of the answer. The quadratic in `cos θ`
closes; both roots satisfy the squared equation and only the one whose
`d·cos θ − r` agrees in sign with `sin α` satisfies the original, and the other
stands the eye on the far side of the body with the parent under its feet. The
round trip against `riseClearance` holds to 1e-9 radians over Phobos-to-Ganymede
radii, three to two thousand parent-radii out, at any parent direction.

**The lens spans twenty-two to one across the pairs a rise has to work for.**
Earth is 1.90° across from Luna and Mars is 42.39° from Phobos, so the lens is
part of the picture rather than a setting beside it. `riseFov` clamps to the
slider's 20–110°, which is doing real work at the long end: Earthrise wants
11.4° and gets 20°, because that is where the terrain predicate saturates
(§ 2 of the plan). The captured plate is right otherwise — Earth over the
lunar limb from 110 km, horizon on the lower-third line.

**Three of sixteen compositions were ship-only, and the reason was one line.**
`observerPose` is `lookAlong(−offset, up)` — the target's center, always — so
`glint`, `sunset` and `oblique`, which aim at a limb or a specular point, could
only be taken by teleporting a hull. With the aim solved as a look offset there
is one list and two placers. `sunset` at 1.04 radii and `oblique` at 1.35 land
on the _surface_ arm, which is the honest reading of what they are: a stance
four hundredths of a radius up.

**A zero look offset returns the base quaternion itself**, not its product with
the identity. The product is exact for every field; stating it as a branch is
what keeps it true under a later change to `multiply`, and the compositions are
fitted against that pose.

**A drag now moves the picture by the pixels dragged.**
`DRAG_RADIANS_PER_PIXEL` is a constant, so at 8× zoom a 100 px drag swung the frame through three of its own
field-widths. The sensitivity is `pixelAngle(lens,
viewport)`.

**Two the audit found before it shipped**, and both are the same shape — a
number that was right in one unit and read in another.

`ir.preset` fitted its lens by writing `engine.flightLens`, and the shell owns
that field: `camera.lens` is a persisted preference and an effect re-asserts it
on every render-preference change. So a picture held its lens until the next
unrelated toggle — press The Rings, change the anti-aliasing, and Saturn goes
from 0.660 of the frame height to 0.812 with the A ring's outer edge off both
sides, which is exactly what that picture's 80° exists to prevent.
`requestLens` writes **both**: the field, because `framingLens()` is read on the
very next line and a `fill` standoff is solved against it, and the shell's
setter, because that is what survives. Routing through React alone was tried and
is wrong for the first reason — the state update is asynchronous, so `the-rings`
composed at 2.735 radii wearing an 80° label instead of 2.249.

And the drag sensitivity was radians per **display** pixel while a pointer delta
is in **CSS** pixels. `lensView().viewport` keeps the device ratio deliberately —
the terrain predicate and the circle of confusion are claims about physical
pixels — so on a 2× display the picture moved at half the rate of the hand, and
on a phone at two thirds, which is the case free look exists for.
`GameEngine.displayRatio` is the missing factor and `dragSensitivity` spends it;
the test is that the same CSS window drags at one rate at 1×, 1.5× and 2×.

### Bugs this pass found, worth not reintroducing

- **A plate captured from the menu is seven files, all the right size, all
  wrong.** `ir.preset` moves the observatory, and the observatory produces a
  camera only while a layer is holding it — a stance the planetarium pushes on
  mount. Every verb succeeded and every capture was a picture of the menu.
  `scripts/presets/plates.mjs` names the page for this reason.
- **`chordLabel` printed `Shift + /` on Chromium and `?` everywhere else.**
  `getLayoutMap()` answers what a key types _unshifted_, so a rule of "use the
  US shifted table only when there is no map" is inverted on the one browser
  family that has the information. The test compares the unshifted character
  instead, and names AZERTY's `Slash` as the case where the table is genuinely
  wrong.
- **A key-up compared as a whole chord misses its own key-down.** Shift can go
  down or up between press and release, and for a held axis "misses" means the
  thruster never stops. The release matches on the physical code alone.
- **An inline `--js` IIFE returns `null` through the driver.** The multi-step
  capture is a `--file`, which is what `scripts/drive.mjs --help` already says.

## The ground stops being noise and becomes a geology (28 Aug 2026)

Phase 2 of [the terrain plan](design/plans/terrain.md), in full.
[ADR-0019](docs/adr/0019-the-geology.md) is the record.

Three bands of noise is the smallest number that reads as a planet and the
largest that can read as anything _in particular_. Mercury and Titan came out of
it as the same rolling fBm at different amplitudes, because `SurfaceParameters`
carried a seed, a peak, a frequency and a sea level and nothing downstream could
know more. It now carries a `SurfaceGrammar` derived from the body's own facts,
a per-body sketch of plate nuclei, hotspots and a crater ladder sits under it,
and six bands evaluate against that.

**What comes out, checked against the published numbers.** Mercury: saturated
(crater density 0.97), one lid, largest basin 1,098 km against Caloris's 1,550,
floors flattening past 7.8 km. Luna: 0.86, largest 782 km against Imbrium's
1,145. Mars: 0.47 and 1,525 km against Hellas's 2,300. Earth: 0.19, 22 plates.
Venus: 0.00 craters and **one** plate — the same size and age as Earth, and the
only input that separates them is standing water, which is the leading
explanation for why one of them subducts. Callisto: 37% relaxed at 134 K; Pluto
0% at 40 K, which is why its water-ice mountains stand.

**`maxElevation` is a strength limit rather than a dial.** `σ/(ρg)` with σ =
3.2 × 10⁸ Pa calibrated on Olympus Mons, capped at nine percent of the body's own
mean radius and at 22 km. Each of the three binds on a different class of body:
strength on the planets (Earth 5.9 km, which understates Everest because a static
limit describes what a crust holds rather than what a collision is still doing),
size on a 50 km moon where strength alone would allow 5,000 km, and the ceiling
on Luna where it would allow 59. Twenty-two kilometers is the largest relief
measured on any body in the Solar System, and Vesta and Mars carry the same
number four orders of magnitude of gravity apart.

**The crater lattice is cubes in ℝ³, and the cube-sphere grid is the trap.** A
crater straddling a face edge has to hash the same from both faces, and at the
eight points where three faces meet a cell has _seven_ neighbors — `regionNeighbor`
says so in its own docstring — so a ring walk counts one twice and that crater
comes out at double depth, on every world, at eight places. A cubic lattice has
no seams and no corners: a cell is `floor(d · s)` whoever is asking. It costs a
3×3×3 neighborhood, and the exact box-sphere test rejects a third more of those
twenty-seven than a bounding-sphere test would.

**Two optimizations that were not.** Splitting each hash lane into halves answers
all eight of a cell's questions from one `pcg4d` instead of two and saves half a
millisecond in twenty-one; the lanes stay whole. Writing the crater's jittered
center out unnormalized and taking `2 − 2 cos θ` straight from the dot product
_did_ pay — one divide where there were three, on the band's inner loop — and so
did flattening the gradient table.

**The gradient table was an array of arrays, and `noise3` was four times slower
for it.** 209 ns a call became 47, with identical output; the golden vectors are
the assertion. That is a fifth of a heightfield patch, and it is why the band
stack is under three times the documented Phase 0 figure instead of five.

### The numbers

| Measured                            | Was     | Now                               |
| ----------------------------------- | ------- | --------------------------------- |
| A bordered 65×65 patch              | 12.8 ms | 9–37 ms across the zoo            |
| The same three bands, re-measured   | 12.8 ms | 3.6–3.8 ms                        |
| `noise3`                            | 209 ns  | 47 ns                             |
| `surfaceDetailFloor` across the zoo | 7–10    | 10–16                             |
| Whole-disk selection, flight lens   | 410–480 | 380–862                           |
| `DEFAULT_MAX_PATCHES`               | 768     | 1,024 (208 MB in the corner case) |
| `REQUESTS_PER_FRAME`                | 8       | 24                                |

An atmosphered world is half again as expensive as an airless one, and the reason
is one branch: its erosion damping is the only consumer of the analytic gradient,
and `gradientNoise3` is four times `noise3` — the value is one trilinear
interpolation and the gradient is three more. Every band that does not read a
slope calls the v1 primitives.

**The detail floor is what moved everything else.** Crater rims are sharp — a rim
is about a seventh of its crater wide — so resolving one to half a meter takes
samples seven times finer again, and `surfaceDetailFloor` reports it without a
constant to raise, exactly as ADR-0015 said it would. Every extra level underfoot
is another ring of about ninety patches, which is why the cap moved and why the
streamer's per-frame request budget tripled: the ladder is strictly serial, and a
landing that used to sharpen in eighty frames wanted two hundred and fifty.

**The crater ladder's depth is the dial that connects the two.** Capped at eleven
halvings, so a body's finest crater is a two-thousandth of its largest — a
kilometer on Mercury, a hundred meters on Callisto. Fourteen halvings gives 134 m
craters on Mercury and pushes its floor from 14 to 16, which doubles the patches
a landing generates: 1,250 against 600. Three decades of crater diameter is what
a body reads at from orbit to a landing, and below that is the micro-relief tail
Phase 4 synthesizes per pixel rather than meshes.

### Bugs that must not come back

- **A quiet level is not a floor when the field has discrete feature scales.**
  `surfaceDetailFloor` took the first level whose residual fell under tolerance.
  With a crater ladder a stencil that straddles nothing at one level lands on a
  rim at the next, and the level it returned had a residual of 1.01 m against a
  0.5 m tolerance. It takes three consecutive quiet levels now, which is the
  claim it was making all along.
- **A sea datum scaled by a constant floods or drains the whole world.** The
  clamp was `(2s − 1) · maxElevation · 0.55`, a number that matched the old
  continents band's amplitude. With the budget divided into shares, a world whose
  grammar spends most of its relief on craters has its ocean floor at a fifth of
  that, and the datum lands below every seabed on it — a dry basin with a sea
  level in it. It is scaled by the hypsometry band's own share.
- **A `WeakMap` on `SurfaceParameters` is not a cache for a worker.** The
  heightfield task rebuilds a fresh surface from its payload on every call, so
  object identity is never shared and every patch derives its own sketch — a
  millisecond apiece against a twenty-millisecond patch. Keyed by what the
  derivation reads.
- **The bimodality of an elevation histogram is not the share of samples in the
  middle third.** Two deep basins stretch Mercury's range and pile everything
  else into the top third, so that statistic reads the one-plate world as _more_
  bimodal than Earth. Sarle's coefficient — `(skew² + 1) / kurtosis`, above 5/9
  for two modes — puts Earth at 0.76 and the four stagnant lids at 0.36–0.40.
- **An imported one-liner costs thirty-five nanoseconds a call under vitest and
  one under Node.** Vite's SSR transform rewrites every reference to an imported
  binding into a property read on a module-namespace object. The crater loop
  reads four of them per cell over a million cells a patch, which put a patch at
  **98 ms** under the test runner against 20 under Node's own loader — and it is
  what made the four tests that stream a whole landing take two minutes each.
  Destructuring the namespace into module-local consts once, in `craters.ts`
  alone, brought it to 25 ms. It is a rename rather than a copy, and the same
  change to `bands.ts` — which calls the same primitives ten times per sample
  rather than a million times per patch — moved the number by 0.7 ms and was
  reverted. The lesson is about where to measure: the harness is not the build.
- **A ridge-fold derivative property tested nothing under `fc.double`.** Doubles
  bias toward whole numbers, Perlin noise is identically zero at every lattice
  point, and that is exactly where `1 − |n|` has its kink — so the skip that
  keeps the property honest fired on 196 of 200 samples. Integers over a prime
  divisor, and the surviving count is asserted.

## The rim was a cliff and the damping was a bias (29 Aug 2026)

Two defects in the geology's own field, both found by `invariant-auditor` against
the phase that introduced them, both bounded by a stated invariant the code did
not keep.

**The ejecta blanket entered at full value one crater radius out, so every
crater on every body had a vertical wall at its rim.** `r⁻³` is largest exactly
where the blanket begins: the apron's outer end was faded to zero and its inner
end was not, which is a step of 7–17% of the crater's depth at precisely the
radius the rim crest sits on. Measured by bisecting to adjacent doubles along a
great circle: **590 m across 1.7e-10 m of ground on Iapetus**, 432 m on a rocky
airless world, 313 m on a rocky atmosphered one. The tell is the ratio of the
largest adjacent-sample jump to the p99.9 jump — 14.4 on Iapetus where a C1
field gives ~1 — because a crater rim is _genuinely_ steep and a large jump on
its own proves nothing.

That is not a cosmetic seam. `elevationAt` is the one function the mesh and the
contact test share, and ADR-0019's "one field, at every level" is exact only
because a parent and its child evaluate the same function — which two patches
straddling a step at different levels do not. `craters.ts` fades the apron in
over `smoothstep(1, RIM_OUTER, t)`, where the rim ring has already returned to
zero.

**`fbmField` and `ridgedField` divided a damped sum by an undamped norm**, which
does not attenuate detail — it subtracts a bias. The amplitude the damping
removed never reached the numerator and never left the divisor, so the mean
walked toward zero and `ridgedField`'s `·2 − 1` remap walked it toward −1:
measured means of **−0.644 at `damping: 1` and −0.890 at 6**, against +0.255
undamped, on a function whose docstring promises "roughly [−1, 1] … so the two
are interchangeable as band inputs".

`bands.ts` then amplified it. The stagnant-lid branch returns
`(1 − ranges)³·2 − 0.1`, which reaches 1.9 as `ranges` goes to zero — so the
band meant to draw lobate scarps was a near-constant pedestal of **3,064 m on
Mars and 2,625 m on Venus**, exceeding its stated [−1, 1] on 97.5% and 99.6% of
samples. `norm += amplitude * damp` in both fields; the `clamp` every other exit
from `beltBand` already had, on the one that did not.

**The floor came down four levels and the cap got its headroom back.** With the
step gone, `surfaceDetailFloor` reports 10–16 across the zoo where it reported
13–17, Iapetus falling 16 → 12, and a whole-disk selection costs 380–862 patches
where it cost 420–1,008. `DEFAULT_MAX_PATCHES` stays 1,024 and that is now a
measurement rather than a hope: 862 is 84% of it, against 1,008 and 98% before —
768 would still bite, so the raise in the phase before this one was right for a
reason that survived the fix. `REQUESTS_PER_FRAME` and `MAX_CRATER_LEVELS` did
not move; the baseline reports "budget bit on 0 steps" on every body.

**The regression test measures continuity rather than steepness.** A large
adjacent jump is not a defect; what separates steep from discontinuous is
whether the gap closes as the two samples are brought together. `geology.test.ts`
finds the worst jump on a great circle, bisects sixty times to a sub-nanometer
separation, and asserts the gap went with it — 1 m bound against a 2.4 mm worst
survivor and a 590 m defect. Reintroducing the step fails it on Luna by three
orders of magnitude.

**And the same class of step, twice more, at plate boundaries.** `hypsometryBand`
blended a plate's base toward the average of it and its neighbor with a weight
that started at **0.5** rather than 0 — and `plate`/`neighbor` swap as you cross
the line, so half the difference between the two plates stood as a cliff:
**9,433.9 m on Proxima Centauri II, 46% of that world's whole relief budget**,
and 891.2 m on Earth. `beltBand` then read `plate.continental` and `plate.step`
where they flip while `edge` is _one_, which is a second 1,347.6 m step on Earth
— and the hypsometry blend was partly masking it, so correcting that alone made
Earth **worse**. Both go through one `acrossBoundary` helper now: the average is
the only combination of two plates that is symmetric under the swap, so weighting
from it at the line to the plate's own value in the interior is what makes a band
continuous. A boolean becomes a fraction on the way through, which is what a
passive margin actually is, and the volcanic arc fades over its own margin rather
than being gated on a bit that flips.

**What that does not fix, and the shape of what would.** `plateAt` returns the
second-nearest plate, and _which_ plate that is changes discontinuously along the
locus where the second and third nearest are equidistant — a network of curves
through every plate's interior, nowhere near an edge. `acrossBoundary` reads
`neighbor` by construction and inherits it: **1,532.3 m still stands on Proxima
Centauri II**, pinned in `geology.test.ts` rather than asserted away. It is the
same shape as the cube-corner problem `craters.ts` avoids, and the fix is the
same: a partition of unity over every plate, so no rank identity enters. Every
Sol body including Earth is continuous.

`TERRAIN_ALGORITHM` does not move. `origin/main` is on v1 and the branch already
carries the one bump to v2, so v2 has never described a shipped world: changing
what it means before it merges costs nothing, where a second bump would claim a
migration that never happened. One golden vector moves with it — the damped
`fbmField` — and the undamped fields, `gradientNoise3`, `latticeSeed` and both
`pcg` lanes are bit-identical, which is what says the change is in the divisor
rather than in the noise underneath it.

## The cost of a sample, and the two seams that were not boundaries (29 Aug 2026)

Five findings that all touch `elevationAt`'s inner loop, taken as one branch
because every one of them changes terrain or its cost and each change means
re-measuring the same numbers. The budget first, so that the correctness work
had something to spend.

**Three ways the loop paid for an answer it already had.** The sketch was
resolved through a string key of nine floats — built 4,761 times a patch to find
a value that could not have changed, 1.7 ms on an airless world and 2.5 on
Earth; a `WeakMap` in front of the string cache answers the repeats while the
string map goes on sharing an entry between two equal surfaces built separately,
which is the case the worker's per-task rebuild needs. Three bands each did
their own plate lookup and `convergence` was paid twice, for an answer that
depends on nothing but the direction. And the belt band generated seven octaves
of ridged fBm — in the analytic-derivative form on anything that erodes — and
then multiplied it by an `edge` of zero everywhere outside a tenth of a radian
of a boundary. Together: Luna 20.0 → 17.5 ms a patch, Miranda 12.3 → 9.0,
Proxima Centauri II 33.8 → 24.8.

A fourth was in the selection rather than the field. `terrainSelect`'s numeric
region key was gated at level 12 on the reasoning that `surfaceDetailFloor`
returned nothing deeper — and the band stack moved the floor to between twelve
and sixteen across the zoo, seventeen on the worst generated body, so every
whole-disk selection deeper than twelve took the string fallback the key exists
to avoid, 1.8 ms a pass. The span goes to 2²², which is
the deepest level whose `i` and `j` still fit inside a double's exact integers.

**A crater the walk cannot see arrives as a cliff rather than not at all.** The
3×3×3 neighborhood's docstring claimed it contained every crater whose support
reaches the sample. It did not, for two independent reasons. The ejecta reach is
1.3 cells, because `craterLadder` sizes a cell to the level's largest crater
diameter and that crater's radius is half a cell. And the lattice is cubes in ℝ³
while the field is a shell cutting through them, so a crater's center sits off
the sphere by up to the cell's own width along the radius, is indexed _there_,
and has its profile measured from its projection — a crater directly underfoot
can be indexed a cell away for no other reason. Walking the reach alone still
lost 34 m on Luna. The walk derives its own bounds per axis from both, which is
about five cells an axis against three, and `craterFieldWithin` exists so the
test can walk two cells wider and assert the two are _equal_.

**Which plate is second is a rank, and a rank has a seam where it changes.**
`plateAt` returned the nearest plate and the second-nearest, and the phase before
this one made the blend between them continuous across the line separating them.
It was. The field still had a kilometer of cliff in it, because the pair also
changes along the locus where the second and third nearest are equidistant — a
network of curves through every plate's interior, nowhere near an edge. Measured
either side of one on Proxima Centauri II: the same nearest plate, base 0.432,
with the second jumping from base 0.224 to −0.894 at a `boundary` of 5.72e-2.

A sample now carries every plate within a quarter-radian of the nearest and a
band reads a property as a normalized weighted average over all of them, so no
rank identity enters and continuity is by construction — the same argument the
crater lattice makes about the cube corner. `convergence` is weighted over
_pairs_, because a convergence taken from the nearest plate and whichever is
second inherits exactly the same seam, and near a triple junction it runs through
the ground the belt band is loudest on. Largest gap surviving sixty bisections,
over twenty-four great circles: **Earth 3,081 m → 1.3e-4, Proxima Centauri II
6,070 m → 4.8e-5.** It costs about a percent of a patch.

The weight is `(1 − s)/(1 + s)` and not the plain complement, which is the one
place this changes a world rather than a defect. It is what the two-plate blend
was already spending, so where only two plates are in range the field is
unchanged; with the complement, Earth's elevation histogram smears until Sarle's
coefficient falls to 0.553, under the 5/9 at which a distribution stops having
two modes. It reads 0.583 as shipped, against 0.76 before the partition — the
triple junctions are genuinely more blended now, and that is the honest picture
of ground where three plates meet.

**The bug that must not come back is the test that missed it.** `has no step in
it` walked one great circle per body and bisected onto its single largest jump.
On Earth that jump was a crater rim — genuinely steep, genuinely continuous —
while 3,081 m of plate seam sat elsewhere on the same arc, and the test passed.
A one-plate world cannot exercise the tectonic bands at all, which is how the
first round of these survived; a one-arc walk on a world that can is the second
half of the same blind spot. It now bisects the four largest jumps per arc and
sweeps sixteen arcs on the worlds with plates, and truncating the plate
neighborhood back to two fails it on Earth.

**What it costs, measured across the zoo.** A patch goes 26.6 → 32.3 ms on a
rocky airless world, 25.2 → 35.9 on Iapetus, 12.4 → **8.8** on Miranda, which has
no craters and therefore keeps the budget savings whole — and 49.9 → **37.3** on
a rocky atmosphered world, which is _cheaper_ than before the crater walk
widened. Two levers on the crater walk remain deliberately unspent: its radial
bound is the cube's full width where the worst case measured over six bodies is
1.36 of 1.73, and `EJECTA_REACH` is 2.6 where the published continuous ejecta
deposit is often mapped to 2.

**The gradient lattice was hashing with the wrong function, and it cost twice.**
`gradientAt` called `pcg3d`, which returns three lanes, and read one — eight
calls per `gradientNoise3` and seven to twelve octaves a sample, so V8 exhausts
its inlining budget across the eight sites and never scalar-replaces the object.
That was the cheap half. The expensive half is that `noise3` hashes with `hash3`,
so the two gradient lattices were _different fields_: `bands.ts` picks between
`ridged3` and `ridgedField` on whether a world erodes and says the two give the
same number, and they were separated by up to 1.25 on a band whose contract is
[-1, 1] — two worlds a pascal apart got unrelated mountain ranges rather than the
same ones slightly more worn. Sharing `hash3` makes the claim true (they agree to
twelve decimals now, and `field.test.ts` holds them there) and takes the whole
analytic-gradient path from 59.7 ms a patch to 37.3. `hash3` is _written out_
rather than called, because composing it with `mix32` is two levels deep at eight
sites and calling it costs 14 ms a patch — 51.8 against 37.3 — where the same
call in `noise.ts` costs nothing measurable.

**The erosion damping was a dead dial.** `fbmField` accumulated each octave's
gradient scaled by frequency but not by amplitude, so the sum grew as
`lacunarity^i` instead of `(lacunarity·gain)^i` and saturated after three
octaves whatever `erosion` was: measured octave weights of 0.813/0.156/0.027 at
`damping` 1 against 0.850/0.128/0.019 at 24, a 48× range moving the fundamental
by three points. Every atmosphered world was three octaves of fBm paying for
twelve. With the amplitude in, `norm` had to stop accumulating the _damped_
amplitude too — dividing by it renormalizes each sample back to full range, so
the damping got **rougher** as it rose (total variation 29.3 undamped, 30.6 at
1.2, 41.7 at 24) instead of smoother. Against the raw amplitude it falls the way
the name says: 29.3, 11.9, 2.5. `ridgedField` remaps `2r² − 1` per octave rather
than `·2 − 1` on the sum, which is identical undamped — `2·Σa·r²/Σa − 1 =
Σa·(2r² − 1)/Σa` — and attenuates toward the band's midpoint rather than toward
−1 when damped, which is the bias the damped divisor was there to fix. `erosion`
is `1.2·air^1.5` where it was `24·air^1.5`, because the old scale was calibrated
against a dial that had already stopped turning.

**And three latent defects the same review found, none of which had a live
trigger.** `surfaceDetailFloor`'s three-level quiet run counted sea-flattened
levels toward the run and gated only its last, so `floor = runStart` could answer
with a level whose quiet was the clamp — the exact failure the paragraph above it
says it prevents. `surveySites`' memo key never learned about the grammar, though
its derivation samples `elevationAt`, which reads twenty of its fields; the
grammar goes in whole now, which is complete by construction rather than a list
somebody maintains. And the geology card in `dossier.ts` re-derived which of the
three relief limits bound a body, when on any body with a `publishedRelief` none
of them ran — Earth's card read "limited by what the crust can hold up" over a
crust limit of 5,910 m against its 9.9 km. `reliefLimit` reports its own source
now, because ADR-0014 makes every row on that panel a claim about the place, and
a mechanism that did not run is the one kind of claim it may not make.

`TERRAIN_ALGORITHM` does not move, for the reason the entry above it gives:
`origin/main` is on v1, this branch already carries the one bump to v2, and v2
has never described a shipped world. That window closes when it merges.

## The disk strobed twice a second, and the cache had promised more than it held (29 Aug 2026)

Reported as terrain jitter on Luna under the Earthrise preset, two to three
times a second, arriving with the finest level. It reproduced on a 3840x2400
drawing buffer and not at all on 1600x900, which is what made it read as a
rendering defect: the same body, the same stance, the same seed, and a strobe
that followed the display.

It was `GEOMETRY_CACHE`, sized from the wrong set. The constant was
`DEFAULT_MAX_PATCHES + 128` and its docstring said "only drawn patches get
geometry, so the ceiling is the selection itself plus enough slack" — but the
streamer does not hold the drawn set. `#build` takes the drawn set _and_ the
rung below it, and `#evict` keeps whatever the frame requested: the drawn set,
the starved children, and the whole pyramid under the ideal selection. A
quadtree's ancestors are a third again as many as its leaves, so that keep set
floors at ~1.33x the selection cap before the starved rung is counted. Measured
at Earthrise: **one frame's request list named 1,323 distinct regions against a
cap of 1,152**, with 98 held meshes outside the keep set and therefore always
available as victims.

So the streamer ran a treadmill. Four patches built a frame, four dropped that
it had wanted a moment earlier, `starved` sitting at ~70 instead of falling to
zero, and `buildPatch` on every frame forever — 267 samples at a 16.9 ms median
gap over a 4.3 s profile, which is the tell: a converged streamer builds
nothing. Every twenty-sixth frame the rotation took a patch the traversal was
refining through, `ready` returned false, the walk stopped ten nodes in instead
of 1,138, and the disk drew **four patches at level 1 where the frame before had
760 at level 7**. A Chrome trace of the deployed preview carries it frame by
frame: the frame either side of the collapse differs by **zero pixels** — the
scene is perfectly static — and the collapse frame differs from both by 30,050,
of which 17,391 are ground, at **2.29 Hz**. On screen every crater flattens to a
blank shell for one frame, twice a second.

The fix is `DEFAULT_MAX_PATCHES * 2`, and the first thing written about it here
was wrong: that the keep set is bounded by the selection cap and not by the
viewport, "measured 1,232 to 1,327 at both 3840x2400 and 5120x2880". Both
measurements were taken at Earthrise, **which is a hover** — and at a hover
`#lookAhead` collapses to the present, so the drawn selection and the requested
one are the same set and the keep set really is just one pyramid. Let the camera
move and they are two independently capped selections whose union grows with
both the buffer and the ground-track speed: 957 regions at a hover over
1600x900, 1,824 at a 20 km lead over 5120x2880, on Ganymede and Triton at 500 m.
So twice the cap is a number that clears everything measured with about 11% to
spare, not a bound anything proves — and the old cap of 1,152 was under the keep
set at 1600x900 too, on any camera that was moving. It is a ceiling rather than
an allocation, so the sizes that already fit pay nothing; full it is 416 MB. At 3840x2400 the streamer
now converges to 1,597 resident and **901 patches drawn against the 760 it
managed while thrashing**: correcting the cache made the picture both stable and
deeper, because a treadmill spends its build budget re-making ground it already
had.

`FIELD_CACHE` above it has carried this argument since the 3x3 window — "a cache
smaller than the working set does not degrade, it oscillates" — and the geometry
cache never got it. What hid the second case is that nothing reported it:
refinement gates on geometry, not on the heightfield, so `cached` sat at its
steady 1,421 and said nothing was wrong while the cache under it strobed.
`ir.terrain()` reports `geometry` beside `cached` now, and it was the counter
that ended the search — pinned at exactly 1,152, which is the signature
`FIELD_CACHE`'s own comment describes.

## The ground stops being a color and becomes a face (29 Aug 2026)

Phase 3 of [the terrain plan](design/plans/terrain.md), recorded in
[ADR-0020](docs/adr/0020-the-face.md). Terrain had one flat color under the
scene's ambient light — survivable while the streamed set was nine patches, and
not survivable once the quadtree draws the whole disk, because the ground is
then the picture of the planet.

**The split is by who can answer.** Latitude is the direction against the spin
axis, altitude is the radius and slope is the normal against the radial: a
fragment has all three for free. What a shader cannot derive is the body's past,
and that is four bytes a vertex — impact-fresh material, flood basalt, where the
crust sits on the body's own compositional ramp, condensed volatiles. Eight bits
a channel because every one is a fraction read through a splat weight. It morphs
with the geometry, bit-exactly, for the same reason the normal does.

**Rays are a short list rather than a wider walk.** Tycho's reach thirty-five of
its own radii where its apron reaches 2.6, and a lattice walk that wide is
hundreds of cells a sample. `rayCraters` enumerates the coarse rungs once per
body and keeps the youngest sixteen, reading every field back from the same two
hashes the height walk reads — so a ray system is centered on a bowl the field
actually digs. The test silences every other rung to say so, because comparing
the whole field against itself cannot: a fresh 60 km crater on the inward slope
of a 700 km basin reads _higher_ than the ground beside it, and four of Luna's
sixteen do.

**A mapped body's ground wears its published map.** The archive's photograph is
the truth about large-scale albedo and it is also what the approach view is
already drawing, so on those bodies the palette holds pure ratios, the material
multiplies the two, and the cover's invented channels switch off — the maria and
the ray systems are in the photograph, and a second set on top of them is two
disagreeing planets in one frame.

Numbers that settled things.

- **`BodyAppearance.color` means two different things and they differ by a
  factor of six.** A tint where there is a map, a color where there is not — so
  on Luna it is (1, 1, 1). Read as a reflectance it made lunar regolith 0.88
  against a published 0.136 and the lit side blew out to a white disk. Anchored
  properly, Luna is 0.136 with its mare at 0.073 against a measured 0.07.
- **The reflectance ceiling belongs on the reference, not on each deposit.**
  Enceladus reflects 1.375 at full phase; clamped deposit by deposit, its
  bedrock, its mantle and its ice all landed on 0.88 together and the moon had
  no contrast anywhere.
- **Three terms had to be matched before the two halves of a descent agreed**,
  and each was found by measuring across the eight-pixel gate rather than by
  reading the code. **Skylight added beside the direct beam** rather than taken
  out of it: 15% brighter than the photograph of the same planet on Mars.
  **The aerial veil**, which `render/planet.ts` carries because the atmosphere
  shell is a back-side sphere and only survives the depth test _outside_ the
  silhouette — so everything the air does in front of the ground has to happen
  in the surface material, and the terrain is inside the silhouette too: 48% on
  Earth, and a blue planet whose coastlines were in the wrong places. And **the
  deposits' own brightness on a body that has a map**: halved it was still 9% on
  Mars, almost all of it evaporite lifting ground the photograph had already
  drawn pale. Where a photograph exists it supplies the albedo outright; the
  deposits keep the roughness, the grain and the bump, which no map at ten
  kilometers a texel has an opinion on. With all three, the gate is 3.1% on Mars
  and 1.5% on Earth and the frames are the same picture.
- **An ocean is an invented channel too.** The generated field and the archive's
  photograph disagree about where Earth's land is — that disagreement _is_ the
  mapped-body carve-out — so painting deep ocean wherever the _generated_ sea
  datum said water goes put open sea over the map's continents. The override is
  gated on `invented`, like the maria and the rays.
- **The soft-limited crater sum carries no information about basins.** `tanh` at
  a raw sum several ceilings deep is within 2% of its asymptote over half of
  Luna, and reading the mare off it flooded 49% of the Moon. Read raw and
  thresholded at two and five ceilings, and gated by a _dipole_ rather than a
  noise — a noise spreads its power over several degrees and gives a body basalt
  in patches, where the measurement is 31% of the near side against 2% of the
  far — Luna comes out at 10.8% mare with the flooded directions averaging 0.61
  of a unit vector, where a hemisphere would be 0.5.
- **The cover costs 0.55 to 1.0 ms a patch** against 8.2 to 36.9 before.

### Four float32 defects, all of them the same defect

Reported as a coastline warping several times a second at two kilometers over an
island chain, and it was arithmetic in four places.

**Altitude was a difference of two planetary radii.** Both terms are 6.4 × 10⁶
on Earth where one float32 step is half a meter, so the water test — a band four
meters wide — read a quantized value, and the CDLOD morph walks `local` across
those steps every frame. `(2(a·l) + l·l)/(|p| + |a|)` is the same number and
never lets the large numbers meet; `anchorAltitude` carries the last half-meter,
measured in float64 against the same rounded vector the uniform holds, because a
constant offset per patch is a grid of rectangles across a flat sea.

**The map's UV gradient came from that same quantized position**, so the mip
level changed at every patch boundary. It is analytic now, from the tangential
part of a precise step — which also deletes the wrap hack, because the longitude
jumps by a whole turn along one meridian and its rate of change does not.

**The detail fade was a screen-space derivative.** `local` is linear across a
triangle, so `dFdx(local)` is constant over the whole triangle; at two
kilometers up, where one far cell covers a hundred pixels, the fade stepped per
polygon and the plain drew as flat-toned quadrilaterals. Distance times the
lens's own pixel angle is continuous, and it is the same lens the selection
refined against.

**And the bump normalized its position derivatives**, which is right for a
dimensionless texture difference and wrong for a height in meters: `det` stayed
per-triangle constant while `dH` grew with the footprint, so the bump
strengthened with distance and stepped at every edge.

Two more came out of the same look. The evaporite's "low ground" ran to a fifth
of the relief budget — 2.5 km on Earth — so every flat hectare on the planet was
a salt flat; it is 40 to 500 m above the shoreline now, and an ocean is excluded
outright, because an ocean _is_ the flattest lowest ground on a body and without
the gate Earth's sea surface came out as playa at 2.4 times the reference with a
white sheet of water under it. And a deposit's own brightness is halved where a
photograph already carries it.

### Two more the audit found, and a constant that had drifted from its own fit

**The ray filaments entered at full strength at their own gate.** The same class
`craterProfile` records above it, and the same shape: a term whose value does
not reach zero at its boundary appears there rather than beginning there. The
filament threshold is cleared on about a third of azimuths at 1.2 crater radii,
so crossing that radius stepped the brightness by 0.30 on Luna's ray craters and
0.57 on Mars's, against a p99.9 adjacent-sample step of 3 × 10⁻⁷ just outside.
It drew as a scalloped bright ring — a thirty-kilometer circle around a
fifty-kilometer crater — on every mapless body, which is nearly all of them.
Faded in across 0.4 radii, the step is 1 × 10⁻⁷, which is the probe's own
epsilon. `cover.test.ts` holds it, and it goes red with the fade removed.

The probe has a trap worth writing down: offsetting by `angularRadius · t` in
the tangent plane and normalizing gives `atan(span)/angularRadius`, which on a
50 km lunar crater is t = 1.19998. A tight scan either side of 1.2 then lands
entirely on one side and reports a step of exactly zero. The great-circle
rotation is the one that sees it.

**`GREENHOUSE_GAIN` was falsified by its own docstring.** The fit claims Mars,
Earth and Venus at 210, 288 and 737 K; at 0.0076 it produced 213, 296 and 913 —
Venus 24% high. At 0.0054 it produces 213, 286 and 739. No consumer noticed,
because every one of them only asks whether the ground is above 170 K or below
450, but a docstring that says "fitted" is arithmetic and this one was not.

**And capability check 10 was comparing half of what it claimed.** The heightfield
task transfers a cover beside the elevations and the check looped over the
elevations alone, so a worker whose sketch had diverged would have passed it and
drawn a different planet through an identical heightfield. It compares all
16,900 cover bytes now.

### What did not land, stated rather than dropped

- **No orbital albedo bake.** A generated body's sphere is still a flat tint
  while its ground has maria, rays and caps, so the far half of a descent is the
  one half that does not agree. A mapped body has no such gap. It needs a worker
  task, a cube texture with a slot allocator, and a second consumer in
  `render/planet.ts`.
- **No hex-tiling and no triplanar**, which § 2 of the plan specifies. Both
  answer questions an authored material set asks — a period to break, a
  projection to choose — and there are no authored textures. The detail is
  gradient noise on the body-fixed position, which has neither. The seam is the
  detail field in `render/terrain.ts`.
- **Deposits chosen from the mesh step at a level boundary.** Two patches
  covering adjacent ground at different levels report different slopes for it,
  so a weight read off the normal steps by about 4% of the drawn value on
  Earth's coastal plain. Widening the flatness bands to reach the angle of
  repose takes near-flat ground out of the transition and does not account for
  all of it; the footprint, the map gradient and the altitude were each isolated
  after their fixes and come back smooth on a fresh browser, so it is none of
  those three. The fix is for the deposits to read the canonical field instead
  of the mesh, which means more channels on the cover.
- **Shading terrain with a real light exposes the mesh's own normals.** The
  selection refines to about a pixel of error by design, so a low sun on
  saturated ground aliases where a flat ambient fill could not show it. At
  device pixel ratio 2 the same frame is clean.

## The ground goes below the field the ship lands on (30 Aug 2026)

Phase 4 of [the terrain plan](design/plans/terrain.md), recorded in
[ADR-0021](docs/adr/0021-the-ground.md). The ground at a two-meter stance was a
plane, and the reason is arithmetic rather than taste.

**The floor could not have moved, and the loop is closed.**
`surfaceDetailFloor` refines while one grid cell's middle differs from the
bilinear of its corners by more than `TERRAIN_DETAIL_TOLERANCE`, and that
tolerance _is_ `CANONICAL_AMPLITUDE_FLOOR` — deliberately, so the level past
which refinement stops buying detail is the level past which the field stops
having any. So a term bounded by half a meter cannot deepen the floor by one
level however fine its wavelength, and "detail below the canonical floor" read as
"amplitude under the floor too" is a field the mesh will never go and get. An
sub-floor crater band cuts up to 0.8 m, and that is what buys the levels.

The split is now two functions and a published number. `groundElevation` is the
contact test, the saves and the survey sites; `drawnElevation` is the mesh, the
material and the camera that composes a picture of them; and
`drawnDivergence` is **1.25 m**, by construction rather than by measurement —
`softLimit` is asymptotic to `MICRO_CRATER_CEILING` and the grit is a normalized
fBm. Nothing is versioned, because nothing canonical moved.

- **The floor goes 15/16/12/10 → 19/17/14/12 across the zoo**, which is cells of
  **0.35, 0.87, 1.10 and 1.41 m** against 5.54, 1.75, 4.40 and 5.66. That is
  "levels to ~1 m spacing", measured.
- **A patch costs 6 to 15 ms more** — 43.4 / 43.2 / 49.8 / 21.6 ms against
  32.5 / 37.2 / 35.0 / 8.7 — because the tail is four more rungs of the crater
  walk, and the walk is most of a patch. Measured with nothing else on the
  machine; the same command with Chrome up reads 79 to 84 and says nothing,
  which is the trap the Phase 3 entry already records and which caught this one
  too.
- **A whole-disk selection peaks at 1,077 patches** against 862, so
  `DEFAULT_MAX_PATCHES` is 1,280 and the corner case is 303 MB of vertex buffers
  — a patch is 237 KB, because it carries **two** four-byte cover attributes, its
  own and its morph target's, and the constant's own arithmetic counted one.
- **The ground measures 12.3° of RMS slope at a one-meter baseline on Luna,
  8.4° on Mars and 15.6° on Mercury**, against a published 5–20° for lunar
  regolith and the MER landing sites — and against **0.2° on Luna canonically**,
  which is what a flat plane measures. The first attempt was 1.6 m of ceiling
  and drew as broken glass at 21°; halving it is the statement that a
  _saturated_ population is in equilibrium and its members destroy each other,
  so the net relief is not the depth of one fresh crater.

### What the browser says

A two-meter stance on Luna, at the flight lens over 1600×900: **level 17, 895
patches, 7.33 M triangles**, and every counter a fixed point over 240 consecutive
frames — `cached` and `geometry` both 1,274 against caps of 3,840 and 2,560,
`starved` zero, `saturated` false. At 1920×1200 over a device pixel ratio of 2 —
the window that found the Phase 3 strobe — it reaches **level 17, 1,106 patches
and 9.06 M triangles**, and 120 consecutive frames are again identical. The
geometry cache is not the binding constraint at either size, which is what
`DEFAULT_MAX_PATCHES` at 1,280 was raised to buy.

**What is binding is generation.** The retina stance had not converged after
sixty seconds — level 15, 128 in flight, 17 starved — and had after a hundred
and eighty. 1,562 patches at 43 ms is 67 s of single-core work and the pool does
not turn that into 17, which is the Phase 5 argument arriving as a wall-clock
number rather than as a projection.

### The rungs are numbered from a fixed base, and `young` does not enter them

Continuing the canonical ladder needs a largest crater to count down from, and
`grammar.largestCrater` is zero on every surface `young` deletes — Miranda,
Enceladus, Europa, three of the most interesting places to stand. Anchored at
`MICRO_RUNG_BASE` instead, the tail is a property of the body's size and air
alone, its hashes cannot collide with any canonical rung, and Miranda's floor
moves two levels rather than none.

`young` is left out on its own argument: a resurfacing event deletes a crater
population, and retention at a meter is geologically instantaneous, so the moon
paved last week is saturated at a meter by the afternoon. Air enters harder
instead, because an atmosphere screens the small impactor and then fills the
hole in — `(1 − air)⁴` orders Luna 1, Mars 0.14, Earth 0.012, Venus 0. A world
with Earth's air keeps its canonical floor and gets its meter scale from the
scatter and the grain band, which is the right answer rather than a gap.

### A millimeter that differed between two patches

`2 − 2 cos θ` out of one dot product is how `craters.ts` measures the distance
from a sample to a crater, and it cancels. At the canonical ladder's finest rung
θ is about 2 × 10⁻⁴ and the subtraction costs seven significant figures, which
leaves the height exact to a nanometer. Three decades further down it is not
fine: a one-meter crater on a 1,700 km body subtends 3 × 10⁻⁷, so the expression
is 4 × 10⁻¹⁴ against a float64 ulp of 2 × 10⁻¹⁶ — half a percent, which is a
millimeter on the crater's own depth and, worse, a millimeter that **differs
between two patches that computed the same direction by different routes**. The
sum of squared component differences is the same number with nothing canceling
and costs two divides a crater. `ChordForm` is the parameter; the canonical
ladder keeps the cheap form deliberately, because changing it would move
`elevationAt` in its last bits on every body.

### Rocks are addresses, and they wear the ground's material

`regionScatter` answers "does `r:…/o:837` hold a rock" with a hash — 1,024
candidate slots over a 256 m region, one rock per 64 m² at saturation, gated by
the cover the vertex already carries. `slots` is a half-open range because
resolving one candidate is a field sample and a whole region is 2.6 to 5.8 ms
across the zoo; the streamer takes it 128 slots a frame — 0.31 to 0.72 ms — and a
region is drawn only once it is whole.

They are drawn by **the terrain material itself**, not a second one. Three's node
material inserts the instancing before `positionNode` runs — `instancedMesh(
object )` assigns into `positionLocal` and `normalLocal` — so the graph reads the
instanced position and every term it derives is right for the rock rather than
for the field's anchor. A rock therefore comes out bedrock on its steep faces and
regolith on its top, in the palette of the ground it lies on, by the same slope
term that decides the ground.

Two things this cost, both worth remembering.
**Every rock was inside out, and three quarters of them were underground.**
Both found by `/code-review max --fix` after this had already opened, and both
invisible to every test that existed. The instance basis `(east, up, north)` is
_left_-handed — `north` is `up × east`, so `east × up` is `−north` — and three
columns in that order are a reflection with determinant `−sx·sy·sz`. The
terrain material never sets `.side`, so front-face culling applies, and Three
flips `frontFace` only on the _object's_ `matrixWorld` determinant, never the
per-instance matrix: every rock drew its far shell through the hole where its
near one was culled. `scatterRender.test.ts` asserts exactly that invariant one
object up, about the shapes rather than the instances.

And `sink` is a fraction of the rock spent against `rock.radius`, which is half
its _longest_ dimension while it is drawn 0.62 to 0.82 of that tall — so the
median rock sat entirely below the surface. `rockRise` is the drawn half-extent
now and the seat, the sink and the instance scale all read it. The fixed
twelve-centimeter seat then buried the small end on its own, because it is
taller than a 25 cm rock's own 17 cm of stand: **0 buried across 14,727 rocks
against 3,588 before**, in every size class.

**Two attribute names may not share one `BufferAttribute` object.** The backend
keys its GPU buffer on the object the geometry hands back, so one object under
two names is one buffer at two shader locations and the whole pipeline fails to
build — reported as `[Invalid ShaderModule "fragment"] is invalid due to a
previous error`, with the real message on the channel the page console does not
carry and the canvas never presenting. Isolated by un-aliasing the two
vertex-rate attributes and leaving the instanced pair aliased, which builds.
**And `warmCompile` swallows its rejection**, so the warm-up dummy failing the
same way was invisible until the real draw hit the same wall.

### The band between a mesh cell and a pixel

A patch at the detail floor is 0.35 to 1.41 m a cell, and standing at two meters
one of those cells is two hundred display pixels across. `MICRO_METERS` is a
seven-meter octave and there was nothing under it, so the near ground drew as a
smooth swell. The grain band is 0.7 m down to 9 cm at about fifteen degrees of
slope, which is what lunar regolith measures at centimeter baselines.

Its domain is the interesting part. `positionLocal` is patch-local, so a noise on
it jumps phase at every patch edge — invisible at seven meters of wavelength and
a straight line across the ground at seventy centimeters. The body-fixed position
is continuous and useless: 1.7 × 10⁶ on Luna, where float32 resolves 0.1 m and
quantizes a nine-centimeter octave out of existence. So the anchor is reduced
modulo `GRAIN_PERIOD` wavelengths **in float64 on the CPU** and the noise is
periodic over it — exact, continuous across every boundary, and repeating every
45 m of ground, which is more than the band survives to. It is written out rather
than taken from `mx_*` because periodicity is the one property none of the
built-ins has.

### What did not land, stated rather than dropped

- **The canonical crater ladder is still capped at eleven halvings**, so a body
  whose largest basin is 2,170 km has canonical craters down to 2.1 km and then
  nothing until the tail starts at eight meters. Measured, raising it to fourteen
  moves the detail floor by 0 to 2 levels and costs 13% a patch — it works, and
  it moves the field the contact test integrates, which is terrain algorithm v3
  and every save's landed hull. The plan spends that bump once and this is not
  the phase.
- **A rock's foot is the field and the ground under it is a triangulation of the
  same field.** They differ by the mesh's own interpolation error over one cell:
  3 to 9 cm in the mean at the detail floor and up to 0.70 m at the worst cell on
  the body with the coarsest floor. `MESH_SEAT` buries every rock twelve
  centimeters to cover the mean; the tail is a small rock on an atmosphered world
  standing a little proud. The fix is for the rock to read the mesh instead of
  the field, which is the same change the deposits want.
- **Scatter has no collision.** A rock is presentational until on-foot arrives,
  and the contact test does not know it exists — the same split the tail makes.
- **A rock reads as a silhouette under a high sun and correctly under a low
  one**, and the cause is not the palette: on a mapped body every deposit's
  ratio is exactly 1.000, so a rock's color is the ground's color and the
  difference is entirely in the shading. The suspect is the bump. Its height
  field is the grain band on `local`, and across a rock `local` changes by the
  rock's own width over a handful of pixels — far above the band's Nyquist rate
  — while `grainFade` keys on the _footprint_, which is the same for a rock and
  for the ground behind it. So the fade cannot switch it off and the
  perturbation swamps the rock's true normal; at a low sun the ground is dark
  and any normal reads plausibly, at a high sun the ground saturates and the
  rock reads as noise. **That is a suspect rather than a measurement** — a TSL
  graph cannot be evaluated in Node, so it is settled on a GPU or not at all,
  and it is not settled. The rocks are placed, solid and correctly oriented,
  which is what this phase claims; their photometry is the next thing to look
  at, and the material has no channel left to tell a rock from the ground with.
- **Iapetus at a two-meter stance draws a smooth white sheet**, and it does so on
  `origin/main` too: a flat icy plain at the reflectance ceiling under a high sun
  has no contrast anywhere, so the terrain is there and unreadable. It is not
  this phase's regression and it is not this phase's fix; the plate set moved to
  Luna, where the archive's photograph supplies the contrast.
- **`[Invalid ShaderModule "fragment"]` is printed at boot on `main` as well.**
  Reproduced on `origin/main` at the same site before any of this landed. Nothing
  visible fails with it; it is a thread to pull separately.

## The six instruments get the axis they were missing (30 Aug 2026)

[ADR-0022](docs/adr/0022-the-timeline.md) carries the decisions. What belongs here is
the measurements, and the three things the instrument found on the days it was
built.

**`performance.now()` in this app steps in exactly 100 µs, and it reshaped the
design.** `crossOriginIsolated` is false — nothing sets COOP/COEP, and
`frameMetrics.usedHeapMb` reading `performance.memory` is the other
confirmation — so Chrome coarsens the clock. Two hundred thousand consecutive
reads produced **two** distinct deltas, both 100.00 µs; a busy-wait of 40 µs
reads back as 100 µs and so does one of 90 µs. Terrain selection is documented
at 40–90 µs, so a span over it would have quantized to a single tick and lied by
up to 2.5×.

The answer was not to drop the span. It was **one clock read per boundary rather
than a pair per span**, so the phases _tile_ the engine step and the
quantization error redistributes between neighbors instead of accumulating.
Measured: the eight Engine phases sum to 271.4 ms against an `engine` total of
272.1 ms — 99.7% — and the five Terrain phases to 3.920 ms against
`Engine/terrain` at 3.921 ms. The consequence to keep is that a short phase is
honest **in the mean and not in the instant**: over a 240-frame window the
rounding is unbiased and the mean is good to well under a microsecond, but one
bar is not a reading.

**Terrain selection is 40–90 µs from orbit and 2.7 ms on a summit.** Standing on
Earth's summit site with a nine-level selection visiting 446 nodes,
`terrain.select` was **2.733 ms of a 4.461 ms engine step** — 61% of everything the
engine did, and 30–68× the figure `terrainStreamer.ts` had carried since it was
written. Both numbers are real; the comment now says which is which. This is the
same lesson Earthrise taught about keep sets, arriving from a different
direction: a figure measured at one operating point is a figure about that
point.

`terrain.request` and `terrain.evict` were briefly folded into one entry on the
assumption they were sub-resolution bookkeeping. The summit measurement
falsified it within the hour at 0.916 ms, and they are two entries again.

**A heightfield waits 2.94 s in the queue and then runs for 83 ms.** On arrival
at that summit, over 112 jobs: `queue` at 2937.75 ms mean and `run` at 83.45 ms,
with `PoolStats` corroborating — 124 queued, four workers, none idle. The pool's
header has always named the distinction ("slow tasks want optimization, a deep
queue wants more workers or fewer requests"); both numbers existed and there was
nowhere to see that one of them was three seconds. Per thread the four workers
took 52 jobs each at 53.38, 53.58, 53.68 and 53.94 ms mean, which is a balanced
pool and was also unstatable before.

**The whole preload and warm-up census runs twice on a cold boot.** 1798 ms,
then 920 ms 4.5 s later. Not StrictMode, which was the obvious guess and the
wrong one: the log says `canvas never presented despite nudges; rebuilding the
renderer`, and rebuilding the renderer re-runs the warm-up. It is the
presentation watchdog's documented recovery path, and the timeline is the first
instrument that could show it as a _shape_ — the panel does not exist yet at
boot, and the log is two identical sentences four seconds apart with nothing
relating them.

**The entry costs, measured rather than taken from Chrome's documentation.**
Against a 7.0 ns/iteration empty loop over 200,000 iterations, in Chrome, landed
on Earth: `console.timeStamp(label, start, end, track, group, color)` at
**46.5 ns** and `performance.measure` with a devtools detail at **988.5 ns**.
Net of the loop, ~40 ns and ~981 ns. At the ~22 entries a frame this emits,
`trace` costs 0.87 µs a frame — 0.005% of the 16.6 ms budget — and `full` costs
21.6 µs, 0.13%. The 25:1 ratio is the whole argument for two levels. Measured
with no DevTools recording active, which is the case that decides whether
turning `trace` on costs anything; under a live recording it will be higher.

**Retention is real and it is not only ours.** Three seconds at `full` retained
8,394 of this project's entries — and **338,065 of React DevTools'** in the same
timeline. That is why nothing here ever calls `performance.clearMarks()` or
`clearMeasures()` bare, and why the drain clears by name and by kind: `clearMarks`
does not remove a measure, so a drain calling one of them leaves half of what it
emitted. The sink's own ceiling is 250,000, which at the measured ~2,800 entries
a second is about ninety seconds — longer than any profile window, shorter than a
session somebody walked away from.

**A share of frame time is undefined for concurrent spans**, and it printed
**58,767%** before that was noticed. Worker queue waits overlap each other and
the frames they cross, so the ratio is arithmetically true and describes nothing.
`summarizeProfile` now detects the overlap empirically, per span, and prints an
em dash — empirically rather than by a list of track names, so a track added
later classifies itself.

**Two defects the tests found, both worth not reintroducing.**

`console.timeStamp` is not a function in this Node context, and the sink threw
through a `GameEngine` — a crash in a debugging aid, which is worse than the aid
being absent. It is bound once behind a `typeof` now. The trap is that this
guard and the _extension_ guard look like one question and are two: whether the
method exists is a `typeof`, and whether it accepts the four track arguments has
no query at all, which is why the level is the gate.

`timingInert.test.ts` took two attempts to become non-vacuous, and the first
attempt is the instructive one. Attaching a recording sink and leaving the level
`off` proves nothing — a sink _is_ what `on` means, so attaching one opens every
guard and the entries arrive correctly. The observable that means something is
the count of `performance.now` calls: **exactly 240 over 120 frames**, which is
the two reads `GameEngine.frame` already made before any of this existed. An
equality rather than a bound, because the claim is that the instrumented build
and the uninstrumented one do identical work. Checked against a clock read moved
one line outside its guard: 1200 instead of 240.

**What the trace event actually looks like**, because it is not guessable and
the answer belongs somewhere findable. An extended `console.timeStamp` lands as
a single _instant_ event carrying its own interval —
`cat: 'devtools.timeline'`, `name: 'TimeStamp'`, `ph: 'I'`, with
`args.data: { name, message, start, end, track, trackGroup, color }` — and
`start`/`end` are **microseconds on the trace's monotonic clock**, not the page's
`performance.now()` milliseconds. `performance.measure` lands separately under
`blink.user_timing` as a `b`/`e` pair joined by `id2.local` with the payload in
`args.detail` as a JSON string, which is where React's own tracks live.

That trace also settled the one claim the page structurally cannot check. Two
attempts to attach to a worker thread over CDP both hung; the trace answered it
for free — the `Tasks` track appears on **four distinct `tid`s**, one per worker,
while Engine, Terrain and Render share the main thread's. The level crossed the
worker boundary, the worker's own sink attached, and each side timed and emitted
against its own `timeOrigin`.

Finally, a figure **not** to quote: the `navigation to first light` entry read
8588 ms on the run that verified it. That is what the driver's occluded Chrome
waits while the presentation watchdog gives up twice, on a Vite dev server
transforming modules. The entry is verified; the number is about that window and
not about a player.

## The frame stops rebuilding what has not moved (30 Aug 2026)

The verifying pass over [perf and perf-2](design/plans/perf.md), since
consolidated into one plan of what is left. What is worth keeping here is what
the fixes had in common and the two instruments that were lying.

**Four of the five frame fixes are one shape: a rebuild key that mixes two
invalidation sources, so the cheap half pays the expensive half's cadence.**
The starfield rewrote twenty thousand stars whenever `origin.generation` moved
— every 4,096 m, which is every ninth frame in Earth orbit — for a buffer of
_directions_, which translation does not change. It is gated on parallax now:
the survey's identity, the origin's orientation and anchor exactly, and its
position within 1e-5 of the nearest star's distance. That star is the system's
own sun at ~1 AU, so the budget in orbit is ~1,500 km. `Render/starfield` in
the planetarium at Earth: 0.48 ms mean and 1.7 max, to 0.00 and 0.10.

`#maybeTraceOrbits` re-solved ninety-seven Kepler steps for every body in every
loaded system whenever the _focus_ changed, because the sampling and the scope
filter shared one key — 18.4 ms on a Sol retarget, 22.2 on a Proxima one, 12.3
on every planetarium mount. Split, with the path's anchor making it legal: four
retargets in one profile window leave `Engine/orbits` at 0.20 ms max. What does
age is the phase, since the sweep starts at the body's own eccentric anomaly,
and a full ellipse looks the same wherever it is cut.

`balance` rebuilt a depth map over the whole node list in each of its passes. A
summit selection settles in seven and the first is the only large one — the
passes split 72, 29, 12, 10, 5, 2 and 0 nodes, so six of them walked nine
hundred ancestor chains to find at most twenty-nine splits. Depth is monotone,
so the map is carried: 0.777 to 0.612 ms a walk with the selection
byte-identical. Two further ideas were measured and declined, which is the more
useful half — skipping the ring probe for nodes within one level of the deepest
is exact and worth 8%, because a summit selection is flat across levels
(5:8 6:60 7:75 8:75 9:75 10:80 11:60 12:64 13:55 14:32 15:16) and only 48 of
600 qualify; driving each pass from a recheck set costs more key arithmetic
than the eight probes it saves at those pass sizes.

And `snapshot()` formatted every body's address four times a frame — once for
the field, once through `bodyFrameId`, and twice inside a ternary that spelled
`bf:${formatAddress(…)}` on both arms. Sol is 129 bodies: over 30,000 formats
and 23,000 template strings a second, on the one path every operating point
pays. Memoized on the address object, in a `WeakMap` because a region address
is built fresh per call and a `Map` would be a leak with a per-patch growth
rate.

**Forgetting an answer is not retiring the work.** `TerrainStreamer.#epoch`
discarded heightfields that outlived their view; the jobs behind them ran to
completion, so a departure left up to 128 of them queued ahead of everything
the next view wanted. `#inFlight` holds the `JobHandle` now and `clear()`
cancels it. Landed on Mars and then looking away: queued 124 to 0 within 60 ms,
at a 264 ms mean run — 33 seconds of worker time not spent. At the cap all but
`poolSize()` of the window are still in the pool's queue, where canceling is a
splice and the work never happens.

**The pool ceiling was four on a ten-core machine and nothing had measured it.**
`IN_FLIGHT_CAP` over `poolSize()` times the run time _is_ the queue, so the only
question was whether extra workers dilate each job by more than the parallelism
buys. On an M5, landing on Mars and converging twenty seconds: four workers is
30.4 jobs/s at a 129 ms mean run and 4,037 ms of queue, reaching drawn level 10;
eight is 41.6 jobs/s at 187 ms and 2,876 ms, reaching level 13. Runs dilate 45%
and it is not close. The frame does not pay — 16.67 ms mean and 23.3 p95 at
four against 16.71 and 19.3 at eight. The ceiling is eight and `?workers=N`
re-runs the table anywhere.

**The rig was measuring itself, and it was doing it twice over.** The
presentation watchdog decides whether the canvas has ever presented by reading
the bitmap back, and defers while `document.visibilityState` is not `visible`,
because an occluded window legitimately never presents. CDP focus emulation —
which is what makes an occluded Chrome run animation frames at all — reports
`visible` for a window that is still behind everything else. Probed directly in
the rig: `visibilityState` visible, `hasFocus()` true, and all four readback
strips pure transparent black, alpha included, on a renderer that was drawing
fine. So the gate opened, the ladder exhausted, and the canvas was remounted on
every automated boot. That cost a second full preload and warm-up census 4.5 s
after the first — about 6.5 s of a 10.2 s `navigation to first light` — and it
also brought the drawing buffer back at 3200×1800 for a rig asking for 1600×900
at DPR 1, because `useDevicePixelRatio`'s media query does not re-fire under
emulation. **Terrain selection is measured in display pixels, so every terrain
figure taken after a rebuild in this rig was a retina figure wearing a
default-window label.** `?presentation=occluded` tells the page its probe is
unreadable rather than black; the watchdog stands down and releases the boot
cover, which is the exhausted rung minus the four samples, two nudges and the
remount. Boot: `renderer ready` 9.1 to 5.2 s, and a clean Boot track for the
first time — first light 4,302 ms, preload 1,843 of which `warming surface
maps` is 1,569, one census rather than two.

The remount also produced an uncaught `TypeError: Cannot read properties of
undefined (reading 'usedTimes')` on every boot, from Three's `Nodes.delete`,
which decrements `nodeBuilderState.usedTimes` without checking there is one —
and there is not, for a render object the renderer created but never built a
pipeline for, which is the ordinary state of a scene that has never presented.
It is Three's bug and nothing this side can prevent. What this side controls is
what the throw takes with it: uncaught it aborted the cleanup loop, so every
visual after the first was left with its materials undisposed on exactly the
path whose purpose is to rebuild them.

**And the clock had been paused by the harness verb that measures it.**
`CutsceneSession.sample()` runs on the engine store's sampler, which is
session-wide and does not stop when the cinema does, so an ending is visible to
it however the scene was started. It reacts by reopening the scene two frames
short and pausing the world clock to hold the last picture — right for a reader
holding an end card, wrong for a driver's `ir.play('tngIntro')`: the director
restores the clock when the scene ends and the session paused it again. Every
flight and warp figure taken after that described a frozen world with nothing
on screen to say so, which is why the second pass found the clock at tick 5782
and could not bisect it out of the timeline. It was never in the timeline. A
session reopens only a scene it opened itself now, and `CinemaPlayer` unmounts
through the session rather than past it, which also closes the one-sample
window where an ending arrives in the same beat as the leave.

Two smaller things worth not re-deriving. `surfaceDetailFloor` is 33–43 ms cold
and was paid inside the frame a body arrives — 85% of a 40 ms first-contact
spike on Earth, measured in Node as first `update` 39.8 ms against 0.5 warm,
and the same ratio on Mars (40.3/34.0) and Luna (48.6/42.8). Its own docstring
already said nothing about it needs the main thread, so it is a pool task and
the streamer holds the ground back for the frames it takes. And `placePathInto`
replaced `placeAt` per orbit vertex; its property test shrank to a shift of
eight micrometers and reported the _reference_ as wrong, because a universe
offset runs to 2^40 m where a double resolves 0.24 mm, so `UV.translate` rounds
a fine shift away and adding it after the difference does not.

## The shaders run in the Node suite, and the first thing they found was every mapless body's ground (30 Aug 2026)

[The suite](docs/guides/testing.md#shader-behavior-runs-on-the-real-gpu-from-node) is built as planned: `webgpu@0.6.0`
is Dawn as a Node addon, `render/gpuSetup.ts` installs the three globals
`three/webgpu` reads at import time, `render/gpuHarness.ts` hands a test a
`WebGPURenderer` on the physical `apple` / `metal-3` adapter with five verbs
over it, and `pnpm test:gpu` runs the `*.gpu.test.ts` suite — every production
material compiled to a Metal pipeline, structural assertions on the WGSL, a
pixel ramp on both target types, and two compute kernels checked against the
CPU functions they port. Twenty-four tests in **620 ms** of test time inside a
0.9 s command on an idle M5; the
root suite excludes the suffix and `pnpm check` does not run it, because a
physical adapter is a claim about the machine rather than the code. The
91 MB the addon costs in `node_modules` is the price, and it is `allowBuilds:
false` in the workspace because its postinstall only strips a quarantine
attribute a registry fetch never sets.

**The ground of every mapless body was a black frame, and nothing said so.**
The compile smoke test refused `terrain.ts` with `unresolved value
'nodeUniform17_sampler'`, and standing on Gliese 1061 d in Chrome reproduced
it: 706 patches and 5.8 million triangles streamed, a pure-black canvas, and
`[Invalid ShaderModule "fragment"] is invalid due to a previous error` on the
console with the real message on the channel the page console does not carry.
The cause is three layers deep. `DataTexture` defaults to `NearestFilter` both
ways; the WGSL builder classes nearest-both-ways as _unfilterable_ and binds
such a texture with no sampler, reading it with `textureLoad`; and r182's
`generateTextureGrad` — the path `sampled()` takes for the albedo map's
analytic mip gradients — has no unfilterable branch, so it names
`<texture>_sampler` unconditionally. The 1×1 `BLANK` stand-in was therefore
a module Tint refused, a published map (loaded linear) was not, and every body
with a photograph hid it. The boot warm-up compiles the ground against the
stand-in, so `compiling the ground` was warming a pipeline that could not
build — and `warmCompile` swallows exactly that rejection. The fix is two
filter assignments on the stand-in; the same two go on the atmosphere's and
the planet's stand-ins, where the consequence is quieter and not what it first
looked like. A nearest stand-in reads with `textureLoad` and a real map with
`textureSample` — two programs — and **the swap does not choose between them**:
a TSL `texture()` node's value assignment changes the binding, no cache key
observes it, and the WGSL is not rebuilt. Measured on the device: a node built
over a nearest 1×1 compiles `textureLoad` with no sampler, and after assigning
a linear map the fragment shader is byte-identical. `Bodies.tsx` warm-compiles
each body's visual against the live camera and scene at build-ahead time,
before `setTextures` runs, so every photographed body was reading its 8K
albedo at mip 0, point sampled, with the anisotropy `planetTextures.ts` sets
doing nothing. The filter assignments are a visible change to those bodies,
not only a warm-up saving. `materials.gpu.test.ts` now holds each stand-in and
a real map to one program — the ground, the atmosphere, the planet, the clouds
and the rings — and the rule is in `AGENTS.md`.

Four traps the harness owns, each measured rather than read:

- **`readRenderTargetPixelsAsync` returns the mapped staging buffer whole**,
  rows aligned to 256 bytes and never unmapped. An 8-wide RGBA8 target reads
  back with row 1 at element 256; the first probe reported the bottom-left
  pixel as zeros. Row 0 is the _top_. `QuadMesh`'s own geometry puts `v = 0` at
  the top as well, so `drawGraph` uses a plane in front of an orthographic
  camera and `uv()` reads the way the production geometries carry it.
- **A pipeline that will not build does not reject on either path.** A draw
  reports through three's console sink from the backend's own validation
  scope; `compileAsync` gets the failure as `createRenderPipelineAsync`'s
  rejection, which the backend catches and discards, so its scope pops clean.
  The harness brackets every verb in an outer validation scope, which is where
  `createShaderModule`'s error lands, and listens on the sink besides.
- **A compute node dispatches whole workgroups of 64 and WGSL clamps an
  out-of-range write onto the last element.** `pcg3d` over 1,547 cells
  disagreed with the CPU in exactly one cell, always the last: the fifty-three
  excess invocations all wrote it. The direction kernel never showed it because
  6 × 32² divides by 64. A kernel guards its own index.
- **`compileAsync` builds against a render context that assumes a depth
  attachment.** Warmed against a depthless target and drawn into the same one,
  the star material built two pipelines — `depth24plus` and none. Not a
  production case, because the canvas always has depth, but it is what the
  warm-up test measures against, so that test's target carries one.

Two smaller facts. `webgpu`'s `adapter.info` prints as
`{ subgroupMatrixConfigs: [] }` because the identity fields are accessors;
read `vendor` and `architecture` by name. And headless Chrome keeps the
physical GPU on macOS — SwiftShader has no build there — so the reason
`drive.mjs` launches a window is `--cast`, not the adapter; its header said the
other thing and now says this.

The test-speed plan (since retired) recorded where the root suite's time goes,
measured on the same idle machine: 102.9 s for `pnpm test`, 10.0 s without
`gameEngine.test.ts`, whose `beforeAll` streams one landing through the inline
worker for 101.5 s. Nothing is changed on that page; the four levers it names
are each a decision about what the gate promises.

## The GPU produces the heightfield the CPU defines (30 Aug 2026)

Phase 5 of [the terrain plan](design/plans/terrain.md) lands as
[ADR-0023](docs/adr/0023-the-gpu-producer.md). Heightfield tiles are a TSL
compute kernel — `apps/game/src/render/terrainKernel.ts`, one thread a sample,
sixteen tiles a dispatch — fed by `packages/universe/src/terrainKernel.ts`,
which packs a surface into 112 words and a tile into a float64-computed
per-rung integer frame. The streamer asks a `HeightfieldSource` port for its
tiles; the pool implements it and so does `createTileProducer`, installed at
renderer ready once its pipeline has compiled behind the boot cover. Every
band's shape table is exported from the band's own file and read by both
paths; the CPU function's `'exact'` chord test adopts the kernel's integer slab
test, presentational and unversioned.

Measured. In the harness, sixteen tiles in **10.0 ms** on the GPU against
805.6 ms for the same sixteen on the CPU; a batch is bit-identical to the same
tiles produced singly. In the browser, a two-meter stance on Luna at 1600×900
converges in **4.4 s** at eight builds a frame (8.2 s at four, 3.5 s at
sixteen) against 25.5–32.7 s from the pool at any of them, and at 1920×1200 on
a 2× ratio in 7.5 s against 61.4 s — where both producers stop at level 7 and
954 patches, identically, which is a question about selection at display
pixels and not about production. `BUILDS_PER_FRAME` is eight: the main-thread
build is the queue now. Tolerance holds on every zoo body and on Luna, Earth
and Mercury at levels 0 through the drawn floor to
`3e-5 · maxElevation + halfWidth · 2⁻²¹`, and per band with each band's own
bound, under `pnpm test:gpu`.

What the port found, each on the device rather than in a mirror:

- **A float32 sphere test flips at the lattice boundaries.** Coarse levels
  over-counted craters by 44 m on Luna and 190 m on Earth, and the tail was
  wrong by its own amplitude, because `Σ m² ≤ cells²` in float32 admits cells
  the CPU rejects. The test is done in 48-bit integers on the frame-relative
  chord against packed `floor(cells²)` and `ceil(cells²)`; the CPU's
  `'exact'` path does the same, which is what removed Miranda's level-0 spikes
  at rational directions — float64 rounding on integer-`cells` tail rungs, the
  same defect from the other side.
- **Metal's `tanh` underflows.** `tanh(v / 1e12)` is 0 on the device where
  the arithmetic says otherwise; the per-rung diagnostic returned zeros until
  it used real ceilings, and the kernel's `tanh` is a WGSL function.
- **Three parser facts of r182's `wgslFn`.** A leading `//` comment before
  `fn` is "not a WGSL code"; `from` is reserved; nested `Loop`s must be named
  or every level is `i`.
- **Isolating a band means zeroing its share, not dropping its rung.**
  Dropping crater levels from the list shifts every frame after them, and a
  tail diagnostic walked the wrong rungs until the levels stayed and
  `CRATER_LIMIT` went to zero instead.
- **A routing test does not need a field.** The streamer's source-routing
  test took 10.6 s with a real heightfield fixture and takes 104 ms with a
  flat one.

Left open, named in the ADR: normal tiles and the mesh stay on the main
thread at 0.25 ms a patch; the kernel's level-0 offset term is the
`halfWidth · 2⁻²¹` in the bound; the retina level-7 stop is unexplained.

## The black boot was two defects, and the watchdog could see neither (30 Aug 2026)

A dev boot comes up black under a live HUD, the CPU lights up, the frame
strobes, and Earthrise arrives about ten seconds in. Reproduced in headless
Chrome, where nothing can occlude the window, so every reading below is a
composited screenshot or an in-frame readback and not a rig artifact. The
reading that named it: 789,603 triangles and 1,728 lines submitted a frame,
the canvas opaque black inside the frame, and `camera.aspect === 0` on the
camera being rendered with, while the R3F store held `size 1600×900` and a
viewport aspect of 1.78.

**The first defect is R3F's, and the rig now owns the aspect.** R3F 9.7 builds
its camera as `new PerspectiveCamera(75, 0, …)` and corrects the aspect only
from a store subscription that fires on a size or pixel-ratio _change_, using
whichever camera is in the store at that moment. Its async `configure()` reads
a state snapshot taken before it awaits the `gl` factory — here a renderer
build of one to six seconds in dev — and `<Canvas>` calls `configure()` again
on every re-render while it waits. Each queued call finds no camera in its
stale snapshot and builds one; the last one built lands after the size is in
the store, its `setSize` is a no-op, and the subscription never fires for it.
A zero aspect is a NaN projection: every draw is submitted and rasterizes to
nothing. Three headless dev boots of three came up that way. `CameraRig`
writes the aspect from `state.size` beside the field of view it already owns,
one compare a frame.

**The second is the watchdog's probe, and it was blind on every boot.** The
ladder in `render/presentationWatchdog.ts` sampled the canvas with `drawImage`
from a timer, and between frames a WebGPU canvas has no readable image: Chrome
hands the drawn texture to the compositor when the frame's task ends, and the
readback is transparent black whether the canvas presented or not — the fact
the plate-capture rig met from the other side ("a WebGPU canvas reads back
blank", above). So a healthy boot read as "never presented" and climbed the
whole ladder — replay at 2.9 s, nudges at 3.8 and 4.7, a renderer rebuild at
5.5 with its second preload census, replay, nudges, "giving up" at 9.5 — and
the cover came off at first light around 12 s. That is the ten seconds, the
strobe and the CPU. The rebuild cured the first defect about half the time,
which is how the ladder masked it and why the picture arrived at all. The
sample is now taken from a `requestAnimationFrame` callback registered by that
timer, which runs after R3F's loop (its next frame is always already queued)
and reads the texture the loop has just drawn: measured on one lit canvas,
8192 of 8192 pixels opaque and 4,202 lit inside the frame, 0 of 8192 a
`setTimeout(0)` later.

After: a headless dev boot with the watchdog live logs no rung — `renderer
ready` at 0.6 s, `first light` at 7.6 s on `warm-up complete`, cover off and
the picture lit at 9.2 s; the warm-up is the whole wait. The in-frame sample
reads under the driver's focus emulation too — 57 lit of 8192 opaque on an
Earthrise strip through `drive.mjs` — so `?presentation=occluded` is not what
prevents a false negative any more; it stays because a driven boot is a
measurement and a ladder run is what it must never contain. Neither a bisect
nor the rig could have found this: the rig's window sits at x=2400 and
composites only while nothing covers it, so a shot ten seconds after a reload
measures the desk as much as the page, and #41 read as lit only because its
ladder had rebuilt the renderer before the capture. The ladder itself stays —
the wedge it was built for is a different animal from a NaN projection, and
the in-frame sample can now tell the two apart.

## The interface learns to spell its own units (31 Aug 2026)

The prose and instrument faces are the IBM Plex pair now, the display face
stays Archivo, and the scale has a tenth step — `type-stat`, 17px/600 mono for
the poster figures on the front door and the docs masthead.
[ADR-0024](docs/adr/0024-the-type-system.md) has the decision and the
alternatives; what belongs here is the finding that drove it and the trap
worth not re-springing.

The finding: **a web font's coverage is not the family's coverage.**
Fontsource's builds are sliced by script, the mathematical operators belong to
no script, and so every operator the interface prints — `M☉`, `R⊕`, `″` of
parallax, `auto → webgpu`, the lens panel's `∞` — was falling through to a
per-OS platform font, silently, mid-figure. A census counted the damage across
app, packages and docs: `°` 432, `×` 551, `−` 318, `²` 164, `µ` 54, `≈` 50,
`☉` 21, `⊕` 14. The proof is a probe of the served woff2's cmap (fonttools
over the files in `node_modules/@fontsource*/files/`), never the foundry's
spec sheet — the desktop family had every operator and the web build had none
of them. The fix is 16 KB: two pyftsubset cuts of IBM's TTFs declared under
the same family names with a `unicode-range`, plus two Noto subsets for the
sigils no text family draws.

Tried and reverted the same day: Bricolage Grotesque in the display slot,
picked for its display cut and kerning after the brief asked for a more
revered face. It rendered well and read wrong — the site's character lives in
that condensed stencil more than anywhere else. The kerning complaint it was
meant to answer is answered at the one call site set at poster size instead:
the wordmark is hand-kerned around the `r`–`t` pair and the `l`→`Ref` seam,
because tracking is uniform by definition and a kern table is tuned for text.

## The plans leave the published tree, and the gate stops paying for a landing (1 Sep 2026)

`docs/` is published at `/docs`, and a reader who reaches a page there expects
the system to already behave the way it says. A plan promises the opposite. The
seven under `docs/plans/` were therefore seven pages of the documentation site
describing things that do not exist, and nothing said so — the division was
written down only in `wings.mjs`, so the next plan would have landed in `docs/`
and failed `docs:build` with a message suggesting a wing. Plans now live in
`design/`, outside the published tree, and the rule is an invariant rather than
a build error.

The cut that followed is the part worth remembering: **6,010 lines to 1,913,
verified against the tree rather than against each plan's own status line.** A
phase with an ADR closing it and code in the tree is not work that is left, and
a status line is written once and never revisited. What survives is what a plan
is for — open work, live risks, measured figures with the operating point they
were taken at, and every constraint saying why the obvious thing does not work.
Those constraints are not history; they are the most expensive thing in the
document to rediscover. The pare-down also inverted two claims, which are
corrected rather than repointed: `docs/guides/testing.md` sent the reader to the
headless WebGPU plan for measurements the plan now sends back, and ADR-0021
cited a perf section whose table lives in `browserWorker.ts`.

**One `beforeAll` was ninety percent of the per-turn gate.** `gameEngine.test.ts`
generates a landing's worth of ground through an inline worker: 103 s of a 109 s
`pnpm test`, and `pnpm test` is the whole of the Stop hook, so every turn that
touched a `.ts` file paid it. Skipped, the four stages sum to 12 s and the suite
runs in 7.2 s wall. The skip is a cost decision and the file says so, because
`describe.skip` under a long design comment reads as an abandoned red test to
whoever finds it next. What it costs is exact: `pnpm check` and CI lose the one
place "the ship lands on the ground it drew" is proved, so the comment names the
change that should drop the skip and run the file by hand. The gate keeps its
ten-minute budget for the `test` stage — that budget is sized for the descent,
whose runtime moves by a factor of two with how busy the machine is, and sizing
it to 12 s would make every parallel build a false red the moment the skip comes
off.

**Severity in a config file applies to the report, not just the gate.** This bit
twice, once for `fta.json` and once for `knip.jsonc`, and it is the reason
neither carries `score_cap` or `rules`: put the threshold in the config and the
reporting verb inherits it, so `pnpm knip` becomes something that exits 1 while
printing the answer, which is not a report. The split lives on the command line
instead — `pnpm fta` reads and `pnpm fta:check` gates at 91, one above the
measured worst; `pnpm knip` reports everything and exits 0 while `pnpm
knip:check` narrows to four unambiguous classes. An unused _export_ is
deliberately not one of them, and `knip:check` is red today.

knip's defaults are wrong here twice over, both reading as dozens of false
"unused file" reports: tests are entry points and its vitest plugin only finds
them in the workspace holding the vitest config, of which this repository has
exactly one covering all sixteen; and `packages/*` publishes nothing, so
`exports` points at `./src/index.ts` with no build step and no `dist`. One
false positive survives and is worth recognizing rather than re-diagnosing:
`tngIntro.ts` declares a local helper named `require` that looks a body up by
name, so knip reads `require('Earth')` as a CommonJS import and reports Earth,
Mars, Jupiter and Saturn as unlisted dependencies.

**Neither instrument alone ranks anything.** The worst-scoring file in the
repository, `dossier.ts` at 90.30, is also one of the best covered at 95%, while
`apps/ingest` scores mid-table and executes 7.6% of its statements. Score times
uncovered fraction is what separates them, and what it finds first is
`apps/ingest/src/build.ts` — 441 lines at cyclo 55 with **0 of 122 branches**
ever taken, in code whose own header says the middle two pipeline steps are
where an ingest goes quietly wrong. It is already pure, so it needs a fixture
rather than a refactor. Two things that look like neglect are not: the data
tables score in the worst five on size alone (`smallBodies.ts` is 1,729 lines at
cyclo **7**, and fta cannot tell a catalog from a thicket), and 127 files in
`apps/game` sit at 0% because `vitest.config.ts` registers no browser on
purpose, which is the invariant that keeps the simulation core runnable in Node.
Counting `pnpm test:gpu`, which covers nine render modules the main suite reports
at 0%, the merged figure is 65.9%.

**A declared `unicode-range` over a glyph the subset file does not hold is
silent.** ADR-0024 closed the operator gap and its census — `°` 432, `×` 551,
`☉` 21, `⊕` 14 — was taken per _codepoint printed_ against the _families_.
That is one join short. What decides the face is the specific subset file the
range routes a codepoint to, and two of the census's own entries route to a
file without the glyph: Noto Sans Symbols begins its U+2600 block at **U+260A**,
one codepoint above `☉` U+2609, and carries no `⊕` U+2295; Noto Sans Math holds
both and is declared over a `latin` range containing neither. The vendored Plex
subsets declare `U+2200-22FF`, which _contains_ U+2295, and do not carry it —
the worst of the three shapes, because it looks covered. So `M☉` and `R⊕`, the
two units the object record states most often, still reach a platform font.
Checking a family, a spec sheet or a declared range all report success; only
`fontkit`'s `characterSet` on the served file answers it.
ADR-0024 records the cut that closes it.

A defect the instruments could not see, because it was arithmetic rather than
shape: **`describeBody` divided by a thousand and rounded**, so every one of
Sol's sixty-six asteroids and comets under a kilometer across described itself
as `asteroid · 0 km · 0.922 AU` — in the one string a catalog row has to tell
itself apart by. `formatReading` picks the unit, so Apophis reads `225 m` and
Earth still reads `6,378 km`.

## The ship stops paying for ticks it does not need, and the heap was never leaking (1 Sep 2026)

Three questions from `design/plans/perf.md`, taken together because they had
one answer between them: what a tick costs, why the top three warp detents were
one speed, and whether the heap climbs at steady state.

**What a tick cost, headlessly, before.** Per tick on an M5, 20,000 ticks per
point, nothing else running: 0.40 µs at the spawn point, 1.06 µs at 36,000 km
over Earth, **12.5 µs at 400 km**, 13.3 µs at 100 km over Luna, **12.5 µs at
1 AU in the Sun's frame**, 0.30 µs landed. The low-orbit figure was two terrain
samples a tick — fourteen octaves, pre-step for the atmosphere and post-step
for contact — behind a gate of a quarter of the body's radius, 1,600 km on
Earth, for an altitude the datum sphere already gave to nine kilometers. The
star-frame figure was the sixty-six children's sphere-of-influence tests: the
band prune admits every body whose orbit crosses 1 AU, which in Sol is twenty
comets and near-Earth objects, and each admitted one is a Kepler solve and a
pose composition. The collector was 14% of that profile on its own, 5.5 KB of
garbage a tick.

**The clock's 1,920× is the rate one ship can be integrated inside a frame,
and nothing needed integrating.** A ship with no input, no spin under assist,
and a periapsis above the ground band is on a conic — exactly the planets'
situation, and they have been evaluated from elements since ADR-0006. So it is
now propagated from a recorded epoch by the universal-variable formulation,
which covers the hyperbola an escape leaves on as well as the ellipse, and a
frame jumps every tick on which every entity coasts. ADR-0025 carries the
decision and the alternatives; the things worth remembering from doing it:

- **The epoch is canonical or the round-trip hash lies.** The first shape
  re-anchored the epoch at every 64-tick boundary so nothing needed saving.
  A world restored mid-chunk anchors on the restored state instead, and the
  two part in the low bits by the next boundary — each propagating a
  different rounding of the same conic. Five numbers in the save closed it.
- **The eligibility test cannot look at the warp.** A ship integrated at 1×
  and propagated at 100× would be two ships, and the hash would say so.
- **`(−ω/dt)·dt` is exactly `−ω` because `dt` is a power of two.** Flight
  assist's damping drives the spin to _exactly_ zero in one tick, which is
  what lets "no spin under assist" be an equality rather than a tolerance.
  ADR-0006's reason for 64 Hz paid a second time.
- **The sphere tests are skipped by the triangle inequality, on both paths.**
  A child found `g` meters out of reach cannot be in reach until the entity's
  travel from where it was measured plus the child's periapsis speed times
  the elapsed time has consumed `g`. On a coast the entity's own periapsis
  speed makes that a _time_, and the time is how far a frame jumps: a ship in
  low Earth orbit is bounded by Luna at about ten hours, so a 100,000× frame
  is one jump. A thrusting ship has no speed bound and measures its actual
  travel instead; the same record serves both.
- **The post-step tests were asking at the wrong instant.** The integrated
  state is the tick's end and the contact and frame tests asked the frame
  graph about its start: 470 m of Earth's orbital motion at every sphere
  crossing, seven meters of ground rotation under every landing. Both now ask
  at `time + dt`, and the post-step ground sample at that instant is the next
  tick's pre-step altitude, reused — bit-identical to sampling again, which is
  what lets a restored world with nothing to remember continue on the same
  hash.
- **A radial fall is not a coast.** The first version of the crossing test
  put the ship on the Sun's ray to the planet, heading outward, and it never
  went on rails: its conic about the Sun has a periapsis inside the Sun.
  Across the ray it is a hyperbola and coasts.
- **A paused clock reported full warp.** `plan` sets the achieved scale to
  0× on a paused or zero-delta frame, and `settle` ran on that frame too,
  where "asked for nothing" is the sub-tick case that reads as delivered in
  full — so the perf row said 100,000× delivered over a world that was not
  moving. The asked count is now null between frames and for a frame that
  bought nothing, and `settle` leaves the 0× standing. Not pinned by a test.
- **Newton on the universal anomaly walks, on the hyperbolic side.** Staying
  inside the bracket is not enough: there `F` grows like e^{χ√−α}, so from a
  χ that is far too large every Newton step back is the same 1/√−α, and a
  first step that overshot by 5 × 10⁶ needs a hundred and twenty of them; the
  loop's cap returned the hundredth. A step is taken only while it at least
  halves the one before, otherwise the bracket is bisected. Exit is on the
  residual, never the step: a far propagation divides a large residual by a
  large radius into a small step. Each defect is pinned by a deterministic
  example, because the property's bound cannot be: a step-size exit reads
  4.2 × 10⁻⁹ on the hundred-day case against 4.8 × 10⁻¹² fixed, and one that
  never bisects reads 5 × 10¹³ on a near-parabolic escape the property draws
  once in thirty thousand runs. The property's worst is seed-dependent —
  2 × 10⁻¹⁰ to 1.2 × 10⁻⁹ over 180,000 states, and 6 × 10⁻⁸ on a near-radial
  state from conditioning alone, which the arbitrary now excludes — so its
  5e-9 is a smoke bound, and a bound written from one seed's sweep sat below
  the defect it was named for.

After, per tick: 0.01–0.03 µs at every coasting point, the integrated cases
within noise of before (0.55 µs against 0.44 at the spawn point, quiet
machine) — and the thrusting ones, which are what the game pays at 1×,
**12.3–12.6 µs on `origin/main` against 0.43–0.51 µs** at 400 km over Earth and
**11.8–13.3 against 0.56–0.60** at 1 AU in the Sun's frame — the first being the
crater ladder sampled twice a tick under the old gate and the second the
children's solves, and the ellipse-versus-elements property pinned the propagator's
agreement to 0.3 m per revolution at e = 0.98 — which is the _element_
solution's rounding, a period wrong by parts in 10¹³, and grows linearly.

**In the browser.** Flight start at 100,000×: 106,240 ticks a frame, achieved
100,000, the engine at 0.50 ms mean and 0.70 max, the period at 16.67 with
none late, `Engine/advance` 0.05 ms. Planetarium at Earth: 100,000×, 10⁶× and
10⁷× all achieved in full, 8.26 million ticks a frame at the top, the engine at
0.37 ms. What the engine's 0.4 ms is now: the snapshot at 0.28–0.39 ms, which
is 129 bodies' poses at the render instant, and nothing else over 0.05. Above
the engine, the starfield is 0.62–0.79 ms a frame under warp because the eye
moves past the shell's parallax budget every frame — the budget binds on the
system's own sun, which is in the survey and drawn on the shell.

**The measurement trap, twice.** The integrated tick read 1.5–2.0 µs while
`pnpm test` ran in the background, against 0.55 quiet. The plan already says
a figure taken beside a test run is a figure about the test run; it applies to
a 40 ms benchmark exactly as much as to a worker pool. The second one is
subtler and nearly shipped: benchmarking `origin/main` in a worktree
_immediately after installing into it_, both sides in sequence rather than
interleaved, read 39–49 µs against 1.5–2.6 µs — three times the true cost on
both sides, in a ratio plausible enough to write down. Alternate the two
builds; a comparison that runs one side to completion before starting the
other is measuring the machine's mood as much as the code.

**The heap does not leak at steady state.** Three operating points watched
over CDP with a full collection forced before every reading: the flight start
at 129.5 MB flat for 150 s, a converged Earth summit stance at 524 MB flat for
240 s with 1,134 fields and 403 geometries resident, the planetarium at
100,000× at 552–556 MB for the 32 s before an unrelated source edit reloaded
the page. The sampling profile of what is _retained_ across the window is
under 6 MB and names the travel survey's rows, the catalog rows and the
cutscene overlay's animation-frame closure. The unforced reading does
not ramp either: at the same stance `usedJSHeapSize` sits between 534 and 582
MB for 200 s, a scavenge-sized sawtooth and no trend, so the 906 MB the tour
ended on belongs to the transitions and not to any steady state — whether as
garbage a major collection had not yet taken or as something still held is
the snapshot-diff across one jump that has not been made. The collector at
the stance is 87 ms in 5 s on the main thread, 1.7% of wall and 6.8% of task
time, mostly incremental marking; the producers feeding it are the 8 Hz
status sample — which built two whole world snapshots a sample to inspect one
entity, and now builds none — the 1 Hz travel survey, and the frame's own
snapshot.

## The liquid arrives, and the noise is baked (2 Sep 2026)

The rest of [the terrain plan](design/plans/terrain.md), taken as far as a
generated world can go before the sphere behind it learns what it looks like.
[ADR-0026](docs/adr/0026-the-liquid.md) is the record; what is worth
remembering from doing it:

- **A sea was drawn wherever the generator drew one, and thirty of the
  fifty-four within twenty light years were on ground between 400 and
  1,200 K.** Fourteen remain. `makeSurface` still takes the draw and now reads it against the
  ground temperature through `liquidKind`; `SYSTEM_ALGORITHM` stays where it
  is because the `rng.bool` is still taken. Proxima Centauri II — the plate
  world every tectonic test named — sits at 491 K, lost its sea, and with the
  ocean lost the lithospheric weakening that gave it twenty plates. The test
  now finds the most-plated solid body in the fixture; the claim did not
  move, the example did.
- **Valleys are the zero-level strip of a warped noise, and it reads as
  drainage from every height the mesh reaches.** The strip where a noise
  crosses zero branches and never ends in a plain, and `drainageCarve`
  shallows it toward the datum so a valley meets the sea at sea level. From
  30 km the rivers run to the coast and pool in crater bowls below the datum;
  what they do not do is join, because nothing here knows which way is
  downhill. The drainage graph stays deferred, and the plan says so.
- **The shore needed the seabed.** Painting the sea on ground clamped to the
  datum was the seabed's shape in blue, and from two meters it was a slope,
  not a shore. The heightfield is `drawnGroundElevation` now — no clamp —
  and `buildPatch` emits a datum sheet for any patch the sea reaches, with
  the depth per vertex and a morph target for both. `drawnElevation` keeps
  the clamp for the stance and the floor search, and `universe.test.ts` holds
  the mesh to the unclamped canonical field under the sea.
- **The sea refracts the frame behind it, and the harness cannot draw that.**
  `viewportSharedTexture` copies the framebuffer once a frame by ending the
  render pass and beginning it again, and the harness has no swap chain to
  copy — `compile` hit the canvas stub, `draw` into a target hit
  `RenderPassEncoder was already ended`. The frame read is a build option;
  `materials.gpu.test.ts` compiles the sheet without it.
- **The aerial veil's `1/μ` is an orbital formula.** From a standing camera
  it put the ground forty meters away, seen at five degrees, behind eleven
  atmospheres, and the sea at a two-meter stance was white. The view leg is
  now the lesser of `1/μ` and the distance over Earth's 8.5 km scale height;
  above the eight-pixel gate the distance is hundreds of scale heights and
  the orbital term wins, so the seam with the disk is untouched.
- **The frame at a retina size was per-pixel noise.** Measured at 1920×1200
  over a device pixel ratio of 2, two meters over the sea with 1,227 patches
  at level 17, by switching the terms off through `engine.surfaceQuality`:
  9.5 fps before the phase; 12.2 with each octave inside a branch on its own
  fade — a noise multiplied by a zero fade was a noise evaluated — of which
  the ground's octaves were 25 ms of the 82 ms frame, the sea's waves and
  refraction 15, the rocks 12 and the patches past `balanced` 18; 19.4 with
  every octave a fetch of one baked 128³ single-channel texture; 11.9 once
  the texture carried its gradient in four channels; and **16.3 with five
  fetches a pixel rather than ten** — a four-channel texel fetch costs about
  four times a one-channel one at the texture unit, and shrinking the texture
  to 96³ or 64³ moved the figure by a frame. With every octave off the two
  surfaces cost 18.0, which is the deposit stack, the veil, the sky shell and
  MSAA at nine million pixels; the instrument for that is a timestamp query
  per pass. At two kilometers 17.9 → 15.3, at thirty 23.9. Run-to-run
  variance is about two frames a second, and a figure taken beside the GPU
  test suite is a figure about the suite.
- **A trilinear fetch differenced in screen space shows its texel grid.** The
  first baked sea had a moiré in it: the normal was `dFdx` of a piecewise-
  linear function, constant across each texel. The texture carries the
  lattice's analytic gradient in its other three lanes now, and a shading
  normal is the fetch's `yzw` projected onto the tangent plane — the ground's
  bump left Mikkelsen's screen-space construction with it, which also ends
  the per-triangle stepping that construction had at distance. The gradient
  costs three fetches' worth of bandwidth, paid for by dropping the octaves
  nobody could see: the macro band's third, the micro's second, the grain's
  third at nine centimeters.
- **A hue drawn uniformly makes every world the same unlikely pastel.**
  `appearance.ts` draws from families — the iron oxides, the basalts, the
  feldspars, olivine, sulfur, the tholins, five ices — weighted by ground
  temperature, seven haze compositions gated by it, six pigments, and a
  liquid's color, absorption and glow, all off a fork of the surface seed so
  the body's other draws stay put.
- **An opaque node material writes an alpha of one whatever its opacity
  node says, and a cube camera inside a shell sees the winding backwards.**
  The orbital bake found both. The first bake carried its sea mask in the
  alpha lane and every face read 1.0 — a sphere that was all sea, glinting
  everywhere — so the mask is a second pass into a second target. And the
  first bake of all was black: the camera at the body's center looks at the
  ground from inside, where its counter-clockwise-from-outside winding is
  clockwise and the single-sided material culls it all. The bake's index is
  the patch's turned over, which keeps the pipeline the boot warmed. Checked
  by reading a face back through `window.orbitalBaker`, and by plates either
  side of the relief gate showing the same lakes in the same places.
- **The dev server reloads on every source edit, and a reload wipes the page
  globals a driving script keeps.** Three DPR 2 measurements were lost to
  `window.__sub` vanishing mid-run. Nothing under `src` is edited while a
  drive invocation is in flight; test files and `.scratch/` are safe. A
  "before" figure is `git stash`, measure, `git stash pop`.
- **The seabed is right only under a sheet, and every producer emitted it
  everywhere.** A mapped body gets no water sheet because its photograph is
  its sea, and with the clamp off Earth's ocean floor streamed as a trench
  under the photograph while the stance stayed at the datum: 347 of 400
  directions below it, 4,955 m at worst. `HeightfieldRequest.seabed` carries
  the choice now, set exactly where the streamer hands `buildPatch` a sheet
  datum and defaulting to the clamp; `universe.test.ts` holds the default
  clamped over a submarine region and `terrainKernel.gpu.test.ts` runs
  Earth's seabed through both sides. Found by the review, beside the sphere's
  fixed navy sea and a bake that thrashed with five bodies in frame.

## Five modules, deepened — and the structure the tolerance test was holding alone (3 Sep 2026)

The second architecture review walked where the last fourteen commits landed
and found eighteen frictions; five are in the tree and the rest are
[the deepening plan](design/plans/arch-review.md). The vocabulary is the
design skill's — a module is deep when a small interface hides a lot of
behavior, and the test of a candidate is whether deleting it would
concentrate complexity or just move it. What each one cost before, measured:

| Change                             | Files touched                                            | Where it is now                         |
| ---------------------------------- | -------------------------------------------------------- | --------------------------------------- |
| one band (the valleys sub-commit)  | 8 code files, port +263 lines against the band's +237    | `bandStack.ts`, one table               |
| one render knob (`render.surface`) | 8 files in the client, +181 lines                        | one definition, one binding row         |
| one host capability (the timeline) | 7 files, harness +82 and engine +234                     | one `Host`, one `render` object         |
| one heightfield producer's wear    | 11, 11 and 13 `userData` writes across three scene files | `groundWear.ts`, one record             |
| one entity state write in a test   | 13 sites past the world's verbs                          | none: the store's write half is private |

**The band stack's composition is one description, and the kernel is not a
table-walker.** Which stages exist, in what order, behind which gate was
spelled in `evaluate`, in the TSL kernel against packed scalars the packer
zeroes to mean the same thing, and a third time in the band isolation test.
`BAND_STACK` names each stage's gate once as the body spells it and once as
the packed slot, and both evaluations read it; `packedStageOn` decodes a gate
from a packed record so a Node test holds the packer's encoding to the body's
over the zoo and Luna, Earth and Mercury for both sides of the sea. It ran
green on the first pass, which is the point: the packer _was_ faithful, and
nothing could say so without an adapter. The obvious next step — the kernel
iterating the table and composing from `kind` — was rejected on ADR-0023's own
ground: it is the scalar mirror one level up. The bodies stay two, and the
tolerance test is left holding what only it can hold.

**A mesh that wears the ground reads one record, and an undressed mesh is a
default rather than a throw.** The material's `onObjectUpdate` uniforms run
inside the frame, where a throw takes the canvas; `groundWearOf` answers the
undressed record — at the origin, unmorphed, on the datum — and the test is
where an undressed wearer fails. The three anchor terms move together through
`anchorGround`, never one without the others, because the rocks were computing
their altitude from the scatter field's own copy of `hypot(fround) − datum`.

**The session is the host.** `openSession` used to return a second object
with five of the host's members copied onto it, the `world` getter written
twice. It returns the host itself with the session's extras assigned onto it —
`Object.assign` keeps the getter; a spread would have copied its value, which
is the bug the getter exists to prevent. `setPlayer` had no caller and is gone.

**The preference binding is one subscription per key, and that is the fix, not
the tidiness.** A single effect keyed on every render preference re-asserted
every field whenever any moved, and a lens a verb fitted held its picture only
until the next unrelated toggle (Saturn 0.660 → 0.812 of frame height). A
binding per key cannot do that, and `engineKnobs.test.ts` holds the Saturn
case in Node, which the effect's dependency list never could.
`requestLens` declines an unusable lens whole: the field's setter refused it
while the callback still forwarded it, so the preference could hold a NaN the
next reload rejects while the picture kept the last good one.

**A store that refuses a write reverts the value it was asked to keep.** The
same Saturn defect, from a second cause, found after the binding fix landed.
`write` announced `resolve()` unconditionally, and `resolve` reads the
preference back — so where `setItem` throws, which is a private window,
blocked site data or a full quota, the announce carried the _old_ value one
line after the caller set the new one. Harmless while the sink was React
state; load-bearing the moment `camera.lens` became the road from `ir.preset`
to `engine.flightLens`. `writeRaw` now says whether the store took the write,
and `resolve()` stands where it did and where the preference refuses the
value — which is what makes an import of a broken file land as the defaults
on screen rather than as nothing.

**The store's write half is private, and the guard can fail.**
`expectTypeOf(world.entities).not.toHaveProperty('update')` was proven by
inverting it and watching `tsc` fail on that line — the check that a
regression test can go red, applied to a type. Thirteen writes past the verbs
were nine velocities on a ship spawned the line before, three `setControl`s
waiting to be called, and the save loader, which now hands control and assist
to `spawn` so a restored coaster is whole at birth rather than written after
through a verb that drops the epoch on a non-neutral input.

**One process trap, recorded so it is not repeated.** Undoing a scratch `sed`
on an uncommitted test file with `git checkout --` restored the file to
`HEAD` and discarded every edit since; the negative type check it was meant to
run had also proven nothing, because `tsc` is not on the shell's path and its
absence was a zero on the grep. The way to perturb a working file for a
negative check is a copy in the scratchpad and `pnpm exec`, restored from the
copy.

## The heightfield request carries the surface (3 Sep 2026)

The sixth of the deepening plan's candidates, measured the way the five above
were — what one request field cost before, and what it costs now:

| Change                                | Files touched                                                                    | Where it is now                                                      |
| ------------------------------------- | -------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| one request field (the `seabed` flag) | 9 code files — four seam files beside the five that pack it — and a task version | `terrain.ts` and the callers that set it; the wire takes it as it is |

`HeightfieldSource.submit` takes what `generateHeightfield` takes, the
surface and the request, rather than a nine-field flattening of both. Four
callers spelled the flattening and three producers re-inflated it; the GPU
producer kept a 64-entry map keyed on `seed|maxElevation|roughness|seaLevel|seabed`
to recover an identity `surfaceKernel` and `terrainSketch` already memoize on
by `WeakMap` — a second cache of a thing cached, because the seam threw the
object away. It now cuts a batch on the surface object and the seabed flag
and holds no surface of its own. The one real conversion is the seed, four
uint32 lanes that cross a structured clone as hex: `encodeSurface` in the pool
adapter, `decodeSurface` in the two task runs, and `WireSurface` is
`SurfaceParameters` with that one field retyped, so a field added to the
surface or the request travels without an edit to the wire. The heightfield
task is version 6 and the floor task version 2 for the shape; the worker host
names a mismatch by version before a version-5 worker could read
`surfaceSeed` off a payload that has none. Held by the streamer's fake source,
which asserts it receives the body's own surface object once over a
whole-disk walk, and by the GPU suite's batch ≡ singles case, which is the
check that the cut still separates bodies without the key. ADR-0023 § 3 named
the key's spelling and now names the identity.

## The ladder deepens to fourteen, and the ground moves under every save (3 Sep 2026)

Terrain algorithm v4. `MAX_CRATER_LEVELS` goes from eleven to fourteen, which
ADR-0021 measured and declined and the terrain plan carried as the one change
still waiting on a version. Every cratered body's canonical field moved — a
world whose largest basin is 2,170 km carries craters down to 265 m where the
ladder stopped at 2.1 km — and nothing else in the stack did: a body `young`
left without a population is untouched to the last bit, and `SYSTEM_ALGORITHM`
stays at 3 because no draw moved.

**Measured, and the floor did not move.** `pnpm sim --terrain-baseline` before
and after, on the same machine with nothing beside it:

| Body                         | Floor v3 → v4 | ms/patch v3 → v4 |
| ---------------------------- | ------------- | ---------------- |
| Gliese 1061 d, rocky-airless | 19 → 19       | 54.2 → 62.3      |
| Gliese 1061 IV, atmosphered  | 17 → 17       | 53.1 → 59.6      |
| Iapetus, icy-dead            | 14 → 14       | 59.1 → 69.6      |
| Miranda, icy-active          | 12 → 12       | 23.6 → 23.5      |

The plan's "0 to 2 levels" was measured before the presentational tail
existed; with the tail in place the floor is the tail's on every zoo member
and the three extra rungs sit above it, so they cost the walk — 12 to 18% a
patch — and change the mesh's depth not at all. Mercury's finest crater is
134 m at a floor of 15, Luna's 95 m at 17, Callisto's 13 m at 17. The kernel
holds the fourteen-rung ladder to its tolerance on every body in
`terrainKernel.gpu.test.ts` with no change to the kernel: `MAX_KERNEL_LEVELS`
is derived, `SLAB_AT` moves from 52 to 56, `KERNEL_WORDS` from 116 to 132,
and the records grow with it.

**The survey sites moved with the field.** A deeper ladder puts craters
where the `rough` search had found none: Gliese 1061 d's rough site went from
−875 m to 358 m and Iapetus's from 683 m to −2,403 m. A site is derived from
the field, so this is the version bump doing what a version bump does rather
than a defect — and it is why a site named in a save is a claim about a
version.

## The generated sphere gets its mountains back (3 Sep 2026)

The orbital bake's second pass wrote the sea mask as a gray and nothing
else, so a generated body's disk had the ground's reflectance — its lakes,
its maria, its biosphere — laid over a normal that was flat everywhere. The
mountains were in the near half of a descent and gone in the far half, which
is the one thing the eight-pixel gate is supposed to make invisible.

That pass now writes the sphere's whole normal-map record: the mesh normal's
components along geographic east and north, and the sea mask beside them.
Three things had to be true at once and each was a decision.

**The frame is built the way the sphere builds it, not the way the ground
does.** `render/planet.ts` takes north as the spin axis with its radial part
removed and east as north × up; the bake writes the slope against those same
two lines, so a photograph and a bake decode through one path and the disk
has no idea which it is wearing.

**A signed channel does not survive the output stage.** The first version
wrote the slope raw and measured a north of −0.19 reading back as exactly
zero from a float target — half the relief on the body, the downhill half.
The archive's `x / 2 + 1/2` is not only symmetry with the published maps; it
is what makes the record representable.

**A byte is not enough, and this is where a bake differs from a
photograph.** At forty kilometers a texel the real slope is a few
hundredths, which a byte resolves to five steps — and the sphere's relief
exaggeration, 6 on an atmosphered body, draws every one of those steps as a
facet. The relief target is half float, where the same range is forty steps.
It is 256 texels a face against the reflectance's 512, because the bake is
drawn from level-2 patches at 64 cells across a quarter face: a texel per
mesh normal is all there is to keep.

`materials.gpu.test.ts` holds it on the real adapter, both ways: a ground
wearer with a known tilted normal anchored a million meters up +Z, where
north is +Y and east is +X, reads back as the normal's own components in the
archive's encoding; the same wearer under the body's sea datum reads back
flat with the mask at one. The fixture is the nearest generated world with a
sea, swept for rather than named, because the zoo is chosen by archetype and
none of its four members draws one.

## Every mapless moon in Sol was a dark disk under a sun-glint — it was one stand-in bound twice (3 Sep 2026)

Enceladus, looked at from the planetarium: a black sphere, a bright soft
hot-spot left of center, a gray marbling on the lit limb. Rhea, Mimas, every
Saturnian and Uranian moon without a vendored map the same. The three obvious
guesses were the bake, the relief encoding and the tone curve, and the bake was
the first thing measured: its two cube targets read back through
`readRenderTargetPixelsAsync` on the driven page were correct to three places —
relief (0.506, 0.504, 0) with the mask at zero over all of face 0, reflectance
(0.81, 0.83, 0.88). The streamer was idle. So the sphere was wearing a correct
record wrongly, and the picture said how: a hot-spot with a Fresnel skirt is the
sun-glint, and the glint is gated on the sea mask.

**The relief sampler was reading the reflectance.** `TextureNode.getUniformHash`
is the texture's uuid, and `UniformNode.generate` hands every later node with the
same hash the first node's uniform — so `bakeMap` and `bakeRelief`, both built
over the one `BLANK_CUBE.texture`, compiled to a single `texture_cube` owned by
the reflectance node. The warm-up freezes the program there, and `setBake`'s
later value swap on the relief node binds nothing. The sphere then decoded the
ice's 0.8 of albedo as a slope of 0.6 east and north and a sea mask of 0.8:
the normal tilted off the star, the albedo went two thirds of the way to the
ocean color, and the glint landed on it. The same collapse was already in
`planet.ts` for the 2D maps, and `RING_WHITE` exists because of it; the cube
stand-in was written once and used twice anyway. Two stand-ins now,
`BLANK_REFLECTANCE` and `BLANK_RELIEF`, and the invariant is in `AGENTS.md`.

It was invisible on the body the relief pass was verified on. Gliese 908 IV is
an ocean world whose reflectance under the sea is dark and whose land is
mid-toned, so a mask read out of the albedo was a plausible sea in roughly the
right places. An icy moon is white everywhere, which is a sea everywhere, which
is what Enceladus drew.

**Two things the suite already had did not catch it, and each was a decision.**
`textureSignature` counted `texture_2d` bindings and not `texture_cube`, so the
stand-in and the bound bake compared equal at five bindings while the cube count
was one against two; it counts cubes now. And a drawn test of the sphere over a
bake passed against the shared stand-in twice: bound before the first compile,
two distinct cubes get two bindings whatever the stand-ins share, and after
that was fixed a `compile` followed by a `draw` into a fresh target still
passed, because a pipeline is keyed on its attachment and the second draw
built a second program over the bake. The test holds one float target across
a stand-in draw and the bake draw — the boot's own sequence — and only then
reads 0.36 at the center against the shared stand-in where the fix reads 0.80.

With the sphere wearing relief for the first time on a Sol moon, Enceladus's
tiger stripes are visible from orbit as four hairlines running pole to pole.
`StripeAxis` is a great-circle trough by design, so the picture is the
geology's; whether four whole great circles read as Enceladus is a plate-review
question, noted in the terrain plan.

## A generated giant was a lens with rings through it — it was the uniform-fluid flattening, and a six-hour day (3 Sep 2026)

Gliese 876 c, seen wide from the planetarium: an ellipsoid with an axis ratio
near 0.7, its rings a straight line through it. The record said why —
"Polar radius 62,436 km, 30.00% flattened", a sidereal day of 8.67 h — and
the 30.00 was the ceiling of the model. `rotationalFlattening` was the
Maclaurin relation for a uniform fluid, `f = (5/4)·q`, and its own docstring
conceded a factor of two against real giants and kept it because there was
nothing better. There is: the Darwin–Radau relation,
`f = (5/2)·q / (1 + (25/4)·(1 − (3/2)·C)²)`, which takes the moment of inertia
factor and thereby knows a giant keeps its mass in the middle. With each
body's published `C` it reaches Jupiter at 6.6% against 6.5, Saturn 9.85
against 9.8, Earth 0.333 against 0.335 and Neptune 1.77 against 1.71; with
the class factor a generated body gets — 0.23 for a giant, 0.35 for a rocky
world, 0.4 for a rubble pile, which is the uniform limit where the expression
is Maclaurin's again — all four land within 10%.

The relation was half of it. The planet draw takes a day from 0.25 to 3 days
whatever the body, and six hours on a giant of 0.65 g/cm³ is a spin at half
its own equatorial gravity — a body shedding its equator, not holding a
figure. Saturn is the fastest known relative to breakup at `q = 0.155`. The
draw is floored at `q = 0.2` by the body's own mass and radius,
`hydrostaticSpinFloor`, which spends no draw and so moves nothing else in the
system; a giant at the floor comes out 13.6% flattened, which is Gliese 876 c
now, on a 10.93 h day. The small bodies keep their own rubble-pile barrier —
strength holds a rock the fluid relation says would fly apart, and their
figures are measured shapes rather than spheroids in any case.

No version is spent. The polar radius is presentation and the dossier's
number; the ground's datum, the contact test and the saves read the
equatorial radius and the spherical field, and the rng sequence is unchanged.
`universe.test.ts` holds the four published bodies to 5% with their own `C`
and to 10% with the class factor, the uniform limit to Maclaurin, and every
generated planet in the fixture above its floor with no giant past 0.14.

## A ring system is drawn from a character, and Sol's seven are looked up (3 Sep 2026)

`proceduralRingStrip` branched on the host's kind: every generated ice giant
in the galaxy wore the same six to eleven charcoal threads and every gas giant
the same three to five bands, and the ice-giant look measured 3.8e-4 over the
annulus, which is nothing. It now draws a character from the body's seed —
sheet, threads or mixed, with the host leaning the odds; a particle albedo
and a tint that follow the architecture, since the three have one cause —
and a profile from the character: plateaus with a diffuse inner edge and a
sharp outer one, a grain of density waves, Cassini divisions, shepherded
ringlets, a C ring of dust, paired hairlines, a dominant outer thread. The
strip is mipmapped for the grain, which is sampler state and changes no
program. Over twelve seeds at τ 0.7 the ice-giant median is 4.5e-3 against
3.8e-4, the gas giant's 8.2e-3 against 5.9e-3, and each class spans two to
three hundred times between its faintest and brightest;
[ADR-0027](docs/adr/0027-the-rings.md) has the table.

**The seed was tossing a coin on Uranus.** Uranus, Neptune, Jupiter, Haumea,
Quaoar, Chariklo and Chiron have no ring photograph, so all seven went
through the generator, where a kind-lean is a probability and Uranus had a
two-in-five chance of a Saturn sheet. A table keyed by address gives each its
published character, and `proceduralRings.test.ts` holds the table to the
catalog both ways — every key a mapless ringed body in Sol, every such body a
key — because the small bodies are keyed by issue-ordinal addresses nothing
else in the file can see.

**The ring's albedo was in the product twice.** The strip's color multiplies
`ω₀` and the strip is where the darkening lives — Saturn's B ring is 0.51 in
its photograph, Uranus's rubble 0.06 — so at 0.6 a τ 1 sheet's lit face sat
at a sixth of its planet. `ω₀` is 0.9, clean water ice in the visible, on
both the backscatter and the transmission terms, so the lit-to-backlit
crossover the rings test holds near unit depth does not move.

**What is still faint is geometry, and one lever was spent.** A planet of
ordinary tilt spends most of its orbit with its star within a few degrees of
the ring plane, and a slab lit at grazing incidence is honestly dark — the
plates of Xi Boötis V and Kapteyn's Star c under the same framing as Saturn
are dim the way Saturn's own are there. The planet tilt draw stretches its
tail from the same single gaussian, one planet in eleven past 34° up to 86°,
so a share of ring systems are open to their star the way Uranus's is. No
extra draw is taken, so nothing downstream of the tilt shifts in the stream —
which is not the same as nothing moving, and the audit below is about the
difference. A multiple-scattering floor
for the equinox case is written down in the plan and not in TSL, because it
is a number nobody here has measured.

## The audit that found a version owed, and the figures that had gone stale (3 Sep 2026)

`invariant-auditor` and `docs-curator` over the terrain-and-rings branch, in
that order. The finding worth keeping:

**A draw that keeps its place in the stream can still be a version.** The tilt
tail and the hydrostatic spin floor were held to spend no `SYSTEM_ALGORITHM`
because `planetTilt` consumes exactly one gaussian, as the `Math.abs` before it
did, so no draw downstream shifts. That is the wrong test. Order protects a
body's _neighbors_ and says nothing about the body: measured over 400 catalog
stars and 6,496 generated bodies, 142 axial tilts moved, the worst by 41°, and
one rotation period lengthened at the floor. `spinEvaluator` builds the
body-fixed frame out of both, so a moved pole moves the ground terrain is
sampled on and the pose a landed entity is held against — and `world.stateHash()`
cannot see it, because a landed entity's numbers are body-frame-relative and
identical on either side. `polarRadius` moved on 1,515 bodies and is the one
field that genuinely is presentation: `datumRadius` reads the equatorial radius
whenever `figure` is null.

**The bump is spent: `SYSTEM_ALGORITHM` is 4.** It was first held back to be
paid by the next change that touched generated system state, on the argument
that one version could cover both — which is a real saving only if the interval
costs nothing, and it does not: two builds reporting `system@3` while placing
Proxima Centauri II's pole 41° apart is exactly the disagreement the manifest
exists to make visible, and a handshake that cannot see it is worse than a
regenerated save. One bump covers every field that moved with it, including
`polarRadius`, which rides along rather than earning its own number.
[ADR-0027](docs/adr/0027-the-rings.md) carries the argument; `system.ts` carries
it at the constant; the rule is an invariant.

**Four figures were retired and copied forward anyway.** The pattern is the
same each time — a comment rewritten around numbers measured before the change
it describes:

- `MAX_CRATER_LEVELS` said Mercury's detail floor goes "from 14 to 16" at the
  deeper ladder. Measured at both caps, it is 16 → **15**: the floor _falls_.
  The 600 → 1,250 patch figure beside it was derived from that reversed delta
  and is gone rather than re-derived, because no rig here reports it.
- "The detail floor does not move" is true of the four-body zoo and false over
  192 bodies: Earth 15 → 17, Proxima Centauri II 14 → 16, Mars 15 → 16, Sirius I
  17 → 18, Barnard's b and c 16 → 17. `surfaceDetailFloor` is a probe search for
  where refinement stops paying, not a function of the ladder's depth, so it
  moves either way. **A figure measured at one operating point is a figure about
  that point**, again.
- `SLAB_AT` "moves from 48 to 56". It moves from **52**; 48 is the constant's
  own retired docstring, which the same commit had already corrected in place.
- Darwin–Radau "within 5%" is the accuracy given each body's own moment of
  inertia factor. A generated body gets the factor for its class, where the
  bound is 10% — which is what the branch's own test asserts, in two separate
  cases the doc had merged into one.

**Rings landed with no ADR and a plan that outlived it.** ADR-0027 now carries
the decision, and the two remainders — the record's missing per-ring profile
and the unmeasured multiple-scattering term — are
[roadmap rows](docs/roadmap.md#rings). ADR-0023's patch
cost is amended rather than overwritten: it is the evidence the GPU producer was
decided on, and the current 23.8–69.4 ms is a different measurement, not a
correction of that one.

## Three things the plans named as cheap, closed (3 Sep 2026)

**The terrain descent is the slow suite.** `gameEngine.test.ts` carried a
`describe.skip` around the one test that streams a landing — 101.5 of the root
suite's 102.9 s in one `beforeAll`, and the root suite is the whole of the Stop
gate — so the skip bought the gate its ten seconds by dropping "the ship lands
on the ground it drew" from `pnpm check` and CI as well. It is
`gameEngine.descent.slow.test.ts` now, a second vitest project behind
`pnpm test:slow` that `pnpm check` and CI run and the gate does not; the root
suite is 7–15 s and the descent is green again at 110 s. The engine recipe both
suites build from is `engine/headlessEngine.ts`, because a test file cannot
import a helper from another without running its tests. A root run started
beside the slow one went red on a timeout and green alone, which is the
contention the testing guide already warns about.

**The crosshair reads over the Sun.** The shell review measured a `sky-300/40`
ring at 1.05:1 against a star filling the frame — the one element with no panel
behind it, by design. The mark is a light hairline between two dark ones now
(`hud/crosshair.ts`): 11.3:1 over the Sun and 8.8:1 over Earth's disk on the
dark strokes, 9.8:1 over the sky on the light one, read off native-resolution
shots through the rig. An inverting blend mode was the obvious alternative and
fails on a mid-gray limb, where an inverted mid-gray is mid-gray; two dark
strokes and a light one cannot all vanish against one ground. `· projected` in
the destination list is `slate-400` under a dashed rule — the provenance device
the accessibility page names — rather than the retired `slate-500` at 3.4:1.

**The catalog is a tree with one tab stop.** `/planetarium` had 281 real tab
stops with the way home at 272, and 138 of them were catalog rows. The rows are
`treeitem`s with `aria-level`, exactly one of them `tabIndex` 0 — the current
row where it is drawn, else the first system — and the panel's `onKeyDown`
moves between them, folds a system with `→` and `←`, and climbs from a body to
its system; the disclosure buttons leave the tab order. The camera's arrows
already yield to a focused row, because every one is `yieldsToFocus` and a row
is a control inside `.hud-layer`, so nothing had to be stopped from
propagating, and the rig's census confirms the azimuth does not move. 148 stops
now, the menu at 133; what remains is six panels of instruments before the way
home, which is a landmark problem rather than a list one, and the shell plan
says so. Virtualizing the rows — the review's suggestion — was not taken: a
windowed list still cannot be tabbed through, and the depth was a semantics
problem rather than a rendering one.

**The atmosphere bake is off the arrival frame.**
[ADR-0028](docs/adr/0028-client-tasks.md). A jump to a generated system paid
39.7 ms of scattering bake inside a 43.3 ms frame, and the pool task the shape
wanted could not live in `packages/workers`, because the bake is in
`packages/rendering` at the same layer. The game's worker entry serves
`createGameTaskRegistry()` — the shared set plus `render.bakeAtmosphere` — and
a shell whose tables are in flight draws a vacuum for those frames. Measured on
the same jump into HIP 71683: three main-thread bakes before, none after,
twelve made on the pool. Two alternatives were declined in the record: moving
the scattering model into `universe`, which would put a rendering integrator
under the determinism rules, and a new `optics` package for one module with one
consumer.

## A guard that throws where its callers catch, and a version paid rather than deferred (4 Sep 2026)

A review pass over the branch, and two of its three findings are worth keeping.

**An `invariant` at the top of a function is a synchronous throw, and callers of
an async function do not catch those.** `WorkerPool.submit` opens with
`invariant(!this.#terminated)`, and both callers of `warmScattering` hang a
`.catch()` on the promise it returns, each with a comment saying a pool that has
gone away is the one rejection they handle. They handle nothing of the sort: the
throw leaves before a promise exists and lands in the per-frame `Bodies` update
and the 1 Hz prefetch interval. It never fired, because `session.dispose()`
nulls `pool` in the same statement as `terminate()` — which is the thing to
notice, since the code that reads as the guard and the code that is actually
guarding are in different files. Wrapping `submit` so the failure comes back as
a rejection makes the comment true. **The general shape: when a function is
`async` or returns a promise, a validation that throws is reachable only by
`try`, and a caller written around `.catch` will not see it.**

**A version deferred is a handshake that lies.** `SYSTEM_ALGORITHM` was held at 3
on the argument that the next change to touch generated system state would pay
for both at once. That trade only saves anything if the interval is free, and the
interval is exactly where the cost lives: `GENERATION_VERSIONS` is what `save.ts`
stamps and what `ClientHello` carries, so the deferral buys a `main` client and
this one agreeing on `system@3` while placing Proxima Centauri II's pole 41°
apart. It is spent — 4 — and one bump covers every field that moved, including
`polarRadius` on 1,515 bodies, which is presentation and rides along. A version
answers one question, whether the world a save was written against is the world
this build generates; it is not asked per field.

**And the version is a declaration, not a seed input.** `version.ts` said it is
"folded into the seed path"; nothing in `GENERATION_VERSIONS` reaches a seed, and
folding it in would be wrong rather than merely unimplemented — every bump would
move every body in the galaxy, including the ones the change never touched, and
the loader could no longer distinguish "this save's ground moved" from
"everything moved". So a bump moves nothing by itself. It is the honest half of a
change that already happened, and it has to be spent by hand.

## The sensor owns the frame, and the picture that was one transfer too dark (4 Sep 2026)

Phase 0 of the sensor chain is on the default
path: `render/sensor.ts` draws every frame through one `PostProcessing` around
the scene pass and the house curve, `scene/Sensor.tsx` takes the frame from R3F
at priority 1, the renderer is built at zero samples with MSAA on the pass, and
`ir.gpu()` measures through the chain.
[ADR-0029](docs/adr/0029-the-sensor-spine.md) has the decision and the three
facts about r182 that cost the handoff — the swap `PostProcessing.render` does
not undo on a throw, the draw against a pipeline still building, and the pass
gated on a frame counter only three's own loop advances — each of them now in
"Bugs the tests found" above.

What the handoff had ruled out was right and what it had not tried was the
answer: reading the canvas from inside the page, on one frame, through the
chain and through the renderer's own path, gave identical pixels — and the
renderer found sitting at `NoToneMapping` and a linear output. The screenshot
was never lying; the state under it was.

Measured on the M-series at 1600×900, DPR 1, occluded rig, one Chrome on the
GPU at a time, the world pinned by one save at tick 272, the baseline being the
parent commit in its own worktree and dev server, drained-queue ms per frame,
median of five sixty-frame runs after the first:

| Operating point                      | Baseline | Chain |
| ------------------------------------ | -------- | ----- |
| Earth from 14,400 km                 | 1.84     | 1.78  |
| Earth summit, converged              | 6.17     | 5.87  |
| Proxima Centauri d from orbit        | 0.47     | 0.49  |
| Proxima Centauri d summit, converged | 4.37     | 4.43  |
| `tng-intro` at frame 800             | 0.84     | 0.90  |

Against a 0.15 ms budget the spine adds at most 0.06 ms anywhere, inside the
spread. The plate gate is **zero** differing pixels at the four planetarium
points; the cutscene differs from the baseline by 531 pixels at 15/255 and from
itself across two boots by the same 531 and 15.

Two protocol facts for anyone taking plates across boots. A world paused before
its star survey has settled draws a sparser sky, differently each boot — the
first Proxima plates were 83 KB against 259 KB settled, and a patch of sky held
seven stars on one build and one on the other with the pause first, none of it
the chain's. And two boots paused at different ticks differ by a sub-pixel
drift of the surface that reads as hundreds of pixels at a few levels. The
sequence that is exact is `ir.look`, twelve seconds, then `ir.load` of one
save, then `ir.pause`: the survey has settled and the tick is the save's.
`ir.gpu()` under the old pass would have reported the quad's cost, not the
frame's; the first figures taken through it were about a path that drew the
scene once per forty submissions.

The one piece of phase 0 still open is the chain's own warm-up producer: the
quad's pipeline is the one compile the first presented frame pays.

## three r185, and what moving the renderer three releases costs (4 Sep 2026)

The renderer is on three r185.1, from r182, because
[the upscaler plan](design/plans/the-upscaler.md) needs
`@pmndrs/upscaler`, whose peer range starts at r184. The bump itself is two
lines; what it took to get the gate green again is worth the record, because
each item is a fact about three that nothing here would have predicted.

- **`compileAsync` no longer builds pipelines during its walk.** r185 queues one
  work item per object and processes the queue after the walk, one object at a
  time, yielding between them through `yieldToMain()` — `scheduler.yield()`
  where it exists and `requestAnimationFrame` otherwise. The GPU harness's
  frame stub returns 0 and never fires, so every compile that walked anything
  hung after its first object, and the warm-up test that counted pipelines
  synchronously after `warmCompile` counted none. `gpuSetup.ts` installs
  Node's own `timers/promises` scheduler, which keeps the frame stub honest —
  still no frame, still one `nodeFrame` — and the harness grew
  `holdNextPipeline()`, which holds the next async pipeline's promise open so
  the "frame drawn before the compile lands" window can be drawn inside on
  purpose rather than raced. The draw guard is not needed, and the review
  below found the re-cut hunk dead: r185's `Renderer._renderObjectDirect`
  draws only when `Pipelines.isReady` says the GPU object has arrived.
- **A refused shader is reported three times, on three turns.** The module
  error lands in the verb's own validation scope at once; r185 then reports the
  pipeline from the `.then` on its inner scope a turn later, and the compiler's
  diagnostics after `getCompilationInfo()` later still — into whatever verb is
  running by then. The harness's compute test failed for a shader the
  refused-shader test had asked for. A verb that fails now waits until the sink
  has been quiet for three turns and drops what arrived since it began.
- **`renderOutput` premultiplies.** r185's output node clamps alpha,
  unpremultiplies, tone-maps and premultiplies again, so a pixel the renderer's
  own path leaves at alpha 0 comes out black however bright its rgb was. The
  harness clears to alpha 0 by default and the sensor gate's "the frame the
  renderer draws for itself" compared black sprites against the chain's lit
  ones, worst pixel 0.93. Production clears opaque (`createRenderer` has since
  the flare's compositor artifact) and the gate now clears the same way. The
  chain writes alpha 1 and never sees any of this.
- **`@types/three` 0.185 puts every operator on `Node<'float'>` and none on
  `Node`.** Three hundred errors, almost all in the terrain kernel's five
  aliases, which were `type F = Node`; typed, the residue was a color uniform
  multiplied by a vector (the typings allow a scalar), a `mix` with a
  per-channel weight (the typings allow a scalar `t`), `mat3 × vec3` typed as a
  matrix, `attribute()` widening its type argument to `string`, and
  `NodeLibrary` declared as an empty class with `addToneMapping` gone from the
  types and present at runtime. Each got a cast with the reason beside it.
- **Two renames and a removal.** `PostProcessing` is `RenderPipeline` since
  r183 and the old name warns on every build; `WebGLCubeRenderTarget` cannot be
  used with the WebGPU renderer since r183 and `CubeRenderTarget` is its
  replacement — the bake, the planet's four-texel stand-ins and their test.
  R3F 9.7 still constructs a `THREE.Clock`, which r185 deprecates with one
  console warning per boot; not ours.

**The plate gate.** Baseline `origin/main` in its own worktree on port 5174,
this branch on 5175, one driven Chrome at a time, 1600×900 at DPR 1, the world
pinned by one save at tick 1158 (hash `108f8f67`) loaded and paused in one
task after the look, plates at `--max-px 0`, differences counted above 1/255:

| Operating point                            | Pixels differing | Peak   |
| ------------------------------------------ | ---------------- | ------ |
| Earth from 14,402 km, planetarium          | 15               | 15/255 |
| Earth summit, converged (877 patches)      | 1,205            | 29/255 |
| Proxima Centauri d from orbit, planetarium | 623              | 28/255 |
| Proxima Centauri d summit (838 patches)    | 16,607           | 11/255 |
| `tng-intro` at frame 800, parked           | 0                | 0      |

The cutscene plate was taken from `/cinema/tng-intro?t=800` parked on the
frame, and two boots of either build differ there in zero pixels — the
`ir.play` → `ir.pause` → `ir.seekCutscene(800)` protocol read the playhead at
799.67 on one boot and 800.00 on the next, and that third of a frame was 141,208
pixels of difference that had nothing to do with the upgrade. Every pixel that
differs at the summits is a rock. The ground is black in the amplified
difference and each instance of the scatter lights up on its sunlit face, in
place, by up to 11/255: r185's `transformNormal` is the inverse-transpose
normal matrix, normalized, where r182 divided the normal by the squared column
lengths and multiplied by the matrix — right for a rotation with a uniform
scale and wrong by a little for the scatter's per-instance scales. The rocks
are now lit by their true normals. Nothing else in the frame moved.

**Cost**, `ir.gpu(60)` through the chain, the smallest of three at each point,
both builds under the same conditions:

| Operating point                      | r182, ms | r185, ms |
| ------------------------------------ | -------- | -------- |
| Earth summit, converged              | 6.02     | 5.72     |
| Proxima Centauri d from orbit        | 0.66     | 0.72     |
| Proxima Centauri d summit, converged | 4.45     | 4.74     |

Level within the spread of the runs; the first baseline pass read 12–16 ms at
the Earth summit with something else on the GPU, which is the reminder that a
figure taken beside anything is a figure about that thing.

One flake surfaced in `pnpm check` and is not the upgrade's:
`packages/physics/src/universal.test.ts`'s "agrees with the element form on
every ellipse" missed its tolerance by 0.05 % at eccentricity 0.9888 on seed
1192846684, and the package has no dependency on three and no diff on this
branch. It passes on the next seed; the bound wants a look near the parabolic
end.

## The review of r185: the patch was dead, the second mesh compiled wrong, and boot is level (4 Sep 2026)

A review of the bump above against the three sources rather than against the
entry, before it shipped. [ADR-0030](docs/adr/0030-three-r185.md) carries the
decisions; the mechanisms that must not come back are in "Bugs the tests
found" above. What it turned up, in the order it matters:

- **The re-cut draw guard was dead code.** r185's `Renderer._renderObjectDirect`
  calls the backend's draw only when `Pipelines.isReady` says the GPU object
  has arrived, so the hunk sat under a gate that never let its case through.
  Measured: hunk stripped, `warmup.gpu.test.ts` green; hunk stripped and the
  gate disabled as well, `no overload matched for setPipeline`. Every
  sentence saying r185 as shipped throws was written from the r182 fact. The
  patch is gone and the test holds the gate.
- **A group warmed whole compiled its second mesh against the wrong target,
  a warm-up dummy at the origin was culled, a pipeline hold leaked into the
  next test, the sensor gate's alpha count was vacuous, the tone curve
  installed once and said twice, and the sensor restored two of the three
  fields `RenderPipeline.render` swaps.** Each is in "Bugs the tests found"
  or in the commit that fixed it, with the number that settled it.
- **A browser without `scheduler.yield` pays a frame per yield, and a hidden
  one never boots.** three's `yieldToMain` falls back to an animation frame;
  Safari 26 has no `scheduler` and Chrome before 129 no `yield`; boot is
  designed to finish hidden. `render/schedulerYield.ts` installs a
  `MessageChannel` yield at the entry point. Not measured in a browser that
  needs it — the rig's Chrome is 152 and has the native one.
- **One finding was wrong.** The type argument on `attribute<'vec3'>(name,
'vec3')` is not a restatement: the parameter is unconstrained, so the
  literal widens to `string` and `.mul` disappears — three type errors and
  one silent `Node<string>` on a `colorNode`. It stays, with the reason
  beside it.

**Boot wall time**, which the entry above did not measure. The `preload`
measure under `?timing=full` — the same two clock reads as the `scene
warmed` log line's `ms` — at the home poster, occluded rig at 1600×900, DPR
1, one Chrome on the GPU at a time, `origin/main` on r182 served from its own
worktree on port 5174 and this branch on 5175, six boots per build on a wiped
Chrome profile, the first cold and the five after it warm:

| Build | Cold, ms | Warm, median of five, ms | Warm spread, ms |
| ----- | -------- | ------------------------ | --------------- |
| r182  | 1,481    | 1,425                    | 1,404–1,472     |
| r185  | 1,508    | 1,430                    | 1,422–1,449     |

Level: the median moves 5 ms, inside either spread, and the driver's own
"renderer ready" is 5.3–5.4 s cold and 2.9 s warm on both. A cold profile
costs the driver's first light two seconds and the preload almost nothing, so
Chrome's shader cache is not where boot's time goes; the textures and the
bakes are.

Two rig traps, for the next comparison. A dev server started in a background
task behind `| head` dies of SIGPIPE after that many lines, mid-run, and the
boot whose fetches then fail reads a _third_ of the real preload — 433 ms —
because a texture that fails to decode is one fewer unit; redirect to a file.
And the profile wipe for a cold boot races the Chrome `--down` just closed,
which is still releasing files; wipe it in a separate call.

## One set of rules for three hosts (04 Sep 2026)

The shared agent machinery stays in `.claude/`. Codex discovers the same skills
through relative directory symlinks, reads the same agent briefs through TOML
adapters, and translates its lifecycle payloads before calling the existing
hooks. Copying the bodies produced nonexistent `.Codex/rules/` references and
checkout-specific hook paths; neither belongs in a worktree-portable setup.
The adapter normalizes the Git root, marks source deletions, and retains a
failed Stop gate's retry budget across Codex continuation turns.

`AGENTS.md` carries all 64 imperative rules; their full explanations and
exceptions live in `docs/agents/invariants.md`. The shorter startup card points
to that record before work in a governed area. Claude's rule extracts and
Cursor's references retain their paths, so reducing startup text does not
remove the reasoning or require maintaining a second set of constraints.

## A second hull, a ship the player picks, and solo behind a dev flag (4 Sep 2026)

`data/models/` now holds two hulls. The Rocinante — the _Corvette_-class light
frigate of _The Expanse_, in its MCRN _Tachi_ livery — joins the Enterprise-D,
CC BY 4.0 by Jakub.Vildomec, ~141k triangles against the Enterprise's ~50k, with
four 1K PBR material sets and the same `asset.extras` attribution block the
Enterprise carries, so the credit travels with the file. **Scaled to 46 m**, the
length the Expanse wiki and the official _Ships of the Expanse_ RPG both give;
the loader divides that by the model's own nose-axis extent exactly as it does
for the Enterprise's 642.5 m, so `engine.hull` reads length 46, beam 16 in
flight, and 642.5, 467 when the Enterprise is chosen back. The bow is +Z — the
drive cone sits at the model's −Z, the antennas at its +Z — which the loader's
half-turn faces to the game's −Z.

Two changes made the manifest a chooser rather than a constant:

- **The manifest is a data module now, `render/ships.ts`, holding no Three.js.**
  `state/preferences.ts` needs the set of ship ids to guard the stored choice,
  and it is imported by the Node preferences suite; `shipModels.ts` imports
  `three/webgpu`, the `GLTFLoader` and an `import.meta.glob` of the `.glb` files,
  none of which can load in Node. So the JSON lives in a leaf both import, and
  the loader is the only thing that pulls the renderer in.
- **`render.ship` is a preference like any other** — a string id into the
  manifest, guarded by `oneOf(SHIP_IDS)`, defaulting to the Enterprise so every
  screenshot and the reference cutscene keep their framing. `ShipModel` reads it
  live and reloads the hull without a page reload, which here rebuilds the
  renderer and loses the camera; the boot warm-up reads it too, so the compiled
  hull is the one that will be drawn. The chooser is an `OptionGroup` at the top
  of Display settings, the label a short chip and the value the id, so a saved
  ship survives a name reword. A stored id this build cannot load degrades to the
  default the same way a missing hull degrades to the debug cone.

Solo flight is offered from the menu **in development builds only**:
`isEnterable` now returns true for a `built` mode when `import.meta.env.DEV` is,
which Vite folds away in a production bundle. The routes stay mounted regardless,
so a pasted `/play/solo` still resolves in every build — the gate is about what a
visitor is invited into, not what the build can do.

## The sensor keeps its default sky, and half a pixel is not half resolution (4 Sep 2026)

[ADR-0031](docs/adr/0031-the-sensor-response.md) records the lens-driven sensor.
Production is the visual reference: Natural retains its calibrated lighting,
fixed exposure, ACES fit and integrated sky, while Neutral and Direct expose the photographic alternatives. The GPU
hue sweep measures less than 0.00002° drift under Neutral, and the two-meter
blur measures 36.318 px against 35.834 px from the thin-lens equation.

Two defocus bugs were visible in the recovered implementation. A 0.5625-pixel
circle replaced a sharp signal with the half-resolution layer, reducing a 0/1
stripe to 0.5; and a large maximum circle elsewhere reduced a uniform
foreground's 0.25 to 0.00499. Coverage fades through the subpixel interval, and
normalized color is separate from foreground edge opacity. Both GPU regressions
failed before the fixes. Exposure clamps also failed with adaptation held, and
P3 configuration threw when `getConfiguration` was absent; their regression
tests reproduced both defects.

The glare test's 3.55% skirt error was 0.053% of the whole half-float image.
The isolated halo integrates to 396.143 for a 400-unit source, within the 2%
kernel gate; the resolved image retains 399.787, within 0.1%. The P3 spike in
Chrome 152 on this display reads P3 red as [1.09277, -0.22668, -0.15015] through
an sRGB float readback. Its headroom report is absent, so the explicit cap stays.

The framed Bennu check caught an automatic gain of EV 8.11 against the
production calibration at EV 14.61: nearly white instead of a dark asteroid.
Natural retains that calibration, including the dark-body lift and star
stop-down, while the photographic Composite presets meter normally. Its
regression test fails with automatic gain applied to Natural. The full WebGL 2
chain also draws an opaque calibration plane with no GL error.

The FFT tier, spectral filters and photo export remain open. The plan states
that scope rather than describing every proposed phase as finished.

## The stars were moving from their sprite quads, and Titan lost its Sun (4 Sep 2026)

The sensor's velocity node read a star's instance for its current position but
the unit sprite quad for its previous one. A one-meter camera translation past
a star at ten kilometers read 0.02525 NDC in the blended motion target, where
the star's projected motion is below 0.001. Feeding the same instance into the
previous-position varying removes the invented velocity; the GPU regression
also checks the motion/depth ratio against the projection, so zeroing velocity
does not pass. The homepage keeps motion blur enabled.

The homepage's phase sweep runs inside the observatory against `renderTime`.
A wall-clock animation outside the engine kept rotating the camera after
pause. The paused rig holds its time and both orbit angles for 120 frames, and
90 composited frames at 60.7 fps differ by zero pixels. Its keyboard context
mutes game controls, including pause, warp, save/load and sensor response,
while preserving Settings and the keys sheet.

Natural retains the calibrated glow and horizontal streak around the Sun.
Removing them left Titan's haze with a ghost chain around an almost invisible
point: the sampled point's energy cannot reproduce that authored production
halo. Neutral and the other photographic responses retain the sensor PSF core.
The 1600×900 DPR 1 Titan plate is compared with the live production preset.

The browser driver compares paths and requested query keys when attaching,
but not origins. A request for production at the same path can reuse localhost.
Force a fresh navigation across hosts and verify `location.href` before calling
a capture a production reference.

## The canvas forgets its gamut, and a morphed vertex is not a moving one (5 Sep 2026)

Review of the sensor branch, with the defects that must not come back.

three configures the WebGPU canvas lazily and drops that configuration on
every resize: `updateSize` deletes the canvas target's record, and the next
`context` read runs `configure()` again with no color space. R3F's `setSize`
after the renderer factory resolves is the first such resize, so a P3 canvas
declared at build was sRGB again by the first frame while the encoder kept
writing P3 primaries and `ir.status()` kept saying P3. The declaration is
re-applied from the canvas target's `resize` event, after three's own listener.

The velocity attachment compares `positionLocal`, which a `positionNode`
assigns, against `positionPrevious`, which is the raw attribute unless
something assigns it. The terrain and water morphs displace a vertex by up to a
child cell and reported the displacement as motion every frame. Both morphs
now assign `positionPrevious` as the star sprites do. The symptom is bounded,
not observed: parked at Earth's `summit` site at 2 m, 1600×900 at DPR 1,
blur forced on through the presentation stack and the shutter at 0.25 s so the
blur fraction is 1, the plate with blur differs from the one without by 812
pixels above 8/255 before the fix and 928 after, on 877 converged patches.
Whatever the morph fed the attachment at that window was under the blur's
reach; a moving camera and a retina buffer are not measured.

The scene target can hold +Inf: each draw clamps at 65,504 but the blend does
not, and beyond about 4.4 AU the Sun is a clamped disk under a clamped sprite.
Six octaves of PSF weights spread one such texel across the frame, and the
`× 0` dependency terms in the output turned it into NaN. Every optical pass
bounds its first read; the Sun's sprite is skipped where its disk is drawn but
still anchors the integrated ramp, which had re-normalized the whole sky on
Sirius the frame the disk resolved.

The motion attachment had no blend mode, so the flare's quads at twenty
meters replaced the depth of the sky behind the Sun over their footprint; at
1.5× zoom or f/1.4 on a retina window that was enough to enable defocus and
smear the pixels under the glow. Overlays now write a zero motion vector under
an alpha blend on that attachment, through `sensorRadiance(material, true)`.

The homepage sweep ran on the simulated clock, which is warp × wall time, and
the menu mutes every key that would reset the warp. It runs on presented
seconds, held while the clock is paused.

## An address outlives its bake, and a resize can change its answer (5 Sep 2026)

A seed change can replace a body at the same address without replacing the
renderer. The orbital baker's address-only cache then returned the old world's
maps; its separate set of flat addresses could suppress a new world's bake
entirely. Loaded body identity is now the validity check, including when a tile
batch completes without another frame asking for that body. Jobs and both cube
targets retire together. The baker is constructed in its owning effect because
StrictMode's setup, cleanup, setup sequence must create a fresh lifetime after
disposal. A failed tile also cancels the rest of its batch instead of spending
their work on a bake that cannot finish.

Choosing a source and recovering from its retirement were separate decisions
in the streamer and baker. The shared `Heightfields` module keeps a request's
cancellation handle valid when its preferred adapter retires and the fallback
takes over. The source advertises shape and level limits; the caller keeps
ordering, cache validity and geometry assembly. [ADR-0023](docs/adr/0023-the-gpu-producer.md)
records the adapter contract.

Reapplying P3 after resize was not enough: the callback discarded the result,
so a failed P3 configure left the encoder and diagnostics claiming P3 over an
sRGB canvas. `CanvasGamut` keeps the current agreement and owns its listener.
The sensor's optical passes similarly own the material/target pairs that are
warmed, drawn and disposed; the sensor no longer reconstructs a pass's warm-up
list from parallel arrays. [ADR-0031](docs/adr/0031-the-sensor-response.md)
records those lifetimes.

The regression checks fail when stale-bake reuse, ignored gamut renegotiation,
missing fallback or repeated optical disposal is restored. The affected GPU
suites pass, including a real orbital bake and readback. In Chrome at 1280×800
and DPR 2, two resizes retain agreement between P3 canvas, encoder and reported
gamut; a standard-output remount replaces both renderer and baker and reports
sRGB in all three places. Both Earthrise captures render through the optical
chain after the change.

## Checkpoint before the long gate (5 Sep 2026)

This four-module refactor stayed uncommitted through focused tests, browser
checks and most of the full gate. That made recovery depend on one large
working-tree diff. The user's instruction is explicit: commit each reversible
step, then verify it. The working card and shared branching rule now require
checkpoints before lengthy verification or the next large phase. A commit can
say which checks remain; a failed check becomes a follow-up fix commit rather
than a reason to withhold every completed step.

The shared checkout's full gate stopped at formatting in sixteen unrelated,
untracked WebGPU skill files that appeared during the run. Those files were
preserved. A detached verification worktree held byte-identical copies of all
twenty-eight changed files and its own frozen-lockfile install.

The first isolated run timed out in the crater-field continuity property and
the terrain streamer's arrival test at 20 s, with the browser already closed.
Those two files passed all twenty-eight tests with two workers in 10.67 s.
`VITEST_MAX_WORKERS=2 pnpm check` then passed all 1,650 regular tests, the slow
terrain suite, documentation validation and the production build. No timeout
or assertion was weakened. The testing guide records the worker-limit command
and the distinction between lifecycle tests, actual GPU readback and browser
host checks. The affected GPU run passed twenty-six tests; physical adapter
access was required after sandbox initialization failed.

One last driver check combined inspection steps with `--down` and printed only
that Chrome had closed. `main()` handles `--down` before step processing, so
the checks never ran. Shutdown belongs in its own invocation with the same
port. The driving guide and shared drive skill now say so; successful process
exit alone is not evidence that an inspection batch executed.

## The naked-eye sky is a second catalog file (5 Sep 2026)

M1 of the galaxy sequence. The star field is a survey of the cells
around the player — a 100 ly cube — and the constellations are not in it:
Betelgeuse is 500 ly out, Rigel 860, Deneb 1,400. `data/catalog/stars-sky.irsc`
is every HYG v4.4 source beyond 150 ly at apparent V ≤ 6.5: 7,515 systems from
7,519 rows, the farthest at 3,198 ly, every one with a Hipparcos number, none
already in the volume. `readCatalog(volume, sky)` reads the pair as one catalog
under one version, `<volume>+<sky>`, and the manifest states that version at
the top with each file's own beneath.

**The plan's estimate against the measurement.** The plan put the file at
about 9,000 stars and 60 KB brotli at a 16-byte record. The record the game
ships carries the id, the common name and the spectral string, and costs
25.6 B per system after brotli — the same as the volume — so the sky is 449 KB
packed and 188 KB brotli, and the pair 907 KB and 366 KB. Decoding both under
Node is 43 ms against 21 ms for the volume alone; six searches over the
doubled key set take 8.2 ms against 1.9. In Chrome on the dev server under
`?timing=full`, `catalog.decode` is 57–62 ms over three reloads against 30 ms
for the volume, and `catalog.fetch` is 8–9 ms either way — localhost, so the
download cost is the 366 KB brotli figure and not that span. The apparent-magnitude histogram is
in the manifest — 1, 5, 18, 74, 203, 862, 2,899, 3,453 systems at V −1
through 6 — because it is the input the completeness rule is fitted against
and the reader that fits it should not re-derive it from rounded magnitudes.

**The sky stays out of the cell index.** The obvious merge counts a sky star
in `inCell`, and `proceduralCount` subtracts that count from the density
model, so a cell 500 ly out would generate one fewer star for each member
that happens to be naked-eye from Earth, and the cells straddling the 150 ly
edge would lose procedural stars inside the volume the survey reads. 190 sky
stars sit in the 161 cells the sphere touches. A sky star therefore answers
`get`, `find`, `search` and `resolveSystem` and is drawn from anywhere, and is
absent from `inCell`, `within`, `systemsWithin` and the travel panel; the
ingest test asserts every one of the 4,096 cells in the sphere's bounding box
answers the same with the sky loaded, and that a 40 ly `systemsWithin` from
Sol returns the same ids. Generation learns about bright far stars through a
magnitude limit carried like `completeRadius`, which is M9's job, not a count.

**The volume's version string had drifted from its formula.** The rebuild
moved it from `2b24daf0` to `01c631cc` on byte-identical stars and planets:
re-encoding the committed file reproduces its bytes exactly, and the current
digest formula over the committed data gives `01c631cc`. The committed string
came from an earlier formula in `apps/ingest/src/main.ts`, changed after the
asset was built and never refreshed by a rebuild. The version exists to change
exactly when the data changes; a formula change without a rebuild makes it say
"unchanged" about a file a rebuild would rename. `apps/headless/src/catalog.test.ts`
now holds the three versions together.

**Orion is the assertion.** Its seven brightest are held to published J2000
coordinates within 0.02°, and Betelgeuse to Rigel within 0.1° of 18.62° — a
separation no rotation of the frame can change, so it checks the rotation
itself where the per-star test checks the transcription. HYG agrees with the
published positions to arcseconds. The plate is the planetarium 64,000 km
above Earth at a 29.7° vertical field, aimed at Alnilam with Earth's limb at
the bottom edge, and a drawn star sits under each of the seven marks the
catalog directions project to. `.scratch/orion-aim.mjs` is the aim: it
samples `ir.observatory.eye` at four angle pairs to recover the target's
axes, because the observer offset is built in the target's own frame and no
verb states that frame.

**From Earth orbit, Natural draws every star at the ramp's floor.** The
integrated ramp anchors on the brightest star in the survey whether or not
its disk is drawn, and inside the Solar System that is Sol, 25 magnitudes
above Sirius; every sprite lands at visibility zero and the seven are drawn
but not distinguished from a V 6 star. The anchor is deliberate — dropping a
resolved sun from it steps the whole sky the frame the disk crosses the
sprite threshold — and the consequence is the operating point M4's exposure
work has to measure: the faint sky beside a sunlit body, through each
response.

**Two test mistakes worth not repeating.** A published direction scaled to
one meter: a universe position is 2.5 × 10²⁰ m from the origin, a double
resolves about 3 × 10⁴ m there, and the expected direction came out 65° off
as rounding noise — scale to the star's own distance. And `search('rig')`
returns Rigil Kentaurus first, at 4 ly, above Rigel at 860; that is the
ranking rule working, and the test now asks for `rigel`.

## The sky keeps the volume and shares its system identities (5 Sep 2026)

PR 62's review exposes two independent failure paths. Both host loaders treat
an unreadable optional sky as a reason to discard a valid volume. They now
retry the volume alone. Fixtures prove corrupt and incompatible skies preserve
all 7,123 local systems, while a missing sky exercises the same result.

HYG companions on opposite sides of 150 ly can carry different HIP ids.
Excluding by packed id misses that they share `comp_primary`. Group exclusion
removes one duplicate from the real asset: 7,514 sky systems, version
`sky-0414d660`; the volume bytes stay identical. The sky digest includes both
selection bounds even when changing a bound selects the same rows. Source-id
ties also settle equal component numbers so reversing CSV rows cannot change
the selected primary. Regression tests fail before each fix. The sprite
selection property identifies generated stars by unique id-derived names.

Baseline `pnpm check` passes at PR 62's `76cef98`. The review fixes pass 74
focused tests and all five TypeScript projects; the full gate follows M2.

## The galaxy can be measured from outside (5 Sep 2026)

M2's `galaxy-field@1` is a CPU preview beside active `galaxy@2`.
[ADR-0032](docs/adr/0032-the-stellar-field.md) records the version boundary,
sources and calibration assumptions. `ir.galaxy()` exposes samples, count
quadrature, tangent longitudes and six plate selections through `openSession`.
The session hash is identical before and after making the plates.

For the default session seed, the normalization is 0.09487290001358409 and
solar density is 0.1 star/pc³. The 30 kpc-radius, ±10 kpc-height cylinder holds
116.107 billion stars on a 120 × 96 × 96 grid and 116.185 billion on a
240 × 192 × 192 grid, a 0.067% difference. The finer population totals are
58.642 billion thin-disk stars, 10.242 billion thick-disk stars, 2.394 million
young-arm stars, 46.145 billion bar/bulge stars and 1.153 billion halo stars.
The halo above the reference cylinder remains outside this count.

The six tangent longitudes are Scutum 32.70°, Sagittarius 47.26°, Carina
283.23°, Centaurus 308.79°, Norma 327.79° and near-3kpc 25.54°. All are within
3° of Hou & Han's medians. Reid's unadjusted Scutum and Sagittarius
quadrant-IV pitches miss that bound; calibration moves each by one published
standard deviation. Chen's power-law warp begins at 7.72 kpc, not the plan's
20 kpc, and displaces the model's solar mid-plane by −6.39 pc. The Sun's
catalog position stays unchanged.

`pnpm sim --galaxy-plates .scratch/galaxy-m2/plates --galaxy-width 384 --quiet`
writes six PNGs, raw float64 radiance and a report. Node 26.5.0 on this Apple
Silicon host takes 20.5 s for face-on, 26.5 s for edge-on, and 10.4 s for the
observer plate. These are CPU wall times, not GPU budgets. The display's
asinh stretch reveals the faint arm modulation; isolated population plates
show the arms, bar and halo without retuning their densities. Every view uses
the same display parameters. There is no dust, resolved-star masking or
physical sensor calibration. The PNGs cannot establish visible-band brightness.

The focused M2 checks pass 22 tests: finite nonnegative samples, solar
normalization, order independence, tangent locations, azimuth wrap, converged
counts and rays, additive population emission, unchanged session state and
fixed numeric references for three plates. PR 62's five Copilot comments and
the companion-order bug are addressed in the preceding checkpoint. The full
`pnpm check` passes at `3936e35`: 118 files, 1,704 regular tests, four slow
tests, documentation build and production build. `pnpm sim --self-test` passes
12/12. A final catalog rebuild produces no diff. The branch remains local,
based on PR 62 at `76cef98`; no M2 PR is opened.

## Counting the galaxy belongs in the slow suite (05 Sep 2026)

PR #63’s first completed CI gate passed 1,703 tests and timed out on the
count-convergence test at 20 s. The same four-test file passed in 8.55 s
locally with two workers. Its two quadratures evaluate 9,953,280 field
positions, so the test now uses `.slow.test.ts` and a two-minute call-site
budget. Both grids and every assertion stay intact; `pnpm check` still runs
it. Moving the expensive integration out of the regular suite also removes
that cost from the per-turn hook.

## A diagnostic must name the population it integrates (05 Sep 2026)

Copilot’s review of PR #63 found that a runtime population typo fell through
to composite emission and returned a plate labeled with the typo. The ray
integrator now validates membership in `POPULATION_NAMES` before lookup,
even for a ray outside the field. Tests also reject inherited property names
and `null`. The ADR-0032 index row is back inside its Markdown table.

Self-review found that a width-only plate request kept the fixed default
height, stretching the projection. The omitted height now follows the width:
square face-on, half-height edge-on and observer views. Eight regression cases
failed before these two API fixes. The plan’s command inventory now names the
implemented exporter. Field samples, explicitly sized plates, and the field
version are unchanged.

## The arm curve kinked, and its density jumped (05 Sep 2026)

Self-review of PR #63 found a discontinuity beyond the centerline: the
Gaussian distance projected by the pitch on either side of a kink, so a hard
pitch branch changed off-ridge density instantly. Four of six new boundary
regressions failed; Sagittarius’s ridge sum jumped by 0.03514 at a 300 pc
radial offset across a two-nanoradian step.

Width projection now blends from 1° before to 1° after each kink. The measured
centerlines and tangencies are untouched. This changes field values, so the
preview spends `galaxy-field@2`; active generation stays unchanged. The fine
reference count is 116,184,595,789.68 stars. The edge-on and observer numeric
plates change and receive new versioned references. `VITEST_MAX_WORKERS=2 pnpm check` passes at `33f50fb`: 1,717 regular
tests, five slow tests, documentation and production builds. The headless
self-test passes 12/12. All six 384-wide v2 plates were regenerated and
visually checked in `.scratch/galaxy-m2/plates-v2`.

## The disk reaches the sensor, and the rig starts clean (05 Sep 2026)

M3 starts from PR #63 at `bdbfd93450dd38726e77478256a82ba12c074e18` on
`codex/galaxy-the-disk-is-visible`, open in [PR #65](https://github.com/jonjaques/inertialref/pull/65)
against PR #63’s branch. The CPU reference remains
`galaxy-field@2`; the port is `galaxy-tsl@1`. The live external instrument and
its depth/ownership limits are recorded in [ADR-0032](docs/adr/0032-the-stellar-field.md).

The first browser view was washed out by the local Sun's relative-brightness
glare. Lowering the exposure only revealed its ghosts. Isolating the volume
showed that its radiance was correct: fixed external views now use physical
star flux and the sensor PSF, while the ordinary camera keeps its prior look.
The CPU/GPU comparison includes two seeds, nonzero fields, axes and their
neighborhoods, arm kinks and the extrapolated join, plus 33 complete/clipped
rays. The 1% bound is unchanged. GPU composition also checks a black foreground
sphere, repeated deterministic frames and an odd-size resize.

On a MacBook Air with a 10-core Apple M5 GPU and 32 GB shared memory, macOS
26.6.2, Chrome 152, WebGPU/Metal, at 1920×1080 and DPR 1, the owned target is
480×270 rgba16f: **1,036,800 bytes (0.989 MiB)**. The existing scene and sensor
retain their own targets. Three batches of 40 submissions per view, through
`ir.gpu(40)` with the animation loop held and the GPU queue drained at both
ends, measured:

| View    | Full sensor frame | Same frame without volume | Incremental volume and composition |
| ------- | ----------------- | ------------------------- | ---------------------------------- |
| Face-on | 14.66–14.69 ms    | 4.08–4.09 ms              | 10.58–10.61 ms                     |
| Edge-on | 27.23–27.39 ms    | 4.08–4.09 ms              | 23.14–23.31 ms                     |

Each measured 40-frame batch produced exactly 40 volume updates. These are
wall-clock queue measurements including submission overhead, not timestamp
queries; the output was extended Display P3 with headroom 2. The 2 ms volume
target remains open. There is no temporal reuse, dust extinction, partial-ray
foreground integration, or M6 bandpass calibration. r185's first-use cached
function ordering rebuilds one integral pipeline after warming; subsequent
frames add none. The full physical-GPU suite passes 69 tests in 17 files. In the live
browser, a 65 m black sphere 500 m in front of the instrument masks the volume.
Resizing to 953×617 produces a 239×155 target (296,360 bytes). Switching the
canvas from extended P3 to standard sRGB retires the old target to zero owned
bytes and resumes the same edge-on instrument with a new ready target.

The driver now clears local storage and cookies before each invocation's boot.
It leaves the app before clearing the current and requested origins so an
already-running instance cannot retain or write back old preferences.
`--keep-storage` retains them and permits a warm attach; IndexedDB saves and
asset caches remain. A harmless storage marker and cookie survived the old
default, disappeared under the new default, and survived
`--keep-storage --fresh`. The shared drive skill and browser guide describe
that contract.

`VITEST_MAX_WORKERS=2 pnpm check` passes: 120 regular files / 1,723 tests,
two slow files / five tests, documentation and production builds. The headless
self-test passes 12/12. A newly launched clean Chrome session verifies resize
and renderer remount without console errors; the only warning is the existing
Three.js Clock deprecation.

## Earth can leave the picture without moving the world (05 Sep 2026)

M4 is open in [PR #66](https://github.com/jonjaques/inertialref/pull/66) on
`codex/galaxy-earth-to-the-disk`, targeting M3's branch at `d980228`.
[ADR-0032](docs/adr/0032-the-stellar-field.md)
records the camera and sensor contracts. The route's target, 30 kpc above the
center, is about 101,400 ly from Earth: a literal 100,000 ly ceiling clips it.
The ordinary observatory's ceiling is therefore 110,000 ly. The field stays
`galaxy-field@2`; the interior sampling port spends `galaxy-tsl@2`.

Two integration mistakes earned regressions. Resuming from progress alone
reconstructed the route's original angles after a manual orbit drag and jumped
649,127,422,775,389.6 m. Timed travel now starts from the complete displayed
orbit state, and Hold preserves that state. The 2,400 s instrument also exceeded
the persisted lens's 30 s ceiling: the picture used the long exposure while the
controls still described 1/60 s. The shared shutter control and guard now reach
3,600 s; the existing request bridge carries the instrument into the preference
and back into a newly bound engine. Both tests failed before their fixes.

The response plates in `.scratch/galaxy-m4/` use one pose and lens per comparison.
The outside and Earth-orbit instrument uses 90° vertical FOV, f/2, 2,400 s,
ISO 400: EV100 −11.2288, pre-exposure 2,000, residual gain 1. Natural clips Earth.
A 1/40,000 s plate at the same pose preserves Earth's surface and loses the faint
field, a 26.5165-stop separation. The interior sky comparison uses 60 s, f/2,
ISO 400, EV100 −5.9069. These are emission-only preview exposures, not M6's
photometric acceptance. There is no dust, resolved-light subtraction, or
partial-ray transport between an internal opaque body and the observer.

On Apple M5, 32 GiB shared memory, macOS 26.6.2 and Chrome 152 WebGPU/Metal,
production at 1920×1080, DPR 1, extended Display P3 with headroom 2, three
40-frame queue-drained batches per response measured:

| View / response    | Complete frame | Without volume | Added volume and composition |
| ------------------ | -------------- | -------------- | ---------------------------- |
| Outside / Direct   | 17.43–18.04 ms | 3.97–4.22 ms   | 13.21–13.86 ms               |
| Outside / Neutral  | 18.06–18.70 ms | 4.20–4.29 ms   | 13.78–14.50 ms               |
| Outside / Natural  | 14.69–14.88 ms | 3.65–3.70 ms   | 10.99–11.19 ms               |
| Interior / Direct  | 32.39–35.53 ms | 2.12–2.27 ms   | 30.13–33.36 ms               |
| Interior / Neutral | 28.56–30.37 ms | 1.70–1.73 ms   | 26.86–28.63 ms               |
| Interior / Natural | 36.94–39.90 ms | 2.15–2.48 ms   | 34.51–37.75 ms               |

These are sequential wall-clock measurements including submission overhead,
not timestamp queries or a ranking of response algorithms. Every accepted
batch produced exactly 40 volume updates. The first interior Neutral run
was discarded: scene settlement resumed animation during its batch and the
update counts were 43–49. Repeating after settlement produced 40 with the
volume and zero without it. The 2 ms target remains open; the interior
quadrature costs more than the outside view. Raw runs are
`measure-disk-natural.json`, `measure-responses.json`, and
`measure-interior-neutral.json` in the evidence directory.

The volume owns 1,036,800 bytes at 480×270 rgba16f. Resizing to 953×617 at
DPR 2 produces a 1906×1234 drawing buffer and a 477×309 target,
1,179,144 bytes. Changing extended P3 to standard sRGB retires the old target
to zero bytes and resumes exactly the same galactocentric observer origin
and journey; returning to automatic output restores a ready extended target.
The production controls perform Earth Orbit, Travel Out, Hold, and Return;
the held state is unchanged after 600 ms. Browser reports contain no
unhandled errors. The ordinary Three.js Clock deprecation remains.

`VITEST_MAX_WORKERS=2 pnpm check` passes after both regression fixes:
1,742 regular tests in 123 files, five slow tests, documentation and production
builds. The physical GPU suite passes 71 tests in 18 files; the headless
self-test passes 12/12. The observer quadrature agrees with the finer CPU
reference within 1%, and 80 complete/clipped GPU ray cases agree with the CPU
observer profile within the same tolerance.

The full 36-second outward and 36-second return route completes in the
production capture, with 99 diagnostic samples over 2,998 animation frames.
The frozen world hash stays `bd75d6b3`, orientation changes by zero, and the
maximum adjacent log-distance step is 0.038790. The selected local population
never exceeds 10,155 sprites. All 5,000 captured compositor frames are nonblack;
the darkest grayscale mean is 8.2663/255. The renderer carries no camera/lens
finiteness or survey-bound failures. The first capture frame retains the view
before the initial instrument seek; timed travel starts after the endpoint
hold. The evidence script now waits for the initial seek to present before
starting a recording.

The full export is 5,000 frames at 37 fps, 135.135 s; the retained 85-second
`journey.mp4` excerpt includes both directions and endpoint holds. The driver
finds seven isolated brightness excursions, 203–396 pixels each at its
480×270 comparison size. Inspection of the neighboring frames and difference
map localizes them to the bright foreground point. Clearing the central
71×76 comparison region leaves zero threshold-crossing pixels in all seven
pairs (`point-flicker.json`). There is no corresponding camera or diffuse-field
jump. This is a lighting limitation, consistent with an unresolved point's
raster coverage at the extreme exposure, not a diagnosis proved by this test.
The 37 fps capture also cannot rule out every one-frame artifact. Keep both
limits beside the clip; it is not an artifact-free claim.

## An endpoint distance is not an endpoint pose (05 Sep 2026)

PR #66's review found two gaps after manual camera gestures. Seeking Earth
Orbit retained free look: with a half-turn offset, the camera's forward
direction dotted with the direction to Earth was −1. Immediate journey seeks
now clear that offset; timed travel and Hold preserve it.

At progress one, an orbit drag moved the eye 8,244 pc from the destination
without changing its distance from Earth. The distance-only progress kept
Travel Out disabled. Both destination buttons now allow reasserting their
endpoint while a journey exists; Travel Out also starts a new journey.
Five regression cases failed before these fixes, covering three seek
positions and the actual rendered buttons after orbiting at either endpoint.
The control tests render in Node. Browser tests are omitted at the user's
request.

## Light passes through the same dust from either side (05 Sep 2026)

M5 is based on PR #66 at `837be56`, on `codex/galaxy-light-through-dust`.
The CPU model spends `galaxy-field@3`; the TSL port spends `galaxy-tsl@3`.
Active population generation stays unchanged. [ADR-0032](docs/adr/0032-the-stellar-field.md#dust-transport-m5)
records the profile, source distinction, preview assumptions, and transport.

The homogeneous-absorber regression initially returned 3,199.34 instead of
2,022.37 in the red channel. Front-to-back analytic interval transport passes
that test and the two-layer ordering check, zero-dust identity, channel bounds,
column monotonicity, seed/order properties, and population additivity.

Ten rays against a 0.25 pc CPU reference show why sampling quality and field
identity are separate. Moving 100 pc sampling reaches 2.512% RGB error.
Uniform 10 pc sampling reaches 0.663%, but long GPU paths with both stellar and
dust evaluation can return all-zero RGBA without a validation error. Short
paths and the independent transmittance graph agree with the CPU. Expanding
fixed arm windings alone does not cure every ray. Sharing stellar and dust
centerlines, concentrating fine intervals near the plane, and discarding
further RGB when all transmittance channels fall below `1e-12` passes the
complete matrix. The actual driver/compiler cause remains unproven.

The settled profile caps intervals at `max(10 pc, 0.1 × warped height)` as well
as the 100 pc maximum and observer step law. It uses 139–2,524 samples across
the ten rays, with maximum RGB error 0.7806925%; optical-depth error peaks
separately at 1.5373267%. Uniform 0.5 pc CPU rays agree with 0.25 pc within
0.000776% RGB. The input cases and residuals are retained in
`.scratch/galaxy-m5/convergence-uniform.jsonl` and `convergence-settled.jsonl`.
The live view refines after eight stable submissions, using accumulated motion
thresholds so ordinary local drift does not keep it at travel quality.

The full physical GPU suite passes 74 tests in 19 files, including seeded dust
points, 108 transported ray cases, separate transmittance, short-ray
convergence, foreground-depth composition, orientation, and resource lifetime.
The headless self-test passes 12/12. The first full gate finds a pre-existing
orbital property failure at eccentricity 0.9874839879822216 and
49.999961414866746 periods. Relative velocity error is
`2.5500372384223466e-7` against a `2.5499980707433374e-7` bound. The physics,
spatial, and shared sources are identical to PR #66; direct evaluation of the
saved counterexample reproduces it there. Position passes. The dust work does
not change that bound or the solver. The repeated full `pnpm check` passes:
1,784 regular tests, five slow tests, formatting, lint, types, layering,
documentation validation, and production build.

The @3 edge-on capture has a dark lane through the warm bulge. The final
interior capture uses a 640×360 drawing buffer, 160×90 volume and 115,200 target
bytes, with settled sampling and the same field/kernel versions. Its 2,400 s
exposure is still a preview, and resolved sprites remain unextinct. The
captures and reports are in `.scratch/galaxy-m5/`; the inside and outside
images have different resolutions.

The user observed GPU saturation and OS UI stalls during the larger runs.
No M5 frame-cost result is accepted. The @2 edge-on control passed submission
counters at 1920×1080: 29.27–29.37 ms full, 4.335–4.385 ms without volume,
24.93–24.99 ms added. The @3 40-frame batches timed out or lost their CDP
connection. Even requests for a single frame recorded 5–10 volume updates,
and the supposedly disabled volume still recorded 8–10. Those differences
cannot measure the shader. The cause of the extra submissions remains open.
A detached browser also returned to display ratio two despite an attached
`--dpr 1` request; `supersample` was one, so this was not 4× AA. Actual canvas
and target dimensions must accompany any subsequent measurement.

At the user's request, feature work ends here and performance goes to a fresh
agent. The reduced-resolution capture had no timing batches, a 45-second
outer limit, and automatic Chrome shutdown. The test Chrome on port 9335 and
preview server on 4173 are stopped. The handoff distinguishes valid
arithmetic/capture evidence from invalid timing, records the workload and
numerical limitations, and leaves the performance design open.

## The galaxy holds its picture and filters its dust (05 Sep 2026)

The M5 handoff's invalid timing had one cause and it was not the shader:
`measureGpuFrameMs` drains the queue with an `await`, animation frames keep
presenting under it, and every one goes through the same chain — so a batch
of one frame recorded five to ten volume draws, and a batch with the backdrop
hidden recorded eight to ten more, because the frame callback that shows it
outran the line that hid it. R3F's `setFrameloop('never')` is not a hold:
`<Canvas>` writes the `frameloop` prop back through `configure` on any render
of the shell, and a probe here held `never` for 1.5 s with nothing submitted,
so neither outcome is a property of the flag. `engine/frameHold.ts` is the
hold every frame consumer reads for itself; `ir.gpu()` takes it before its
first await. Ten frames asked for are ten submissions, and the hidden
backdrop is none. **Do not measure through R3F's frameloop again.**

The saturation was the redraw. Measured headlessly on the Apple M5 at a
480×270 target, a draw was 113 ms face-on, 246 edge-on, 165 and 237 at two
interior points — 5 ns a sample over 21–47 million samples — and it happened
on every scene submission whether or not the view had moved. The volume now
draws on a change of view, field or size, once more to settle after eight
unchanged submissions, and holds the target between: 0.17 ms a frame at rest
at 960×540 against 60–80 ms a draw, one observer draw and one settled draw
per view switch, and one draw a frame through the journey's last third with
the period at vsync. `ir.galaxy().render()` reports `draws` and `held`.

Attribution through a kernel copy with parts switched off, at 240×135
edge-on: 58.5 ms whole, 7.4 without the four dust-noise bands, 33.8 without
the arms, 2.4 with neither. A texel from 40 kpc spans 140 pc and none of the
64, 16, 4 and 1 pc bands resolves there. The ray now carries the pixel's
angle; unresolved bands are replaced by their lattice mean `exp(a²σ²/2)`,
σ² measured at 0.0729 and matching the exact mean to five decimals, and the
live intervals are floored at half the footprint under the observer and
settled laws only — never the plane-crossing law, or the young disk renders
as noise. Edge-on 53 → 10.8 ms moving, 64 → 9.6 settled; interior toward the
center 51 → 15.9 and 80 → 17.2. Over seventeen edge-on texels the filtered
sum is 0.994 of the exact one in the plane; the GPU/CPU tests hold within
the existing 1%; the edge-on plate differs from M5's by an RMSE of 0.86%.
The field stays `galaxy-field@3`; the port is `galaxy-tsl@4`.

Two measured non-wins, so nobody builds them: an eighth-size travel target
(16.4 ms at 120×68 against 10.8 at 240×135 — a small draw is bound by its
longest in-plane rays, not by throughput) and early termination at the
transmittance floor (the loop body is 4% of a draw). Orbit traces were
pre-exposed with the scene and bloomed white under the 2,400 s instrument;
they now carry `integratedSkyGain` and present at one brightness at every
exposure, held by `orbitTrace.gpu.test.ts` across 10⁶ of pre-exposure. The
meter still counts them. The rigs are `.scratch/galaxy-perf/` and the record
is ADR-0032's [held target](docs/adr/0032-the-stellar-field.md#recorded-m1m6-live-target-measurements)
and [dust transport](docs/adr/0032-the-stellar-field.md#dust-transport-m5). Every browser figure
is from a 960×540 rig at the user's request.

## Orbit dragging was spending the frame on an invisible sky (06 Sep 2026)

The report was a camera drag that slowed the game until the mouse stopped.
On the production build at 1920×1080, DPR 1, Apple M5, the occluded rig
reproduced 62.47 ms mean orbit frames and 55.69 ms free-look frames against
16.67 ms at rest. The simulation took 0.29 ms during orbit rotation and
terrain visited zero nodes. Every one of the 35 frames in a 2.2-second drag
window redrew the galaxy integral. The same motion with the volume hidden
returned to 16.67 ms. At 960×540, rotation averaged 18.37 ms, which is why the
smaller rig did not reveal the full regression.

The held-target fix only helped a camera that stopped moving. Ordinary
Natural views now omit the diffuse volume when the lens and exposure range
resolve to terrestrial daylight or darker. The test is the lens EV plus the
bright range reaching the calibration EV, exactly the condition under which
Natural's clamp admits that calibration. It reads current settings because
the published exposure is one frame old. Brighter Natural settings, metered
responses, Direct and named galaxy instruments still render the volume.

Two regressions failed before the change. They cover repeated orbit movement,
unchanged canonical state, and immediate transitions into and out of an
eligible exposure. The physical-GPU comparison includes foreground PSF mixing
and a fixed noise tick; three solar viewpoints differ by less than one 8-bit
display code with and without dust. A long-exposure control remains visibly
different when the sky is omitted. This bounds the tested scenes, not every
possible sensor setting or field. The field and kernel versions are unchanged.

The rebuilt production view holds 16.67 ms during orbit and free-look movement
at 1920×1080 and at a confirmed 2880×1800 drawing buffer, the latter a
1440×900 CSS viewport at DPR 2. There are zero volume submissions in all four
windows. The Retina simulation-to-wall-time ratios are 0.9955 during orbit and
1.0016 during free look, within one fixed tick of real time across each
2.2-second window; their largest frame is 17.8 ms. The full `pnpm check`
passes 1,793 regular tests, five slow tests, layering, formatting, lint, types,
documentation validation and the production build. Both new physical-GPU
daylight comparisons pass separately.

The browser's face-on instrument remains active at 640×360, with the pinned
2,000× exposure multiplier, one observer draw and one settled draw. The Earth
and galaxy captures are retained beside the profiles.

The profiles and comparison script are in `.scratch/orbit-perf/`. Visible
galaxy draws retain their measured cost; the cube cache that followed, and what
it costs, are in [ADR-0038's measured operating points](docs/adr/0038-the-stars-and-the-diffuse-sky.md#measured-operating-points).

## A preset keeps the instant, and Cinema keeps the Enterprise (6 Sep 2026)

[ADR-0033](docs/adr/0033-presets-hold-a-photographic-instant.md) records the
portable preset format and the photographic clock. Restoring a surface shot
preserves its pose, full lens and instant without changing `world.stateHash()`.
The snapshot evaluates analytic bodies at that same instant; orbit traces need
it too, because anchoring them to live time leaves a held moon detached from
its path. Keyboard transport and panel transport share the clock selection.

Scouting with the shipped catalog covers 464 bodies in 21 systems within
12 light-years of Sol and 272 bodies in 17 systems across the galactic center.
Tau Ceti supplies two additional local compositions. The far shore is on
`P222_1_0_9/b:4`, about 53,350 light-years from Sol. Its low sun is composed at
100331.9499824278 seconds from J2000. The six selected views have rendered
480×320 JPEG plates and share the same JSON decoder as personal imports.

A sparse eclipse plate is a valid 3,613-byte JPEG. A 4 KB minimum file-size
check rejects it; the plate gate now checks dimensions and decodes every pixel.
The Enterprise's three portraits belong to Cinema, so their clearance test
samples the cinema script directly instead of reading planetarium presets.

## Earth moved to September and the camera stayed in January (6 Sep 2026)

The photographic snapshot used the selected date, but
`Observatory.#targetPosition` still read `world.clock.renderTime`. Setting
September 2026 left the orbit camera 250,074,693,191 meters from the drawn
Earth, at a requested standoff of 20,779,659 meters. Surface-camera coverage
missed it because that arm already used photographic time. The regression
now compares the orbit eye to the drawn body's position across date jumps,
Earth–Luna–Earth navigation, and return to simulation time.

The orbit anchor and tracking target are separate. A year of Earth–Luna
samples holds both centers' eye directions within 1e-7 while the canonical
state hash stays unchanged. The pair's changing separation requires a
camera-distance change as well as rotation; orientation alone cannot keep
two screen positions fixed. The safe orbit floor takes precedence.
[ADR-0033](docs/adr/0033-presets-hold-a-photographic-instant.md) records the
camera basis and reference instant carried by a shared shot.

Preset management lives at `/planetarium/presets`, owned by the planetarium's
nested route. Its dock is a quick selector. A global `/presets` route would
put a planetarium feature outside its mode and require a separate background
location to preserve the camera. The nested parent supplies that lifetime.

## Shared shots have readable query fields (6 Sep 2026)

Custom links use `shot=1` with dotted picture keys through `URLSearchParams`,
including the ordinary `seed` boot parameter. They replace URL-encoded JSON;
the JSON file envelope stays unchanged. Field paths determine value types so
numeric-looking seeds remain strings and `lens.focus=null` means infinity.
Unknown paths, duplicate fields, conflicting paths and invalid numbers are
rejected before the camera reads the reconstructed picture.

The parent route compares only sorted picture parameters. Changing a lens or
time field restores the shot; entering the preset dialog, changing its name
query, or reordering parameters preserves the current pose. Focusing a body
clears all picture fields while keeping the universe seed and diagnostics.

The browser driver opens those same URLs with `--preset <id>` or
`--picture <single-shot.json>`. Repeatable `--query key=value` overrides make
field changes and invalid-link fixtures explicit; `--print-url` resolves them
without Chrome. The drive skill and driving guide carry the setup and regression
checks. The driver does not maintain a separate camera restoration path.

## The navigator, the drop and a search over the volume (6 Sep 2026)

The catalog panel is the **Navigator** in both workspaces. Its id and its three
preference keys keep `catalog`, because those are what a stored layout and a
stored radius remember; a rename that reset every reader's chips would be a
rename of the wrong thing.

**The list is windowed** (`@tanstack/react-virtual`). At 50 ly the survey
answers with 1,507 rows and the panel drew a capped 200 systems of them, every
one a button with an SVG in it, reconciled twice a second beside the render
loop. The derivations were never the cost — 0.19 ms at that size — React was.
Measured in Chrome at 1600×900: 19 rows rendered at rest and 43 mid-scroll from
a 42,196 px list, so the cap and its "further out — search by name" footer are
gone. The scroll element is the panel body's, found by computed style and
offset by `scrollMargin`, because a second scroller inside a 60vh-capped panel
has no height anything can know.

**Search ranks rather than filters** (`@leeoniya/ufuzzy`), over every
designation the catalog holds and every body the world has generated, lighting
the characters that matched. Verified in the browser: `proxmia` → Proxima
Centauri, `centauri alpha` → Alpha Centauri, `europa` → Europa, `hip 71683` →
Alpha Centauri with `HIP` and `71683` lit, `s:SOL/b:5` → Saturn. Each of the
first three found nothing before. The matcher lives in the client because
`packages/*` may carry no third-party dependency: the harness hands names out
(`searchEntries`) and takes addresses back (`rowsFor`), and the index is rebuilt
only when `searchIndexVersion` changes.

**A figure dragged onto a world flies the camera down to it** (ADR-0034). The
trajectory is the conic an unpowered body would follow, and the record holds
`1 − e` rather than `e`: a drop from far out onto ground nearly under the eye
has `e` within 1e-13 of one, and `1 − e·cos ψ` written as a subtraction loses
every digit it has there.

Two things the aid had to learn. **An overlay is flat** — it cannot be occluded
by the limb it crosses and its ring is a circle rather than the ellipse a circle
on a sphere is — so it is scene geometry. And **a point put through its own
render compression sinks inside the body it is meant to lie on**: the ground
ring vanished until the observatory answered in body radii in body-fixed axes
and the drawer hung the aid off the placement the body was drawn with, the way
a terrain patch is. Holding the figure at the viewer's full orbital radius put
it 3.3 body-radii out at Earth, off the side of a 65° frame exactly when the aim
reached a limb; a fifth of the altitude keeps it in frame and side-on.

Verified with real CDP pointer events, since `scripts/drive.mjs` has no input
dispatch: eight moves all reached the button, it never remounted, capture was
never lost, and the ring sat on the pointer to **0.01 px** — which is what says
the projection is right. Landed at 2 m on Earth, on Luna's cratered ground, and
on a planet of the generated system `P221_4_0_a` with 292 terrain patches drawn.
A 200-frame cast of a descent found no isolated frames at 60.3 fps.

**The catalog dialog searches the volume by what a world is** (ADR-0035).
Nothing can be indexed, because a body does not exist until its seed is
expanded — so every system in the radius is generated and tested on the pool.
Streaming is several jobs rather than one, because `WorkerOutbound` has no
partial-result message: 32-system batches, dispatched nearest first.

The cap is the finding worth keeping. Uncapped, re-sorting the accumulation as
batches landed **dropped the simulation clock to 0.2× real time** while a wide
sweep ran. The nearest thousand are kept, trimmed at twice that so the sort is
amortized, and the true total is reported beside them. Measured at 1600×900:
133 systems within 25 ly answer in under a second with 323 rocky worlds; 150 ly
is 37,929 systems and the list fills continuously — 3,335 rows by 3%, 16,805 by
17% — with Stop working throughout.

**A windowed list needs a scroll container with a definite height.**
`OverlayPage` gained an opt-in `fill` body for that: the default of scrolling
the body is right for prose and wrong for a list measuring a window against its
container, and without it the dialog rendered 1,100 rows for 323 results
against 27 with it.

## The pointer and the camera agree on the landing (6 Sep 2026)

The drop retained the first valid hit in React while its scene preview followed
the hand. A browser drag across Earth missed the final preview by 0.552 radians.
Release now reads the observatory's live aim; the same fixture agrees within
1.2e-16 radians. A property check of actual camera positions also exposed a
13 cm error in nearly radial arcs: `acos` amplified normalization error. The
cross-product/dot-product `atan2` form keeps the endpoint within the spatial
position resolution.

The pointer holds the launch end of a spring rope. Its launch chooses the
surface endpoint, and the camera lands there. The browser projection check
places the held end within 1e-8 pixels of the pointer at 1600 × 900, DPR 1.
[ADR-0036](docs/adr/0036-the-pointer-holds-the-rope.md) records the gesture.

The narrow-screen capture exposed a second rendering defect: `Line2NodeMaterial`
expands instance endpoints in clip space, but its inherited logarithmic depth
uses the ribbon template. Foreground rope disappeared over the planet. The
aid now reconstructs view depth from its expanded clip position. A GPU fixture
with a real depth attachment fails under the old material and verifies both
foreground visibility and background occlusion under the corrected one.

The first full check timed out after 300 seconds in the existing terrain
fixture. With the browser rig closed, that fixture passed in 179 seconds.
Browser work and verification run serially; the task's rig is closed after
its capture rather than left rendering between checks.

## The sky has a V band, and the source has a coordinate convention (06 Sep 2026)

M6 continues on PR #69's tip, after reading #67's transport and display policies
and #68–69's photographic instant and navigation changes. The source corrections
matter more than a prettier plate: GAMBONS's 75 nW value is a ground-level annual
zenith mean, Zucker's 165 pc is a radius, and Licquia's V magnitude is reported
with `5 log h` removed. [ADR-0032](docs/adr/0032-the-stellar-field.md#the-local-sky-and-linear-calibration-m6)
records their replacement targets and the model approximations.

The Lallement FITS header uses magnitudes per parsec despite the catalog
ReadMe's nanomagnitude label. Nine Gaussian cloud approximations derive from
explicit windows in that cube; source hashes and columns accompany the runtime
records. A solar-centered 165 pc cavity reduces the smooth dust to 20% locally,
without removing stars or skipping nearby light. Removing the cavity makes the
solar extinction regression fail at 0.000767 per pc against its 0.0002 bound.

The calibrated field is `galaxy-field@4`, port `galaxy-tsl@5`; active generation
stays unchanged. With the default session, V residuals against the three
equal-area GAMBONS regions are
+0.132, +0.235 and −0.211 mag, with a +0.055 mag residual in external face-on
absolute magnitude. The report contains 116.107 billion stars and exactly
0.1 star/pc³ locally. The GAMBONS sky also includes scattering and extragalactic
light, which the model omits; these comparisons do not isolate those components.
The 1,536-ray sky and 96×96 luminosity quadratures change the default results by
less than 1%. GPU region averages agree with CPU within 0.01 mag, and individual
rays within 1%, using the suite's directly seeded test field. Its numbers differ
slightly from the CLI's session-derived galaxy seed; the command's values are
the ones quoted here. The full convergence check takes about 25 seconds locally and
belongs in the slow suite.

The sensor receives V power through a declared photopic/V ratio of 1.25, with
illustrative RGB normalized independently of luminance. It no longer treats
bolometric power as visible light. At the user's direction, Natural-specific
display treatment and final appearance acceptance wait for the response revision.
Physical luminosities fit the linear sky and external-light constraints; current
Natural visibility is not a calibration input. `pnpm sim --galaxy-calibration
--quiet` reproduces the checks without a renderer.

The gate passes 1,898 regular tests and six slow tests; the physical-GPU suite
passes 80 and the headless self-test 12/12. Source regeneration followed by
formatting reproduces the checked-in tables exactly. The 960×540 Direct rig
captures face-on at 30 kpc, f/2, 2,400 s, ISO 400; edge-on at 40 kpc, f/2,
600 s, ISO 400; and 64,000 km above Earth at the face-on lens. Earth clips at
that exposure. The 240×135 target draws twice per held view and keeps the
canonical hash unchanged. These are integration plates, not Natural appearance
acceptance. Captures and raw reports remain in `.scratch/galaxy-m6/`.

## The default camera composes bright worlds and faint space (6 Sep 2026)

The accepted direction is Enhanced by default, with Automatic and Manual for
photographic exposure. [ADR-0037](docs/adr/0037-the-enhanced-camera.md) records
why Natural's preserved daylight response is insufficient. The M4 exposure
comparison remains useful physical evidence, but its clipped Earth is not the
default image target. Display gamut and HDR output are separate choices.

The camera sequence owns the change, including
radiance precision, preference and preset migration, and matched image gates.
Galaxy M6 retains physical calibration independently; M7's visible cached sky
is required before the production default changes. The galaxy plan drops its
completed M1–M5 recipes and moves optional sensor work to the camera follow-ups.
Natural's performance measurements stay labeled as that baseline. They cannot
prove the cost of an Enhanced frame with its sky visible.

The planning branch includes M6 from PR #70 at `9911dd5`, stacked on PR #69.
Its physical calibration remains intact. The three camera modes and their
images are not implemented by this entry.

## The sky had to survive before it could be revealed (07 Sep 2026)

The camera implementation starts from `codex/galaxy` at
`b50a1f22df424e24a7165fa811374694221c6c98`. Physical galaxy-field@4 and
galaxy-tsl@5 remain the source of the image. A half-float scene attachment at
daylight exposure cannot carry all the faint sky that a later tone curve would
need. The sky therefore stays in its owned physical RGB target, in
`nW m^-2 sr^-1 / 1000`, until backdrop composition. Enhanced applies a declared
24-stop gain and a luminance shoulder bounded at 0.35 surface-relative units;
photographic modes bypass it. The GPU precision test spans 26.5165 stops,
retains the source, and checks foreground coverage through the real sensor.
Returning unprocessed radiance from composition makes that regression fail.
The first 21-stop gain passed the numerical gate but left the band barely
visible beside Earth in SDR. Matched sRGB captures settled the initial
24-stop choice; the Cloudflare preview remains the user's visual acceptance
gate, including composition, dust contrast and star hierarchy.

A count-weighted histogram let faint occupied pixels overpower a small bright
disk. The replacement weights by luminance after trimming the highest 0.1%
of occupied samples. Empty pixels contribute nothing. A separate R8 mask
excludes orbit and landing ink without erasing those instruments from the
image. Held adaptation still obeys newly tightened comfort limits. Readback
generations reject old mode, pose and photographic-time samples; adaptation
uses presentation time while a photographic instant is held. Manual never
consumes meter gain. WebGL explicitly reports Automatic unavailable and offers
Manual; Enhanced SDR rendered the matched Earth-and-band view on that backend.

Two cache implementation details needed real GPU regressions. Assigning a
target's scissor rectangle does not enable scissoring in three r185: without
`renderer.setScissorTest(true)`, a claimed 16² tile draws an entire face.
Changing a cube target's size also leaves its six image extents stale; a tier
change replaces only the free target. Both fixes preserve the published cube.
A complete 32² sky publishes after 24 bounded tile submissions and stays
available through the following 384 refinement submissions. Camera rotation
only resamples it. A 0.15 pc radius bounds reuse; sampled 0.14 pc probes agree
within 1%, which is a tested sample set, not a universal dust-error bound.
An outside-disk visit followed by an early return canceled one incomplete
generation and reused the completed home sky.

With the capture browser stopped, the final cache's 408 submissions took
619.80 ms across a drained queue, averaging 1.519 ms. Warm rotating projection
cost 0.0602 ms at 1920×1080 and 0.0579 ms at 2880×1800, slightly above the
0.05 ms target. Under continuous rotation, the first 16 cold frames averaged
6.93 ms and subsequent 16-frame blocks 0.85–3.01 ms. The coarse cube bounds
the initial quality cost; these measurements do not close the 2 ms live-volume
budget or the full cold/descent/travel acceptance matrix.

On Apple M5, Chrome 152, WebGPU, sRGB SDR and MSAA 4, the complete warm sensor
frame averaged 4.02 ms at 1920×1080 DPR 1 and 8.09 ms at 1440×900 CSS / DPR 2,
each across 80 submissions and a drained queue. The sky cache plus projected
target used 2,658,816 and 4,214,016 bytes respectively. The added meter mask,
including its multisample attachment and resolve, used 10,368,000 and
25,920,000 bytes. A separate two-second free-look recording at DPR 2 presented
121 frames, with 17.6 ms frame-interval p95 and none over 25 ms. These are
different measurements: the drained submission batch is sensor cost, while
the paced recording includes the complete moving app. A first profile begun
immediately after the drained batch included its deliberate queue hold; the
recorded free-look run begins after settling. The Enhanced descent capture
contains 90 presented frames and no isolated-frame strobe detection, which
does not establish visual acceptance of a moving shot. WebGL's settled SDR
recording presented 120 frames in two seconds, p95 17.1 ms. Extended P3 is a
separate supported output, not a requirement for the SDR picture.

Version 2 pictures carry selected camera processing and never carry adaptation
history or display hardware. Version 1 restores Enhanced defaults while
retaining the lens, pose and photographic time it actually recorded; it cannot
promise its historical appearance. Ordinary galaxy travel no longer writes
an instrument lens into the preference. The new mode controls and these
compatibility decisions are described in
[ADR-0037](docs/adr/0037-the-enhanced-camera.md); the remaining image gate stays
with the camera sequence.

The existing drag-to-land browser fixture initially failed its strict
longitude comparison because the preset camera was still easing. The ground
point drifted by about 0.0059 radians over four frames with no pointer event,
and by the same amount after a correctly rejected foreign pointer. Finishing
the camera motion before the gesture preserves the strict assertion. The
fixture then passed in Enhanced, Automatic and Manual, with a projected
pointer error of 5.31e-11 pixels and a landing-coordinate error of 6.94e-18
radians. Product input handling did not change.

## The sky keeps its detail, and the dust finishes its queue (07 Sep 2026)

The M7–M11 completion branch is stacked on PR #72 at `2847688`, by Jon's
explicit choice. [ADR-0038](docs/adr/0038-the-stars-and-the-diffuse-sky.md)
records the architecture, and
[its measured operating points](docs/adr/0038-the-stars-and-the-diffuse-sky.md#measured-operating-points)
carry the final evidence and quality budgets. The source model is now active
`galaxy@5` / `galaxy-field@5`, with GPU port `galaxy-tsl@8`. Old `P` addresses
still use the exact legacy generator. New `Q` addresses carry level, cell and
ordinal; the saved manifest identifies generation drift rather than promising
an ordinal survives a changed algorithm.

The 19 pc young-star height was a maser-tracer measurement, not the optical
population's geometry. The shared flaring sech² height now reaches 50 pc at
the center, 67 pc at 4.5 kpc and 90 pc at the Sun, with conserved column
normalization. Recalibration keeps the original 0.3 mag tolerances: Solar
midlatitude, polar, Aquila and exterior V residuals are +0.0765, +0.1785,
−0.2800 and +0.0325 mag. The reference cylinder holds 116.064 billion stars;
local number density remains 0.1 star/pc³. Emergent young-cohort V at the
Solar arm ridge rises from 0.66% to 15.31%. This improves the external arms,
but does not turn the model's central V-light fraction or illustrative RGB
colors into measured morphology. Bounded inner-disk and response-gain trials
were rejected: the former missed the fixed sky constraints or softened the
arms; the latter merely brightened the central lens. A published mass bulge
fraction cannot substitute for a V-light constraint.

At the production V8/100k-source/1m-candidate/2000-cell budgets, three repeated
Node 26 queries return identical selections: Sol 29,257 sources, 1 kpc region
37,423, and the dense center 16,004. Sol and the region retain all nine
luminosity levels; the center keeps levels 0–1 and leaves the rest diffuse.
Worker medians are 119.7/172.4/132.0 ms, with host application
10.4/17.4/7.9 ms. A separate cell-boundary probe observes combined inline
worker/host heaps of 139.7/180.9/158.6 MiB; these are sampled peaks, not an
exact V8 maximum or browser IPC measurement. Solar counts inside 10/25/50 pc
differ from integrated expectations by −7.14%/+3.64%/+2.73%. The split
conserves expected luminosity; a finite stochastic sky still has sampling noise.

Ordinary observer motion no longer rewrites source positions. At equal 20k
load, measured CPU projection preparation falls from 0.8003 ms to 0.000656 ms
and 640 kB per frame becomes observer uniforms. A controlled MSAA4 star draw
at 1080p adds median 0.343/0.687/1.254 ms for 20k/100k/200k sources on Apple
M5. The 100k ceiling is chosen for worker memory and cold preparation, rather
than a supposed draw limit. A 90%-retained 28,942-source fixture improves
combined projection, dust and appearance preparation from 9.80 to 3.00 ms;
broad reorders take 4.88 ms median and cold all-new populations still exceed
5 ms. Partial uploads and compact name rebuilding matter as much as the vertex
math. These figures exclude driver work and use the preceding field@4 fixture.

Sixteen dust samples missed nearby thin columns by as much as 0.82 in
transmission. Distance-aware quadrature uses 32/64/512 samples and the shared
16 MiB arm table. A frozen observer owns each finite queue: restarting on
motion starves it forever. GPU batches of 1024 sources cost about 1.5–1.7 ms
steady or 3.1 ms for cold catalog reference plus current columns. Unchanged
sources retain their last column through six-submission optical-depth blending;
new sources begin hidden. The WebGL fallback computes one source per
submission and exposes its slower convergence. Catalog magnitudes receive
an observer/Solar transmission ratio, so Sol does not count extinction twice.

A 512² physical cube is 12 MiB. Its final 72-direction GPU comparison has
median 0.0624%, p95 0.5115% and maximum 0.6292% error against live rays. The
cube footprint must be `2/N`, the widest angular texel, rather than π/(2N):
the smaller footprint admitted unresolved dust bands at face centers. Raising
the cube to 1024² quadrupled memory and took 18.3 seconds in the earlier
isolated bake trial without fixing that filtering error. The final 512² bake
takes 3.83 seconds across a drained GPU queue; two tiles per submitted frame
spread its final tier over about 12.8 seconds at 60 fps. Earlier complete tiers
remain visible. Sampling costs roughly 0.03–0.05 ms in the isolated rig.

The 0.15 pc reuse radius is a tested local approximation. The final field's
21-origin cloud/rim/bulge check reaches 0.7096% coarse relative error, with
finer worst-ray checks reaching 0.6604%. Archive source-envelope displacement
and later eye displacement spend one combined allowance. Checking those two
radii separately let a restored sky travel twice as far; forgetting the reduced
allowance after upload reintroduced the same bug on the next frame. Metadata,
all six faces, field/filter versions, transaction completion and renderer epochs
are validated before publication. Cache misses remain recoverable.

Stationary history must retain the fine sample a previous phase measured;
clamping it to the current coarse neighbors erased its detail. Moving history
still clamps and rejects disocclusions. Production retains half-resolution
history, stride eight, with a 960-pixel longest-edge cap. On Apple M5 Metal,
40 queued moving-volume draws average 2.23/4.50/6.30 ms for face/edge/interior
at 1920×1080 and 2.46/5.53/7.40 ms at a 2880×1800 drawing buffer. The latter
interior was 12.69 ms without the cap. Retina volume plus shared-table
allocation falls 48.04 to 30.67 MB; native foreground rendering is unaffected.
The original universal 2 ms live target is revised explicitly in the plan.
These are volume costs, not a whole-app moving-frame claim.

Two integration regressions only appeared through their real consumers. The
WebGL builder rejected temporal-history variables captured outside an active
TSL stack; a real GLSL compilation test now catches that. A cold public picture
requested 1/3200 s but drew at 1/60 s because the parent's passive preference
binding ran after the route restored its photograph. The same binding now runs
in the layout phase, before route restoration, keeping its existing owner and
cleanup. Camera fixtures compare actual pose, time, lens and processing after
settling, rather than trusting their encoded URL.

The assembled production check at `ee0e9e1` passes 2,010 regular tests and eight
slow tests, plus all build, type and documentation gates. Sixteen exact public
pictures pass in native 1920×1080 sRGB; source pose, time, lens and processing
are compared after settling. The complete held sensor costs 4.257 ms for
Enhanced Earth-band, 4.562 ms for Automatic Earth and 5.043 ms for the long
Manual photograph. Those are 60 queued frames, not moving-app costs.

The outward and return casts each contain 2,400 compositor frames and preserve
canonical hash `98b5b2be`, mode and lens. Outward averages 59.7 fps with a
18.0 ms frame-interval p95; return averages 52.8 fps with 32.5 ms p95 and a
150 ms maximum. Both complete the same 36-second presentation journey. The
return has visible performance headroom to recover; the held 2.765 ms returned
orbit does not cancel those spikes. The public images and both recordings are
attached to PR #73, and
[the performance plan](design/plans/perf.md#the-assembled-journey-and-where-the-return-spends-its-frames)
keeps the interval counts.

Two limits are source findings. At the reviewed Earth-band pose, unfiltered
versus 512-filtered radiance differs by at most 0.38% across two 81-ray patches;
1024 faces would not recover the missing broad dust structure. The smooth
Gaussian clouds and population profiles dominate. The night Automatic image
also exposes the blue background of the colorized Black Marble map being
emitted together with city lights. Its 238.94 cd/m² meter result is inside the
comfort bounds; forcing more gain would amplify the source error. Neither was
hidden by adjusting exposure or relaxing calibration.

The final output lifecycle run negotiates Extended display-P3 at 2× headroom,
then returns to Standard sRGB with renderer replacement. Native Retina
2880×1800 retains 960×600 galaxy history and costs 6.410 ms across 60 held
complete-sensor frames. Both resized and Extended views restore an archive
with one hit and no write or failure. Mode-switch and photographic pause/resume
casts contain 360 and 240 frames respectively, with no isolated-frame flags or
browser errors. All owned Chrome rigs and preview servers are closed.

The final physical GPU suite passes 107 tests in 36 files on source identical
to `ee0e9e1`. Its first run returned zero light in two dust tests; a focused
run also reproduced one zero readback. The cause remains unproven. Six focused
reruns, a cold-program probe of 72 distinct shaders and 864 rays, then two full
suite reruns pass the original bounds. No production, test or tolerance change
was made, and the diagnostic branch did not execute on the successful run.
The verification record preserves the transient failure rather than inventing
a shader or driver fix. All owned GPU processes have exited.

## The camera keeps the light through a change of origin (07 Sep 2026)

The camera completion branch starts at PR #73's `9e26512`, with the physical
field and its 960-pixel live-history cap intact.
[ADR-0037](docs/adr/0037-the-enhanced-camera.md) owns the three modes, and
[the performance plan](design/plans/perf.md#the-camera) keeps the complete-frame
measurements. Iris sampling, diffraction, spectral
attachments, export, tether controls and headroom discovery remain separate
follow-ups.

A ten-meter camera move can look like a 4,086-meter jump when its render
origin advances by 4,096 meters. Comparing render-relative camera positions
therefore resets a correctly adapting meter. Sensor history now compares
physical positions and keeps origin changes as an independent optical-motion
reset. The real GPU regression fails against PR #73 because metering becomes
uncalibrated at the rebase. Its fixed run retains exposure; a separate motion
test suppresses blur on that frame and resumes it on the next. In the app,
361 frames of a 1,000× photographic clock produce 360 rebases, no uncalibrated
frames and a maximum adjacent exposure change of 0.000987 EV. Canonical time
is paused for this probe; its world hash stays unchanged.

Earth's blue night-side glow comes from a colorized basemap, not city emission.
The ingestion source is NASA's grayscale Black Marble 2016 map, with a distinct
cache filename. Dark Pacific, Sahara and Antarctica patches and bright city
patches hold the distinction in tests. Only the night map and its manifest
record are regenerated. The 4096×2048 asset falls from 259,990 to 145,144 bytes;
all 25 maps total 24.884 MiB. This is a relative night-light illustration,
not a measurement of absolute city radiance or emission spectra.

The Enhanced sky uses gain `2^23` and a 0.5 luminance ceiling. The matched
Earth-and-band view keeps a darker background and stronger separation between
the lane and neighboring light without changing physical radiance or adding
passes. Smooth Gaussian cloud morphology remains visible in that field;
changing the response does not recover structure the source does not contain.

Bennu's mapped sphere multiplied the map by its 0.066-scale albedo swatch
again. Its nominal Enhanced gain still left the lit face near black. Mapped
surfaces now use the map's reflectance and a normalized hue tint; mapless
surfaces use the physical palette. Ground and orbital bakes share those
inputs, and the scene applies the Enhanced gain once. The terrain's 3% night
fill and water's matching fill belong to Enhanced. Foam receives the same
direct, sky and visibility illumination as the surrounding water; white foam
does not supply its own nighttime light. Hull ambient and camera fill likewise
follow resolved processing, with explicit cinematic calibration as the scoped
exception. The readout distinguishes Calibrating, Metered and Held.

The corrected sixteen-image set preserves the non-Bennu Enhanced and Manual
pixels exactly. Bennu's Enhanced central-face median rises from 8.353 to
116.412 encoded levels out of 255, with no full-white pixels; Manual rises
from 1.928 to 60.774. Automatic compensates by changing EV from 8.507 to
12.431 and keeps its image within three encoded levels of the earlier one.
These are image comparisons, not calibrated radiance measurements. All five
triplets and the long Manual frame pass inspection. The two transition casts
show smooth adaptation, held Manual exposure and identical Enhanced frames
before and after switching modes.

The descent's last meter retains its approach bearing while the horizon turn
finishes. A one-meter cutoff replaced that bearing with the final heading when
the blend was only about 87% complete, producing a 24.493° frame turn without
a corresponding position jump. Keeping the direction until actual coincidence
reduces the reported turn to 1.125°. The exact eight-second fixture and variable
cadence properties retain the same touchdown; a deterministic three-case replay
also checks held and advancing photographic time and a motionless held endpoint.

Crossing Earth's thin cloud shell removed its full front-facing alpha in one
frame. In the Enhanced descent recording, the center patch fell from 129.780
to 80.028 encoded luma; Automatic and Manual showed the same transition.
Hiding only the cloud material removed that step. Cloud coverage now clears
over the last quarter of the rendered deck altitude along the view path.
View-space distance avoids subtracting planetary radii in float32; distant
weather retains exactly the same coverage. A real-GPU shell-crossing test
fails without the correction and passes with it.
The final 600-frame Enhanced recast replaces the 49.75-level adjacent center
change with a gradual crossing whose largest adjacent change is 4.26 levels.
The photographic views clear the veil over fewer recorded frames while keeping
terrain detail and alignment. The thin-shell culling step is absent in all
three modes; those frame sequences do not establish identical capture timing.

A shallow ground blur still paid for forty-eight samples in each half-resolution
near/far gather. Circles through four pixels now use twelve samples distributed
over the entire iris. Both variants warm in advance and share the existing four
targets; large blur, the half-pixel bypass and normalized color keep their
contracts. The four-pixel edge fixture stays within 0.01172 linear-channel
difference and 0.00893% energy difference from the larger pattern. Six alternating
sixty-frame GPU batches measure 0.931 versus 0.376 ms at 1080p and 2.259 versus
0.921 ms at Retina for the isolated four-pass chain. The runtime reports the
selected sample count. A separate aperture probe puts the full ground view at
21.52 ms with the earlier defocus and 19.60 ms when it bypasses; its protocol and
incomplete scene metadata do not explain the initial 37.13 ms ground measurement.
The paired optical measurement establishes the saving; cross-run totals do not.

A pending star survey keeps its completed field and the matching resolved
envelope, including an empty exterior field. Falling back to the ambient
catalog during every request changes the represented light and uploads source
records again. Catalog preparation is cached per world, and worker replies
carry only the source fields the renderer consumes. The paired Node clone
benchmark reduces Solar packets from 6,408,271 to 3,976,194 bytes and regional
packets from 12,206,045 to 7,578,045 bytes. Median clone costs fall from
26.38 to 17.02 ms and 49.83 to 31.86 ms respectively; these are Node transfer
measurements, not browser frame timings.

The matched-lens Chrome return traces at PR #73 and `bface6f` measure survey
preparation at 0.532 versus 0.022 ms mean and starfield preparation at 0.285
versus 0.197 ms. Engine intervals above 25 ms fall from 12 to seven over
40 seconds, but the maximum grows from 42.7 to 62.1 ms. The largest final
delay is mostly outside instrumented spans. Reply application remains about
1.5 ms mean and 6.3 ms p95. Different initial world hashes and asynchronous
survey completion prevent a claim of identical input state or improved worst
frame time. All pending final samples retain their envelope. Extinction source
writes fall, while mapping writes and temporal resets rise as completed fields
reach their consumers; reduced preparation does not mean every cache does
less work.

One full-check attempt finds the existing near-parabolic propagation property
boundary at seed `972706803`. At eccentricity 0.9872096784537322 over almost
50 periods, relative velocity error is `2.550006871955817e-7` against
`2.549997502695383e-7`, 3.674 ppm over the empirical bound. The same
counterexample reproduces with byte-identical PR #73 physics. Reconstructing
the state changes the inferred semimajor axis by 0.034153 meters and the period
by 4.833 microseconds; correcting only that accumulated phase difference
reduces the discrepancy to 0.01078 meters. Physics and tolerances are
untouched. The focused rerun and subsequent complete check pass; the boundary
is retained here for a separate test-oracle correction.

The assembled implementation passes 2,043 regular tests in 158 files,
eight slow tests in four files and the complete `pnpm check` gate. The GPU
suite passes 119 tests in 40 files, including physical reflectance/bake parity,
unlit terrain/water, cloud crossing and both defocus variants; all twelve
headless capability checks pass. The lifecycle test checks six warmed materials
sharing four targets and one disposal per resource. The sixteen matched images
use `4249c28`; the final motion and operating-point records use the fixed
production build at `db34e2a` after the descent, cloud and defocus corrections.

Quiet complete-frame probes at `db34e2a` keep the visible Enhanced sky at both
native drawing-buffer sizes. At 1920×1080, the orbit, free-look, twelve-second
descent and held ground samples contain no intervals above 25 ms; held orbit
and ground GPU batches measure 4.28 and 12.39 ms. At 2880×1800, held orbit is
7.66 ms, while dense ground is 26.20 ms with a 29.26 ms mean rAF interval and
33.90 ms p95. Native Retina ground therefore remains about 30–34 fps in this
scene. The separately measured small-gather saving is not an explanation for
every change between complete-frame batches. The physical sky stays visible,
with its 960-pixel history cap; the scene keeps native resolution. Retina
outward and return probes have p95 intervals of 17.70 and 17.60 ms, with maxima
of 66.80 and 50.10 ms. These are measured operating points, not a universal
frame-rate guarantee.

A held ground frame issues eighteen renderer calls at either size: one scene,
four defocus draws, twelve PSF draws and one final output. Both gathers report
twelve samples. The queue intercept observes additional command buffers whose
producers remain unclassified. That instrumented audit is separate from the
timing batches.
All thirteen preset thumbnails are recaptured at standard sRGB / DPR 1 and
pass image inspection and preset validation. The final matched Earth image is
pixel-identical to the accepted surface checkpoint. The final WebGL smoke
retains Enhanced SDR and the visible Automatic-to-Manual fallback at lens EV
14.6147, with unit gain and no browser errors.

## A review comment is about the tree it saw (07 Sep 2026)

The camera branch already retains a completed survey and fixes the quaternion
spread when the earlier galaxy review arrives. Reapplying those suggestions
against the older tree would obscure the remaining defects. The follow-up keeps
the camera branch as its base; `codex/galaxy` is already in that ancestry.

Exposure invalidation was also invalidating focus readbacks and velocity
history. Dragging aperture therefore removed motion blur, while scrubbing time
could starve the measured focus extent. They now have separate validity checks.
The twelve-sample defocus gather stored coverage divided by twelve, but its
composite multiplied by forty-eight. A controlled quarter-covered gather was
almost opaque, 0.99951, instead of 0.25. Both sample counts now use their own
normalization. The old one-pixel cloud test missed the grazing rim. A 33-square
wide-angle fixture measured nearly full alpha where the whole shell should be
half faded. Body-local ellipsoid altitude, computed in float64, controls that
fade without subtracting planetary radii in the shader.

A stationary failed survey used to submit again every frame. Spatial hysteresis
now bounds failures as well as successes, and a catalog-only fallback refreshes
until the first completed survey arrives. The selector also exposed a rounding
edge: adjacent linear fluxes can have equal logarithmic magnitudes. Ranking in
linear flux preserves the ordering while deriving magnitude from the same
single displacement. Unknown V-band luminosity does not become bolometric V.

At 100,000 sources the CPU extinction backend owns 3,200,000 attribute bytes;
the GPU backend owns 10,004,096. Previously each allocated the other's buffers.
The production visual shader binds three source-storage buffers instead of four
and builds no legacy brightest-star reduction. These are allocation and graph
counts, not browser frame-time claims. LRU metadata now lives apart from the
12 MiB sky cubes. A write reads no retained pixels and writes only the new cube;
a hit touches only metadata. Pixel validation remains complete and yields every
16,384 texels outside the database transaction. Restoration checks the request
again after those yields.

Matched production plates use `c18f744` and `9ce9e03`, WebGPU, standard sRGB,
and a 1600×900 drawing buffer. At Iapetus's summit, two meters above the ground,
a temporary missing-body lookup drops a central ground ROI from 219.42 to
187.96 encoded luma on the base. The fixed normal and missing-body images have
pixel-identical ground ROIs, at 219.38. Outside that region, 121 pixels differ
by at most two encoded channel levels. Exposure stays fixed at EV 14.60964.
A 120-frame photographic-time scrub retains a measured circle of 3.01953 to
3.02344 pixels, with no 40-pixel fallback among the last ninety frames.
The real IndexedDB reload reports version 2, one metadata row, one completed
cube, one archive hit and zero archive failures. The star renderer reports
zero legacy reductions. These checks exercise the shipped bundle through the
repository driver; the temporary lookup and presentation overrides are released.

## The valves fire, the drive burns, and the ship arm has an orbit (4 Sep 2026)

The Rocinante maneuvers with its thrusters drawn firing, and its Epstein drive
burns when it burns. Three layers, each testable without the one above it:

- **The snapshot states the thrust demand.** `thrustDemand(entity, dt)` in
  `packages/simulation/src/flight.ts` is the commanded acceleration as
  fractions of the thruster profile's authority, in body axes, with the
  assist's damping torque included — and it is computed by the same
  `commandedAcceleration` the two integrators call, so a spin being nulled
  draws the nozzles nulling it and a plume can never light while the hull does
  not turn. `EntitySnapshot.thrust` carries it, `RenderEntity.thrust` passes it
  through. A forward burn arrives as `linear.z = −1`, and a zero is a zero: the
  sign flip in `resolveThrust` produces `−0`, and `flight.test.ts` found it.
- **`packages/rendering/src/thrusters.ts` maps a demand onto valves.** A
  projection, not an allocation: a valve opens in proportion to its thrust
  against the linear demand plus its torque _direction_ against the angular
  one, clamped to 0..1, and the physics — which applied the demand exactly —
  makes the ship move as if the set were perfect. Torque is by direction and
  not by lever so a pitch is drawn as a couple rather than as the nose alone,
  with `TORQUE_LEVER` (2 m) scaling only valves near the center of mass. A
  hull with a drive burns ahead on the drive alone; the valves never see the
  forward half of the demand, or a stern pod leaning aft would glow through
  every burn. `thrusters.test.ts` holds it to nine properties, the mirror
  symmetry among them: a mirrored hull under a mirrored demand fires the
  mirrored set, which is the cross product's handedness checked by
  `fast-check` rather than by eye.
- **The layout is measured, never drawn.** `scripts/nozzles.mjs` parses the
  GLB itself and walks each matching mesh into shells, reporting centroids,
  mean face normals and boundary loops in the game's hull axes — recentered,
  scaled, bow turned — so a number it prints is copied into
  `render/thrusterLayouts.ts` as it stands. The reading found that these
  nozzles are capped bumps whose open loop is the _attachment_: the exhaust
  axis is the shell's mean normal, and the loop's normal points into the hull.
  The Rocinante has fourteen bow jets in ten `thruster_N` shells, six belly
  pods with a round lip at the tip of a hexagonal housing, and one stern pod
  modeled at one corner with holes in `hull_rear` at all four, so the corners
  are that pod mirrored twice. The drive's exit plane sits at z 21.0 between
  the throat piece and the 3.70 m mouth, so the rim stands in front of it from
  every angle but dead astern. `thrusterLayouts.test.ts` holds the table to
  the hull's extent, unit exhausts, mirror symmetry, a valve for every
  half-axis, and the couples a pitch and a retro should light.

`render/plumes.ts` draws it in five draws for the whole hull: the jets and the
pods are each one shell instanced by four attributes — mouth, axis, size,
firing — of which only the last is written per frame; the drive is the same
shell at a torch's profile with filaments scrolling aft and a crown of spikes
at the rim, plus a disk at the exit plane carrying the turbulent core the
reference plates show filling the cone. Additive in color and silent in
alpha on the flare's discipline, depth-tested against the hull, with the
facing term carried down from the vertex stage so a shell seen edge-on
softens and one seen down its axis shows the cap as a burning disk. No
light: a point light on the skirt would be a second program for every
material in the scene. `materials.gpu.test.ts` compiles all four.

The ship arm of the camera precedence has two views. **Chase** is what it
was, exactly — `flightCameraPose` with the head centered reproduces
`chaseCameraPosition` and the ship's orientation bit for bit, and
`camera.test.ts` says so — with a drag now turning the head. **Orbit** stands
off in the world's own axes, pole on the scene's local up, distance in hull
lengths and tethered at eight, looking at the ship while it turns: the only
way to watch a maneuvering system fire, since a camera bolted to the hull
shows every plume in the same place on screen whatever the ship does. Entering
it seeds the angles from where the chase was standing, so the switch is a
change of what the camera does next rather than a jump. The state lives in
`packages/devtools/src/flightCamera.ts` beside the observatory, is reachable
as `ir.view('orbit')` and `ir.flightCamera`, and rides `HarnessStatus` so a
plate beside the hull records the orbit it was taken from. `V` cycles the
views, `Home` levels the head, and the drag sensitivity is the one number
every draggable camera now reads, `dragSensitivityOf`.

## The two engines, the throttle, the navigation cluster, and the mirrored orbit (4 Sep 2026)

The second pass over the Rocinante's flight model, and the instrument that
made the first pass's defects visible.

**The forward translation axis fired the main drive at 3 g both ways.** A
retro was the drive run backwards — fourteen bow jets the size of a fist
drawn decelerating a frigate at three g — and a nudge ahead for docking was
a transit burn for as long as W was down. `docs/design/flight.md` is built on
the drive being one throttle a pilot sets and leaves, so `ControlInput` now
carries the thrusters (`translation`, six ways at 8 m/s² on the debug hull)
and the drive (`throttle`, 0..1 at 30 m/s², ahead only) apart, and
`resolveThrust` hands back both shares beside their sum. The throttle is
canonical: hashed, saved with a decoder that bounds it to a fraction and
reads an older save as a cold drive, and a term the rails refuse. It has its
own verb, `setThrottle`, because a key edge writes the thrusters forty times
a burn and never means to touch the drive; `setControl` leaves it where it
is, and every placement verb in the harness cuts it — a ship put into a
circular orbit with its drive lit is not in that orbit on the next tick. The
self-test's movement check burns on the drive now: on the thrusters alone
the probe crossed 400 m of its 1 km floor in ten seconds, against 6.81 km.
Keys: W/S are the thrusters; T and G walk the throttle a twentieth at a time
on the operating system's repeat, Shift+T and Shift+G slam it.

**The orbit beside the hull was mirrored.** `orbitFrame` built its basis as
(east, pole × east), the right-handed geographic frame whose azimuth runs
counter-clockwise from above, while `observerOffset` swings from +X toward
+Z, clockwise — and both cameras share `applyDrag`, whose sign was settled
against the planetarium. Every property in `camera.test.ts` held, because
the frame was orthonormal and consistent with its own inverse; what nothing
asserted was the sense of the swing. The orbit is now `observerOffset`
carried into a local frame whose y is the scene's up, and the test that
holds it compares the sign of a rightward drag's swing about the pole with
the planetarium's, for any up.

**The navigation cluster.** A navball drawn on a canvas in an animation-frame
loop from `engine.scene()`, because eight poses a second of a hull rolling
through a flip is a ball that jumps rather than turns; the readings beside
it — speed against the ground within ten kilometers of it and in the frame
beyond, the throttle on a ring, the altitude, the rate of climb on a
symmetric log ring that spends a tenth of its needle on the first meter a
second, the thrusters' state, the assist, the conic — off the 8 Hz sampler
through `EntityInspection`. The scene carries the horizon (`RenderScene.horizon`:
the nearest body's up, its pole laid flat for north, and the ground's own
velocity under the eye) and the frame-relative velocity per entity, because
a prograde mark taken from the universe velocity of a ship in low Earth orbit
points along the ecliptic — thirty kilometers a second of Earth's year —
whatever the orbit does. Below the compact breakpoint it is not drawn.

**The bank was scaled by the cosine of the pitch.** The first `attitudeOf`
took the sine of the roll against the horizon's up rather than the level up
that goes with the nose, so a hull banked a radian while pitched to 86° read
a quarter of it. A round-trip property with a six-digit tolerance failed
intermittently and shrank to the boundary, which is the signature of a
region of the input space losing far more than rounding; a 200,000-sample
probe put the worst case at 1.05 rad, and the fix took it to 2e-14. The
example test pins the steep case so shrinking cannot hide it again.

**Seen and left.** Flight opens with the assist off: the boot frames the menu
through `shot('gibbous')`, which switches the assist off to hold the
composition, and solo inherits that ship. The Enterprise draws no plumes
still. `universal.test.ts`'s ellipse property failed once at a bound of
2.55e-7 against 2.5499e-7 and passed three runs after; it is a pre-existing
razor and worth a measured tolerance.

## The Roci exhaust follows the sensor (08 Sep 2026)

The Rocinante's plume materials bypassed the sensor's radiance conversion.
Rebasing the ship onto the galaxy camera kept the hull's conversion but left
its exhaust outside it. A fourfold exposure change produced identical plume
RGB. The exhaust also wrote its own inverse depth, 0.5 in the GPU fixture,
over a surface whose inverse depth was 1/3, and the shells contributed motion.
That gives the optical passes a nearby surface where there is only light.

Both plume material constructors use `sensorRadiance(material, true)`, the
same exposure and motion-overlay path as the flare. The GPU regression draws
the production RCS jets, pods, drive shell and drive disk separately. Each must
emit nonzero RGB, follow a fourfold exposure change and preserve the motion
and depth behind it. All four variants fail before the fix and pass after it;
the related optics and orbit-trace checks pass with them.

## The stop has a plume, and the sky follows the eye (08 Sep 2026)

Killing rotation goes straight through the world's verb and clears angular
velocity before another frame can observe it. Recomputing demand from that
stopped ship therefore produced no counter-thrust picture. The engine now
captures the opposing direction before the stop as an expiring presentation cue;
world replacement discards it. The cue stays out of the snapshot's demand, the
control loop, state hashes and saves. A paired headless flight takes 600 more
ticks with and without valve presentation and ends with identical hashes and
serialized saves.

The default-on Thruster variation preference adds small unequal response times
and sparse 25–50 ms hold pulses, at no more than eight percent demand. These are
art settings, not measurements of hardware. A pulse is shorter as well as dimmer;
a GPU silhouette regression failed at a small/full length ratio of 1 with the
old geometry. Variation can be disabled while the rotation-stop burst remains.

The galaxy disk followed hull rotation in the orbit camera because its pose
came from the raw player, before the flight camera applied orbit or head turn.
Earth already used the rendered camera. The background now reads that camera
through the floating origin, and the camera callback runs between the engine
and its consumers. The regression turns the ship under a fixed camera, then
turns the camera, with a nonidentity origin so an inverted basis cannot pass.
No second camera producer and no new architectural boundary.

## The document arrives before the universe (08 Sep 2026)

The Astro migration uses `codex/galaxy` at `f0d09b5` as its base. The old
client-only-island proposal did not supply the requested shell: docs still
depended on browser startup. [ADR-0039](docs/adr/0039-the-shell-before-the-scene.md)
records the replacement. Astro 7.3.2 emits 1,576 documents, including 1,554
documentation pages, with their article, navigation and metadata already in
the response. Public pages are pre-rendered; request rendering remains a
possible adapter choice rather than a running server requirement.

Chrome at 1600×900, DPR 1, against local production builds gave the unchanged
base and the Astro flight route the same 4.9 s renderer readiness. Separate
2.5 s samples each contained 150 frames, mean 16.67 ms, with none over 25 ms.
Frame p95 was 17.70 ms before and 17.90 ms after; sensor p95 was 1.20 ms in
both. These are local desktop observations, not a network or handheld budget.
The engine, renderer and canvas identities survived flight, home, docs,
settings, planetarium and cinema links, including Back from settings to the
article underneath.

With selected-mode preloading in place, the final fresh-profile flight run
reached renderer readiness in 4.6 s. FlightMode's request began at 71.3 ms and
App's at 74.5 ms, so the controls no longer wait for runtime publication to
start downloading. The same 2.5 s sample again contained 150 frames, mean
16.67 ms, p95 17.60 ms, none over 25 ms. A saved false Thruster variation
preference survived a full settings-page hydration as false, with no hydration
errors; the HTML response still supplies the server default.

Docs remained readable with JavaScript disabled, including navigation at
390×844, and with the runtime chunk deliberately blocked. Home and docs still
acquire the existing sky after hydration. With the local server stopped, a
cached deep article reloaded with its own title and content. A settings value
import had pulled the engine into the shell's static bundle; reading the pure
camera configuration instead keeps that dependency deferred. Public reading
must not wait on a catalog or graphics device to succeed.

## The signed bar and the tab that restarts (08 Sep 2026)

The galaxy bar evaluated fourth powers of signed coordinates through native
shader `pow`. WGSL leaves negative bases outside its defined domain. The Apple
GPU returned finite values here, so a numerical test on that adapter passed
while the emitted program remained nonportable. The regression inspects
compiled WGSL as well as sampling four signed bar quadrants and Sol against
the CPU field. Multiplication removes the undefined operation;
`galaxy-tsl@9` retires physical cubes computed by the affected kernel. The
reported Windows/Chrome/RTX 2070 missing background still needs confirmation
on that device.

Mobile Safari's reported crash followed by repeated automatic reloads is a
separate failure. JavaScript cannot show a notice after its process is killed.
A session marker set before runtime loading and cleared on `pagehide` lets the
replacement document stop before repeating the graphics work. The marker is
evidence of an interrupted session, not a diagnosis; explicit retry clears it.
Device loss and ordinary rendering failures use the live shell notice. The
browser rig verifies simulated device loss removes the canvas and retains
navigation. [ADR-0039](docs/adr/0039-the-shell-before-the-scene.md) records the
ownership and storage limitation.

## The camera fits WGSL's private storage (08 Sep 2026)

Safari reported a `RenderPipeline` compilation refusal because private shader
variables exceeded 8,192 bytes. The final camera graph reproduced that bound:
12,484 bytes for sRGB and linear P3 output, 12,500 for encoded P3. Nested tone
and color-space branches expanded the upstream detector calculation at each
use. Materializing the exposed input with TSL's `toVar()` reduced those totals
to 1,472 and 1,488 bytes without changing the optical passes, samples or color
math. This is the [WGSL guaranteed budget](https://www.w3.org/TR/WGSL/#limits),
which another implementation may exceed, rather than a Safari-specific mode.

The regression captures the actual camera output quad during warmup and counts
its generated private declarations, including the padded output struct. All
three encoding cases failed against the inline graph and passed with the
shared input. Unknown declaration types fail the test instead of silently
undercounting. A device accepting the oversized shader is insufficient evidence
of portability. Mobile Safari still needs a device retest after this fix.

Sixteen full-optics camera configurations produced identical before/after
RGBA32F readbacks on the local Apple GPU: enhanced/manual exposure,
standard/staging curves, sRGB/P3 and headroom 1/4. The 32×32 gradient at noise
tick 17 covered faint channels and highlights. All 65,536 compared components
matched exactly, with maximum absolute difference zero.

## The alpha review, and API pages that need no separate shell (08 Sep 2026)

The production review compares `codex/galaxy` with `origin/main` across 468
changed files. The full baseline passes 2,218 regular tests, eight slow tests
and the emitted-site checks. Isolated reviews cover the canonical packages,
rendering and application shell; the integrated fixes pass 2,241 regular tests.
The two device checks it left open are a row in [the roadmap's automation gaps](docs/roadmap.md#automation-gaps).

API content comprises 1,459 of the 1,554 documentation pages. Rendering each
through the full React shell makes the measured local Astro build emit 1,576
HTML files in 42.75 seconds. Keeping one API loading shell reduces that to 118
files in 6.40 seconds. TypeDoc and its link validation still run, and all API
JSON remains present. Main builds retain full HTML; preview builds record the
asynchronous choice in the manifest. Exact asset proxies preserve valid deep
links and real 404s without invoking the Worker. A wildcard proxy would turn
unknown API addresses into successful pages, so the generated rules name each
known address and reject Cloudflare's redirect limit before upload.
[ADR-0039](docs/adr/0039-the-shell-before-the-scene.md) holds the policy.

The search prefilter must share the catalog's spectral parser. Its first-letter
shortcut drops Barnard's `sdM4` from an M-host search and disagrees with 588
shipped catalog records. Imported photographic presets also need semantic
validation before changing their target, date, lens or processing: valid JSON
can still ask for Earthrise on Earth or a surface composition on Jupiter.
Selecting a catalog result must clear a current picture URL, and a streamed
world search must publish the final capped answer rather than leaving its
larger intermediate batch visible. Each defect has a regression observed
failing before its fix.

Three r185 retains a disposed BufferAttribute unless its attribute manager
releases it. Projection source storage alone is 9.6 MB at the production
ceiling. GPU tests observe the memory records surviving disposal, then verify
release for packed and separate history layouts. Appearance buffers use the
same cleanup without disposing the Sprite's shared quad. The full GPU baseline
passes 135 tests; focused post-fix checks cover the cleanup. The final camera
shaders use 1,472 to 1,488 bytes of private WGSL storage against the guaranteed
8,192-byte budget.

The production identity names `inertialref.app` in metadata, Worker routing and
published entry points. Direct sharp dependencies resolve to 0.35.4 with
libheif 1.23.2, addressing GHSA-rgj7-g3m4-5g8c; the production dependency audit
reports no vulnerabilities.

## Fifty turns on two slightly different ellipses (08 Sep 2026)

The first shipping check draws an ellipse that the earlier local checks did
not: fast-check seed `-1913150845`, eccentricity 0.9869367908579146, nearly
fifty revolutions from periapsis. The universal propagator follows the rounded
epoch state; the comparison follows the original elements. Their periods
differ by 4.885 microseconds. Near the next periapsis that becomes about
201 meters and 0.208 m/s, enough to cross the velocity comparison's bound.
Both the property and propagator are unchanged from `main`.

An independent eccentricity-vector and Kepler calculation, agreeing at 90
and 100 decimal digits, places the propagator within 2.173 meters and
0.002244 m/s of its actual input orbit. Binary64 period reconstruction
accounts for that remaining error. The solver stays unchanged. The property
retains its base tolerance and adds a phase allowance derived from input
energy and period, bounded by periapsis speed and acceleration. Its CI input
is a permanent example, observed failing before this correction. A separate
reference-state test rejects the original-element answer, so the allowance
cannot conceal that error. The corrected agreement property passes 100,000
draws with the failing CI seed.

## Both domains keep their installed app (8 Sep 2026)

The custom-domain config named only `inertialref.app`. Both that hostname and
`inertialref.jonjaques.com` now point at the same Worker configuration without
an origin redirect. This preserves the address at which an installed worker
updates and the origin holding existing IndexedDB saves. It does not migrate
browser storage between the two domains. Deployment still has to provision the
legacy custom domain; local verification cannot establish its live DNS state.

The service worker copied every immutable entry into every new build, including
unhashed media. Deleting old cache names therefore did not delete old assets.
The current and previous builds remain, and only requested hashed files move
forward. Media stays within its build. Storage failures leave online fetches
working; partial responses and private/no-store responses do not enter storage.
The expanded regression suite exposes these failures before the fixes.

A fresh visit can fetch its scripts, fonts and models before service-worker
control. Buffered resource timing reports those URLs to the worker for serial
caching, including requests that finish after claim. Caching is demand-driven;
installing a worker alone does not mean all modes or models are available offline.
The [hosting policy](docs/hosting.md#service-worker-storage-and-updates) records
the distinction between downloaded files, runtime/GPU caches, the separate
IndexedDB sky archive and IndexedDB saves.

## The failure fixture registered two competing mocks (8 Sep 2026)

CI exposed an ordering dependency in `modeLoader.test.ts`: `beforeEach` queued a
successful flight-module mock and the rejection test queued another factory for
the same path. Vitest 4.1.10 resolves consecutive mock registrations concurrently,
so the successful factory could win. One factory now reads an explicit failure
state before the import. The test still checks that prefetch and the route share
the same rejected promise; production loading code is unchanged.

## A photograph and its Navigator disagree about the date (09 Sep 2026)

The galaxy documentation review followed the invariant audit against the merged
`codex/galaxy` code and the offline-assets fix. The baseline `pnpm check` passed
2,250 regular tests and eight slow tests; `pnpm sim --self-test` passed 12/12
with a 1,041-byte save. The twelve checks establish the architectural
foundation, not the galaxy's physical calibration or visual acceptance.

The audit reproduced a presentation-time defect in Navigator distances.
After looking at Earth, holding time at 100 days and sampling the observer,
`targets({ origin: 'observer', lightYears: 0 })` reported Earth at
228,893,310,401 m while its distance at the photographic instant was
20,779,658.5 m. Both survey and fuzzy-search rows pass the photographic eye to
`travel.ts` without its instant, and the body samples use `world.clock.time`.
[Rule 38](docs/agents/invariants.md#rule-38) still applies. The documentation
records the defect rather than weakening the invariant to bless it.

A separate probe changed Proxima's catalog position by 10¹⁴ m. Restoring a
portable picture accepted the same seed and algorithm manifest, moved the eye
by 10¹⁴ m, and gave no catalog warning. Picture files have no catalog version;
canonical saves do. [ADR-0033](docs/adr/0033-presets-hold-a-photographic-instant.md)
does not decide whether a future catalog change should refuse a shot or keep
it relative to the changed target. That policy remains open.

## pnpm 12, and the dev server that daemonized under an agent (10 Sep 2026)

pnpm 12 is the Rust rewrite; commands, flags, settings and the lockfile format
are pnpm 11's, so the only lockfile change is the leading document pnpm 12
writes to record its own binary, and the one package `pnpm install` removed —
blurhash 2.0.5 — was extraneous in `node_modules`, named by no manifest. The
pin has to agree in eight places, not the three the bump first named: the
`packageManager` field, `pnpm/action-setup`, `scripts/cloud-setup.sh`, the
Cursor Dockerfile, the session-start hook's advice for a bare tree, the README
badge and version check, `AGENTS.md`, and the runtime row in
`docs/design/technical.md`. Node 26 ships no Corepack, so a global pnpm is the
install path; any pnpm from 10 on reads the pin and runs the pinned version.

Astro 7 sniffs the environment for a coding agent and, when it finds one,
daemonizes `astro dev` and `astro preview`: it spawns a detached copy of
itself, writes a lock file under `apps/game/.astro/`, and returns. Under
`scripts/dev.mjs` that was the client child exiting cleanly a second in, the
script stopping wrangler with a 143, and an orphan holding 5173 that the next
`pnpm dev` from a human terminal could not start beside — one had been up for
two days. `ASTRO_DEV_BACKGROUND` and `ASTRO_PREVIEW_BACKGROUND`, the variables
Astro gives its own detached child, are the only switch; `--ignore-lock` throws
once an agent is detected. They live in the game package's `dev` and `preview`
scripts so that every route into Astro stays in the foreground, not only the
one through `dev.mjs`. Two smaller holes went with it: the port probe asked
`127.0.0.1` and Astro binds `::1` alone on this machine, so a taken 5173 read
as free (`localhost` tries both families); and `pnpm run` does not forward a
signal to the script it runs, in 11 or 12 — SIGTERM kills pnpm and leaves
Astro or workerd, SIGINT does nothing — so each child runs in its own process
group and the group is signaled. Killing Astro under the script takes wrangler
and both workerd processes with it within eight seconds.

Detaching the children costs something, and the review of that change found
what. `detached` is `setsid`, so the children have no controlling terminal and
the script's relay is the only route a signal has to them: a closed window or
a dropped ssh session sent SIGHUP, which ended the script by default action and
orphaned both servers behind the new port guard. SIGHUP is relayed as SIGTERM,
and killing the pty owner clears the whole tree within two seconds. A second
Ctrl-C, which reached a wedged workerd directly while the children shared the
foreground group, was swallowed by the `stopping` guard; a repeat of any signal
is now SIGKILL to both groups, measured with wrangler frozen under SIGSTOP so
the first signal could not finish. `close` fires while workerd is still alive,
because workerd holds its own pipes, so the closed child has to stay in the
running set until its group is signaled — SIGKILL to wrangler now sweeps both
workerd processes within five seconds where before they kept 8787. The
`--ensure` hold did not hold: signal listeners do not keep Node's event loop
alive, so an unsettled top-level await exited 13 after about 20 ms; a timer
holds it. And Astro removes its lock file only from `server.stop()` — its only
signal handlers are in the `logs` follower — so after every Ctrl-C the file
names a pid that is gone, and the port message trusts it only while that pid
is alive and on 5173.

## The Rocinante keeps its paint in six batches (10 Sep 2026)

The Rocinante master in `design/ships/rocinante.blend` retains the source parts
and Tachi markings. Its Principled materials distinguish dielectric armor and
safety paint from gunmetal and titanium. The ingest exporter combines static
parts into six mesh primitives, down from 355, with all 140,863 triangles intact.
Unused UV streams and exported tangents are absent; normal mapping derives its
frame from UV0. Ten 1024-pixel PNG maps remain shared. The GLB is 14,983,688 bytes,
down from 19,590,524 bytes. These are asset counts, not a frame-rate claim.

The ship loader previously copied textures but dropped `baseColorFactor` and
ambient occlusion. A material that looked charcoal in Blender consequently
arrived with a white factor and lost its recess shading. The conversion keeps
paint, AO, normal-map settings and vertex-color flags. Four focused regressions
fail with the old conversion. Exact vertex bounds keep batching from shifting
the hull's center through transformed bounding-box overestimation; the exported
bounds agree with the source within 1 mm in game meters.

The meter, foot and inch reference cubes no longer follow the player. Their
precision claim remains covered by the coordinate tests.

## The white hull markings hold their depth (11 Sep 2026)

MCRN, NAVY and 158 sit about 1.9 mm above the armor in the source asset. Tachi
sits 6.7 mm above it. Blender's viewport spans 0.01 to 5,000 model units with
an eye 650 units away, so the lettering competes with the underlying depth
samples as the view moves. Batching preserves those gaps and does not cause
this defect.

Each marking plane gains 20 mm of outward clearance in the editable master;
the exported game geometry carries the same correction. The viewport clips
from 1 to 2,000 model units. A regression samples 48 points across all six
panels and requires 15–35 mm of clearance over the underlying hull. It fails
on the source and passes on the corrected export. The six batches and 140,863
triangles remain; the GLB is 14,983,892 bytes including the modification record.

## A landing pad stays with Mars (11 Sep 2026)

The useful landing site was a shallow basin in the game's Mars relief at
34.560341698° N, 85.053877851° E. Sampling a 100 m square on a 2 m grid found
1.362 m of height variation about its tangent plane. The deck sits 2 m above
the center; the six-meter skirt reaches the ground across that footprint.
The site's relief is generated, so these coordinates do not claim a named
real-world Martian facility.

The Blender master retains 595 editable parts. The shipped pad has 29,348
triangles in ten material batches and occupies 1,583,188 bytes. Initial
captures exposed overlapping slab tops and millimeter hazard decals sharing
depth bins from the ground camera. Removing the hidden faces and cutting
actual gaps between hazard sectors fixed the export. The asset regression
ray-traces the shipped triangles, so a visually correct Blender preview alone
cannot conceal the same defect again.

The pad's saved record belongs to World; the Cinema stage borrows it.
[ADR-0040](docs/adr/0040-structures-keep-a-body-fixed-anchor.md) explains the
canonical/drawn terrain split and schema migration. Support is a flat disk
in the existing point-entity contact model, not a hull or ramp collision mesh.
Moving a placement is atomic and cannot leave a partially replaced record;
removing the seeded pad stays removed after save/load. A schema-1 save
predates structures, so the migration seeds the pad into a Milky Way save
rather than an empty list: without it an old game watches the landing scene
stage a pad it cannot land on.

The contact test is gated on the datum. The first version asked the world for
a deck on every integrated tick with a body binding, and the deck test sampled
the terrain under the pad before rejecting the ray, so an orbiter at 400 km
paid a spin pose, a canonical position and a noise call a tick for a pad it
could not reach — 640 asks in 640 ticks, now none. Inside the ground band one
direction and one terrain sample serve the ground and the deck, the tallest
deck per body is a cached number, and a miss is decided on the body radius.

The 46-second Mars scene holds the sunset ephemeris while the director keeps
advancing from simulation render time. Holding the director's clock instead
freezes the film. The chosen instant puts the Sun 3° above the horizon at
azimuth 266.677°; rotating the pad heading to 246° keeps that real Sun beside
the Roci during the pullback. The opening three-quarter profile is framed by
a 0.3–0.9° ground telephoto. Touchdown occurs at 41 seconds with zero sampled
velocity and the drive still carrying the hull: the last meter of the approach
is a hover, so the cut begins at contact and is out three quarters of a second
later, and the dust settles from the same instant. Heat, plume, and dust are
functions of the playhead.

Cinema's direct URL initially returned 404 even though the director could
play the scene: Astro's document routes had their own list. Both now consume
the same script registry, and a regression checks every registered scene's
cold route. Projection tests keep the entry hull readable and the sunset
beside the pad; every frame is checked for ground and hull clearance.

An opaque sunset dome did not replace the physical sky: the atmosphere's
transparent pass ran afterward and added its scattering over the authored
color. The sky now composites at far depth after the atmosphere and before
the lens effects, with alpha one and depth writes disabled. A GPU regression
places physical atmosphere on both sides of the dome and checks identical
background pixels with it enabled or disabled, while preserving the opaque
foreground and Sun. The lower hemisphere carries dark regolith and no solar
glow; sunlight belongs above the ground.

## The Mars sunset is blue at the Sun and tan everywhere else (11 Sep 2026)

The landing's dome was an Earth sunset — orange horizon, magenta upper sky, a
peach glow at the Sun — and a hairline across the frame at the Sun's height
that was the scene's own anamorphic streak: its core falls off as
exp(−120·y) over a quad 0.18 frame heights tall, 0.66 px at 1600×900, so it
aliased into a full-width line 8 sRGB units bright 1500 px from the Sun.
The scene now drives the flight lens's flare and leaves the streak at zero.

The dome is authored from the rover plates: micron dust scatters forward, so
the sky is a dim, desaturated butterscotch except for a cool blue-gray halo
some twenty degrees across the Sun, and the zenith goes brown-gray. Two
things cost a round trip. Radiance is linear, so a band authored near
neutral (1 : 0.71 : 0.64) reads mauve on the plate; tan on the plate is
authored near 1 : 0.58 : 0.32. And TSL's `.mix` method takes its receiver as
the interpolant — `base.mix(color, halo)` lerps from the color to the halo
weight by the base — which painted the whole dome lavender and failed the
lower-hemisphere regression with a red of 0.298 where it asks for under
0.01. The function form `mix(base, color, halo)` is the one that composes.

## The boot cover keeps a ledger, and the mask that could not know it had overflowed (11 Sep 2026)

The cover's readout is a column now rather than a line. `render/firstLight.ts`
publishes every stage the warm-up has been through, oldest first, each keeping
the census count it ended on, and `hud/BootOverlay.tsx` streams them down the
top-right corner under the mark, the name and a hairline that fills with the
census. One line replacing itself fourteen times in five seconds was a flicker,
and it sat bottom left — the flight strip's corner — so the reveal read as the
strip's text changing rather than as a cover coming off.

**The census grows while the cover is up.** On `/play/solo` the total is 71
units through the awaited producers and jumps to 173 (201 in another run) when
the frame-driven ones — `building bodies`, `baking the nearby sky` — declare
theirs, so any single progress figure steps backward once, at "warming the
galaxy 65/71" → "compiling the ground 67/173". That is the census being honest
about work it has just discovered, and the ledger keeps the count per line so
a reader can see why the rule retreated. A monotonic bar would stall at 92%
for half the boot instead; it was not tried and should not be.

**The fade at the top of the column cannot be a mask stretched over the box.**
Two obvious forms fail. A mask over a box that grows with its content puts the
fade zone on the first two lines from the first frame — "waking the renderer"
was gray before the column had reached anything. A box of fixed height with
the column packed to its end puts the first line a whole cap below the
wordmark. `boot-ledger` in `index.css` sizes the mask image to the cap
(`min(50dvh, 22rem)`) and anchors it to the box's bottom, so its fade zone sits
above the box until the box has grown to the cap, which is exactly when there
is something to fade; the box is never taller than the mask, so nothing falls
outside the image and goes unmasked.

**The front door draws over the cover and its right half is transparent.** On
`/` and `/docs` the cover sits at z-0 under the public page, and a wordmark on
the cover showed through beside the page's own — two mastheads on one screen.
Under a public page the cover is a black ground and the live region only,
which is what the bottom-left readout amounted to there: it sat under the
page's opaque half and only a screen reader ever met it.

**Icons from one library, or the weights disagree.** An authored spinner on a
16-unit grid at stroke 2 renders 1.5 px at 12 px where lucide's check — a
24-unit grid at stroke 2 — renders 1 px, so the ring a running line turned was
half again as heavy as the glyph it became. The finish review caught it; both
are lucide now.

Boot under the driver, for whoever photographs the cover next (dev React,
`--document` mode, 1600×900 at DPR 1, warm page): the surface maps hold the
ledger at two lines until about 3.5 s, the remaining stages land within the
next 0.7 s, and first light is at 5–6 s. A still taken at 2.3 s and one at
2.8 s were on opposite sides of that cliff, and a driven boot lifts the cover
at first light, so a still past 5 s is the scene.

## The cover has two forms, the admission is its first frame, and it sits below the dialogs (11 Sep 2026)

A scene mode — flight, the planetarium, the cinema — gets the whole cover; a
page that is readable without a scene — the front door, the reading room —
gets a black ground under the page and draws one line of the ledger where its
own layout has a line to spare. `hud/BootLine.tsx` is that line: the running
stage, its count, the ring or the check. The front door sets it at the end of
its footer row (`ml-auto`, so it wraps to its own right-aligned row on a
phone); the reading room sets it in the horizon's readout in place of the
framed body. That second one fixed a lie: the framing is solved before the
picture exists, so the strip read "Earth · rocky · observed · 1.00 AU" over a
band that was still the cover's black.

**The pages read the cover's own store, never a copy.** `RuntimeSnapshot`
carries `firstLight.store`, and `hud/useBoot.ts` reads it — or a prelude store
while nothing is published — so there is one producer of which line is
running. The prelude and the shapes live in `render/bootState.ts` with no
imports, because the pages are server-rendered and `firstLight.ts` reaches the
watchdog and the frame timing. `useBoot` answers `null` on the server, before
hydration, and once the runtime has failed: a spinner in static HTML is a
promise to a reader whose browser may never keep it, and one beside
`RuntimeNotice` is the promise the notice just withdrew.

**The admission is the cover's first frame.** Cold-loading `/planetarium`
opened with a server-rendered title card — the mode's name, a sentence, two
links, centered on a scrim — and the runtime then mounted a black screen with
a different block in a different corner. Now `pages/ModeRoutes.tsx` draws
`hud/BootLedger.tsx`, the block `BootOverlay` draws, one line shorter:
`loading the runtime`, running. `firstLight.ts` opens its ledger with that
line finished, so the runtime arriving is the ledger growing by a line rather
than a screen being replaced. The mode's name and sentence stay in the markup
for a reader, out of sight; the two links are the same two the cover offers
bottom right (`hud/BootNav.tsx`), so the hand-off moves nothing a pointer was
heading for. Bottom right and not bottom left, for the reason the ledger
moved: the flight strip lands in the left corner at first light.

**A server-rendered `motion` entrance is an inline `opacity: 0` nothing
lifts.** The ledger's rows enter from above, and the admission's one row
rendered with that entrance baked into its style attribute — invisible until
hydration, which without JavaScript is never, so the no-script page had a
wordmark, a rule and an empty column. `initial` is read once at mount, so
`BootLedger` gates it on `useHydrated()`: the line the document arrives with
is still, and every line the runtime appends streams in. The front door's
poster has the same guard for the same reason.

**The cover sits at `z-35`, below the dialog band.** At `z-50` it was above
the overlay routes at `z-40`, and the dialogs are reachable from the first
frame — `?` and the settings key are bound in every mode — so a sheet opened
during boot rendered fully live under opaque black and took every click the
cover did not. Thirty-five is above the cinema band and the notice at 30 and
below the dialogs at 40; `PageShell` is the later sibling and wins a tie, so
the gap is load-bearing. Verified by computed style under the driver, since
Tailwind 4 emits any bare `z-<number>`.

**A mode's chunk loads on hover and after first light, and the route renders
nothing while it does.** `preloadMode` was called from an effect on the mode
that had already been navigated to, so the first entry into any scene mode
after boot flashed the admission — a black cover cut into a running scene —
for the length of the fetch, and the planetarium's stance arrived a beat after
the menu's had been released, which is a beat of the ship's camera between two
pictures that are not it. `ModeLink` warms the chunk on pointer-enter and
focus; `App` warms all three once the cover is off, so the fetches never
compete with the census; and the `Suspense` fallback with a runtime present is
`null`, because the scene behind the route, or the cover over it, is the right
picture for that beat. Navigating from the front door to the planetarium
mid-boot was already continuous — the canvas lives outside every route — and
now reads as one ledger from the hop: at 0.25 s after the click the cover
shows `loading the runtime ✓ / waking the renderer ✓ / warming surface maps
14/71`, and the cover's Home link back lands on the poster with the same
count in its footer.

## `React.lazy` suspends once for a chunk that has landed, and the guard that met the routine reload (11 Sep 2026)

Two findings from the same afternoon, both about a beat nobody had asked for.

**The flash between the front door and the planetarium was the ship's
camera, and it was `lazy`'s.** Booted front door, hover, click Planetarium:
a frame or two of Earth from the chase camera — the cinema library's
backdrop, which is the same default view — before the planetarium's chrome.
Sampled per frame under the driver with the chunk not preloaded, the click
was followed by 17 frames (about 250 ms) with no observatory target and no
navigator, then both at once. The chunk fetch is the length; the cause is
that `React.lazy` learns a module has landed only from its own `.then`, a
microtask after the first render asks, so even a chunk fetched a minute ago
suspends once — and with `useTransitions={false}` on the router (its own
entry above, 8 Sep 2026) a suspended route commits its fallback at once,
which unmounts the mode leaving and releases its stance a frame before the
mode arriving exists. Prefetching alone shortened the beat to that one
frame; it did not remove it. `pages/modeLoader.ts` now marks the shared
promise with `status` and `value` the way `React.use` reads a thenable, and
`pages/LoadedMode.tsx` renders the mode through `use`: a landed chunk
renders in the same pass as the navigation, and the stance hand-off happens
inside one passive phase, where React runs the unmount cleanup and the
mount effect back to back with no paint between. Thirty frames sampled
after the click, preloaded and not: the observatory holds its target and
the navigator is up on every one. The transition flag stays off, for the
reason recorded.

**The graphics-session guard counts strikes now, and forgives one.** The
marker in session storage that stops a replacement document from repeating
GPU startup after a tab crash was a flag: any document that ended without
`pagehide` refused the next one until "Try graphics again". Three things
end without `pagehide` on this machine every day — a tab Chrome discards
under memory pressure, a hung page reloaded from the "unresponsive" bar,
and the driver's Chrome closed by `--down`, whose profile restores the tab
and its session storage — so the notice met the routine reload, and the
rig refused its own second launch with nothing on its side saying why.
`graphicsSession.ts` writes the count of consecutive unclean ends, blocks
on the second, and resets the count once a session has run for a minute:
a document that drew for that long and then vanished was not a crash on
boot. The driver clears session storage along with local storage on every
boot, so the rig's strikes never accumulate. ADR-0039's paragraph on the
marker describes the count.

## The cutscene overlay's transport is gone, and a stop is visible in the same task (11 Sep 2026)

Leaving the player by the IR menu's mark — or the end card's Menu — showed
the cutscene overlay's debug transport for a frame, then a black beat, then
the front door. `hud/CutsceneTransport.tsx` is deleted: the cinema player is
the one transport, with a timecode and a shareable link, and the overlay's
was two playheads to disagree with, drawn behind the debug overlay for a scene
started from another mode. `ir.pause()`, `ir.seekCutscene()` and Escape are
the verbs outside the player.

The beat had two causes, both about a stop that nothing could see yet.
`PageShell` hides the mode band while the store says a scene is running and
the mode is not the cinema, so the navigation's own commit unmounts the
player and mounts nothing; the store learns the scene has stopped at the
sampler's next tick, up to 125 ms later. Republishing from the player's exit
was not enough on its own — sampled per frame, three frames of nothing
remained — because `engine.cinematic` is written once a frame by `#step` and
a sample taken in the stopping task still read the running scene. The
engine's cutscene port now clears the field as it stops, and the player's
unmount cleanup calls `sampleOnce` after `session.stop()`. Twenty frames
sampled after the click: the front door is up on the first.

## The landing went smooth under the Roci, and the last frame rebuilt Mars (12 Sep 2026)

Three defects in Cinema, all invisible at the driver's default window and
all found by asking headlessly first. The title theme played over the Mars
landing from its first frame because the overlay owned one track and started
it for whatever was open; a script now declares its `soundtrack` by name and
the overlay drives only the open scene's.

The craters under the ship went smooth in steps during the last ten seconds
of the landing, and only on a retina window. The per-frame selection through
the scene's own camera and lens is stable at 1600×900 — 874 patches, level
16 underfoot from 41 s on — but at 3200×1800 display pixels the hover wants
1,583 against the cap of 1,280, and the breadth-first cut took the deepest
level from the whole disk at once, including the node the camera stands in:
16→15→14→13 between 32 s and 37.5 s as the lens narrowed 46°→34° through the
settle, eight times the cell a meter off the ground. The cap is met by
loosening the tolerance now — 1.5× the cell pixels, up to three steps — and
only cut past that; loosened once the same eye wants 1,011 with level 16
still underfoot, since a node the eye is inside is at distance zero. The
ladder does nothing where the tree is balance-limited: at the flight lens
over the same window the 2:1 grading sets the count and 3.4× the tolerance
removes under 5% of the patches across thirty-six eyes on Mars and Earth.
Through the 34° lens one step removes at least 20% of every one of them.

The whole scene regenerated on the final frame because the director restored
the player there and the session reopened the scene two frames short a
sample later. In between the camera fell to the ship — Earth orbit, for a
player who came from the menu — and the streamer, which follows the eye,
dropped every Mars patch: 2,170 to zero on the ending frame, 221 and level 6
two seconds later, rebuilding at eight patches a frame under the End of Scene
card. `play` takes `hold`; the cinema session uses it and the director parks
the last frame with the clock paused. A measurement's `ir.play` keeps the
frame-null ending every rig depends on.

## The plans lose what landed, and three of them were quoting a tree that had moved (12 Sep 2026)

`design/plans/` held nineteen plans, five of which were finished. The sensor,
camera and galaxy plans were two thousand lines of completion record between
them. They are deleted: unbuilt follow-ups to `docs/roadmap.md`, measured
figures to `perf.md` or the owning ADR, and nothing to a plan page, which is
what `documents.md` has always said.

The check that made the deletion safe is worth keeping. Before a page went,
every figure on it was swept against `CONTEXT.md`, `perf.md` and
ADR-0032/0037/0038. Most were already duplicated; a dozen were not, and moved.
ADR-0032 gained the five rejected representations — the panorama, the point
cloud, the 134 MB 3D texture and its 17 MB slab fallback, density-wave
particles, baking only the smooth sky — because that prose is the argument for
the field rather than a record of building it, and it had no ADR.

**`pnpm docs:build` does not validate relative links from `docs/` into
`design/`.** A dead link to a nonexistent `design/plans/` file was added to
`docs/roadmap.md` on a scratchpad copy and the build reported success.
`documents.md` says the build "refuses rather than guessing", which is true of a
file no wing lists and false of a cross-tree link. After moving or deleting
anything under `design/`, sweep with `rg` for the old path; a green build is not
the proof it looks like.

Two figures the plans carried were wrong in ways that mattered. `test-speed.md`
described a configuration that does not exist — the root config excludes
`**/*.slow.test.ts`, so "with the descent running, `pnpm test` is 102.9 s"
measures a run nobody makes — and it named `gameEngine.test.ts` where the
descent is `gameEngine.descent.slow.test.ts`. At `91ca32f` the root suite is
16.8 s at 796% CPU over 203 files and 2,312 tests; `pnpm test:slow` is 108.6 s,
of which the descent file alone is 108.3 s at 100% CPU. And its proposed
heightfield cache keyed on `(version, surface seed, region, resolution,
border)`, which omits `seabed`: the same region has two correct answers and the
wrong one hands a landing the trench under its sea. The task is at version 6
for that reason.

The spelling burn-down moved the wrong way while nobody was reading it: 315
declarations in 86 files with 1,997 references is 456 in 117 with 3,409.

## American spelling reaches the stored keys (12 Sep 2026)

The identifier migration uses the TypeScript language service before rewriting
comments and prose. Cancellation messages, manifest keys, and the catalog
fields move with their producers and consumers. Stored panel ids and preference
keys use the same spelling as the source; published paths advance directly. The
action ids inside `controls.keymap` are stored keys too, and `resolveBindings`
drops an override naming an id this build does not have: a rebound Recenter
comes back as Home, and the unread `flight.recentre` entry stays behind it. The
loss is deliberate for the same reason as the rest — a compatibility reader for
one rename is a reader nothing ever removes.

Source licenses also live inside both packed star catalogs. The attribution
test failed when only the TypeScript field moved, and passed after migrating
the binary metadata. Every star and planet byte stays intact; compressed size
measurements reflect the new metadata. The Mars pad's metric keys also live in
its GLB, Python generator and Blender source. Updating the GLB preserves its
geometry bytes, and reopening the Blender source verifies identical object
transforms and mesh geometry.

The dictionary needs camel-case boundaries and guarded verb suffixes.
`DescentReport` spans two words; `realistic`, `optimism`, `characteristic`, and
`Polaris` are already American. Regression tests reproduced false rewrites
before those rules were corrected. `pnpm spelling:check` rejects British
identifier declarations as part of `pnpm check`.

A language-service file move under bundler resolution can shorten an import
specifier. TypeScript accepts it, but the plain-Node preset loader fails.
Moved source imports keep their explicit `.ts` or `.tsx` extensions.

CI exposed a randomized cutscene-test failure: held samples changed the last
render time, then the seek assertion sampled at the earlier parking time.
A one-tick drop reproduces the 0.374625-frame discrepancy deterministically.
The assertion now samples at the seek's actual time anchor; production timing
is unchanged.

## Saturn was in front of its moons, but behind their traces (12 Sep 2026)

A trace already had depth testing enabled. The disagreement was earlier:
compression depends on each body's radius, so a moon's physically distant
orbit could land in front of Saturn's rendered sphere. Names had no solid-body
visibility test at all. [ADR-0003](docs/adr/0003-render-coordinates.md) now
records physical segment clipping and the shared ray test for names and picks.
The irregular-body case uses measured ellipsoids, not the detailed shape mesh.

Ninety-six straight edges also exposed corners near a large orbit. The sampled
ellipse supplies its analytic basis without another sweep of Kepler solves.
A first adaptive limit of eight subdivisions still missed a close planetary
arc by 12.73 pixels. A shared 4,096-segment budget permits deeper refinement
only where it is needed; that regression stays below a third of a pixel.

Rebuilding every clipped trace each frame cost roughly 0.6 ms in the first
Saturn development capture. Each trace now reuses its buffer until cumulative
curve or silhouette displacement reaches 0.05 pixels. A trace crossing the eye
does not invalidate its siblings, and spinning a sphere does not move its
silhouette. No render pass or fragment-stage occluder loop is added.

The final production build, at 1071 × 975 CSS pixels and DPR 2, holds 60 fps
in both the held-time `the-rings` preset and a side view at azimuth 3.7,
elevation 0.25, and 220,000 km from Saturn. Orbit work averages 0.18 and
0.16 ms respectively over three-second captures, with no frame above 25 ms.
These are stationary-camera measurements, not a bound for every view.

The full gate passes 2,391 regular tests and eight slow tests. Two physical
GPU readbacks hold trace brightness, hidden fragments and foreground transits.
The clipping and smoothing regressions fail with the defects reintroduced.
Saturn's ring/atmosphere compositing stays unchanged: ordering the whole shell
last also paints over foreground rings, while splitting the rings adds work.

## The guide cannot speak a canceled arrival (13 Sep 2026)

A guide action needs two receipts. Accepting a focus only starts the camera;
arrival is read from the observatory after easing. An operation ID replays its
last receipt, and canceling a request revokes even an operation the browser has
not received yet. Removing that revocation guard made the focused regression
accept the late operation. Restoring it rejects the operation before movement.

The observatory's explicit mutation revision separates visitor takeover from
render advancement. A pose hold cancels remaining presentation motion without
moving a ship. Headless checks preserve identical canonical hashes for paused
worlds and for running worlds given equal tick inputs. The runner independently
requires arrival, minimum viewing time, and controlled audio completion.
[ADR-0041](docs/adr/0041-the-guide-requests-the-view.md) records the cloud and
narration boundary.

The first sixteen-subject Saturn context exceeded the application's 64 KiB
WebSocket envelope. The context now trims late candidates with their matching
briefs using serialized UTF-8 size, preserving the selected subject and the
Saturn/Titan template. The focused Sol-only headless fixture contains eleven
candidates and its complete context message is 58,754 bytes. A count limit alone
does not bound variable-length source notes and reasons for missing facts.

Live's transcript is not playback completion, so its tour uses explicit Next.
Automatic narration uses controlled mini-TTS clips. The alpha password identifies
one shared quota principal; a new cookie cannot replenish its allowance.
Provider adapters and deterministic tests do not establish a listening result
or a deployed acceptance result. The provider and browser gates remain explicit.

## The voice clock kept moving, and the trace named its model (13 Sep 2026)

A Live sideband accepted with HTTP 101 was still carrying the twelve-second
abort signal used for its handshake. The signal later closed the healthy
WebSocket. Clearing a dedicated handshake timer after acceptance preserves
the connection. A synthetic spoken request then exposed a second boundary:
Live can put the last word's start at the delegation offset. Comparing strictly
before that offset dropped "Titan" from "Please show me Titan." Partitioning
fragments by start time, after the previous offset and through the current one,
keeps that word exactly once. Both defects have focused regressions.

The local Chromium test now follows a synthetic request through Live, Astra's
subject selection, the observatory's accepted and arrived receipts, and actual
spoken output. The same session accepts a typed follow-up and closes cleanly
with 29 confirmed billable seconds, no retained reservation, and stopped input
tracks. The synthetic input needs a continuous silent carrier: an exhausted
WebAudio source stalls the provider's audio clock even while WebRTC stays
connected. An open connection alone did not establish usable conversation.

Microphone mute therefore replaces the sender with a silent synthetic track
after stopping real capture. Unmute and End dispose its WebAudio resources.
The final typed Titan question plays its methane-weather answer while the
captured track remains ended and Saturn remains in view. Provider closure
confirms 24 seconds with no remaining reservation. The earlier answer started
with the current view's name, "Saturn. Titan.", and Live spoke about Saturn;
the narration now introduces its selected evidence subject instead.

The controlled Saturn overview, rings, and Titan tour completes in 137.881
seconds. Its clips last 31.968, 35.568, and 39.168 seconds, and every automatic
advance follows an actual audio-ended event. A separate pause/resume run
reaches the last stop before the driver's two-minute evaluation timeout fires.
The complete run starts an asynchronous page task and reads its result after
bounded waits within one driver connection. Increasing the tour's speed would
have hidden the test driver's timeout rather than verified the actual clips.

The first Saturn script repeated the same five facts at both views, then read
mass and density as long numbers. The visitor called the result dull and
robotic. Stable authored stop IDs now select separate overview, rings, and
Titan stories. The short scripts carry a sourced surprise, such as Titan's
methane rain, while the voice instructions ask for the warmth and varied
cadence of a friendly astronomy nerd. General visits prefer one curated story;
explicit questions still select their requested facts. The new copy is an
audition, not an established listening score.

Opt-in Worker tracing records each model request, response, transcript,
application message, and budget transition with its session and model. It
redacts credentials and omits SDP and audio bytes. Browser tracing retains the
latest 200 application messages. Production tracing remains off by default;
enabling it deliberately includes conversation text. The measured director
results and fixture corrections were an evaluation report under
`design/reports/`, retired once ADR-0042 superseded the director; the
evaluations still open are rows in [the roadmap](docs/roadmap.md#the-guide).

## The route needs room for a story (13 Sep 2026)

The visitor wants history, curiosity, and congenial delivery, not a recital of
physical measurements. Ordinary model context now carries the current view,
nearby names, and supported actions. Requested measurements cross as raw
records; the server no longer injects cooked astronomy notes. Observed Solar
System objects can receive model-written historical narration. Projected worlds
still have no invented mission biography or measurements.

Freshly authored Solar System, Saturn, and developer-demo scripts remain
explicit presets with their own sources. The Solar route visits Sol, Venus,
Luna, Mars, Jupiter, Saturn, Neptune, and Earth; the developer demo opens
Saturn's rings, approaches Titan, and uses a returned lunar surface site.
The application preserves these subjects by compacting nearby records instead
of dropping itinerary destinations. A record read expands the requested body
without changing the camera.

Automatic clips can play while Live listens. Actual clip completion starts
any promised quiet look; a pause freezes that interval. Finite camera gestures
run inside the observatory's existing sample loop. Stopping their future frames
must not increment the explicit view revision: doing so would invalidate the
question that just interrupted the tour. The panel reads the runtime's ordered
plan, progress, camera intent, and bounded revision history.

A real Astra follow-up exposed a context-envelope failure. With the narrative
schema and the current three-stop plan, an 8 KB envelope retained only Saturn.
The compact input now prioritizes requested and existing route subjects; a
12 KB envelope retains eight candidates in the 9,710-byte regression example.
The worst-case reservation grows with the envelope. A second call reached the
12-second deadline; narrative requests share a bounded 25-second deadline.
The corrected call returns Saturn, Jupiter, and Luna, preserves the surface
stop, and writes stories about their explorers using 1,988 input and 586 output
tokens. The reply's three narratives have empty fact selections and no invented
citations. These are one-call acceptance findings, not a replacement for the
older multi-model evaluation or a human listening score.

The exact developer introduction exposed a Live routing failure: the model
listed capabilities instead of starting a demo. Prompt version 6 delegates
demonstrations and tours first. The repeated synthetic-input run completes
Saturn, Titan, and Luna in 116 seconds, with three real audio-ended events and
camera gestures during speech. End closes the provider and synthetic track
with no retained reservation. An accelerated local fixture completes all eight
Solar System stops; its silent one-second clips do not measure five-minute
listening quality. A separate fixture displays the real Astra revision with
Jupiter added and Titan removed.

The Stop hook then exposed CPU contention in the expanded regular suite:
default nine-worker runs twice timed out in unchanged galaxy-plate and
world-query tests, while each passed in about eight seconds in isolation.
The pre-change suite passed in a separate checkout; this is not recorded as a
proven failing baseline. The same expanded suite passes with four workers and
the original 20-second timeout. Its default concurrency is now capped at four
available cores so the ordinary command and Stop hook share that bound.

## The guide learned to pace itself against real conversations (14 Sep 2026)

Four conversations with a real microphone in the drive rig's Chrome, ten
minutes and 601 billable voice seconds, recorded in the page — every
data-channel message both directions, the remote-track level exactly as the
clock samples it, and the runtime's notes — set the numbers the phase-0 probe
had only guessed. Silence on the track decodes to exact zero (1,792 quiet
samples, 99th percentile 0.00001); speech reads 0.005 to 0.2, half of it below
0.01 at consonants and sentence ends. So the speech floor is a small positive
number, 0.003, not a threshold separating quiet from soft speech. The voice
pauses up to 2.3 s between the sentences of one narration and 3.2 s where it
says "there it is" only after the camera lands, so a beat is quiet after 2.5 s,
not 1.5 s; the 1.5 s beat survived the six recorded beats by luck and would
have ended six of twenty-four utterances mid-sentence.

The recordings found two defects and one pacing waste. A stop that arrives
inside an open backend chain — a stand, a hold, a reframe — was answered with
the travel line and never narrated, because a developer message queued into an
open chain is read by the continuation as state, not an instruction. The
runtime now keeps a deferred arrival's view revision and prompts it at the
first tick with no chain in flight and the visitor quiet, dropping it if the
view moves on. A three-second camera drag queued twenty-five takeover messages
and as many thinking appends, because the observatory advances its mutation
revision on every frame; the runtime now reports one takeover per gesture. And
the linger countdown began when the clock was _sure_ the words had ended, 2.5 s
after the last word — counting the settle time as looking time twice — so it
now counts from the last loud sample.

Then the first conversations asked for four things (Jon, 14 Sep). Concurrent
tool calls: `parallel_tool_calls` is on, and the loop runs a response's query
tools together while serializing the camera tools and executing only the first
move of a response — a second move is answered rejected, because a move
replacing a move still starting is a camera that thrashes. A response continues
only once every call it made has its output, since a continuation with one
missing is refused. "Tell me about the moons" narrated four moons over one
orbiting view; the backend prompt now treats a question about several showable
things as a tour with one stop each, and a verification session visited Io,
Europa, Ganymede, and Callisto in turn. The guide introduces itself by voice
name — the provider's voice id is not in the session's instructions, so the
browser tells it. And Live was narrating a destination from memory while the
camera still traveled, so the prompt now tells it to name where it is heading
and wait for the arrival words.
[ADR-0042](docs/adr/0042-the-guide-speaks-in-one-voice.md) records the one-voice
decision; the recording rig is `.scratch/guide-live/` and is not committed.

## A refusal that has already moved the camera reads as a takeover (14 Sep 2026)

The observatory's mutation revision is how the guide tells "the visitor grabbed
the camera" from "the camera is where I left it", and a guard that runs after
the commit raises it on the way to refusing. `Observatory.track` does exactly
that: it raises the revision and then throws, for a companion outside the
subject's system or for any companion at all from a surface. By then
`eye.focus(subject)` has started a fly-to that no arrival is ever published
for, so `frame_pair` returns rejected, the loop is told nothing happened, and
the next poll — within 100 ms — cancels the pending calls, tells the backend
the visitor has taken the camera and puts "You have the camera" on screen with
nobody having touched anything. One request reaches it, because the resolver
searches the whole index: "Saturn and Proxima b together". `Observatory.stand`
carries the same scar in its docstring. Every refusal in `frame_pair` now
precedes the focus.

The regression test for it has a trap of its own. A pair whose subject is
already the camera's target never reaches `focus`, so framing Mars from the
Martian surface passes with the guard in the wrong place and proves nothing;
the test stands on Mars and asks for Saturn. With the guard below the commit
the failure is not a stray revision but a wrong answer — `focus('Saturn')`
leaves the surface, so the surface check then finds none and the pair
proceeds.

Two more from the same review. A takeover noticed by `execute`'s own poll
cancelled the call and then ran it, so the loop heard the move never happened
while the camera went and published an arrival; a camera tool in that turn is
now answered canceled, and queries still answer because reading takes nothing.
And `active` read `observatory.target !== null`, which any Milky Way view
clears — after one click every tool answered "the guide is not active in this
mode", including the `go_to` that would have ended the empty sky. It reads
`engine.guide`, which `mountGuide` maintains.

`maxWorkers: Math.min(4, availableParallelism())` raises parallelism on a small
host rather than lowering it. Vitest's default outside watch mode is
`availableParallelism() - 1`, so the ceiling only bites above five cores: on
the four-core `ubuntu-latest` runner it takes three workers to four, and the
first CI run of the guide branch killed `galaxy.test.ts > makes repeatable CPU
plates` at the 20 s timeout — one failure in 2,475 tests, on a test that takes
3.2 s in isolation here and 8.2 s for its whole file. The bound subtracts a
core, which leaves four on this ten-core machine and gives back the three
vitest would have chosen on the runner.

## Four modules took back what their callers were coordinating (14 Sep 2026)

An architecture review of `main` at 65914e1d named four places where a
caller owned a sequence its module should have, and all four landed on one
branch. Each is a commit; this is what was found and measured on the way.

**A save restored a different ship, and the hash agreed with it.** Entity
state, the save, the restore and `stateHash` each chose their own fields.
The save reduced `thrusters` to `hasThrusters`, the restore substituted
`DEBUG_SHIP_THRUSTERS`, and the hash left the profile out — so a ship
spawned with a 90 / 16 / 2.4 profile restored as 30 / 8 / 1.2, both worlds
hashed `da786e65`, and one tick under throttle later they hashed `1b399185`
and `0735eefe`. Every persistence test spawned the default ship, which is
the one profile the defect could not show on. The fix is one list:
`CanonicalEntity` in `simulation/entityState.ts` is the facts that decide
the next tick, the hash writes its line from it, and persistence holds the
wire record to its keys at compile time. The determinism rule that said "add
it to `stateHash`" now says "add it to `CanonicalEntity`", because the
hash was the half that was maintained and the save the half that was not.
Save schema v3; the v2 → v3 migration writes the debug ship's numbers as
literals, since a v2 save could have meant no other profile.

**Resolving one guide subject built the whole inventory.** Every named tool
went through `createTourContext` to find its subject: sixteen candidates and
sixteen briefs, compacted under the message bound, then searched for one
name. On a fresh headless executor viewing Earth, Saturn cost 253 dossier
reads, 11 site reads and a 43,900-byte record. `tour/subject.ts` reads the
index and the one record, and a spy on the harness holds it to the subject's
own dossier; the inventory moved to `tour/inventory.ts` so the two can share
the name rule without a cycle.

**The renderer's device had a sequence nobody owned.** The GPU tile producer
holds buffers on the device, so it is retired before a rebuild's first act
destroys that device and registered only after the warm-up has opened the
census; a compile resolving after a rebuild installs nothing; a terminal
failure retires and then releases. `App` carried all of it across a canvas
factory and three effects. `render/rendererLifetime.ts` orders the existing
mechanisms through injected adapters, and its test holds every step with
promises the test keeps open. One trap on the way: a lifetime made in a
state initializer captures the first render's HDR preference, so the factory
takes the live preferences at the call.

**Body residency was policy inside a frame callback.** The cap, its
eviction, the requeue-at-cap and the census `finish()` were three "must not
come back" items no test could reach. `scene/bodyResidency.ts` is the
policy, generic over the visual, and its test reaches all three from Node
plus the one that was not written down: disposal while boot waits must
retire every visual and leave the ticket alone, because StrictMode's remount
holds the same ticket by label and a `finish` on the first mount's teardown
lifts the cover onto bodies nothing has compiled.

**And the migration written for that save repaired a list it could not read.**
The v2 to v3 step read the entity list as
`Array.isArray(raw['entities']) ? … : []`, so a save whose list is `null`,
missing or an object — a truncated file, a hand-edit, a write that did not
finish — arrived at the validator as a well-formed empty list. It parsed,
`restoreSave` returned ok, and the player got their universe back with no ship
in it and nothing anywhere saying why. The decoder already refuses that save;
the substitution is what took the refusal away. A migration works on raw data
and the validator stays strict — `v1ToV2` spreads `...raw` and replaces only
`structures` — so the unreadable value now passes through untouched. Review
found it, not a test: every migration test fed it a list.

## Seven plans had landed, and a plan that has landed is a record (18 Sep 2026)

The rule from the 12 September sweep holds: history has three homes and none
of them is `design/plans/`. Seven of the sixteen pages were finished or
superseded, and between them they were most of what a reader had to walk past
to reach the nine that still promise something. What existed in only one place
moved rather than went; the rest is in the ADR each page already told its
reader to cite instead.

- **The guide's three generations** — the local companion, the two-model
  director, and the one-voice plan — were one lineage, each superseding the
  last, and only the third had landed. ADR-0042 carries every decision the
  one-voice plan made: the browser-direct shape, the beat as a chain, the
  remote-track clock and its measured floor, what the application enforces,
  and the listen it still owes. The prompts are versioned in
  `apps/server/src/tour/prompts.ts`. What none of that carried went to the
  roadmap under a new `## The guide`: the person on headphones, the cheaper
  backend question with the probe's cost extrapolation (under $0.30 of backend
  plus $0.50 of voice for a ten-minute, thirty-response conversation at Astra
  rates), and the director plan's two declined phases — visual questions, which
  need a capture at the sensor boundary because `canvas.toDataURL()` returns
  transparent black once the WebGPU swap-chain image expires, and composition
  help on top of it. The companion plan's own ideas survive only where the
  guide reused them; ADR-0035 now names the guide, not the companion, as what
  the volume finder is the deterministic half of.
- **Rings, the timeline, and headless WebGPU** were each a landed phase with
  one or two open items on a page whose first sentence said to cite the ADR.
  The per-ring profile the record lacks and the unmeasured equinox floor are
  `## Rings` on the roadmap; the two dark spots of the timeline instrument —
  the `requestAnimationFrame` loops outside R3F's and the worker-side `Tasks`
  entries `drain()` cannot see — are `### What the timeline cannot see` under
  performance work; the unmeasured hosted-Metal-adapter question is a row in
  the automation gaps, and the suite's two travel limits went to the testing
  guide beside the suite. The timeline plan's list of eight rAF callers had
  already drifted — `HomePage.tsx` no longer has one, `NavBall.tsx` and
  `DropHandle.tsx` do — so the roadmap names only the three boot-time ones.
- **The spelling plan** was a page saying the migration is implemented, under
  a filename that still said British.

Two code comments were citing the rings plan for "the measurement and the
decline" that had moved to ADR-0027 in the 12 September pass; they cite the
ADR now. `docs:build` still does not validate a link from `docs/` into
`design/`, so the inbound links were swept with `rg` by path and again by
bare filename — the plan-to-plan links are relative without the directory,
and the first sweep misses them.

## The rivers drain, and what the lattice could not see (18 Sep 2026)

[ADR-0043](docs/adr/0043-the-rivers-drain.md) is the decision; this is what
was found on the way and must not be found again.

**The crater ladder's fine rungs are a DC offset, and a lattice that samples
only the coarse ones is half a kilometer high.** A crater is one-signed, so
fourteen rungs saturated at the fine end depress the whole surface: on Earth
the coarse rung alone folds to −76 m through the soft limit and the whole
ladder to −610. The first drainage lattice sampled the coarse rungs and held
every floor over ground the field did not have — 97% of Earth's channel
nodes stood in a pond a median of 592 m deep, and the sea's nodes were the
lattice's, not the field's. The fix is the mean of the whole ladder less the
coarse rungs, through the limit and added after it, at 256 walks a body:
the fold of a mean is not the mean of the folds. The median pond is 2 m.

**A warp that is not a contraction folds the map.** Three cycles a cell at
0.12 cells has a slope near 2.3, so the lookup was many to one: a channel
drawn twice and a bed running uphill between the copies, and the test's
fixed-point inversion could not converge. Two cycles at 0.08 is under a
half. The rule is the product: three times the cycles times the amount,
under one.

**A fill the bed's width is a causeway.** Pinning the bed to the floor by
raising the ground over the bed alone put a wall of the hollow's whole
depth on a bank tens of meters wide — hundreds of meters where a crater a
cell wide sat under a floor — and the kernel landed four meters off the CPU
at a float32 position on Earth at levels 6 and 9. Dropping the fill and
holding the water at the floor instead was a channel of water standing
above the land beside it with no bank. The fill is right and it is a
valley wide: the same height over the whole cross-section is a fan.

**A lake's outlet drains the lake.** The rim node a lake spills over sits
at the lake's level, and a cut below it read, over the rim's cell, as the
lake standing two hundred meters over a channel cut two hundred meters
under it. The outlet's floor is held at the level, and a floor is clamped
to what it climbs from, because once an outlet is raised the cap alone
cannot promise the node above the rim stays above it.

**One node's crater is not a lake.** Every pit fills to its spill, and a
level read as a kernel over a cell around one node paints every hollow
within reach at that level — the flooded-crater field the graph exists to
end, at the plain's level instead of the sea's. A lake is three adjacent
nodes at one level; fewer is a flat the river crosses at the spill.

**The sea drawn wherever the ground is under the datum is the same
defect.** The sea is now a lake at the datum on the nodes the flood reached
and nowhere else, the canonical clamp reads the sample's own level, and the
mesh builder is handed no datum on a body with a graph. A crater floor
under the datum a thousand kilometers inland is dry.

**Two test premises moved with the ground.** The streamer's "comes back
down a rung" test needs a site whose count at six pixels a cell fits the
cap while the same count coarsened by 3.375 and multiplied back by one rung
does not; Earth's rivers moved its counts out of that window at every site
tried, and the test lands on Luna, where the ground did not move. And the
tour context's site list was bounded at eight; a wet world names ten.

**Measured.** The build is 50–110 ms a body over Earth, Titan and eight
generated worlds within 25 light years; Hack's exponent 0.48–0.74 over
nodes of thirty-two cells; Horton's ratio 4.2–8.8 by geometric mean, with
seven nodes in ten as sources under eight-neighbor steepest descent. The
plan's 50 ms and its 3–5 and 0.5–0.6 are not met, and the tests hold the
measurement with the reason.

## Two passes over one mark, and a sea that counted as a lake (19 Sep 2026)

A review of the drainage branch. Two defects the 2,516 tests did not hold,
and three things that were true and cost something.

**A dedup mark that is a node index cannot survive a second pass.** The
rasterizer counts the cells each segment reaches, then fills them, walking
the same nodes in the same order over one `stamp` array. Marking a cell with
the gathering segment's own node index means the first pass leaves exactly
the value the second pass tests for: a cell whose only gatherer is `n` still
read `n` when the fill reached `n`, was taken for "already seen in this
gather" and was dropped — after the count had reserved its slot. The slot
kept its zero, so the cell listed segment 0, a chord nowhere near it: 106 of
Earth's 24,576 cells. The mark is a counter that never repeats. The rule is
general — a mark shared by two passes has to be a token, not a datum either
pass can reproduce.

**The sea is a lake, so anything asking "is this a lake" has to say which.**
`lake[n]` is the datum on every node the flood reached, which is what the
field reads the ocean's level off. `riverSites` read "is `lake[n]` a number"
and got 19,908 of Earth's nodes against 75 real lake ones, so the largest
lake was the ocean: the site stood at the mean of every ocean direction and
read _"standing 356 m above the datum"_, which is `seaDatumElevation`
printed back. A real lake is at 782 m, over a bed at 606 m, and the camera
stands on the water.

Measured again on a generated world, because Earth is one seed: Struve
2398 A b, 11.6 ly out, has its sea 41.7 m under the datum, and the defect
put its largest lake at _"41.8 m below the datum"_ — the sea again. The
lake is at 502.7 m, and the standing surface reads 502.7 m at nine of
twelve samples over 634 km of arc, the other three being land above it. One
sheet at one level over a cratered plain, which is what tells a lake from
the flooded-crater field the graph exists to end. The site the defect chose
is dark ocean at every hour of the body's rotation — a mean luminance of
12.8 against the lake's 147.

**A cell's area is not its edge squared.** The lattice is six squares on a
sphere: a cell covers `4πR²/nodes`, which is `8/3π` of `cellMeters²` —
fifteen percent less. The survey multiplied the upstream count by the edge
squared and reported a basin `√(3π/8)` too wide, 1,483 km across Earth's
largest against 1,367. The build has always used the area; two hundred lines
apart, they disagreed.

**Asking whether a graph exists must not build one.** `standingWaterIsSampled`
answered by calling `drainageGraph`, and `TerrainStreamer#build` asks it once
a patch on the thread that draws — so the first patch of any wet body paid
50–110 ms of lattice, priority flood and rasterizer for a boolean the grammar
already determines. `drains(surface)` is that boolean and `build` gates on
it, so the two cannot drift apart.

**A zeroed `Float32Array` is not an empty one.** `water` is NaN where there
is none, so a fixture filling it with zeros claims standing water at the
datum over every vertex. Four did. It went unnoticed while a sea datum
overrode them, and the moment water became sampled — `seaLevel` null, the
gate asking `0 < 0` — the sheet stopped being built and every test stayed
green. Nothing reads `RenderPatch.water` in a test at all; the plan carries
that as a defect.

The review's remaining findings are ranked in
[the erosion plan](design/plans/erosion.md) § 3 and § 4 — the eight-buffer
ceiling that blocks phases 4 and 5 above all.

## The ground remembers, and the picture has to earn its pixels (19 Sep 2026)

The FSR and terrain-cache work is based on the merged terrain branch. Its
acceptance scenes are the shipped extrasolar presets, with flight at Tau
Ceti Dusk's exact surface coordinates. The preset angles are radians;
`ir.land` takes radians too. A saved flight restored the same canonical hash
immediately and after another second with the clock paused. Cache clearing
also left the canonical hash unchanged. The caches are disposable derived
data beside the save system, with separate CPU and GPU producer namespaces;
they never become an authority for the surface.

**A reduced picture is not necessarily a cheaper frame.** On an M5 MacBook
Air, Chrome 153, the development server and a 1600 × 900 CSS viewport at
DPR 2, The Far Shore took 22.558 ms per complete native MSAA frame, 13.163 ms
with Spatial Performance and 15.043 ms with Temporal Performance. Tau Ceti
Dusk took 11.252 ms native and 11.630 ms with Temporal Quality. These are
medians of five 60-frame batches after warm-up, with timing instrumentation
off. Both presets were measured at DPR 1 and 2; all 24 settings preserved
the renderer, world hash and display-referred terrain selection. The full
matrix, image differences, memory accounting and limitations are in
[ADR-0044](docs/adr/0044-the-sensor-reconstructs-the-display.md). Temporal remains an
explicit choice, not the default.

**Reversing depth also reversed the sky's place in the draw list.** Three
r185 reverses the sorted opaque and transparent lists under reversed depth,
including `renderOrder`. The galaxy backdrop consequently drew after the
ground, and its old far-depth value of one made it cover the scene. The
renderer now preserves authored group and render order while retaining the
backend's depth ordering, and custom depth outputs use the active backend's
convention. A foreground pixel through the complete sensor caught what a
depth-formula unit test could not.

**Maximum reactivity remembers what an opaque object hid.** A full-screen
sky marked reactive one left every ground pixel at one when the separate
attachment used maximum blending. Temporal reconstruction then rejected all
ground history. Coverage composition replaces hidden background coverage
under an opaque foreground and combines translucent coverage. The mask is
RGBA8 because source-alpha GPU blending cannot obtain opacity from a scalar
R8 output. A physical-GPU test first read one behind opaque zero; it now
reads zero, and two translucent layers combine to the expected 0.7.

The odd-size resize also mattered: the raw upscaler's view offset replaced
the camera aspect with the rounded internal dimensions. Keeping the display
aspect restored the 937 × 613 CSS view at DPR 2 while rendering Quality at
1249 × 817. Eight changes through native, supersampled, spatial and temporal
settings created 58 tracked upscaler textures and destroyed all 58 when
returning to native. Full timing is opt-in and drained in bounded batches;
otherwise Three's timestamp pool and the raw kernel's sample list grow or
overflow during sustained rendering.

**A timeout must start when a transaction is admitted.** A cold Far Shore
visit initially produced hundreds of storage errors because every cache
operation entered IndexedDB's write queue with a one-second timer already
running. Misses now use read-only transactions, at most eight operations are
admitted together, and the five-second transaction timer starts after
admission. The cold Tau Ceti Dusk visit then stored 1,390 tiles with no
errors; reloading recorded 1,390 hits, no misses and no writes. Retention
stayed under 256 MiB while moving among presets. The Proxima b headless
descent took 92.37 s cold and 3.19 s warm, with all 1,246 warm requests served
from SQLite and the same four terrain/contact assertions passing. The
protocol and exact cache boundaries are in
[ADR-0045](docs/adr/0045-generated-terrain-is-a-disposable-cache.md).

## A readout took the frame down, and the archive forgot it had one (19 Sep 2026)

A review of the reconstruction and cache branch found fifteen defects. Ten are
fixed here; the rest are open work, named below and carried in the plans.

**Two of them were instruments that could stop the scene, which is now
[rule 65](AGENTS.md).** The upscaler's byte census wraps the device's own
`createTexture` to total what `renderer.info` cannot see, and threw on a format
outside its four-entry table — inside `configure()`, which then abandoned the
kernel half-allocated, and `prepare()` re-entered every frame to throw again.
A number nobody reads retired the renderer. It over-counts an unknown format at
eight bytes a pixel and warns. The sensor's `diagnostics` getter read the
drawing buffer into `size`, the closure-scoped vector that is the submitted
frame's viewport and the reference the defocus circle, the signature and the
meter's readback were measured against; `Sensor.tsx` reads that getter after
every frame and `ir.picture()` reads it from the console, so on a resize frame
a property read moved what an asynchronous readback would be interpreted
against. The report has its own vector. Reading the private `_timer` the
timestamp opt-out needs is optional for the same reason.

**A non-finite exposure scalar is permanent, where a non-finite delta is
not.** `delta` was already guarded. FSR divides pre-exposure back out of an
accumulation buffer that is invertible against it, so one NaN frame
reconstructs every later frame from NaN and the image does not return without
a declared cut — and `Math.min(65504, NaN)` is NaN, while `NaN !== NaN`
re-uploaded the 1×1 texture every frame besides. Both scalars fall back to 1.

**Four ways the archive lost ground it had already generated.** The browser
store memoized the open promise including its rejection, so one open past the
one-second budget retired IndexedDB for the rest of the visit and every
landing regenerated tiles that were on disk; the rejection now clears the memo.
`clearTerrainCache` reached the store directly whenever the CPU wrapper was
absent — which is every session without a worker pool, and precisely the case
where the producer's own wrapper is installed over the same store — skipping
the generation guard, so a GPU lookup already past its read could write its
tile back into a cache the caller had just emptied. The disk store's eviction
loop took its exit from the triggers' running total and its progress from
deleting rows: an empty table makes the subquery NULL, the delete match
nothing and the tally still say over budget, which is a synchronous spin
inside an open `BEGIN IMMEDIATE` that no vitest timeout can interrupt. And
`stable()` delegated numbers to `JSON.stringify`, which writes `null` for NaN
and for either infinity — four distinct values sharing one cache key, in the
function whose docstring promises that cannot happen.

**The temporal velocity attachment has no overlay mask, and the obvious fix
does not build.** `motion` masks its overlays with `motionOverlay.oneMinus()`
and blends `SrcAlpha`/`OneMinusSrcAlpha` so a transparent quad leaves the
attachment to what it covers; `velocity` is fed by the same node and gets
neither, so a plume, a flare, a warp streak, an entry trace or a cinematic
overlay hands FSR its own vectors over its whole footprint, and reprojection,
dilation and neighbor locking run on them for pixels the overlay never
covered. Reactivity does not repair it — it suppresses history only where the
overlay drew. Mirroring `motion` exactly fails at pipeline creation: Dawn
refuses `Color blending srcFactor (BlendFactor::SrcAlpha) … is reading alpha
but it is missing from fragment output`, because the attachment is `RGFormat`
and three emits a two-component fragment output for it. That is the same
constraint that made `reactive` RGBA8. Two candidates, each of which moves the
configuration [ADR-0044](docs/adr/0044-the-sensor-reconstructs-the-display.md)
measured: widening the attachment to RGBA16F costs 4 B/px over a
full-resolution target, and reading the already-masked `motion.rg` when optics
are on costs nothing and removes an attachment but leaves the optics-off
temporal path without an answer. Carried in
[the upscaler plan](design/plans/the-upscaler.md).

A GPU probe states the defect exactly: a temporal sensor, a 40 × 40 surface at
z = −4 through `sensorRadiance`, a 0.5 × 0.5 overlay at z = −2 that travels
with the eye, and a 0.25-unit camera pan. The bare edge reads −0.108 of clip
space and the covered center reads 0.

Smaller: `OptionGroup` invoked the caller's `disabled` predicate twice per
option, once for the boolean and once for the title, so the two reads could
disagree and leave a button disabled with nothing to explain it — twelve calls
a render for the Picture section's six answers. `parsePictureQuery` split its
value twice. The heightfield checksum walks every byte of every tile on both
paths with `for…of`, where the iterator protocol is the dominant term at a
hundred thousand bytes a tile; it is indexed now, and the record and its
validation take their byte estimate from one helper rather than two copies of
the same arithmetic. The redundant validation walk itself stays: it is a
guard, and removing it is a decision about the guard, not a cleanup.

## The check is a graph, and the pictures are the fixture (19 Sep 2026)

The development workflow paid for the same checks three times a pull request
and photographed nothing in particular. [ADR-0046](docs/adr/0046-the-check-is-a-graph-and-the-pictures-are-the-fixture.md)
holds the decision; this is what was measured and what bit on the way.

**The ten stages were independent and ran one at a time.** On the M5 at
`2e314c52`, sequentially from a cold terrain archive: 244 s, of which the slow
suite was 96 s, `build` 69 s — nineteen of them the six `tsc` projects run a
second time, because `pnpm build` type-checks for the deploy path — `test`
27 s and `spelling:check` 25 s on one core. `scripts/check.mjs` runs the same
stages as a graph under a core budget: 80.5 s wall at 428 s of CPU for
eighteen stages, warm and `--force`d, with `test` reading 47 s and
`spelling` 43 s in company. The gate group — graph, lint, six type projects,
the root suite — is 29.5 s wall, bounded by the suite alone. A stage that
passes is stamped by the content of the working tree, so a `pnpm check`
after the Stop hook reuses those and runs the rest. Rejected: skipping by
which files changed, because a stage's inputs are not its file list.

**CI paid the cold descent every run and forty megabytes of LFS bandwidth.**
The archive is self-validating, so a restored one can only skip work; the
workflow restores it under a key made of the archive's own version string,
saves it only when the tile count grew, and runs on `main` so pull requests —
which can only see caches from their own branch or the default one — inherit
a warm one. The count comes from the store's tally, not the file's digest: a
warm run rewrites every row's recency and the digest moves on every run.

**The thirteen pictures are the visual fixture, in two halves.**
`pictureLedger.json` snapshots what each camera decided — pose, lens, the
sun over a stance or the phase from orbit, a digest of the body, the terrain
a stance asks for at the plate's 480×320 — in one second of Node, and holds
`world.stateHash()` across all thirteen. `pnpm presets:compare` photographs
them through the renderer. Three things it had to learn:

- **Load the URL; do not build the picture with verbs.** The first rig booted
  the page, evaluated a file that cleared the chrome and took the preset,
  waited 2.5 s and shot. Two shots of one boot two seconds apart differed by
  7,939 px at 3% and 4,927 at 12% — the sky's cubes were still publishing —
  and a fresh Vite reloads the page on its own four seconds into its first
  visit, under the script. Now `--preset` expands the picture into its public
  URL, `chrome=0`, `layers=0` and `output=standard` carry the plate's state,
  and `--settle` polls `ir.settled()` until the sky cache and the streamer
  report nothing in flight, twice in a row. After that, two shots of one boot
  differ by zero pixels, and two captures of the tree differ by zero on all
  seven lit pictures. Settling takes a quarter second on a Sol body and about
  twelve on a generated stance while the ring streams.
- **The dark pictures compare their noise.** Between two servers of one
  commit at 2.5 s, the night side, Titan's crescent, the rings from high
  above and Jupiter with its moons differed by 1,069 to 3,090 px while the
  lit faces and stances differed by four or fewer: a star field jittering
  under a black disk. The compare takes the lit pictures by default — a plate
  a fifth lit at 12% gray, and the ledger's verdict (a sun over 3° up, a phase
  under 100°) agreeing — and names the dark ones it skipped. `ir.light()` and
  the `sun` column on `ir.sites()` are the same measure for any scenario an
  agent is about to photograph.
- **The strip at the bottom of every capture was Astro's dev toolbar**, not
  the app's chrome: `ir.chrome(false)` had cleared everything the app draws,
  and `document.elementsFromPoint` at the strip returned `ASTRO-DEV-TOOLBAR`.
  The plates from 8 September predate the Astro shell. The capture's server
  runs with `ASTRO_DEV_TOOLBAR=0`, which `astro.config.ts` reads.

Two more that cost a run each: a `layers=0` stance pushed at engine creation
loses to the planetarium's own stance, which writes `labels` and `showOrbits`
from the preferences on mount, so the planetarium reads the override itself
and the push at creation serves every other mode; and the server answering on
5173 was another repository's Vite, so the scripts serve the tree themselves
on 5183 and the baseline on 5184, and the driver is told never to start one.

**Against the committed plates, every lit picture had moved** — earthrise by
1,475 px, blue-marble 20,433, far-shore 58,900 at the 3% level — which is the
rivers of [ADR-0043](docs/adr/0043-the-rivers-drain.md), the reconstruction of
[ADR-0044](docs/adr/0044-the-sensor-reconstructs-the-display.md) and the sky
work since 8 September, seen at once. The plates are recaptured through the
rig in the same change, so the next compare is against frames the renderer
produces now — and against those, a capture minutes later still differs by
669 to 12,515 px at 3%, with a peak of 28 of 255: the plate is a JPEG at
quality 88 and that is its encoding error on Earth's clouds. So the level
depends on the reference — 3% against a PNG the rig captured, where the
control is 0 px, and 8% against a committed plate, where the same seven read
at most 25 px while the drained rivers still read 21,715 px on `far-shore` at
12%. The floor is 200 px.

**A stamp is a pass, and the runner has to read it as one.** A stage reused
from its stamp is recorded `reused`, and a dependent asking `passed()` for it
was told no: `bundle` sat blocked behind a `docs` and a `media` that had not
failed, and a run that blocks a stage without failing one printed
`check passed` — on every `pnpm check` after a Stop hook that had stamped
both. The review caught it; `passed()` counts a reuse. Two traps beside it,
from the same review. The capture's `serve()` took the first listener on its
port as the server it had started, so a stale astro from a crashed run — or
the tree's own server, moved onto the baseline's 5184 after a collision — was
photographed in place of the checkout asked for, and every plate read `same`;
it refuses a port that already answers. And a timed-out stage killed at its
pnpm alone leaves vitest's forks holding the stage's stdout, so `close` never
fires and the runner waits on a stage it has already reported killed; every
stage is its own process group and the kill reaches the group.

**A per-test bound at five times its cost is not a hang guard.** The second
galaxy calibration test reads 23 s on one M5 core and carried two minutes,
where the field test's two minutes are fourteen times its 8 s. On a four-core
runner a quarter to a half slower on every stage than the one that ran the
whole slow suite in 115 s, it crossed the bound under the graph's company —
the descent, the docs build and a type project — and the run was red for a
test that had not failed. It carries the descent's five minutes. The stage's
own 900 s is the budget for the suite; a test's number below it says how far
the slowest runner may fall behind the M5 before a pass reads as a hang.

## The warm-up's stand-in went before its queue did, and the rig blamed the next run (23 Sep 2026)

Three r185 keys a `RenderContext` on the attachment shape — count, format,
type, samples, depth, stencil, MRT — not on the target, and `compileAsync`
builds each queued pipeline after a yield, reading the depth format from
whatever texture that shared context holds by then. `declareSceneTarget`
disposed the warm-up's 4 × 4 stand-in whenever the sensor declared its shape
again — at boot, on a picture change, on a hot reload — and a build-ahead
warm-up (WarpFx, CinematicStage, a body) could be mid-queue when it did. The
texture then has no format, and the device refuses every pipeline left in the
queue: `Failed to read the 'format' property from 'GPUDepthStencilState':
Required member is undefined`, in Dawn `undefined is not a valid enum value of
GPUTextureFormat`. Three marks each broken under a key no frame draws with, so
the only cost is the error and the warm-up the first frame then pays for.
`holdWarmTarget` holds the stand-in until every compile bound to it has
settled — `allSettled`, because `Promise.all` rejects while the rest of the
queue is still building — and a declaration made meanwhile disposes it on the
last release. `warmup.gpu.test.ts` holds the first pipeline with
`holdNextPipeline`, declares a new shape inside the window, and reads the
sink through the harness's new `reported()`; it failed with the Dawn refusal
before the fix.

It was first charged to `ir.passes`, on two failing runs of four against none
of three without it. The count was about something else. `scripts/drive.mjs`
sends `Runtime.enable` before it navigates, and V8 replays the console of the
page about to be replaced, so the trailing errors of an invocation include
the previous page's. Every failing run followed a scripted edit to a renderer
module while the rig's page stood at 2 km — Vite hot-reloaded the sensor under
it — and every clean run followed none. Appending a newline to `defocus.ts`
under a live page reproduced it twice of twice with no measurement at all; the
same edit after the fix, twice, logged nothing. A figure about a rig run is
also about the page before it.

Seen while there: the renderer holds 303 render contexts at boot, one per warm
call, because every warm-up builds a fresh `sensorMrt` node and the MRT id is
part of the key. The count stayed at 303 after a 2 km and a 3 m visit on
Gliese 908 IV, so it is a boot cost, not a leak, and the stale contexts
among them hold disposed textures only as JavaScript objects.

## The pointer enters play only after the browser grants it (24 Sep 2026)

A planetarium stance is an eye above drawn ground, not a canonical character.
[ADR-0047](docs/adr/0047-the-character-walks-in-a-body-fixed-frame.md) keeps that
boundary: explicit pointer-lock success selects a body-fixed character and
opens solo play. Rejection leaves browsing unchanged. The document element
holds the lock because removing a mode's drag surface during navigation would
otherwise release it immediately.

Held sprint needs its own edges. A Shift flag captured only when movement
starts cannot detect Shift pressed halfway through a stride. The shared
keymap treats either physical Shift key as the same held binding, and releasing
one while the other remains down keeps sprint active. Binding capture accepts
Shift on release so it can still capture a shifted chord.

A dialog exposed a separate held-input gap. Claiming modal keyboard ownership
blocked subsequent movement presses but left an already-held action active.
The regression produces only a down edge with the modal release removed and
both down and up with it present. Blur, hidden documents, pointer release,
route changes, and controller reset also clear input. A browser grant arriving
after cancellation is released rather than entering gameplay.

The input verification covers 101 tests across the keymap, fake pointer-lock
adapter, character intent, routes, and preferences. The modal regression was
reintroduced alone and failed before restoring the fix. This count is focused
input evidence, not a renderer or full-gate result. The Mars pad scale fixture
is `GameEngine.character.atMarsPad()`, beside a static 46 m Rocinante; its
visual acceptance is separate from these input tests.

The isolated Chromium rig exercised the browser grant itself: an unlocked Mars
stance kept the world hash unchanged, **Lock to walk** moved from planetarium
to solo play with `document.documentElement` still owning pointer lock, and
held sprint produced 7 m/s. Opening Settings cleared pointer lock and reduced
the held forward and sprint inputs to zero. These checks used visitor-activated
button clicks; they did not substitute synthetic keyboard events for browser
input. The integrated controller and HUD suites passed all 25 tests.

The Mars pad exposed a chase-camera edge case: the boom left the 25 m contact
disk before it passed through the visible apron. Crouching put the eye
0.073 m below the foot plane even though the ground probes succeeded. A
grounded chase eye now also respects that plane; the regression fails without
the bound. This is camera clearance, not an expansion of the pad's collider.

The character uses a NASA-distributed DigitalSpace suit with the backpack and
agency textures removed, following the requested grounded, neutral silhouette.
The source was static, so the project supplies its own 39-bone rig and ten
animation clips rather than relying on a remote animation service. Source and
derived GLBs are in LFS; the Blender preparation script and source terms are
bundled. Animation remains presentation state and cannot change contact or
the saved world.

The finished integration passed all 18 `pnpm check` stages in 85.9 s. The seven
lit planetarium plates differed from their committed references by 1–25 pixels
above the 8% per-pixel threshold, within the existing 200-pixel tolerance.
The final browser pass checked standing, crouching, and first-person views at
the Mars pad; the crouch asset regression measures the deformed helmet at
1.276 m with planted boots, rather than only checking bone tracks.

## The walker meets the pad it can see (25 Sep 2026)

A structure's contact was one flat disk at its origin. The Mars pad's was
25 m across on an apron drawn out to 41.2 m at a face and 44.6 m at a corner,
so a walker crossing the deck's painted ring fell two meters through the
drawn apron and carried on inside the skirt; the chase camera had been taught
to stay above the foot plane at that edge, which treated the symptom. An asset
now declares its walkable relief — disks, rings, an octagonal skirt, boxes and
a ramp, the tallest top winning — in its own meters, transcribed from the
pad's build script, and the ray-to-relief resolver turns the plane's point by
the placement's heading so the relief lies where the model is drawn. A
two-meter enclosure is a wall by being a rise a step cannot take. The ramp's
head had been authored 4.6 m inside the apron's corner, so its slope ran
under the skirt and surfaced 0.9 m down: walkable down, not up. It now lands
flush with the apron and slopes at 15.1° over 12.3 m; the terrain about 1.9 m
under the datum meets it near z = 51 m and carries the boot from there.

The motor set the velocity from the keys every substep, so a key was a
switch and a running jump lost its run the instant the key came up. Momentum
lives in the entity's velocity now, driven at 30 m/s² on the ground, 42 to
stop, 2 in the air — a one-second hop leans by two meters a second and cannot
turn around — and 40 in creative flight. A blocked move reads the ground's
gradient around the obstacle and slides the rest along it, at a suit's width
of standoff from a wall because the half-meter look-ahead that refuses a
slope finds the wall first. Six ticks of coyote time, eight of jump buffer,
both in the hash and save schema 4, which has not shipped. The velocity is
written from the motion, not the displacement: a step up is a 22 m/s spike
the next tick read as a launch.

**`Q.fromUnitVectors` answers the identity under 0.08°.** On Mars that is
every substep of a 4.7 km walk, so the orientation was never transported at
all: the forward axis left the tangent plane at 6 nrad per tick and a motor
pushing along it climbed 14 µm in two seconds of flight. The controller now
transports by the exact cross-and-sum rotation, held to 1e-16 over 128
ticks. The shared helper keeps its threshold for callers that want a snap.

The camera carries a memory between frames — eased eye height (0.1 s), a lift
that absorbs a 0.35 m step or a landing over 0.09 s, and a boom refined by
bisection to a centimeter that snaps in and eases out over 0.3 s, pivoted
0.35 m over the shoulder — dropped on a cut. The camera test that stood a
level boom on open terrain read 2.47 m of its 3.6 because the slope behind
the suit was the obstruction; the boom test stands on the deck.

The suit was skinned by the three nearest bone segments at a fifth-power
falloff and posed by a gait whose planted foot moved forward under the pelvis,
with the feet placed beyond the 0.775 m legs' reach so the shin stretched to
them; the loader then re-anchored the whole suit every frame to whichever
skinned vertex was lowest, a sawtooth at the stride rate that was the visible
vibration. The rig is heat-weighted over the welded 3,054-vertex source and
subdivided afterward, with the helmet to the head and each boot, up to the
ankle, to its foot — a sole blended into the shin sinks the heel 4 cm when the
knee bends. The gait places the feet and lowers the pelvis to reach the planted
one; the foot pitch had its sign inverted (toes down at the strike), and a
rolled foot's ankle now rises by what the sole needs, with the boot's levers
measured off its vertices: the toe runs 0.257 m ahead of the ankle, the heel
0.095 behind. Strides are short because the legs are — 0.7 m at 2.8 m/s,
1.0 m at 5.6 in a run with a flight phase — and the controller's walk and
sprint moved to those speeds so the gait is played at the pace it is authored.
The runtime anchors the suit once and advances the moving clips' shared cycle
by the ground covered; every character entity gets a view and its own
instance. The suit's clips passed 14 asset tests and the gait was checked from
the side at every eighth frame in Cycles renders before the GLB shipped.

The Rocinante's registry and navy markings are six blended planes 20 mm off
the armor with no depth write; their loader material declared no reactive
coverage, which under the temporal picture path is the surface the sensor
documents as reprojected with the hull's history. A blended glTF material now
declares its alpha reactive. The shimmer was not reproduced in the rig at
native or temporal, at DPR 1 or 2, still or panning; a trace from the
reporter's window is the next evidence if it persists.

The planetarium no longer spawns a walker from a low stance; the avatar is
the player's, in play, beside a landed ship. The standing stance flies with W,
A, S, D, E and Q instead, at 0.8 of the height a second with a four-meter
floor, as a motion of the observatory's own sample, and the hash test that
proves it never writes the world covers a second of flight north and a second
climbing east. The rig walked the deck edge onto the aprons, off the corner
onto the terrain and down the ramp in third person, and the walking cast
showed the stride at every eighth frame. Sprinting from the pad's staging into
the hull put the chase camera inside the Rocinante — hull collision remains
outside the contact model, for the walker and the boom alike.

## Accounts arrive through the dialogs, and the menu can hold an edge (29 Sep 2026)

The reserved account routes are Clerk's now, in a build that has a publishable
key, and the Worker answers `GET /api/account` with its own verdict on the
session token the browser presents.
[ADR-0048](docs/adr/0048-accounts-are-clerks-and-the-worker-decides-who-is-asking.md)
has the decision and the alternatives; what follows is what the libraries did
that their documentation did not say.

`@clerk/backend`'s root `verifyToken` throws. Its internal function returns
`{ data } | { errors }`, and `dist/tokens/verify.d.ts` describes that shape,
but the export is wrapped in `withLegacyReturn`, which returns the payload and
throws the error — the first draft of `account.ts` read `.errors` off what
is a JWT payload, and the tests caught it. A key-set
fetch answered with an HTML error page throws the `SyntaxError` from parsing
it, not a `TokenVerificationError`, which is why `identify` treats anything
that is not a verdict on the token as the deployment's fault and answers 503.
Clerk's party check also skips the claim entirely when `authorizedParties` is
empty; a request to a host `origins.ts` does not know is refused before
Clerk is asked. Its PEM loader strips a fixed 2048-bit, e=65537 SPKI prefix
rather than parsing the key, so the tests mint exactly that.

`ClerkProvider` forwards later prop changes for `appearance` and
`localization` and nothing else (`useLoadedIsomorphicClerk`). The router
functions and `afterSignOutUrl` it was constructed with are the ones it keeps,
so the functions read the location from a ref and the sign-out URL is a
marker the router adapter replaces with wherever the reader is. Passed
straight through, Clerk's own "Sign up" link cleared `location.state` and
would have unmounted the planetarium behind the dialog; checked in the rig,
the background survives the hop and closing returns to `/planetarium`. The
adapter's first version also named a cold-loaded dialog as its own
background, which would have made closing `/sign-up` open `/sign-in`. Clerk's
`UserProfile` throws `cannot_render_user_missing` for a signed-out visitor, and
a cold `/profile` is one; the dialog renders it only for somebody signed in.
The provider server-renders under Astro with its components drawing nothing
until the client loads, so hydration matches.

Astro exposes only `PUBLIC_*` to client code (`envPrefix` defaults to it in
`astro/dist/core/create-vite.js`, and `gameVite` does not override it), which
is why the publishable key is `PUBLIC_CLERK_PUBLISHABLE_KEY`. It is also very
likely why analytics has not been measuring: `VITE_GA_MEASUREMENT_ID` is set
to a twelve-character id in `apps/game/.env.production`, and a production
build of today's tree contains it in none of its files. Not fixed here — the
name is a Workers Builds variable as well, and renaming it is a dashboard
change beside the code change.

The IR menu floats by default and attaches to the top or bottom edge as a
40 px band the full width of the display. The band is spent as an inset on
`.hud-layer`, keyed by `:root:has([data-dock-attached])` on the bar itself so
that the menu page, a phone and cleared chrome — each of which removes the
bar — also remove the band; `hud-bleed` reaches back over it. Measured at
1600×900: floating unchanged at 490,850 620×38; top at 0,0 1600×40 with both
layers at y=40, height 860; `ir.chrome(false)` and a 390 px window return the
layers to full height with `top` stored. Two things were in viewport pixels
and would have been wrong once the layer moved: the float clamp read
`innerWidth × innerHeight`, and a drop stored `getSourceClientOffset()` as the
position. The clamp now measures the float field with a `ResizeObserver`, and
the drop converts into the field's coordinates. A drag-and-drop was not
performed in the rig; the float button's placement was.

## The profile lost the planetarium to a bare fragment, and the guide is a grant (29 Sep 2026)

The account routes were dialogs over the running mode for one afternoon, and
Clerk's profile took the mode down: from the planetarium, clicking a section
of the profile landed on the menu. Clerk moves between a component's sections
with a bare fragment, `#/security`, and the router adapter resolved it against
the site root — so the hop read as an ordinary navigation, went out without
the `location.state` that keeps a mode alive behind a dialog, and `ModeRoutes`
re-resolved at `/profile`, where only the menu matched. The adapter now
resolves against the current address, and the account routes are no longer
dialogs at all
([ADR-0048](docs/adr/0048-accounts-are-clerks-and-the-worker-decides-who-is-asking.md)):
`/sign-in`, `/sign-up` and `/profile` are pages of the menu, linked from the
front door, and inside a mode the badge opens Clerk's modal with no address.
The home page's backdrop moved into a `MenuScene` layout route so that
following a link from the front door to an account page does not restart
Earth's orbit.

Clerk's modal renders outside `.hud-layer` and takes focus, and a key on one
of its buttons reached the dispatcher. Measured in the rig with synthetic
keydowns: Space on the page body paused the clock (proving the events reach
the listener), Space on the modal's button paused it with the new
`isForeignModal` guard removed, and did not with it. Clerk's card had also
been stripped globally for the dialog version; a modal needs one, so the
account pages strip it locally instead.

The guide's shared password, cookie, rate-limited login route, secret and
rate-limit binding are gone. The grant is `admin: true` or `tour: true` in the
account's private metadata, read by the Worker with the secret key
(`apps/server/src/tour/access.ts`), because private metadata is the one grant
neither the visitor nor the browser can read. Clerk's own "features" were
considered first and do not fit: they come only from a Billing plan, Billing
was not enabled on the instance (`billing_not_enabled` from `/billing/plans`),
and the Backend API has no call that puts one user on a plan. The planetarium
asks the Worker once per signed-in user and offers the Guide panel only on a
yes. `@clerk/react`'s standalone `getToken` is how the guide's plain-object
runtime gets a token: it waits up to ten seconds for Clerk, returns `null` with
no session, and throws on the timeout, which `sessionToken()` answers as
signed out.

The signed-in path — the badge's profile modal, the Guide panel appearing, a
session created for the granted account — was not exercised in the rig, which
has no credentials for the account; the grant's decision is covered by tests
against real RS256 tokens and a stubbed user lookup, and the account's
metadata was read back as `{ tour: true, admin: true }`.

## Clerk's key cache answered to the token's header, and production became the default (29 Sep 2026)

The review of the accounts branch named four things; two were the Worker's.

**`verifyToken` with only the secret key let a visitor choose how often the
Worker called Clerk.** Read from `@clerk/backend` 3.20.1: the key set is cached
per module for five minutes, and a token whose `kid` the cache lacks is a fetch
every time, through `retry`, which makes five attempts over about two seconds
when the fetch fails. The header is the visitor's to write, so an invented
`kid` made every request a call to Clerk's API — five, while Clerk was
failing — against a rate limit the whole instance shares. The same cache empties itself when it expires, before
refetching, so a Clerk outage would have signed out every visitor five minutes
in, keys verified a second earlier included. The Worker holds the key set
itself now (`apps/server/src/account.ts`): fresh for five minutes, a missing
`kid` refetched at most once a minute, a held key served through failed
refreshes for an hour and refused after. It checks the token with `verifyJwt`,
which is what `verifyToken` calls once it has a key; `verifyToken`'s only other
check refuses machine tokens by a header category constant, and a required
`sid` does the same job from a documented claim. Removing the once-a-minute
floor fails two tests — the invented `kid` one and the outage one, which each
count calls. The route a socket will take is the same verdict on a bare token,
`verifySession`, and the design for a connection that outlives a sixty-second
token is in ADR-0048: the token rides on the client's own traffic, and nothing
wakes a hibernating authority to check it.

Grants are held a minute per user, so the capabilities check and the session
request after it cost one lookup, and two rate-limit bindings bound what a
script can spend — per address on the account routes, per account on guide
sessions. `cf previews deploy` has no dry run, so whether a Worker Preview
upload accepts rate-limit bindings is first answered by the Workers Builds
check on the branch.

**A shared fetch belonged to the request that started it.** In workerd a
canceled request's continuations are dropped, so a key-set fetch whose visitor
walked away would never settle, and every later check awaiting it would wait
until the isolate was recycled. A fetch pending longer than the once-a-minute
floor is abandoned and the next request starts its own; the abandoned one
writes nothing if it ever returns. That follows from how workerd treats a
canceled request's I/O and is not reproduced in workerd — the Node suite
covers a fetch that never settles. The rate-limit binding fails open with a
log line: it runs ahead of every account and guide route, and a throw there
was a Worker exception on each of them. An IPv6 caller is counted by its /64,
the prefix one subscriber controls.

**Production was the evaluation a deploy had to ask for.** The flags that
switch the guide and accounts off in production keyed on
`mode === 'production'`, so a deploy command that lost `--mode production` —
a dashboard edit, a bare `cf deploy` — would have shipped both on. The config
now treats anything that is neither a preview nor `--mode development` as
production; `pnpm dev:server` and `pnpm preview` pass the flag, and a `cf dev`
started by hand without it answers with both off.

## Clerk's mail wears the console, and a dashboard save takes half of it back (30 Sep 2026)

The development instance's email is branded, and none of it is in this
repository: it lives in Clerk, set through the Backend API's
`PUT /templates/email/<slug>`. Twenty-one of the twenty-five system templates
are restyled — slate-950 ground, slate ink, sky-300 links, the primary button
as the same wash `appearance.ts` draws (sky-500 at 15 % over slate-950,
flattened to `#041e36` with a `#08567f` edge, because Outlook drops `rgba`),
the code in the mono stack, the title in the sans at 80 % stretch, which
Apple Mail condenses against `-apple-system`. The header draws the
application logo when there is one and the name always; the footer is this
repository's own, because Clerk's `{{> footer}}` partial carries a dashed
`#B7B8C2` rule that cannot be restyled from outside and glares on the dark
ground. The ground is on the outer table as well as `<body>`, since Gmail
drops body styles. The four left stock — the three billing payment templates
and the Stripe deauthorization — report `can_edit_body: false`, and billing is
off, so they never send. Wording and subjects are Clerk's. Each restyled
template reports `can_revert: true`, and `POST …/revert` puts Clerk's back.

**Each template is stored twice, and the two have drifted.** `markup` is the
dashboard editor's source and `body` is the compiled HTML that is sent, and
Clerk's own bodies already disagree with their markup — body text `#000000`
where the markup says `#747686`, a magic-link button that reads "Sign in to
{{app.name}}" where the markup says "Sign in", a "Didn't request this?" line
the markup has and the body does not. Both were transformed with one palette,
but a save from the dashboard editor recompiles the body from the markup and
drops what only the body carries: the monospace code, the name beside the
mark and the footer. Edit these through the API, from the listing, not in the
dashboard. The check is `POST …/preview`, which renders a candidate body
server-side with sample values and stores nothing; every stored body read
back byte-identical to the one sent.

**The logo is not the API's to set, and setting it changes the app.** The
application logo and favicon are Platform API uploads that take only
`multipart/form-data` or `application/octet-stream`; `clerk api` sends JSON
and got a 415, so both were uploaded in the dashboard (`icon-512.png` and
`icon-192.png`, the mark on its plate). With a logo set, Clerk's SignIn and
SignUp draw it in their header — a second mark under an account page's
`Logomark`, and in the modal an `<a href>` to the dashboard's Home URL, which
on the development instance is the Account Portal's default-redirect: a click
reloads the document and ends the mode. `options.logoPlacement: 'none'` keeps
the components' header to their title. The CAPTCHA's theme defaults to
`auto`, which follows the operating system, not the page, so it is `dark`.

**Clerk's clone to production copies neither SSO credentials, integrations
nor paths** (its deployment guide), so Google sign-in needs its own OAuth
client there, and the Home, sign-in, sign-up and after-sign-out paths are set
on the production instance. Whether the clone copies email templates is not
documented; `clerk api /templates/email --instance prod` answers it. "Secured
by Clerk" is left on in development because removing it is a paid-plan
feature in production, and a development instance that differs from
production there is the preview lying about the product.

## Accounts answer on one host, and three dashboard edits locked the builds (30 Sep 2026)

**The switches went on from the dashboard, and nothing deployed.** At 05:17
UTC production's `CLERK_SECRET_KEY`, `CLERK_ENABLED` and `TOUR_GUIDE_ENABLED`
were edited in the Cloudflare dashboard. Each edit uploaded a version — 339,
340, 341, `source: dash` — and none was deployed: `cf workers deployments
list` still showed version 338, `cf_cli`, serving 100 %, and `/api/account`
answered `{"configured":false}`. The next build of `main` was refused on the
comparison `cloudflare.config.ts` warns about: the variables `true` → `false`
and each custom domain's `zone_name`, `enabled` and `previews_enabled`. So the
lock follows the newest version's source, not the live deployment's. The live
bundle carried no publishable key at all; `PUBLIC_CLERK_PUBLISHABLE_KEY` was set
in the Production build settings at 05:19, after the last build that ran.

**Both switches are on in every evaluation now, and the host decides.** The
production instance's key names `clerk.inertialref.app`, and its Frontend API
answers `/v1/environment` with 200 for `Origin: https://inertialref.app` and
400 `origin_invalid` for `Origin: https://inertialref.jonjaques.com`. A second
host is a satellite domain, a paid plan. So the Worker offers accounts at the
canonical host, every preview and development (`offersAccounts`), and the
browser drops a `pk_live_` key on any other host at module load, before the
first render (`keyForHost`) — deciding later would mount or unmount the
provider above the canvas and remount the renderer. The second host is a
build without accounts, and without an account nobody is offered the guide.

**The prerender is written for the canonical host, and the second host has to
agree with it for one render.** Clerk's SignIn and SignUp server-render to
nothing — `renderToString` inside a `ClerkProvider` with a live key gave
`<section aria-label="x"></section>` for both — so a keyed build's account
page ships an empty section. On the second host the page renders that same
empty section until `useHydrated` flips, then the sentence pointing at
`inertialref.app`. Checked on a production build with the live key served at
`127.0.0.1`, which takes the second host's path: the sentence and the link to
`https://inertialref.app/sign-in` render, the page makes no request to any
Clerk host, and the console carries no hydration error.

**A terminal deploy from this machine would have shipped the development
instance to production.** `pnpm run deploy:worker` builds locally, a
production Vite build still reads `apps/game/.env.local`, and the main
checkout's holds the development instance's `pk_test_` key while
`apps/game/.env.production` holds no Clerk key. `docs/hosting.md` says to set
the production values in the environment, which wins over any file.

## A walker steps back into the ship it left, and every session grants its flight (2 Oct 2026)

Stepping out, stepping back in and the Mars pad fixture moved behind the
session as `ir.onFoot` (`packages/devtools/src/onFoot.ts`). Only the browser
could make a walker before, so `openSession`, `pnpm sim` and every activation
test needed a whole `GameEngine`, and ADR-0047's "loading a character
reapplies the host capability" was true in one host: the reapply ran from
`CharacterController.reset()` inside the engine's derived-state hook, so a
headless session opened with `canFly: false` kept a loaded save's flight. The
grant is now reapplied in the session's `replaceWorld`, to every walker the
replaced world carries, and the derived-state hook writes nothing canonical.

Three decisions the plan left open:

- **The parked ship is saved.** A walker's `vessel` is canonical, in the hash
  and in save schema 5. Holding it outside the world was cheaper and lost it
  on a reload, and the rule it replaced — the first ship in entity order —
  names the wrong ship whenever two are landed side by side, which a reload
  is exactly when it has to survive. The v4→v5 migration applies that old
  rule once, so a v4 save keeps the ship it had.
- **A ship verb on foot boards first.** Refusing kept one verb from doing two
  things, but the dock's travel buttons already stepped in by hand before
  every verb, and `ir.goTo` from the console while walking threw from the
  world's frame invariant. `face` and `burnToward` checked nothing, and their
  teleport stays in the walker's own `bf:` frame, which that invariant
  accepts — read from the code, not run, it points the walker's whole body
  at the planet. One rule in the harness replaced
  the dock's three hand-written steps. The flight keys are the exception, and
  are dropped on foot: the character context claims W, A, S and D but leaves
  the throttle, assist and kill-rotation keys live, and a walker who presses
  one meant to walk. `toggleFlightAssist` and `killRotation` had no guard and
  wrote the walker's entity.
- **Real time on stepping out is the game's rule.** In the world it would be a
  canonical rule about a value that is not canonical — the time scale is not
  saved or hashed, and `runTicks` ignores it — so the app's controller writes
  it, as one of the clock writers the time pull request counts.

`CharacterController.locked` is a grant keyed to the walker it was granted
for, because a console verb can now board under a held pointer lock: a stored
flag left the browser steering an entity that was gone, and a flag derived
from whether any walker exists locked the next one out before the browser
granted it. The look is keyed the same way, and the pad fixture's stage
clearing and its Rocinante belong to `ir.onFoot`, so a walker the console
makes is the one the dock makes.

## The flying verbs answer for themselves, and every angle a verb takes is in degrees (2 Oct 2026)

The flying verbs left `harness.ts` for `Maneuvers`
(`packages/devtools/src/maneuvers.ts`), about five hundred lines of two-body
speed, sunward placement, orbit-rate spin and nose-on-target in a class whose
other methods mostly forward. Each verb returns a `ManeuverResult` — the
state it wrote, `headingOf` it, the orbital phase, and `droppedEpoch`, always
true because every one is a teleport — and the harness keeps answering with
its status, which the console, `ir.land(...).player.landed` and the photo
metadata read. The going-places tests rebuilt a forward vector from
`state.orientation` and one recomputed a phase from `frames.pose`, because
nothing they could ask answered what the verbs promised; `EntityInspection`
now carries `heading` and `phase`, and none of them reads the world's
entities. `face` and `burnToward` had no case on a ship; they have one each.

`sunDirection` and `orbitalPhase` are functions of a time and an eye, not of
an entity, because `ir.light()` asks about the observatory's eye at its held
instant. `light()` computes its phase through `orbitalPhase` in universe axes
where it used body axes; the angle is rotation-invariant and the picture
ledger, which rounds it to a thousandth of a degree, is unchanged.

`ir.land` took radians where `visit`, `drop` and `descend` took degrees —
`visit`'s own comment called it a wart — and `Radians` is a bare `number`, so
nothing stopped a latitude from `ir.sites()` reaching it. The four verbs and
`DescentOptions` take `Degrees`, `ir.sites()` prints them, and a radian at
`ir.land` is a compile error that `maneuvers.test.ts` holds with a
`@ts-expect-error`. `deg()` in `@inertialref/shared` is the constructor, as
`tick()` is for ticks. `ir.observatory.stand` stays in radians: the
observatory is exposed as the object for its forty-calls-a-second gestures,
and `visit` is its degree door. The debug landing site is one constant,
`DEBUG_LANDING_SITE`, which the dock's Land button and the `surface`
scenario both read; it is the old radians converted, so no landing moved.

## The clock has one writer, and the time panel says what it did (2 Oct 2026)

`App`'s command table said every command exists once, and the planetarium's
time panel re-implemented pause, warp and real time beside it — the same
clock, without the notice the same key gives — while the character
controller set the clock to 1× and running when a walker stepped out. The
commands are `timeCommands(engine, say)` in `hud/time.ts`; `App` spreads
them into `HudCommands` with its flash, and the planetarium builds them with
the same flash, which `ModeRoutes` hands it, and gives them to the panel
through its context: its own notice has no timer and no `role="status"`, so a
button saying "paused" there stayed up after Space had resumed the clock.
Stepping out reaches the clock through `walkingPace`, which the character
controls and the dock's Mars pad button call once a walker is out, and which
says something only when it changed the rate or the pause.

`hud/time.test.ts` holds the world clock to that one writer with a grep over
`apps/game/src`, comments, strings and templates blanked in one pass: the
writes are method calls on whatever `presentationClock` answers — the world's
clock or the observatory's — so no import edge can say which file writes
which. A comment-only blanker read the `/*` in `` `${DOCS}/*` `` and in every
`import.meta.glob('…/*.glb')` as an opening comment and hid 9 to 33 lines of
code after each. The harness's `pause`, `resume` and `timeWarp` count as
writes; `GameEngine` hands the first two to the cinema's transport, which
owns the clock while a scene plays, and is the one sanctioned exception. The
guide's executor calls only its `eye`, the observatory's own clock; the test
holds that too. A walker the session steps out headlessly
keeps whatever rate the session was asked to run at.

## The ground under a walker is read in one place, and the pad's relief is held to its model (2 Oct 2026)

"The tallest support wins" was written twice — `World.contactRadius` over its
own structures, and the character camera's `groundAt` over a list the engine
filtered by body id, twice — and `surfaceSupportRadius` answers for any body
it is handed, so "only this body's structures" was a rule every caller kept.
`supportUnder` in `packages/simulation/src/surfacePlacement.ts` is the one
rule, and it skips a placement on another body itself: a ray from Earth
through the Mars pad's latitude and longitude finds the deck otherwise, two
meters over Earth's terrain. The world reads it; so does `bodyGround` in
`packages/rendering/src/ground.ts`, the game's adapter of a `Ground` port the
camera and the feet now take instead of a `Body` and a structure list.
`bodyGround` also owns the deck-drawn rule — a deck rides the drawn ground at
its anchor, `drawnAnchorRadius`, which the scene and the Mars landing scene
draw the model at — and the airborne fade `(5 − altitude) / 3` is written once.
The port is what lets the camera's step and boom cases run on a plane, a
0.3 m step and a 3 m wall built for the purpose rather than on the real pad.
`CharacterSnapshot.terrainRadius` and `supportRadius` had no reader and cost a
terrain sample and a contact test per walker per frame; they are gone.

The relief in `packages/universe/src/structures.ts` is transcribed from the
pad's model by hand, and `apps/headless/src/marsPadAsset.test.ts` now holds
it, over a one-meter grid offset off the deck's open tile joints (a ray down a
joint finds nothing). Measured: the deck agrees exactly, decals aside; no
point inside the apron has a model surface and no relief; and of 5,644
samples where both have a top, 22 differ by more than 0.13 m — the largest of
the deliberate simplifications, the service enclosure's 2 m wall over a roof
set 0.125 m in. The 22 are the ramp's 0.2 m curbs, which the relief leaves
out, and lamp housing and enclosure edges. A 0.2 m warning band, perturbed
into a scratch copy, fails the check.

The ray-caster reads every face, whichever way it is wound, because all ten
of the pad's materials are `doubleSided` and the game keeps that. The ramp
landing was an inside-out solid in `build_mars_pad.py`, its top wound
downward: a caster that kept only upward faces fell through it to the
landing's underside at -0.70 m and counted five samples where the drawn
landing and the relief agree at -0.18 m. Correcting the relief to -0.70 m to
match would have sunk a walker half a meter into a landing drawn where it
stands. The landing is wound outward now and the model re-exported; an
upward-only caster over it counts the same 22.

## A cut is one fact, and the walker's frame is a function (2 Oct 2026)

About 110 lines inside `GameEngine.#step` assembled the walker camera's input
and one view per suit, and `CharacterController.cameraMemory` was a public
field the frame wrote back into. A cut was two facts: `declareCut()` bumped
`pictureEpoch`, and the camera's memory was cleared by hand at four sites — so
a cut made elsewhere — `ir.view`, a cutscene's start or shot change, the
observatory taking the picture — reset the picture's history and left the eye
easing from where it had been. A placement's `#handsOff` never reached it:
every maneuver boards first, so the next frame had no walker pose.
`presentOnFoot` (`apps/game/src/engine/onFootPresentation.ts`) is the walker's
frame as a function of the shot, the view and a memory keyed by the epoch and
the walker it was made for, so a cut drops it whoever makes it. The view
switch is the one cut that keeps it — the boom eases out from the head — and
only when it is the only cut since: a switch in the same frame as `ir.view`
or a shot change drops it, because the step detector, which compares the
feet's radius with the last frame's, would read the jump as a step. Stepping
out and the pad fixture never reach that rule: each spawns a walker with a
new id, and the walker key drops the memory first. `gaitFor` is the
17-line clip choice, exported and held by a table; the parked Rocinante finds
the pad by `MARS_PAD.id` rather than the string.

## A body's uniforms are a mapping, and a figured body's shells are round (7 Oct 2026)

The frame closure in `scene/Bodies.tsx` decided every number the sphere, the
cloud deck, the rings and the atmosphere read, so none of it was reachable from
Node. `render/bodyUniforms.ts` is that decision as a function of the body, the
frame's light and eye, and which of the body's images exist; the closure keeps
the meshes and the textures and applies the records, comparing before each
write. The figure branch is taken there once. The mesh honored rule 25, but the
cloud shell, its eye altitude and the atmosphere shell each read
`body.flattening` outside it, so a figured body with clouds or air would wear
shells squashed by a ratio its surface had already spent. No picture in the set
moved: `pnpm presets:compare --base` over the seven lit pictures is zero pixels
at every one, three of them outside Sol, so no shipped figured body carries a
deck or a shell that reaches a plate. `bodyUniforms.test.ts` fails two cases
with the shells back on `body.flattening`.

## The frame's owner is named once (7 Oct 2026)

The camera precedence — cutscene, observatory, walker, ship — was spelled out
three times in `GameEngine.#step` (the eye, the pose the galaxy reads, the eye
`buildScene` took) and a fourth in `CameraRig`, as
`cinematic ?? observer ?? characterCamera`, and six consumers asked
`engine.cinematic === null` for themselves. `engine/frameOwner.ts` states the
order once; `#step` publishes the result as `engine.owner` — the arm, its eye
in render space, and the player's ship — and `cinematic`, `observer` and
`characterCamera` are getters over it. Three defects went with the spellings.
A frame no arm owned cleared two of the three eyes and left `characterCamera`,
which the rig read as its last fallback. `ThrusterFx` and the nav ball named
the player's ship by `isCamera`, which on foot is the walker, while
`ShipModel` asked the character controller. And `buildScene` required a
camera entity, so `#step` returned before the scene when there was no player
and a playerless observatory frame drew the last frame's scene; it takes the
owner's eye now, with the entity optional. `gameEngine.test.ts` holds all
three, and the playerless case fails with the early return put back.

## The engine's derived state keys on one generation (7 Oct 2026)

`#invalidateDerived` cleared seventeen fields by hand and bumped a counter
named for the starfield, `#starFieldWorld`, which the orbit-trace cache then
keyed on too. The star survey and the orbit traces are modules with one
consumer each, `engine/starSurvey.ts` and `engine/orbitTraces.ts`, and both
key on `#generation`, the one counter the engine bumps where a world is
replaced: a field read at a generation it was not built in is empty, and a
survey that lands after a replacement is discarded inside the module. The
nine lines that cleared them went, and the counter with them. What stays in the list — the origin, the
snapshot, the scene, the walker's views and memory, the rotation-stop cue, the
streamer and the character — is per-frame product rather than a cache, each
overwritten on the next frame, and the go/no-go found none keyed on something
the generation cannot see. `gameEngine.test.ts` probes all eleven observable
fields cold after a load, counted, and the starfield, the survey center and
the traces come back warm with the bump removed. `engine.player()` had no
caller outside the engine but tests; it is gone. `pool()` stays for
`Bodies.tsx` and `render/preload.ts`.

## The director is a sub-object, and the driver asks whether the app booted (7 Oct 2026)

The director was reached through eight harness forwards and eight
`CutsceneHost` closures in the engine, and its scripts were `CUTSCENES`, a
module constant the harness constructor imported, so no test could hand it a
scene of its own. It is `ir.cutscene` now, the way `ir.observatory` is;
`status`, `lastOutcome`, `list`, `sample` and `peek` are read on it, and
`play`, `seekCutscene` and `stopCutscene` stay on `ir` as the three verbs a
console types. The scripts are `openSession({ cutscenes })`. The cinema
session's host takes the director whole, with the clock's pause beside it,
and the session asks for the `hold` itself — the reason for it now sits where
it is spent. The driver held two app facts as strings, `window.engine.gl` for
readiness and `.hud-bleed.z-50.bg-black` for the boot cover; a rename of
either costs a cold boot twelve silent seconds. `ir.status().boot` answers
both from the presentation host — `booting`, `drawing` under the cover,
`booted` — and neither string is in `scripts/drive.mjs`. A fresh boot on a
warm dev server read 3.2 s ready before and 3.1–3.2 s after, four runs each.

## The guide's wire contract is one module (7 Oct 2026)

`net.ts` says paths live in one place, and `/api/tour/capabilities` was written
in the Worker's routes, the runtime and the access hook. The answer was an
object literal on the Worker and a hand-written reader in the game; three tests
each built their own copy of it, so renaming `authorized` on the Worker failed
none of them. The limits were written twice on the Worker in two units: the
SDP bound was `65_536` in `routes.ts` and `64 * 1024` in `openaiLive.ts`, and
the scene bound was 1,500 UTF-16 units in one (`boundedString` compared
`.length`) and 1,500 encoded bytes in the other — so 600 ellipses, 600 units
and 1,800 bytes, passed the route and failed in the adapter. The refusal
sentences were each typed in three files. `packages/protocol/src/guideWire.ts`
holds the paths, the verdict — granted with its voices, or refused with a
reason code — the sentence for each reason, the session request and response
with their limits in UTF-8 bytes, and the decoders; `utf8Bytes` counts without
`TextEncoder`, which the package cannot name, and a property holds it to
`encodeURIComponent`. The Worker's answers `satisfies` the types and its route
test reads them through the protocol's decoders; the runtime's fake Worker is
built from the same types; the opening line is held under the scene limit with
twelve objects named after the system's longest name.

## The game holds one guide verdict per mode (7 Oct 2026)

The game held the guide's verdict twice — the access hook's copy and the
runtime's snapshot — and fifty lines of `inspect` and `adopt` kept them in
step, including a read that a newer one replaced. `grantsGuide` was evaluated
in the mode and again in the registry, and with no runtime loaded
`ir.guideStatus` reported `available: true, state: 'idle'`, so a visitor
without the grant read as available. `tour/verdict.ts` is the one verdict per
mode, created beside `GuideLifetime` and keyed on the user: checking, granted
with voices, or refused with a reason, and an answer that lands after an
account switch is discarded. The menu, the panel, `runtime.start` through
`GuideHost`, and `ir.guideStatus` read it; `mountGuide` subscribes to it and
ends a live session when the grant goes, the rule that was an effect in the
mode. A refused `start` writes no message of its own — the panel draws the
verdict's sentence — so nothing about the last account greets the next. The
account-switch guard and the end-on-loss rule each fail their new case with
the guard removed; neither had a test.

## The drainage graph is prepared off the draw thread, and the producer was the first asker once in four (11 Oct 2026)

The deepening plan proposed moving the GPU producer's pack off the draw thread,
on the reasoning that its `surfaceKernel` call built a wet body's drainage
graph — 50 to 110 ms cold in Node by ADR-0043 — synchronously. Measured first,
under the V8 CPU profiler over CDP, dev build, 1600×900 at DPR 1, archive
cleared, at Earth and at HIP 82724 IV (b:3, generated, wet): the browser build
is 57 to 103 ms, and the producer was the first asker in one case of four. In
the planetarium the site list built it, in a passive effect after the focus
paints — a 94 ms build inside a 139 ms frame on Earth, 57 ms inside 158 ms on
HIP 82724 IV — and the planetarium's boot at Earth built it 657 ms in, behind
a cover that lifted at 4,358 ms. In flight the scatter field's one
`drawnElevation` a frame built it the first frame the streamer walked Earth, a
117 ms frame. Only on arriving at HIP 82724 IV in flight was it the producer,
88 ms, asked by the orbital bake for ninety-six tiles the first frame the world
was in view. A pack with the graph warm is 0.1 to 3.6 ms in Node, so moving the
producer's pack alone would have fixed the case that mattered least.

The floor search already built the graph — on its worker, because it samples
the field — so the task became `universe.prepareSurface`, returning the floor
and the graph, and `SurfacePreparation` seeds the draw thread's memo before
publishing the floor. One preparation is shared: the streamer's floor, the GPU
producer's requests (held inside the archive wrapper, because a stored tile
needs no graph) and the site list all read it. The answer is cloned rather than
transferred, because transferring detaches the arrays in the worker's own
memo, which its next heightfield reads; Earth's graph is 3.2 MB and clones in
about a millisecond. After, at the same four operating points: no build on the
main thread in any, no frame over 50 ms through the Earth focus-and-descent or
the Earth flight, and the two arrivals at HIP 82724 IV at 59 ms (flight) and
53 and 65 ms (planetarium), which is the system load the arrival always cost.
The price is the site list: it now fills 286 ms after focusing Earth and 163 ms
after HIP 82724 IV, where it filled one frame after the click.

A rig trap worth not repeating: an in-page probe that imports a module by its
`/@fs/` path shares the app's instance only until the file is edited. Vite then
serves it to the app with a `?t=` query, so the probe's import is a second
instance with an empty memo and a counter at zero. The CPU profile matches by
file name and was unaffected; restarting the dev server put the probe back on
the app's instance.

## The scene target's layout is one table, and the engine answers for it (11 Oct 2026)

Each attachment of the scene pass was described three times — the warm-up's
stand-in set the count, names and formats, `createSensor` set the formats on
the live textures, `sensorMrt` set the names and blends — and the shape
reached the warm-up through a module-level map keyed on the renderer, which the
GPU suite filled by hand in eighteen calls. `render/sceneLayout.ts` is now the
rows (name, channels, storage, blend) as a pure function of the picture and the
backend, memoized so one picture is one object. Where the warm-ups read it was
Jon's call among three: a React context, deriving it in the warm-up, or the
engine. The engine won: `GameEngine.picture` is written by the picture knob the
moment the preference changes, `engine.sceneLayout(renderer)` answers from it,
and the sensor and every warm-up site take the result as an argument.
18 can publish the pixel grid in the same place.

The stand-in became one 4×4 target per renderer and layout, never disposed.
The renderer map's declaration replaced the stand-in on every picture change
and hot reload, so it carried a hold count to keep a disposed texture out of a
compile queue still building against it; with at most eight layouts, keeping
every one costs nothing and the hazard has no window left. It stays keyed on
the renderer, weakly, because three's dispose listeners on a target close over
the renderer that compiled against it and `Renderer.dispose` removes none of
them: a stand-in keyed on the layout alone held every renderer the canvas
replaced for the session. `createSensor`
asserts the layout it is handed is its picture's: `galaxyVolume.gpu.test.ts`
had declared four samples and passed a temporal picture, which the old
`createSensor` papered over by redeclaring, and the assertion found it on the
first run.

## The render grid is one expression, and the pixel angle stays the display's (11 Oct 2026)

The deepening plan's 18 waited on plates: the terrain and water detail fades
take the display's pixel angle over the drawing buffer, so under a render ratio
`r` they assume samples `r` times finer than the scene pass draws, and could
under-filter. Plates at 1600×900 under `?picture=off:performance:off` (spatial,
`r = 2`), with the angle multiplied by `r` in a scratch edit against the tree:
27 px apart at `earthrise` (the Moon, sun 24°), 5,795 at `tau-ceti-dusk`
(generated, sun 5°) where two boots of the unchanged build differed by 56,267,
and crops nobody could tell apart. The angle stays; what landed is the rest
of 18. `renderSize` is three's own expression for the pass's extent,
`floor(w · (1 / r))` from `PassNode.setSize`, so the upscaler's input and the
pass's target are one formula rather than two that agree by the floats; a Node
test sizes a real `PassNode` against it at every ratio, and found that a buffer
narrower than the ratio gives the pass a target 0 across where `renderSize`
holds one. The resolved picture rides on the scene layout, which `createSensor`
reads and `Sensor.tsx` checks its own picture against, and "does this picture
upscale" is `pictureUpscales`, which the Graphics panel asks as well. The
layout's intern key is every field of `Picture` by a list the compiler holds to
its keys, and the warm-up's stand-ins are keyed on each row's format as well as
its name: both carried three hand-listed terms that matched the rows only
today.

A dev-server trap met on the way: after a dozen edits, a live picture change
threw `ReferenceError: pictureUpscales is not defined` from a module the
served source imported correctly, and the galaxy's pipelines then failed with
an undefined color format. A restarted Vite did not reproduce either through
the same steps; `--fresh` reloads the page but not Vite's module graph.

## The pass timeline is the one GPU instrument, and three's timestamps are off (11 Oct 2026)

Three timestamp mechanisms ran under `ir.timing('full')`. `gpuTiming.ts` turned
three's own tracking on and drained it every frame; `passTimeline.ts` hooks the
backend to time every pass three encodes for `ir.passes`; and the upscaler read
its package's private timer for the Perf panel. Nothing read three's figure —
`render/measure.ts` records that it double-counts beside a canvas output pass —
so `gpuTiming.ts` was query writes and readbacks every frame at `full` with no
reader, and the one test that read it, polling `renderer.info.render.timestamp`,
was the `upscale.gpu.test.ts` case that failed about one run in two. It is gone;
the file passed ten runs of ten after.

The plan wanted the upscaler's intervals on the timeline, and the package does
not have them to give: `takeSamples()` returns `{ label, milliseconds }` per
pass, because `readback` subtracts each begin from its end and unmaps the
buffer (`@pmndrs/upscaler` 0.2.0). Of the three ways left — stand an adapter in
for the private timer, keep the durations beside `ir.passes`, or ask upstream —
Jon chose the second. The timeline takes `PassSource`s: the upscaler lends it
its timer for a run, armed whatever the level and handed back at the level it
found, and `ir.passes` reports the passes under `owned` as begin-to-end means,
not in `busyMs` — the work itself is a gap on the timeline. At Tau Ceti Dusk, DPR 2, Temporal Quality they
read reconstruct 0.66–0.69, exposure 0.11–0.15, shading change 0.48–0.53,
accumulate 2.88–2.98 and RCAS 0.51–0.78 ms, eight samples a 60-frame run (the
package's eight readback slots), while the gap the timeline sees where that work
falls was 1.01 ms — the raw pairs are latency on this GPU, as `summarize` says.
A 64-pixel pass can finish inside the timestamp quantum and read 0, so the GPU
test asks that some owned pass read time, not each.

## The heightfield store is a package's Node export, and the descent suite stops reaching into headless (18 Oct 2026)

`apps/game`'s slow descent suite imported the SQLite archive store from
`apps/headless/src` by relative path, so the game's test graph needed
`node:sqlite`, `node:v8`, `node:fs` and `node:crypto` through no manifest
edge, and `pnpm graph`, which reads manifests under `packages/*`, could not
see it. The store is `packages/workers/node/heightfieldStore.ts`, reached as
`@inertialref/workers/node`. It sits outside `src/` because `src/` is the
portable core's type project, with no Node lib; the headless project types
it. The game already depends on `@inertialref/workers`, so the manifest edge
is the same one whether a file takes the root or the subpath — which is why
the layering alone cannot keep the store out of the browser. `pnpm graph`
also reads the sources the browser bundle and the Worker compile
(`apps/game/src` and `astro/` without tests, `apps/server/src`) and refuses
a `@inertialref/*/node` import there. Vite does not refuse it: it stubs a
Node builtin with an "externalized for browser compatibility" warning and
builds. After the move the game build ran clean, with no such warning and no
`node:` specifier, `DatabaseSync` or `tiles.sqlite` anywhere in the shipped
JavaScript.

The suite still imports `loadStarCatalog` from `apps/headless/src/catalog.ts`
by relative path: the same shape, over `node:fs` alone, and no check reads an
app's relative imports for one that leaves the app.

## A cold terrain archive makes the slow descent slow, not failed (18 Oct 2026)

Every archive key changed with the terrain version `5-cpu@7`, and a pull
request's GitHub cache is its own — written under `refs/pull/N/merge`,
restorable by that pull request and from `main`, never by a stacked
neighbor. Until `main` held the new archive, each pull request's first run
generated every tile: 284 s on the first, inside the descent's 300 s hook
timeout, and over it on the next three. Run 38182163525 is one of them, the
hook killed at 300 s with 1,178 of the descent's 1,246 tiles generated, the
`slow` stage at 313.4 s. Their reruns restored their own archive and took
88 s.

`STREAMING_TIMEOUT` is ten minutes: twice the CI cold run, under the `slow`
stage's fifteen and the job's twenty, so a hang still fails at the hook that
names it. The other answer was a cache key a stack of pull requests can
share, which was not taken: the key would have to name something other than
the branch, and a warm `main` ends the cold runs by itself.

## The slow descent streams through worker threads, and a frame waits for its jobs (18 Oct 2026)

The descent suite's inline worker ran the field serially on the test's
thread. `apps/game/src/engine/threadWorker.ts` adapts a `node:worker_threads`
Worker to `WorkerPort`, the way `browserWorker.ts` adapts a browser one, and
starts `workers/universe.thread.ts`, which serves the game's registry through
`serveTasks`. `headlessEngine({ threads: true })` takes `poolSize()` of them;
the per-turn suite stays inline. Rule 8 names the file: one Worker
constructor per host.

On a cloud machine — four Xeon vCPUs at 2.10 GHz, so two threads — the cold
descent is 247.1 s and 237.7 s inline at 100–101% CPU, and 127.1 s and
129.9 s on threads at 195%, at the same 238–253 s of CPU time; warm, 10.7 s
inline and 10.9 s threaded, so the threads buy nothing there.
[ADR-0045](docs/adr/0045-generated-terrain-is-a-disposable-cache.md#measured-cpu-descent) has the table and the boundary measured
from inside: 0.45–5.4 ms of round trip on a 197 ms tile, and 225–230 ms for
a thread to load its modules.

The trap: the suite counts frames, and only an inline worker makes a frame a
unit of work. Its answers land inside the two-millisecond gap between frames,
so "twenty frames without growth" meant converged. A thread answers a tile
later; the first cold threaded run "converged" in 1.5 s on six tiles of 134
requested and failed three assertions with a disk that had never arrived,
and the 300 km orbit read zero patches. `settle` now waits for the pool's
queue and active jobs to empty after each frame, which is a no-op inline and
restores the frame on threads: the warm threaded run then serves exactly the
inline run's 1,246 tiles. A fixed sleep per frame would have been a number
about this machine.

`scripts/check.mjs` weights the `slow` stage as the threads plus the test
thread, `poolSize()` repeated as `DESCENT_THREADS`.

## East at a surface point is one function, and the surface frame turned to face it (18 Oct 2026)

"East" at a surface point was derived four ways. `placementBasis` took
`cross(+Y, up)`, which is geographic east — `geodeticDirection`'s longitude
increases along it. `spawnCharacter` wrote the same vector in closed form from
the longitude. `OnFoot.site` took the cross product again against the spun
pole. `installSurfaceFrame` took `(-up.z, 0, up.x)`, the negation, so the
surface frame was west / up / north and a ship at `Q.IDENTITY` in it faced
south while a pad at heading 0 faced north. Nothing disagreed visibly because
every heading anything derived was 0; the first walker to step out facing the
way its ship faced would have stepped out backward. `compassBasis(latitude,
longitude, heading)` in `packages/universe/src/frames.ts` is now the one
answer, and all four read it. The camera test that built a walker's pose from
`localTriad(geodeticDirection(...))` reads it too; `localTriad` itself stays,
because it answers for an `up` in arbitrary axes — the observatory's tilted
pole — where there are no angles to start from.

The two ways the plan offered were to keep the surface frame's axes and
convert at the boundary, or to turn the frame and spend a save version. Jon
took the second, with no migration, because backward compatibility of saves is
not a requirement and a conversion at every boundary is the trap the change
removes. Save schema v6 renames the frame's axes: the v5 → v6 step bumps the
number and converts nothing, so an older save loads and its landed ships come
back turned 180° about the frame's up, their offset from the frame's origin —
half a quantum of latitude and longitude at most, meters — swung to the other
side. Refusing older saves was the other choice, and it would have refused
every save the migration chain still carries for the sake of a heading nothing
reads. Characters live in the body-fixed frame and structures in their own
placement basis, so neither moves. `ir.land` still teleports at `Q.IDENTITY`,
which now means the pad's heading-0 facing; a ship that lands by flight is
reframed and keeps its pose, which `surfaceCompass.test.ts` checks across the
touchdown tick on Mars and on a generated world at Alpha Centauri.

The closed form defines east at the poles as the given meridian's, where
`cross(+Y, up)` has no length and the old fallback, `cross(+X, up)`, was a guess
independent of longitude. A placement exactly at a pole now turns with its
longitude; none exists.

Measuring the flown landing found something outside this change: a probe in
free fall over Mars, given the body's spin by `reframe`, turns against the
ground at 2.4e-5 rad/s at 34.6° north. `reframe` returns the angular velocity
in frame axes; `Q.integrate` right-multiplies, which reads it in body axes,
and the two agree only for a hull whose axes carry the spin axis onto itself.
Over a two-second fall it is far inside a degree, and it is the bound the test
names; the spin a coasting hull keeps is its own question.

## The shader suite runs in CI on a paravirtual Apple GPU (18 Oct 2026)

`pnpm test:gpu` is `check.yml`'s `gpu` job, on the hosted `macos-15` runner,
on every pull request. The runner is a virtual machine, and its GPU is Apple's
paravirtual device. Dawn reports it as `apple` / `` /
`apple-paravirtual-device` under the Metal backend. The first probe run
passed 169 of 176 tests there. The seven failures had two causes, and neither
was a shader. The empty architecture failed the physical-device check, which
now requires the device field and keeps the architecture's type and the
software pattern. The device offers no `timestamp-query` (and no
`primitive-index`, which the M5 has), so the pass timeline is null, and the
six tests that read it skip on `adapterOffers('timestamp-query')`. With those
changes it runs 170 and skips 6 there, and the M5 runs all 176. The runner
is free on a public repository, and the suite takes 78 s there.

The preferred answer was Linux, and it is not in hand. Ubicloud's
`ubicloud-gpu` label (an RTX 4000 Ada, $0.032 a minute in its June 2024
announcement) took no runner. The job sat queued while a `ubicloud-standard-2`
job in the same workflow ran at once, so the app saw the repository and the
label was what had gone: Ubicloud removed GPU runners on 15 March 2026
(`config/github_runner_labels.yml` in ubicloud/ubicloud). GitHub's own T4 GPU
runners need an organization on Team or Enterprise. The two candidates left
both need an account first. RunsOn deploys into the account's own AWS, is free
for personal non-commercial use, and lists a spot g4dn.xlarge (T4) at about
$0.005 a minute plus about $7 a month for its control plane. machine.dev
installs as a GitHub App and bills per minute. Neither documents Vulkan in its
GPU image. `gpu-probe.yml` runs the Vulkan job, with the driver, loader and ICD
printed first, on whatever the `LINUX_GPU_RUNNER` variable names, and skips
it while the variable is unset.

What the Metal job does not catch: a failure that only Vulkan's or D3D's
translation produces, and any regression in the pass timeline, which still
needs a workstation. `presets:compare` stays local. It needs Chrome to present
the app, and runner-images #14840 records WebGL2 stalling in Metal resource
creation on the same image.

## The drainage graph is one binding, and the stale one answers to one gate (20 Oct 2026)

The terrain kernel bound eight storage buffers, the drainage graph's records
and words among them, and eight is `maxStorageBuffersPerShaderStage` on any
device that asks for nothing more. Nothing asks: the M5's adapter offers ten
through Dawn and the device three requests gets eight. The graph is now one
`array<u32>` read through an offset table in
`packages/universe/src/terrainKernel.ts` — nodes, segments, neighbors, cell
starts, cell lists, every offset in words — with the float records written
through a `Float32Array` over the same memory and read back with
`bitcast<vec4<f32>>`. Rejected: a float buffer carrying the words, which
holds `0xffffffff`, the missing neighbor, as a NaN; packing the graph into a
buffer the stack already binds, which moves the wall; and requesting the
adapter's limit, which builds the kernel on one machine and not the next.
The kernel binds seven, and every tile is bit-identical to the two-buffer
kernel's over 366 hashes of elevations, cover and water (the zoo, Luna,
Earth, Mercury, Mars and the far-shore world, both sides of the sea, level 0
to each floor), so `TERRAIN_KERNEL_REVISION` stays at 1. A batch of sixteen
on a wet body costs the same within about one percent, 13.80 against 13.93
ms on Earth at level 6 in one alternation and 13.71 against 13.83 in the
other, under load.

The erosion plan said a ninth binding fails no test. It fails three GPU
files at the baseline — the producer's `warm()` returns false in
`terrainProducer.gpu.test.ts`'s `beforeAll`, and the harness reports "The
number of storage buffers (9) in the Compute stage exceeds the maximum
per-stage limit (8)" in the kernel and band tests — and nothing in
`pnpm check`, which runs no GPU file. All of those depend on the device
having been granted the default, so `terrainKernel.gpu.test.ts` also counts
`var<storage` in the kernel's own WGSL against the spec's eight and holds the
harness device at eight.

**Every reader of the drainage buffer tests one gate.** `uploadSurface`
leaves the last wet body's graph in the buffer through every dry body,
because clearing it is 4.4 MB of writes a switch. The stage ran behind
`SCALAR.DRAINAGE` and the clamp chose its water on `WORD.DRAINAGE_CELLS`;
both were zero on a dry body, and a future reader behind one and not the
other would carve the previous planet's rivers into this one. The stage's
packed gate in `BAND_STACK` is now `WORD.DRAINAGE_CELLS` alone, the clamp and
the producer read it through the table, and the scalar is gone. The
regression test draws Mars and Luna after Earth with Earth's graph still in
the buffer and holds them bit for bit to a kernel that never held one; with
the stage behind any other gate, every Mars tile's water came back up to all
4,225 vertices apart, Earth's sea drawn over Mars.

A dry body also reads no water back. The copy the producer skipped is
270 KB a batch — sixteen tiles of 4,225 unbordered vertices; the plan's
1.2 MB counted sixty-four tiles of bordered samples — and skipping it and
its sentinel scan is about a millisecond of a fourteen-millisecond batch on
Luna and Mars, under load.

## The orbital bake waits behind the ground, in a lane of its own (20 Oct 2026)

A generated body's bake asks for ninety-six level-2 tiles at once, and the
streamer and the bake shared one queue on both adapters: the pool was a FIFO
and the GPU producer took its next batch from the head of one. A bake that
started on a descent — the disk crossing a hundredth of a radian on the way
down — put all ninety-six ahead of the ground the descent was about to need.
Measured in `terrainProducer.gpu.test.ts`: with forty-eight bake tiles queued
and the first batch on the GPU, a ground tile asked for next was delivered
49th, behind every one of them; it is delivered 17th now, behind only the
batch already dispatched. The pool's version of the same test dispatched the
next bake tile to the free worker instead of the ground.

`JobLane` in `packages/workers/src/pool.ts` is the fix: `foreground` by
default, `background` for the bake, and a free worker — or the producer's next
batch — takes a background job only when no foreground job waits. Nothing is
preempted. The producer draws each batch from one lane rather than topping a
short ground batch up with bake tiles, because a bake tile in the ground's
batch is delivered with it rather than after it, and the batch it lengthens
is the one the descent is waiting on. A bake that starts mid-descent therefore
waits until the streamer stops asking, which is what it should do: below the
eight-pixel gate the ground is drawn and the sphere is not.

The lane travels as a third argument to `submit` through `Heightfields`, the
archive and the surface preparation, and is not a field of the request — the
request is the archive's key, and a tile the bake and the streamer both ask
for is one tile. Residency (`RESIDENCY_MS` in `orbitalBake.ts`) stops a bake
thrashing; the lane is what stops it being in the way. It is scheduling, not
generation: a task's answer is a function of its payload, so the lane moves
when an answer arrives and never what it is.

## A lava sea glows from orbit as it does at the gate (20 Oct 2026)

The sheet adds a magma liquid's glow to its color before its veil, and the
ground adds it over a painted channel; the sphere took only the liquid's
color through `oceanColor`, so a magma world was red at the gate and dark on
its night side from orbit. Drawn through the production graphs on the night
side, the sheet over fifty meters of magma reads 3.116 in the red and the
sphere over a bake whose mask says sea read 0; with `liquidGlow` on
`PlanetMaterial`, added where the mask says sea, they agree within 5 × 10⁻⁴.
`bodyUniforms` passes the glow only through a bake: the bake's mask is the
ground's own water, and a photographed body's mask is a sea its ground does
not paint. It is a uniform, so the archetype the boot compiles is the
pipeline a lava world draws with — `warmup.gpu.test.ts` counts no new
pipeline after the bake and the glow are bound.

No generated world within sixty light years of Sol has a magma sea. The one
magma liquid inside that, `s:Q0_223_6_4_b/b:0` at 52 ly, drew no datum, so
nothing stands on it to glow. The nearest seas are `s:Q0_229_6_9_3/b:0` at
104 ly, an icy world at −2,357 m, and `s:Q0_227_5_4_c/b:0` at 130 ly, a rocky
one at −1,061 m with a 3,485 km radius; a search past about 160 ly runs a
headless session out of heap.

## The orbital bake was a hundred milliseconds in one task, and is now a frame's share (20 Oct 2026)

ADR-0026 called the bake "a hitch of a few tens of milliseconds once per body".
Measured under Dawn in Node, with the machine shared by other agents' suites
(under load), the task the last tile arrived in was 118–150 ms of main-thread
work for Gliese 908 IV, Iapetus and Rhea. Two costs were larger than assumed.
`buildPatch` with the cover and its morph twin took 0.9–1.9 ms a patch, where
the streamer's eight-a-frame allowance in `terrainStreamer.ts` is sized on
0.25 ms. And the first face drawn uploaded a third of the body: three's
frustum test is a bounding sphere against the face's pyramid, so every patch
straddling an edge drew too, and face 0 alone took 18 ms warm and 38.7 ms
cold, the next faces 6.1, 6.0, 2.6, 2.5, 1.1 and 1.1 as the uploads ran out.

`advance` runs once a frame at priority −0.25, ahead of `TerrainPatches`,
because a face draw writes the shared ground material's palette and the
streamed body's has to be written back before the frame draws. It builds
patches for two milliseconds — one clock read a build, stopping before the
build that would overrun and always building one — then draws one face a
frame from the sixteen patches of that face alone. `faceOf` picks the face
whose camera looks most squarely at the patch's anchor; a level-2 region is a
sixteenth of one face's view pyramid, so that face sees all of it and no other
face sees any. Each patch then uploads in the face that draws it: the
reflectance faces take 3.5–8.8 ms and the relief faces 0.5–0.9 ms under Dawn,
the largest slice of a whole bake is 6–9 ms, and a bake is ready about 105
frames after its tiles arrive. Drawing all sixteen patches into every face,
with culling off, is the obvious alternative and the wrong one: it uploads
the body in face 0.

`drawCubeFace` is `CubeCamera.update` for one face, including the
reversed-depth clear the renderer does not make outside its own pass;
`orbitalBake.gpu.test.ts` holds it to `update` texel for texel, and checks
all six reflectance faces for holes — with the patches withheld from their
faces the check reads 16,384 empty texels. Until the twelfth face is drawn
`textureFor` answers null, so the sphere keeps its flat tint and never wears
a target with five faces in it.

In Chrome, at the 1600×900 default and with two other agents' suites running
(under load), the frame the bake landed in was 166.5 ms on Iapetus and
216.6 ms on `s:P222_1_0_9/b:4`, the far-shore world, taken against
`origin/main`. Spread, neither run has a frame over 34.7 ms around the
handover. The bake is ready 145 and 161 frames after the ask, 2.6 and 3.45 s,
and the sphere wears its tint for all of them. `buildPatch` took about 2.4 ms
a patch in Chrome, so every build frame builds one, and one of them took
15.2 ms, which a budget checked between builds cannot divide. The reflectance
faces took 3.6–8.8 ms and the relief faces 0.5–1.9, the last 3.9–5.2 with the
handover in it. One slice is larger: the first face of a session's first bake,
26.4 ms on the far-shore world and 31.7 on Iapetus, where a second bake in
the same page, Rhea after Iapetus, drew its first face in 7.7. A face is a
one-sample half-float target and the boot warms only the scene pass's
four-sample layout, so the first face builds the bake's variant in its own
frame. Warming that layout behind the boot cover is the fix if it is felt.

Two larger frames in the same recordings are not the bake's. The frame a
look starts in is 100–217 ms on both builds, and a second look at a body
already baked, which asks for nothing, still takes 99.9 ms. The producer's
batches of sixteen tiles take up to 154 ms of GPU each, and frames while the
tiles are produced reach 117–132 ms on both builds; the bake's own callback
is never more than 31.7 ms.

## A rock stands on the drawn triangle, a deposit reads the floor's slope, and the cover keeps its bytes (20 Oct 2026)

Erosion phase 4 was planned as slope and seat in the cover's two spare bytes,
and neither fits there ([ADR-0051](docs/adr/0051-a-rock-stands-on-the-drawn-ground.md)).
At every vertex the mesh is the field, so a seat byte is zero wherever it is
written; the difference between a rock's field and the triangle under it lives
between vertices, at whatever level the camera chose. At a two-meter stance it
was 10.5 to 26.3 cm in the mean and 0.58 to 1.41 m at worst across the zoo,
Gliese 908 IV and P222_1_0_9 V, under `MESH_SEAT`'s 12 cm. A rock now reads the
drawn set's triangle with its morph, and is 0.00 cm off it. The read is 0.9 µs a
rock unmorphed and 3.8 µs in a band, headless under load, so a rock is cut on
the field first, widened by 4 m against a worst in-range cell of 1.86 m.

**A rock stood under every lake.** The scatter's water test read the sea's
datum, so on a body that drains a rock on a lake bed or a riverbed passed at the
lake's height and drew through the sheet: 608 of 849 around Earth's largest
lake, the deepest 427 m under, and every rock at the mouths of Gliese 908 IV
and P222_1_0_9 V. The test is the clamp's own water now, the level the
heightfield samples beside the cover.

**The deposit step was a bias, so the fix is a distribution.** A coarse
patch's normal is the ground smoothed over its cell; the mean tone step at a
level boundary was up to 1.44% on Iapetus, 1.03% on P222_1_0_9 V and 0.36% on
Gliese 908 IV (sixteen directions a patch, area-weighted). A fixed-baseline
slope brings the mean to 0.1–0.5% and aliases at every coarse vertex, 8 to 10%
from the level beside it. A per-body table maps each level's drawn slopes onto
the floor's by quantile, measured by a worker over 1,024 land probes with the
interpolated drawn normal: largest mean step 0.28, 0.29 and 0.16%. Measured on
vertex normals it left 0.50% on Iapetus; 256 probes left 0.4 to 1.0%; a
per-level gain fitted to the mean mantle had a 5.19% worst patch on Iapetus
against the quantile map's 3.43%.

**A measurement only the material reads must be asked for by the material's
host.** The streamer asked for the table first, and the streamer also runs
headless and in the slow suite: `terrainStreamer.test.ts`'s re-walk test sat
behind a table measurement in its pool and timed out at 20 s, and
its pool count read two jobs where it expects one. `GameEngine.depositSlopeTable`
is asked by `TerrainPatches`, so a host with no material never measures. It
starts once the pool's queue is empty, because a table is 9 to 38 s of one
thread across the zoo with the machine at load 35 to 44; quiet is unmeasured.

## Terrain v6: a surface is one identity, and a boiled sea leaves its plates (20 Oct 2026)

`TERRAIN_ALGORITHM` is 6, spent once for the four changes erosion § 6
batched: the surface's identity (arch-review B), the weakening read from the
sea a world drew (erosion defect 3), one water body per sample (defect 6) and
Enceladus's stripes taking a south-polar extent (terrain § 2). The first two
are this entry and the other two the next; `versions.ts` names all four at
the constant.

**The identity.** The drainage memo and the survey keyed on five hand-listed
`SurfaceParameters` fields plus `JSON.stringify(grammar)`, which writes NaN and
both infinities as `null` and −0 as `0`; the archive had a complete
serializer, `stable()`, in `packages/workers`, which the two keys below it
could not reach by layer. `surfaceIdentity` in `packages/universe` is the whole
surface through `identityText` — keys sorted, every number spelled, −0
included — memoized per object: 993 characters for Earth and about 5 µs to
format, measured on the shared machine. The archive's request goes through the
same `identityText`, so `packages/workers` keeps no serializer of its own. The
sketch keeps its narrower key, because it shares one derivation between
surfaces that differ only in fields it does not read. One fast-check property
in `heightfieldCache.test.ts` replaces the hand-written cases: over every leaf
of the surface and the request, two values at one leaf share the key exactly
when they are `Object.is` equal. With numbers through `JSON.stringify` it finds
`[surface.seed.a, 0, -0]` in 296 runs; with only the non-finite ones through
it, `[surface.seed.a, -Infinity, null]` in 38.

**The weakening.** `GrammarFacts` carries `hadOcean` beside `hasOcean`, and
mobility reads it; the liquid window and the biota keep `hasOcean`.
`makeSurface` takes both from the draw through `readDrawnSea`, one reading of
the windows: a sea stood if it stands now or if the ground is past the water
band's boiling edge, and never if the ground is on the cold side. The two
sides differ because a star brightens as it ages. A world too hot for any
liquid passed through the window while its star was young — Venus, with an
ocean's worth of water in its past — so its sea soaked the rock before it
boiled; a world too cold was colder still then, and its drawn datum never
held a liquid. Setting `hadOcean` from the draw alone was the first cut, and
it gave thirteen frozen worlds within 25 ly plates (46–239 K) for a sea that
never stood; it was reversed on that argument. The biota was the other
read to decide: an ocean is where a world's volatile inventory lives, and a sea
that froze or boiled holds none, so it reads the sea standing now. Sol sets
`hadOcean` from the published facts, which is Earth alone: the weakening
stands for plates, and Venus and Mars have none whatever seas they once held.
So Sol is untouched to the last bit. An optional `hadOcean` defaulting to
`hasOcean` was the smaller diff and was not taken: a producer that forgets the
field would get defect 3 back without a sound, and every hand-built
`GrammarFacts` in the tests states it instead.

Proxima Centauri II (the `TEST_CATALOG` system, 491 K ground, no sea) is back
at 20 plates from 1, and `geology.test.ts` names it again; the most-plated
search would now find Sirius I at 25. No draw moved: a scratch dump of every
generated value, split into the grammar and everything else, over every system
and body within 50 ly of Sol in the packed catalog and every `TEST_CATALOG`
system — 26,094 rows — has no value outside a grammar that differs before and
after, the terrain stamp in each system's manifest aside. Within 25 ly, 60 of
2,201 grammars move and 51 plate counts with them: 43 projected bodies and 8
observed exoplanets whose ground is generated (Barnard's Star b, c and d among
them), every one on ground between 390 and 1,211 K; 45 go from a lid to plates
and 6 plated worlds gain more, up to the cap of 30. Within 50 ly it is 495
plate counts and 583 grammars in 24,393 bodies, on ground from 383 to 1,241 K.

**What the bump costs.** Every archive key moves (`6-cpu@7`). The slow suite
from an empty archive, on the shared M5 with the heavy lock held: 40.6 s wall
and 209 s of CPU, writing the descent's 1,246 tiles (89 MB), taken on the
identity and the weakening alone. The water and the stripes write the same
1,246 tiles and add nothing measurable to a wet patch: alternated against
`main` over sixty 65×65 patches at Earth's shore, Titan's lake and
P222_1_0_9 V's lake, the batch ran 124–288 ms a patch to `main`'s 129–405,
under load. The descent's hook allows 600 s, twice the 284 s the last cold CI run took before the
descent moved to threads, so CI's first run on the batch is slow rather than
failed. `heightfieldFingerprint.test.ts` re-pins `terrain: 6` with its seven
tiles unchanged, since none of the four moves the ground under them.

## Between two bodies of standing water the level is one body's, and the stripes went to the south pole (20 Oct 2026)

Erosion defect 6 and Enceladus's stripe extent, the other half of terrain v6;
the entry above spends the version.

**A sample in reach of two water bodies reads the heavier one.**
`lakeLevelAt` was a kernel mean over every lake node within 1.2 cells, so
between two lakes at different spills, or a lake and the sea, it read a level
belonging to neither across the whole overlap: 99.9–100% of the overlap on a
transect between every such pair on eleven wet bodies, the worst 162.6 m off
either level on Earth (sea 355.6 m, lake 680.0 m), 11.6 m between two lakes on
Titan, 874 m on Q0_221_4_1_i III. The plan's fix was to weight one body, by
nearness or by the body the sample's own receiver drains to. Both were
measured, and neither puts the step where the ground stands above both
levels, which is what rule 11 asks of a choice by rank. The lattice samples
the landform once a cell, and between two nodes the field's ground sits
hundreds of meters from it — on Earth's worst pair a lake node's lattice
elevation was 410 m and the field under it ran 340–1,227 m. On a transect
sweep every ranked rule (nearest node, heaviest body, highest level, lowest,
the body the cell drains to) left visible steps with a p90 of 1.7–377 m, and
the CPU and the GPU would each compare their own floats at the tie. So the
choice is rule 11's margin: the heavier body's level exactly wherever its
share of the weight leads by `lakeMargin` (a tenth), a `plateWeight` blend in
the sliver where it does not — 5–6% of the overlap, at most 23 km wide on a
275 km cell. With the margin at zero the step test fails at 329 m on Earth.

Against a flood fill of the field itself on 60×60 grids around 13–20 lake
sites a body, the mean, the heaviest body and the margin agree within 1%; the
lake model's own error dwarfs the rule (a mean of 0.1–142 m off the fill), because
the kernel floods every hollow within its reach whether the field connects it
or not. The body the cell drains to, held strictly, is the one rule that fixes
"wrong across a ridge": the channel walk's worst rise goes from 187 m to 4.6 m
on P222_1_0_9 V and from 13 m to none on Titan. It also clips every lake at
each rim cell that drains away from it, and against the fill it was 10–120%
worse on single lakes, so it was not taken. What the ridge case would take
instead is a lattice that resolves the rim — the plan's phase 3 — or a
per-cell flood of the field on the CPU, packed for the kernel.

**The kernel's lake ring was missing nodes inside its own reach.** The level
reads the cell's own node and its ring, and near a face edge a gnomonic cell is
half the angle of one at the center, so a node two cells over sat inside the
1.2-cell reach: a sample crossing into the next cell gained or lost it with
weight. For one lake that is invisible; between two bodies it was a step of
their difference times its share, 47 m on Earth where the sea met a lake at a
face edge and 2.3 cm on Titan. A ring node's weight now fades to zero over the
half of the sample's cell away from it, the edge it leaves the ring across.

**Enceladus's stripes are a south-polar family.** `StripeAxis` was a whole
great circle, so a mapless sphere wearing its relief showed four hairlines from
pole to pole. A stripe now carries an extent, a middle on its circle and a
half-length, with the profile tapering to zero over the last 30%; the family is
built at the body-fixed south pole, (0, −1, 0), four stripes 35/252 rad apart
and 130/252 rad long before their own draws. On Enceladus they are 110.6–134.7
km long and 34.3–35.0 km apart, within 3.4° of parallel. The stream's first
draw, the old family axis, is still drawn and not read, so the azimuth, widths
and offsets after it keep their values; each stripe appends a length, a slide
and a turn. Twenty-eight Sol bodies draw stripes — Mimas, Dione, Miranda,
Phobos and Deimos among them — and no generated body within 60 ly does: the
weight is `young² · icy`, and `young` is a tidal proxy no generated moon
reaches.

## A long lens refines only its frame, and the slider reaches Earthrise (20 Oct 2026)

`FOV_MIN` is 11.4°, down from 20°, because the terrain selection now reads where
the picture looks: past the flight lens it refines at the lens only where the
frame can reach and at the flight lens everywhere else
([ADR-0055](docs/adr/0055-a-long-lens-refines-what-its-frame-can-reach.md)).
Earthrise takes the 11.53° it solves at the preset's instant rather than the
clamp.

**Measured headlessly** with `apps/headless/.scratch/lensDemand.ts` over the
sixty survey sites of Earth, Luna, the four zoo bodies, Gliese 908 IV and the
far-shore world, standing at two meters, and a 32-step descent onto each basin,
1920×1080 display pixels, 16 px a cell, cap 1,280. A whole disk at 11.4° wants
2,063–12,330 patches standing and cuts 8 of 60 eyes at the loosest rung, every
one short of the floor underfoot; with the view, looking at the horizon, 929–3,491
and none cut, descents peaking at 1,221–1,946 and none cut. Looking straight
down, three cut — all the `corner` site, at most 12% over — at 11.4°, six at
10° and fourteen at 8°; at 8° five of 240 horizon eyes cut as well. On a
3200×1800 window the horizon at 11.4° cuts 26 of 240, 20 at corners, never short
underfoot, where 20° over the whole disk cut 8 of 60 standing, all short. At
11.4° with the zoom racked to 8× the frame alone wants 3,003–17,760 and cuts on
nearly every eye; the zoom channel stays uncovered.

**Two things that must not come back.** A bounding sphere about each node for
the in-view test: its radius cannot be under the relief, so on Earth every node
within 9.9 km is in view, behind the camera too — 3,289 patches on the basin at
11.4° against the capsule's 1,756. And a cap checked only during the walk: two
regimes grade across the frame's edges in the balance pass, and a Luna descent
at 11.4° whose every walk fitted came back over the cap on 22 of 32 steps. Both
regression tests in `terrainSelect.test.ts` were watched failing with their
defect back.

**The ship arm's camera is not the frame owner's pose.** `owner.pose` on the
ship arm is the hull's attitude; the camera is `flightCameraPose`, which
`CameraRig` computed after the engine step. `GameEngine.cameraPose()` now
computes it once for both readers.

**A turn is cheap.** At 11.4° a turn of 256 px asks for at most 33 patches the
previous selection did not hold, 1,024 px at most 102 and two frame widths at
most 357, so the memo retakes the walk every 256 px and the 1,024 px margin
leaves 768 px to stream into.

**A seam between equals, which must not come back.** A patch in view that
borders coarser ground outside takes its band at the reference, so that edge
closes — and its same-level neighbors in view keep the lens's band, so the edge
between equals opens. The margin argument (a patch near its range is 1,024 px
across) does not hold at the level floor, where a level-16 patch on Luna is
over 2,000 px wide at 100 m: on the live streamer at 11.4° on Luna's map seam
such edges lay in the frame at 4 of 12 headings, open by up to 3.9 cm, 12 px,
and headlessly reached the frame on 2 of 48 standing eyes on Luna and 6 on
Mars. None showed in the stills at the predicted positions. The balance pass
now splits a node outside the view wherever an edge neighbor holds a finer node
within `VIEW_TURN_PIXELS` of the frame, for 2% more patches; splitting the whole
boundary costs 13%, widening each patch's in-view test by its own size 21%.
`holdsTogether` checks same-level neighbors, and a floor-limited standing
property fails against the old selector in three runs.

**Rejected:** a 10° floor, which frames Earthrise at its solved angle all month
but doubles the nadir cuts and puts 117 scatter regions on Luna against a
ceiling of 96; a finer reference lens, which costs patches without a gain since
the outside count is 2:1 grading rather than the reference's predicate; and no
margin, which puts the demoted ring of patches at the frame's edges.

## The sea mirrors the land, and its waves moved once a minute (20 Oct 2026)

The sea's wave clock was the presentation instant handed to the shader whole.
Simulation time is seconds after J2000 — 8.2 × 10⁸ of them for a session set
in 2026 — and float32 holds that to the nearest 64 s, so the swell and the
chop moved once a minute; a preset held near J2000, where every sea plate
was taken, hid it. `render/water.ts` reduces the clock by 6,400 s on the CPU,
a period over which every drift returns to its own field, and
`water.gpu.test.ts` draws a sheet a second apart at a 2026 instant, which
moves it by a tenth of its brightest pixel and moved it by nothing before.
The foam's crests run in on the same clock, at the 12 m swell's deep-water
period of 2.77 s.

`sea: plain` set a uniform that multiplied the refraction out. The frame
read is a binding, and its copy splits the scene pass whether the sample is
used or not: on 09b4aaf2, 2 km over the Gliese 908 IV shore at 1920×1200 and
DPR 2, `plain` bought 1.6 ms. It is now a material built without the read,
and buys 14.1 ms at 2 km and 17.1 at 3 m — figures taken with other agents'
suites on the machine, so differences within one boot rather than frame
times. [ADR-0052](docs/adr/0052-the-sea-mirrors-the-land.md) has the search
the full sea runs instead, and two findings from it that must not come back:
a depth copy whose sample count is not tied to its target makes the warm-up
build a single-sampled layout and the first frame a second pipeline, and a
march jittered per pixel cost 26.4 ms where twelve aligned steps cost 7.6.

The erosion plan's first defect asked for the waves' fades to move without
a visible change. At 2 km, fading every octave at its Nyquist limit — a
quarter to a half of its own wavelength a pixel — cut the frame by 9.7 ms;
ending the fades at a wavelength and a half, 8.2; at two, 6.5; the chop
alone, 1.3, inside the noise. Every one that moved the figure took two
things with it: the grain of the middle distance from 2 km, and the low
sun's glitter path on the far-shore preset, which went from facets to a
smooth streak and moved 5,593 pixels of its plate. The noise past the limit
is the picture, so the fades stay; the lever that buys the frame at
altitude is `plain`.

## The ground erodes, and the macro band's repeat was never in a picture (20 Oct 2026)

[ADR-0053](docs/adr/0053-the-ground-erodes-and-the-macro-band-never-repeats.md)
puts erosion phase 5's per-pixel half on the ground — slope-damped roughness,
gullies down the fall line, a talus clamp — and takes the macro band off the
baked texture onto a lattice with no period.

**The tiling defect was arithmetic, and the plates say so.** The `2π` in
`macroFrequency` made the "four-kilometer" band a 637 m cell repeating every
20.4 km. Read as `lean` minus `flat` over lossless captures straight down on
the far-shore world, at 200 m and at 50 m a pixel, the band is at most 3 of 255
in either build, and the old one's autocorrelation is under 0.08 at every
shift from 10 to 600 px: at 200 m a pixel its cell is three pixels, which is
noise, not a tile. The new band correlates 0.67 across 5 px at 50 m a pixel,
which is the mottle the constant names. The case for the change is the
construction rather than a picture of the defect; the plate pair carries the
amplified difference.

**A constant array indexed at run time is on Metal's stack.** `latticeNoise`
first read its cube-edge gradient out of a WGSL `array<vec3f, 12>` indexed by
the hash. Twenty-four evaluations a pixel over a megapixel drew in 85 ms that
way, 19 ms with the gradient built from the hash's bits, and 24 ms as the same
count of texture fetches, in the GPU harness. The bits stay.

**A texture fetch coherent across a frame is nearly free, and the lattice is
not.** In one boot at the Gliese 908 IV shore, 1920×1200 at a device pixel
ratio of two and under load, `lean` with the old fetched macro band read
31.3 ms and `flat` 31.3; `lean` with the lattice band, 35.4. The scratch
bench's random coordinates put a fetch above a lattice evaluation — 11.5 ms
against 8.5 beyond an empty graph, twenty-four a pixel over a megapixel, also
under load; the frame's coherent ones do not, and a bench that scatters its
coordinates measures the cache, not the band.

**The bake measured its footprint from each patch's anchor.** In bake mode the
eye is at the body's center, but `eyeLocal` is the anchor-relative eye, so the
footprint fell to nothing around each of the ninety-six patches and the
orbital bake drew the macro band at kilometers a texel. It is measured from the
center now, and the bake reads no macro band.

## The level rings were slits of sky, because a coarse patch slid on its own edge (30 Oct 2026)

Reported as triangles "warped, or facing the wrong way" and glitching at chunk
transitions. In the app, at Gliese 1061 IV's shore 25 m up, the slits are
rows of one-pixel dashes of sunset sky along a level ring in the midground —
a hole through the ground reads exactly like a back-facing triangle.

**Measured headlessly first.** `.scratch/lod-cracks/cracks.ts` (git-ignored)
runs `selectTerrain`, builds every patch with `generateHeightfield` and
`buildPatch`, slides each vertex by the material's own factor, and compares
every edge two patches share as each draws it. At 1600×900 unless a row says
otherwise, with an edge sample counted open past a quarter of a pixel:

| Operating point                                  | Open           | Widest         |
| ------------------------------------------------ | -------------- | -------------- |
| Luna, 2 m                                        | 2,926 / 29,770 | 5.2 px at 49 m |
| Luna on the flipped 0/3 cube edge, 2 m           | 3,623 / 30,160 | 4.7 px         |
| Mars on the same edge, 2 m                       | 1,624 / 27,820 | 4.0 px         |
| Miranda, 1 km                                    | 3,266 / 22,035 | 5.1 px         |
| Q0_221_6_1_4 III (generated, airless), 3200×1800 | 3,908 / 29,120 | 3.9 px         |
| Q0_221_6_1_4 I (generated, air), 50 m            | 5,096 / 27,625 | 5.2 px         |

The two generated worlds are the headless catalog's zoo picks; the browser's
catalog names different ones (Gliese 1061 d and IV). Every open sample had
the finer side fully morphed and the coarser side sliding; with the coarser
side static there was not one. After the fix all six read zero.

**The real cause** is the half of the CDLOD argument this codebase never
wrote down. Strugar's morph is crack-free when a coarse node's vertices near
finer ground are still unmorphed, which needs nodes small against their LOD
ranges. Here a patch is 64 cells against a range of about 49 at the flight
lens, so the far end of an edge a coarse patch shares with finer ground stands
at up to twice its range, past its own `MORPH_START`; and a patch the balance
pass split is past its whole band. `MORPH_END` at 1.8 closed the finer side
and nothing closed the other. The fix is topological rather than a band:
`SelectedPatch.finerEdges` names the edges finer ground shares, and the vertex
stage (`render/morph.ts`, ground and sea alike) holds their vertices still.
Widening the bands instead was the alternative and does not work — no
per-level band can hold the near corner at its range and the far corner
unmorphed at once.

**The second gap was on four cube edges.** Rounding an odd index to the even
one below sends a shared vertex to opposite ends of its cell where two faces
count the edge in opposite directions (0–3, 1–2, 2–5, 3–5): 0.6 to 1.35 px
standing on one, a cell long mid-band. An odd index rounds toward the lower
body-fixed coordinate now. A per-face table would have worked and is exactly
the table `regions.ts` exists not to have; `morphRounding` reads it off
`faceToDirection`.

**Not done, and the likely remainder of "warped".** The morph is still
Strugar's collapse: an odd vertex slides a whole cell sideways onto its even
neighbor, so mid-band the grid is alternating strips half and one-and-a-half
cells wide, and a vertex drags across the slope on a chord. That is legal and
closes exactly, and it is visible motion at the band: half a cell at mid-band,
which the 16-pixel tolerance puts at four to six pixels — derived from the
band, not measured. A vertical morph (each odd vertex to the midpoint of its
parent edge, the center to the midpoint of the parent's diagonal) lands on the
parent's triangles just as exactly, needs no rounding direction at all, and
moves nothing sideways; it costs the bit-exact normal and cover handover the
collapse has, which become a renormalized average and a rounded byte. Not
measured against the collapse in a picture.

**The corners, found in review.** A body whose field resolves by level morphs
onto a twin, the parent's carve, which moves an even vertex vertically. A
corner finer ground touches only diagonally is held by the two patches beside
it, on their held edges, and was sliding in the diagonal one: the first cell of
both shared edges opened. The headless rig found nothing on Earth from 2 m,
where 443 of 741 patches carry a twin, because a real creek seldom carves a
corner point differently from the level above. The drawn-ground test's field
now resolves by level, which carves every point differently, and opens 1.02 m
there with the corners withheld. `finerEdges` carries four corner bits, and
the vertex stage holds them as it holds the edges. The long-lens regime
boundary still bands only by edges (`bordersOutside`): a corner banded at the
reference would give its patch a band its neighbors in view do not share, which
opens whole edges rather than one vertex.

**Caught on the way:** `new Vector4()` is `(0, 0, 0, 1)`. As the default held
edges it would have frozen every patch's first row; `groundWear.test.ts` read
the default and failed.

## The air is measured, and dusk ends where a measured one does (30 Oct 2026)

Reported from the ground on Earth: a pale sky at noon, a sun barely
distinguishable from its own glow, the galaxy through a daylit sky, and stars
late at dusk. Four commits on `fix/the-noon-sky-is-blue` before this one
handle the aerosol tint, the veil, the HDR ramp and the eye's altitude; this
entry is the air itself. The decision and the sources are
[ADR-0056](docs/adr/0056-the-air-is-measured-and-its-gain-is-pi.md); the raw
research notes, with every URL, were `.scratch/atmosphere-research.md`
(git-ignored).

**The anchor and how it is stated.** A scene unit is an albedo-one surface
under the sun, so a sky in cd/m² is π·L/E⊥ scene units with E⊥ the 133.8 klx
extraterrestrial normal illuminance Darula and Kittler state the CIE skies
against. Converting through Enhanced's 30,000 cd/m² instead compares the sky
with a sun 0.7 times as bright as the one that lit it, a 42% error in the
anchor. The CIE zenith is
evaluated at the model's own luminous turbidity, Kittler's Tv from the
column's vertical depth, which with MACv2's aerosol is 2.3 — where type 12
puts a standard clear sky.

**What the obvious version measured.** Physical heights (8.5 and 1.2 km) under
the old marches, Earth at sea level, as a fraction of each measured value:

| Sun  | Shell fractions, gain 24 | Physical heights, gain 24 | Shipped, gain π |
| ---- | ------------------------ | ------------------------- | --------------- |
| 60°  | 4.3 (CIE)                | 4.3 (CIE)                 | 1.06 (CIE)      |
| 10°  | —                        | —                         | 1.6 (CIE)       |
| −6°  | 75 cd/m² vs 0.65         | 7.5 vs 0.65               | 2.4 (Koomen)    |
| −12° | 1.6 vs 0.0013            | 0.14 vs 0.0013            | 3.0 (Koomen)    |
| −15° | —                        | —                         | 1.1 (Koomen)    |

The first two columns are on the 30,000 cd/m² scale the branch measured them
on; the third is the ratio the tests hold. In the browser at Jon's site the
zenith publishes 0.086 at 59°, 6.4·10⁻⁵ at −6.0° and 8.4·10⁻⁸ at −12.4°
(`airLuminance`, which the site's own elevation and the Sun's color lower
against the sea-level figures).

**Three integration faults, each larger than the calibration.** The shell's
twelve evenly spaced samples drew the noon zenith at 39% of a 2,000-step march,
because the first sample sat 5 km up and the aerosol's scale height is 1.2. The
CPU's 32 drew it at 80%. Ψ's ground row marched through the planet (above).
Ψ's 32 columns span 11° of sun each, and read linearly through twilight,
where it falls tenfold every two degrees, the zenith at −12° was nine to
twenty-eight times Koomen's depending on the direction count. Crowded
sampling, the ground stop, a logarithmic table and 64 directions fixed all
three. With them converged, the gain the anchor asked for went from 1.16π to
0.94π, so the gain is π.

**Tried and rejected.** A gain fitted to the anchor (1.16π, before the marches
converged — it was their error). More Ψ columns: 128 by 128 at 64 directions
held twilight and cost 627 ms a bake. The aerosol gray, as it was: a zenith of
0.77 red over blue, x,y (0.295, 0.309), where Ångström's 1.3 gives 0.55 and
(0.275, 0.294).

**What the plates show** (`.scratch/sky-plates/`, before and after, SDR,
1600×900, Earth at Jon's noon site and its dusk at +4.42, +5, +5.5, +6 and +8
hours; Mars and Titan by `site-sun.mjs` east of the sub-solar point; the
far-shore preset). The noon sky is blue and dark — right against the ground,
darker than a photograph, because Enhanced holds its exposure at the surface
white. Civil dusk is black for the same reason. The 2° sun is an orange disk
twelve times the sky beside it; far-shore's sun is a disk over its glow. At
−12.4° the stars and the Milky Way are back: the air there is 8.4·10⁻⁸
against a bright star cloud's 3·10⁻⁷ in the veil test, so the composition
lets the field through. Measured twilight hides the Milky Way until about
−15° to −18°, and whether the field's own radiance or the veil's law is the
reason is not settled.

**Not changed, and why.** `thickness` scales the gas and the aerosol together
and the zenith color is read as the Rayleigh spectrum. Mars therefore draws a
Rayleigh depth 23 times its real one and a dust depth a twentieth of it, and
its noon sky is dark. Titan draws Earth's column in orange, so its column
extinguishes red, and its low sun comes through green-white. Composition-aware
columns are a decision of their own, recorded in ADR-0056 as the next step.

**Found, pre-existing, not this change's.** The drawn sphere is sunk by the
body's relief, 19.8 km on Earth and 29.4 on Mars, so from sea level its
horizon dips 4.5° and 7.5° under the true one. Between the two only streamed
terrain hides what is behind it. Both builds draw the sun's glare through the
ground at Earth's −6° and Mars's −4° (`before-earth-civil`, `after-mars-dusk`).
The white dots reported below the horizon at −77.5° did not reproduce in a
rebuild of that frame, in either build.

## Enhanced opens up through dusk, and the dusk is ozone's blue (30 Oct 2026)

The measured air left Earth's civil dusk black: a zenith of 0.65 cd/m² under
Enhanced's fixed surface calibration. Opening the exposure alone made it
worse, and showed why the fixed exposure had hidden two faults.

**What opening the exposure exposed.** At +10 stops the civil-dusk sky was
gray-brown over a desert lit pale orange. The gray was the missing ozone:
past sunset the zenith is lit edgeways through the stratosphere, and without
the Chappuis band that light arrives as a dim sunset's. The orange was the
ground's skylight, a linear ramp in the sun's cosine that reached zero only
near −14°, so at −6° it still gave a sixth of the day's sky (measured: 3.4 lx
against 17 klx).

**What landed.** `airAdaptation` opens Enhanced for the daylight on a level
surface at the eye (`daylightOver`: the zenith plus the direct sun), from
nothing down to about 2,000 cd/m², stop for stop to eleven, and back to the
calibration by astronomical night. At Jon's site it reads 0, 3.8, 11, 4.9, 0.7
and 0 stops at noon, 0.5°, −6°, −9.8°, −12.4° and night. What Enhanced stages
holds its display level while the exposure is open (`stagedLight`, and the
near-field lights in `CameraRig`). Without that, the composed galaxy drew at
26.7 against 0.42 at +6 stops. The ground's skylight falls past the horizon at
e^(66·incidence) (`skylightLeft`). Earth carries 300 DU of ozone. Its
cross-sections are averaged over each channel's CIE lobe: read at 680 nm the
red escaped the 600 nm band and a −6° zenith came out violet (0.65 : 0.39 : 1).
Averaged, it is 0.32 : 0.39 : 1, against 0.26 : 0.43 : 1 in Jon's civil-dusk
photograph. With ozone the zenith is 0.75 to 1.17 of Koomen's from 5° to
−12°, where it was 1.4 to 3 times without.

**Traps.** In the rig, `await import('/src/render/radiance.ts')` after an
edit returns a fresh module, not the app's: it read `airLuminance` 0 while
the exposure was plainly adapting. Read `engine.exposure` instead. A gate run
while the rig's Chrome was still drawing failed a test at 176 s and passed
alone.

**After review.** A `/code-review xhigh --fix` pass found an eye over a
giant's pole reading as below the air, a dipped horizon opening 10.8 stops
over a sunlit limb at 60 km, a setting disk's red clipping at 109,736 in the
half-float target, and a one-stop snap on leaving the air. All four are
fixed in `5b006db2`. The sun at sunset then still drew darker than its
aureole, because the neutral curve scales a saturated light down to fit
(0.55 against 0.79). The curve's top 5% now rolls toward white at the
light's own hue (`e744ad68`), and every setting sun photographed since is a
white disk in its glow.

**Left open.** Noon over bright sand is a deep slate blue, at its physical
ratio to the ground. A phone's photograph is brighter and bluer because it
meters the scene, balances the sun to white and saturates — camera choices,
and the default 6500 K balance draws the Sun at 1 : 0.88 : 0.82. Mars's day
sky is dark until its columns are composition-aware (ADR-0056). The ground's
skylight above the horizon is the day's linear ramp, a quarter of the noon
sky with the sun on the horizon against a measured 400 lx in 10 to 25 klx.
Under the sunset exposure that lights high-albedo snow pastel pink.

## The sky is marched once, and the camera on the ground is a camera (30 Oct 2026)

Jon's four frames after the measured air: the limb from orbit gone to a line,
a black band between the far shore's sea and its sky, Mars white at a sun
2.6° under the horizon with its slopes burning red, and a noon desert whose
horizon went gray against a hard edge of sand. Each had a different cause.

**The band was the shell's own ground.** A ray the shell meets the ground
with is a short, dense, sunless path, far darker than the sky beside it, so
the ground's horizon has to lie under every drawn surface. The shell stopped
at the sphere its standing eye was placed on — sea level, with the eye's
altitude clamped at zero — and the far shore's sea lies 211 m under its
datum: from 80 m over the water the shell's horizon was level while the
sea's dipped 0.36°, five rows at 16 px/°. Measured by hiding every class of
draw in turn through R3F's root map: the band survived the shell, the
ground, the sea, the sphere, the galaxy and the lines, because it was where
nothing drew. The shell now works in sea-level units — the tables baked over
the datum (`airHeights`, `airTopRatio`), the eye wherever it is — and stops a
ray at the drawn sphere, sunk under the datum, whose horizon is under the
terrain and the sea everywhere. `standing` and `spheroidRadiusToward` go
with it. Terrestrial shells are round: the terrain is spherical, and Earth's
0.3% of oblateness put a sea-level eye 4.4 km up in its air at 27°.

**Mars was two things.** Enhanced opened 4.1 stops for a daylight figure
keyed on the zenith and the direct sun — the zenith dark, the horizon still
sunlit from 7.7 km up — where Automatic's meter saw the frame and stopped a
stop earlier; and the ground lit every point within the body's whole
terminator width, 6° on Mars from 20 km of relief, so a slope tilted toward
a sun under the horizon took a tenth of the beam. Inside the air Enhanced
now meters as Automatic does (`meteredShare`, ADR-0037): the desert meters
to 12.72 EV under Enhanced and 12.71 under Automatic, where Enhanced held
14.6. `airAdaptation` and `daylightOver` go. Each point of the ground
carries the sun past the horizon by √(2h/R) of its own height, early for a
basin, with the airless disk's 0.025 for the beam's width; the sphere keeps
its averaged terminator, and the descent gate's terminator band is where
the two still differ.

**The horizon was three veils.** The sphere, the ground and the sea each
carried an authored veil — an airmass over a flat atmosphere, a haze color,
0.15, 0.55, 0.68 — and none of it was the sky the shell drew beside it: 50 km
of ground was veiled 27% where the path's transmittance is 0.22. `render/
air.ts` holds the shell's recipe and tables as uniforms and one march, and
all four materials call it; a surface is `T · surface + L` along the eye's
own path, and the direct beam arrives through the transmittance table's
column in place of an authored sunset tint. `hazeColor`, `sunsetTint`,
`hazeLimb` and the sphere's `hazeStrength` go. The desert's far hills now
haze into the sky that continues above them.

**The limb is a licensed cheat.** The physical limb is two pixels on a disk
four hundred across. From outside the air, Enhanced adds the glow the gas
would scatter falling off over three times its height, gained four times
(`LIMB_HEIGHTS`, `LIMB_GAIN`), above the physics and not in the extinction;
three heights alone left a crisp bright line, because the lifted glow at
20 km was a fifth of the base and two pixels wide. Ten shell heights of
fade-in keep a climbing ship's sky.

**Two camera choices.** The default balance is 5,800 K, the Sun's
photosphere, so sunlight is white and the sky keeps its blue; 6,500 K drew
the Sun at 1 : 0.88 : 0.82 and the noon zenith slate. A `render.gamma`
display preference, 0.5 to 2, is a power on the displayed range up to white
and on nothing above it (ADR-0044).

**A chain that hid its failures.** `vitest … | rg` returns rg's status, so a
red test and a red gate both passed a `&&` chain and the gamma slider was
committed with a broken knob test and a type error. `set -o pipefail` on
every chain that commits, and a fix-forward commit for that one.

## The limb is the air, stretched (31 Oct 2026)

Jon's verdict on the lifted limb: the horizon fixes are right, and the ring
is not. Production's ring — the physical line with the surfaces' authored
veil behind it — had what he wanted and the lift had lost: the light
filtering through the air to orange and red toward the sun, and a soft
fall-off that blends the disk's edge rather than drawing a line at it. Two
ISS photographs of the limb were the brief: orange under white under blue,
and the glow around a sun rising through it.

**The ring is a second march of the same recipe.** The lift was a
scattering term grafted onto the physical march — the gas's glow over three
times its height, gained four — with no transmittance of its own, so its
color was the table's at the physical height: white where the ring should
redden, and it ended at the top of the shell, under two percent of the
radius. Now every material that marches the air marches it again as the
gas and its ozone stretched to fall off over a twenty-fifth of the radius
(`LIMB_FALLOFF`, 255 km on Earth), the same column that much taller
(`marchLimb` in `render/air.ts`), read through the body's own tables at a
sample's height over the root of the stretch — between its own height,
where a sample forty kilometers up sees a white sun and the ring toward a
rising sun is a white glare at 1.0 with the orange in the physical line
alone, and the height the stretch maps it to, where the same sample reads
the table at 1.3 km, the ring reddens over its lower half, and a station's
sunrise band went warm gray where the photograph is blue over an orange
foot. The shell mesh grows to the ring's ceiling with the lift
(`limbReach`, `bodyUniforms`), because a back-side sphere draws nothing
past its wall and a ring marched to a ceiling the mesh does not reach ends
in a hard circle. One producer of the lift, `RenderBody.limb` from
`limbLift` in `buildScene`, because a ring one material drew alone ends at
that material's edge; `airToward` composes it under the physics for the
sphere, the ground and the sea, and the shell composes its own chord.

**Three things the stretch got wrong, measured on the GPU.** The aerosol
stretched on its own, from 1.2 km, is a gray band three and a half deep
along the tangent at the ring's foot: it scatters nothing toward an eye
square to the sun and took half of what the physics drew under it — the
foot read gray and darker than the physical line alone (0.024 against
0.054). What the aerosol has that the gas lacks is its forward lobe, fifty
times the side-scatter, and the lobe is the orange in every reference
photograph; so the ring keeps the lobe and drops the aerosol's extinction,
the one place it departs from a stretched physics. At the foot, and a
quarter of the column (`LIMB_AEROSOL`): spread to the gas's own fall-off
the lobe reaches forty degrees from the sun, and at the whole column it
saturates, and either way Centauri's sunrise from low orbit — the foot lit
along its whole arc — painted the blue band over tan-white, where a
troposphere's glow is a thin band near the sun. The table's
horizon is the physical planet's at a thirtieth of
the height, so a crown a thousand kilometers up went dark with the sun a
degree behind the disk, where on this planet it sees the sun thirty
degrees past the terminator: the backlit composition — "the atmosphere
doing all the work" — drew no ring. A beam that climbs from its sample
reads the table as it stands; one that descends is read at its own
grazing height on this planet, the horizontal table there squared over
the horizontal table at the sample, and as nothing once the grazing
height is under the ground. Ψ takes neither branch: it is read at the
sample's own sun cosine and the root-of-the-stretch height on both, and the
ground does not gate it. Shifting the sun's
cosine by the dip difference alone — the first fix — moved the reddening
with the shadow and left the foot blue. And a gas a sixth of a radius
deep takes a third of the Milky Way at its foot: the backlit Earth wore a
dark halo against the galaxy where the ring's own light was under a
count, so the shell's alpha is the physics' transmittance only. And seen
through the lifted gas the physical limb line kept a quarter of its blue
and two thirds of its red along a tangent, which from low orbit turned
Centauri's blue band gray-tan (68 : 66 : 62 where the plate had
153 : 188 : 252); the physics is composed beside the ring, not behind it.
The ring takes light from the surface under it — the edge's blend — and
from nothing else. And the lift came in over ten shell heights, a thousand
kilometers on Earth, so from 313 km over Centauri's world — the altitude
every station photograph of a limb is taken from — the ring was a tenth of
itself and the sunrise arc was the physical limb alone, a dim gray-white
where the accepted plate had the earlier lift's blue; it comes in over two
(`LIMB_FADE_HEIGHTS`), full by three hundred kilometers. Full there, a ring
falling off over 255 km put the eye inside its own gas, and the sunrise
filled the whole sky with reddened haze — a fifth of the plate changed,
tan — which is what a gas that tall does and not what a station
photograph shows. So the ring is sized to the eye: its fall-off is a fifth
of the eye's height over the datum, up to the twenty-fifth
(`limbFalloff`, `LIMB_STANDOFF`), and the eye stands five fall-offs above
the ring's foot wherever it is.

**What it measures.** From four radii, forty kilometers over Earth's limb:
under a high sun square to the view the ring is fourteen times the
physics and blue (0.17 against 0.012); toward a sun a degree and a half
over the foot's horizon the ring is orange at five kilometers
(0.64 : 0.40 : 0.19), warm at forty (0.46 : 0.41 : 0.30) where the physics
at that height is blue, and blue at the crown 400 km up; square to the
view eight degrees under the horizontal the foot keeps a fifth of its
light and the crown all of it, and toward the sun three degrees under the
foot's chord collects the lit gas beyond it and reads warm orange
(0.21 : 0.17 : 0.13) — the backlit ring, under half of that at eight;
twenty kilometers either
side of the silhouette the sphere and the shell agree within seven
percent; at nadir the stretched gas is a fiftieth of its tangent column
and adds 0.09 to the physics' 0.05 of veil over a black disk. The sky
from a beach is the physics under either view. `atmosphereSky.gpu`,
`materials.gpu`, `atmosphere.test` and `bodyUniforms.test` hold each.

**The trap.** The lifted ring's foot square to the sun reads neutral-pink,
not orange: Hillaire's Ψ is isotropic, and at a horizon sun the gas's
second-order light is the blue of the sky away from the sun, which is
what a photograph shows there too. The orange lives toward the sun, in
the forward lobe, and a claim about the ring's color is a claim about
where the sun is.

## The gamepad, and a stick that looked the wrong way (31 Oct 2026)

[ADR-0057](docs/adr/0057-a-gamepad-is-a-second-binding-on-every-action.md)
made the pad a second binding on the keymap's actions. What the record does
not carry is what the build and the browser did on the way.

**A stick is not a drag.** The pad's held looks went into the cameras as drag
pixels and turned the chase camera _left_ when pushed right. The rig showed it:
two stills 250 ms apart at 0.8 right-stick throw, with the ship sliding right
in frame. A drag grabs the picture, so the ground under the pointer follows the
pointer and dragging right swings the view left. A stick is a rate pointed
where the player wants to look. `lookDelta` signs by the view and the grab
cameras convert through `asDrag`. The walker's `look` is a pointer-locked
mouse, which turns the way it moves, so it takes the rate unconverted with
screen y down. A fourth camera will want one of the two, and choosing wrong
looks like an inverted-Y preference nobody set.

**Chrome on macOS loses the USB ids from `Gamepad.id` from M148.** It reads
PlayStation and Xbox pads through Apple's GameController framework there, and
the id becomes the product name plus `(STANDARD GAMEPAD)`. A family detector
matching `Vendor: 054c` stops recognizing a DualSense, which is what Babylon's
gamepad manager does. `padFamily` matches the ids in both engines' formats and
falls back to the name. The controls page also has a prompts override for the
pads that report neither.

**A press belongs to the owner it began under.** ✕ on a dialog's Close
closes the dialog, the mode's bindings return on the next poll, and ✕ is still
down. A driver that latched per action fired the mode's ✕ then: kill
rotation, or a pick in the planetarium. The latch now moves to the new owner
without firing. The test fails with the guard removed.

**A rebinding capture takes a press that rises during the capture, not the
next one seen.** The ✕ that activates a row's button is down when the capture
begins. Taken, it binds every row a pad user touches to ✕.

**Driving it in the rig.** No physical pad reaches the rig's Chrome: a pad is
exposed only to a page that sees the press, and the rig's window never has the
real focus. `.scratch/pad/install.mjs` (git-ignored) replaces
`navigator.getGamepads` with fresh snapshots of a mutable state, as Chromium's
are, and dispatches a plain `Event('gamepadconnected')` carrying a `gamepad`
property. `GamepadEvent`'s constructor refuses anything that is not a real
`Gamepad`. `__pad.press('south')`, `__pad.stick('right', 1, 0)` and
`__pad.state.rumbles` are then the whole driver. With it the pad flew the
ship (0.7 left stick ahead gave 0.54 of the thruster, through the 1.6 curve),
opened Settings from Options, walked the dock from Create, stepped Mercury to
Venus to Apophis on R1, dollied 16.6 Mm to 10.1 Mm on R2, and walked the Mars
pad. Port 5173 belonged to another project that day, so the client ran on 5197
with `--no-serve`. A driven page answering from the wrong tree would have
passed every probe.

**Tried and rejected.** A gamepad library: none of six handles the macOS id,
and the useful parts are the keymap's own. Synthetic `KeyboardEvent`s from the
pad: no magnitude, and untrusted. Star Citizen's modifier layers: they take away
the axes a hand shares with the modifier, so free look is the one layer, on the
stick that has nothing else to do while the head turns.

## The air stack, reviewed whole (6 Nov 2026)

Seven pull requests on the air — #170, #171, #172, #179, #180, #181 and #182,
landing together as stack 183 — reviewed one by one against the top of the
stack, fixed from the bottom up, and merged upward branch into branch. A finding
in code a later pull request replaced was dropped rather than fixed twice; what
stays open is [the air's plan](design/plans/the-air.md). The owner landed
Titan (#181) and the exoplanet families (#182), which the look council had not,
and round six's arm for the glare under a hidden sun, split so the detached
layer stayed with Titan. Six things the pass found that must not come back:

- **A disk read at its center goes black while half of it is up.**
  `transmittanceFrom` is zero once the center's ray meets the ground, and from a
  beach a disk 0.01 of its radius over the horizon read 2048 : 26 : 0.017 and
  0.01 under it nothing. `settingDiskCosine` eases the cosine across the band
  the horizon cuts.
- **A power taken over a floor division takes the floor's root too.**
  `ORBIT_BEAM_HUE`'s half-power on the cleared beam was applied after dividing
  by `ORBIT_BEAM_FLOOR`, so a beam 0.016 of the floor drew at 0.125 and lit the
  night side's air beside a crescent, which the floor exists to stop.
- **A merge that compiles can still undo the branch above it.** #180 held the
  palette's `airThickness` to Earth's one; #181's ground and sea read the same
  field past two columns to take the marched zenith, and under the ceiling
  Titan's ten read as one. The merge had no textual conflict. A palette test
  holds Titan past `LIMB_OWN_TO`.
- **`(1 − e^−τ)/τ` in float32 cancels on a thin step.** A step of 10⁻⁷ came out
  a fifth off and one under 3 × 10⁻⁸ as nothing, and a floor of 10⁻⁷ under τ
  took a thinner step's light to nothing instead of to its length. The shader
  takes the series under a hundredth of a depth (`stepShare`), as
  `segmentTransmission` already did.
- **A version holds for presentation, never for an intact draw.** #182 moved
  three families' hazes and held `SYSTEM_ALGORITHM` because the draw was the
  same draw, the reasoning Rule 5 rejects. It holds because a haze is
  presentation nothing canonical reads, which rides along as `polarRadius`
  did (ADR-0027), and `versions.ts` says so.
- **`pnpm presets:compare` without `--all` photographs seven of thirteen.**
  #180's comparison passed with titans-haze and centauri-daybreak moved 1.34%
  and 1.71%; a change to the air moves the dark plates first.

## The lens leaves settings, and a council reads the plan (6 Nov 2026)

The planetarium and settings interfaces were reorganized around one question per
panel, and the plan for it went to three reviewers — Claude Opus, GPT Sol and
Muse Wonder — before any code, scoring 7, 8 and 7 of 10. What they changed, and
what was kept against them, is the useful half.

**The lens had two homes and flight had neither.** `/settings/camera` drew the
planetarium's own `LensSection`, so a focal length was set over a 70% scrim —
or over the menu, against no picture — and flight's workspace registered only
the Navigator, so the settings copy was the pilot's one way to the lens. It is a
Lens panel in both modes now; [ADR-0058](docs/adr/0058-settings-hold-the-person-and-the-viewport-holds-its-instrument.md)
draws the line the settings page keeps from here on.

**The comfort clamps nearly went with it.** Adaptation rate and the bright and
dark ranges sit in `render.sensor` beside the camera mode, and moving the
section moved them into a viewport panel — out of the one page a person who
needs them would look in. Opus caught it. They are Settings › Display › Comfort,
live in every camera mode — disabled outside Automatic, as the first cut had
them, a person could not set their protection before choosing the mode it
applies in, and the default is Enhanced — and the two halves of the record
each restore only their own fields, removing the key when what remains is the
default.

**Round two, on the implementation (8, 8 and 8 of 10).** A restore's in-place
confirmation dropped a keyboard's focus at `<body>`; `ConfirmAction` hands it to
Keep and back. The changed marks counted an override that named the act's own
default; they compare with the defaults now, and a capture that lands on the
default removes the override instead of storing a copy of it.

**"Reset everything" deleted the saved shots.** `PERSONAL_PICTURES` is in the
registry because that is where storage is, and the reset walked every key.
Sol caught it. `resetPreferences(keep)` keeps them; the test fails with `keep`
ignored.

**Rejected on review:** moving the compositions into Camera (they move the
camera relative to the subject, which is how the code works and not how anyone
looks for a crescent — all three said so); a left rail in the settings dialog
(it takes 11rem from the controller's page, whose callouts then fall below the
smallest label size); a target verb inside the navigator's rows (a second
control inside a single-tab-stop ARIA tree).

**Kept against advice:** the gutter mark on a changed setting, which all three
would have cut on cost and noise — it draws nothing until a value differs, and
the per-row comparison it needs is the one the page's restore needs anyway.

The settings dialog sized itself to each section and re-centered under the
pointer on every tab; it is one frame now. The planetarium's number keys stopped
at seven while the planetarium has eight panels with the guide, so the last
panel in the menu had no key; `panel.8` is Digit8. The 105 keymap labels were
Title Case in source, against rule 51, and they are the row labels of the
controls page — they are sentence case.

## The Planetarium plays music, and half a sample faked a forgery (6 Nov 2026)

The Planetarium has a soundtrack: fifty-two tracks, 251 minutes, under CC0, the
Public Domain Mark and CC BY only
([ADR-0059](docs/adr/0059-the-planetarium-plays-music-anyone-may-share.md),
[spike 6](docs/spikes.md#6--licensed-music-and-spacecraft-audio)). The masters
are 954 MB of LFS that no default fetch touches; the 104 delivery files, AAC
and Opus, are 819.4 MB in R2, served by the Worker with a 206. A dock panel, a
settings page with the whole playlist, `/credits`, a card per track, the Media
Session and a cache for kept tracks sit around one player.

**Comparing a FLAC with the licensor's MP3 at 22.05 kHz called an authentic
copy a different master.** A third party's lossless file is used only after it
matches the licensor's own lossy one, and the first pass resampled both to
22.05 kHz to save time. MP3's decoder delay is 1105 samples at 44.1 kHz, which
is 552.5 at 22.05 — half a sample no integer lag can align — and the residual
read −16 dB, the figure for a different recording. At the native rate the same
pair correlates at ≥ 0.99984 with a residual of −35 to −63 dB and a constant
25.06 ms offset. Compare at the rate the files were made at.

**The player's end-of-track trigger shared a flag with the crossfade.**
`#crossfading` doubled as "the end has been handled", so after the last track
of a playlist with repeat off it stayed set, and Play from the end did nothing.
`#ended` holds the track whose end was handled and a seek clears it. The same
afternoon, a playlist with nothing playable reported `paused`: the reconcile
started a deck that was still loading, its error advanced the queue, and an
empty candidate list read as the playlist ending. A deck now says when it is
`ready`, only a ready deck is sounded, and an advance with no candidates says
why instead.

**Cloudflare's static assets ignore `Range`.** Measured on production: a ranged
GET answers 200 with the whole body, and the assets refuse files over 25 MiB
where the longest track is 32.2 MiB. The files are `bundled: false` entries in
the media table, and the build strips `dist/media/music` so a deploy from a
machine that ran the audio pipeline matches Workers Builds (rule 67).

**A credit that ends on a bare domain ran into the change notice** —
"chriszabriskie.com Modified: level lowered…". The join adds a stop where the
licensor's line has none, and the catalog test reads every credit as two
sentences.

**Tried and rejected.** React DnD for the playlist: the settings page opens over
the Planetarium, whose dock already runs the HTML5 backend, and that backend
refuses a second instance on the window; pointer capture on the handle works
under a finger too. A limiter to land every track on −18 LUFS: six tracks sit
under it instead, capped by the true-peak ceiling. A pause under the guide's
voice: the music ducks 12 dB while a guide session is live, because a tour that
stopped the music for every exchange would lurch.

**Measured in Chrome** (the drive rig, 1600×900, `pnpm dev`): before a gesture
`ir.soundtrackStatus()` read `waiting` with the first track loaded and the
context `suspended`; four seconds after one it read `playing`, the context
`running`, at 3.78 s, and 6.70 s three seconds later; `next` changed the track
and raised the card. The card first sat bottom left, on top of the drop handle,
and moved to the top edge between the panes, where nothing in the Planetarium
draws. On the settings page a handle moved down by the keyboard kept focus, the
case where React moves the focused node and would drop it, and the live region
said where the track landed. **Nobody has listened to the set end to end**, and
the encode is deterministic: two builds wrote the same 104 files byte for byte.

## The ISS goes round Earth, and the plates against main were behind the machine (7 Nov 2026)

The International Space Station is a planetarium subject: an orbital placement
on CelesTrak's element set, two analytic frames, NASA's IGOAL model with its
arrays turned to the Sun every frame, and the planetarium's rules for a
spacecraft. [ADR-0060](docs/adr/0060-a-station-is-an-orbital-placement-with-frames-named-by-its-identity.md)
holds the decisions; this is what was measured on the way.

**The plan's orbit was a kilometer low.** It quoted 6,796 km and 413–423 km up
"by Kepler's third law against the game's Earth μ", and that rule gives
6,797.16 km, 414.11 km at perigee and 423.93 km at apogee over the equatorial
radius. The test holds the rule's figures.

**The model.** The source is 95.9 MB and 2,707,621 triangles under a root scale
of −0.002582 on all three axes — a mirror: shown as published, the starboard
truss points at nadir. Seven nodes are mirrored under the root, and Blender's
apply turns their faces with the transform (normal agreement −0.99 before,
+0.99 after). 359,970 triangles survive, but the source is mapped face by face
at 2.09 vertices a triangle and smoothing moved that by nothing, so bytes run
out before triangles: float vertices were 36.4 MB, and 432,000 triangles
quantized were 25.1 MB against the 25 MiB a static asset may be. With
`KHR_mesh_quantization` the file is 21.8 MB; three r185's WebGPU backend pads
the three-component formats to four with no decoder. The truss atlas and the
array blankets are 1024 px in the source, so the plan's 2K for them was never
there to keep. The swept reach is 65.29 m (61.35 m at rest), and the record says
65.3.

**The plates, at 1600×900 in daylight** — the instant the station is nearest
the subsolar point, about 5,269 s after J2000 on the game's clock: the station
drawn whole at 213 m (surface tier), a truss and arrays at 2 km and 20 km
(sphere), and nothing at 300 km, where it is below the point tier — the boundary
is about 217 km for a 65 m sphere at the flight lens — and its name keeps the
ring on the trace. From the anti-sun side the arrays show their gold backs.
Held, the station's axes turned 38.68° in ten minutes against 38.73° at the mean
rate, the 0.14% being an eccentricity of 0.0007, and the station and Earth's
limb did not move in the frame. Proxima Centauri lists no station and frames
Proxima b as before.

**Four of seven lit plates "moved" against the committed plates** — Blue Marble
567 px, the rings 304, raking Mars 322, Tau Ceti dusk 1,114 — as diffuse grain
with peaks of 33 to 36 of 255. Against `fffa02dd`, the merge base, built and
photographed through the same rig, all thirteen pictures move by 0 px. The tree
is pixel-identical to the base, so the four are the committed plates against
this machine, not this branch: a recapture somebody owes.

**`observatory.ts` went past the complexity cap** at 92.08 against 91 with the
hold written inline, from 89.53; cyclomatic 150 to 159. Comments do not count —
a copy with them stripped scored the same. What a hold is moved to
`stationHold.ts`, and the observatory is at 90.66.

**Rejected:** a window left blended for the Cupola (its 65% panes sit in the
material that draws the whole module, over an interior the model does not have;
composited over black, they are the dark glass photographs show); a subject
spacecraft placed after the planets in the declutter (from above, Earth's name
lands on the station's and the subject loses its ring); a second camera for the
hold (the observatory's basis rotation already has a producer, the tracked
companion, and the hold is a second one, exclusive with it).

**`deg()` brands a number; it does not convert one.** A bound written
`toBeGreaterThan(deg(3.8))` compared 0.0675 rad against 3.8 and failed for a
turn that was right.

**A station's bounding sphere is neither a click target nor an occluder.** It
holds every angle of the arrays and is mostly space. From 220 m above at noon
its circle is 210 px in radius, and the station covers 285 of the 952 points of
a 12 px grid inside it. Clicks won by the circle sent a click on Earth between
the wings to the ISS, so a click is now tested against the drawn triangles in
screen space, clipped to the near plane (`render/modelNear.ts`). On the 359,970
triangles headlessly it costs 0.01 ms far from the station and 8.6 ms at worst
warm (14 ms on the first click). At zero reach it agrees with three's
`Raycaster` on all 1,125 sample pixels. In the browser a click in the gap by the
starboard arrays, 106 px from the middle of a circle 217 px in radius, selects Earth, at
2 ms, and a click on the modules selects the station. The guide's
`describe_view`, which listed no station at all, now lists one where
`modelDrawn`, the scene's own rule, says the model is drawn. There the same
sphere, taken as an occluder the way a body's disk is, removes the planet: at
the 98 m floor it is 83.6° across with Earth's center behind it. So a station
hides nothing. Proxima Centauri b clicks and describes as before.

## The guide's loop closes what the provider abandons (7 Nov 2026)

Phase 0 of `design/plans/the-guide.md`: findings 1 to 4 of the November
council, with the fake's adversarial modes (finding 21).
[ADR-0042](docs/adr/0042-the-guide-speaks-in-one-voice.md) holds the rules
under "the loop bounds its own work"; this is what was measured and what the
obvious fix got wrong.

**The item event carries no response id.** The plan's fix for finding 3 was to
read it; the 14 Sep recording's twenty `response.output_item.done` events
hold `item`, `output_index` and `sequence_number` and nothing else. What the
envelope carries is `delegation_id`, and every delegation in that recording
ran exactly two responses under it — the tool round and the continuation —
sequentially. So the key is the delegation, and the row is the newest
response open under it. Newest rather than first, because a response whose
completion was lost stays open until the 90 s bound closes it, and an item
arriving in that window is the live response's.

**The bounds are from the recording, not from the API's limits.** Fifteen
`response.create` events were answered by `response.created` in 168 to
972 ms, and twenty responses ran 1.0 to 2.0 s from created to completed. The
continuation bound is 30 s and the response bound 90 s: an order of
magnitude outside the measured path, and short enough that a visitor who hit
one would wait, not leave.

**A refused continuation is a recoverable error; a refused configuration is
not.** The provider's `error` names the client event it refuses by
`client_event_id` (the Live spelling; the legacy Realtime API put it inside
the error as `event_id`, and the loop reads both). A rate limit on the create
closes the chain and the next arrival tries again. `responses_validation_failed`
and `insufficient_quota` end the session with a sentence, because the
configuration is the Worker's and the budget is the project's, and a browser
left talking to a voice that cannot think is worse than a message.

**One re-prompt, not a loop.** `max_output_tokens` counts reasoning tokens on
the Responses API. At 1,200 a terminal response could spend its cap thinking
and arrive with no text; the cap is 2,000 and a terminal response cut off is
re-prompted once with a note saying so. A second cut-off in a row ends the
chain, because the alternative is a billed loop on a question the cap cannot
hold.

**Two defects were the same prune.** Rows were pruned at 64 and calls at 512
by age alone, so a slow camera call could lose its row and reach the
continuation with nothing to continue, and a redelivered completion for a
pruned id fell into the same "unknown response" branch — which fired
`response.create`, an unsolicited, billed response. Pruning only finished
work fixes the first; remembering finished ids past their rows fixes the
second; and the branch that created a response for an unknown id is gone.

## PostHog replaces the analytics tag, and the shell nearly took its name (7 Nov 2026)

The game reports to PostHog now ([ADR-0061](docs/adr/0061-telemetry-is-posthog.md)):
analytics, errors from where they are caught, the guide's tours as AI traces,
logs, web vitals, a frame-time window, surveys, interface-only replay, crash
reports, releases on deploy, and account deletion through a Clerk webhook. GA
is gone.

**The SDK won over a client of our own.** The research plan argued for about
6 KB of hand-written client against posthog-js's 102 KB brotli. Every facet of
that client is a wire format to reproduce, and PostHog's server accepts several
of them silently when they are wrong: an exception that fails to deserialize is
stored with `$cymbal_errors` and no issue, and an over-quota batch answers 200
and is dropped. The SDK costs only a page that reports. In the production build
it is `module.<hash>.js`, 344 KB raw and 98 KB brotli, reached only by a dynamic
import behind the gate.

**The shell chunk came out as `posthog.<hash>.js`.** Rollup names a shared chunk
after one of its modules, and once the shell imported the telemetry module, the
110 KB chunk holding the preferences, the site record and every mode's first
import took that module's name. Content blockers refuse URLs by vendor words, so
a visitor running one would have lost the whole shell, not only the reports, and
no test or review would have shown it. The module is `telemetry/client.ts`, and
`refuseBlockedAssetNames` in `apps/game/vite.config.ts` fails a build that emits
an asset named for posthog, analytics, tracking or sentry.

**The end-to-end check is a workers.dev name over local `cf dev`, behind TLS.**
The gate reports only `inertialref.app` and `*.workers.dev`, so a local build
reports nothing by design. The probe ran headless Chrome with
`--host-resolver-rules` mapping `telemetry-e2e-inertialrefd.jaquers.workers.dev`
to a self-signed TLS proxy in front of 8787. Plain HTTP fails before the page
loads: `.dev` is HSTS-preloaded, Chrome upgrades the request, and the page that
answers is an `ERR_SSL_PROTOCOL_ERROR`, on which every evaluation reads
`isSecureContext: false` and no `navigator.gpu`, which looks like a gate bug and
is not. Over TLS the relay carried remote config, `/flags`, OTLP logs, the
surveys and every SDK extension with 200s, and project 719084 stored pageviews,
page leaves, `mode entered`, the boot funnel, web vitals, a `perf window`
(3,503 frames, p50 16.7 ms, p95 18.3 ms on an Apple GPU), the `perf-window`
flag exposure, `survey shown` from a docs footer and an uncaught `$exception`
grouped into an issue with no `$cymbal_errors`. Not exercised: a tour's `$ai_*`
events, identify, replay, a crash report, and the Worker's log export.

**A headful probe window lands on a person's desk.** `--window-position=2400,60`
is off-screen on the Air's own display and on-screen with a monitor beside it,
along with Chrome's warning bar for the resolver flag. The probe runs headless,
which boots WebGPU on this machine.

## Headless Chrome presents, a synthetic key fires, and the Air steps up 35% under load (7 Nov 2026)

The Playwright research spike (pull request #187) probed the browser before
choosing a runner, and three of its results contradicted the rig's own
documentation. Its plan letters the probes A–K for capability, N1–N7 for the
noise floor on the Air and M1–M6 on the Mac mini; G1 is the rig check run
afterward. Unless a figure says otherwise it is the dev build, Google Chrome
157.0.8103.39 through Playwright 1.62.1's `channel: 'chrome'` in new headless,
`presentation=occluded` on every URL, and the MacBook Air (Mac17,4, fanless,
base M5) at `29e2ed46`. The Mac mini is a Mac18,5 with the M6, fan-cooled. The
two points are earthrise and the far-shore preset
(`g:milky-way/s:P222_1_0_9/b:4`, a shore under a low sun outside Sol).

**A headless compositor presents, and SwiftShader runs on macOS.** `drive.mjs`'s
header said a headless one presents nothing and that SwiftShader has no macOS
build to fall back to. Chrome 157 and Chrome for Testing 151 headless both
get `apple`/`metal-3` with `timestamp-query` (probe A). A CDP screencast takes
179–180 frames in 3 s headless and headed alike, where `recordVideo` is fixed
at 25 fps (F), and the two lit pictures probed agree across launches and between
headless and headed at AE 0 (C). Playwright's default headless shell is the one that falls back: its
adapter is null and the game runs WebGL over SwiftShader, 67–79 s to boot and
1 fps. `--enable-unsafe-webgpu` alone gives it SwiftShader's fallback adapter;
with `--use-angle=metal` as well it reaches `metal-3`. The header keeps the
window for the reasons that survive (pacing, the display's color profile, the
guide's audio) and gives the headless figures as Playwright-launched Chrome's,
because `drive.mjs` has never launched headless.

**A synthetic key fires a binding when it carries `code`.** Trap 10 of the
drive skill said a synthetic `KeyboardEvent` on `window` did not fire
`chrome.instruments`. The keymap resolves a chord from `event.code`,
`chordFromEvent` returns null for an empty one (`input/chord.ts`), and
`handleKeyDown` accepts an untrusted event, skipping only
`useDevice('keyboard')`. Probe E, headless at earthrise:
`page.keyboard.press('Shift+KeyH')` took the DOM from 60 elements to 1,035, and
a synthetic event carrying only `key` changed nothing. The rig check (G1) ran
on the Mac mini at earthrise 1600×900@1 in the planetarium, on the dev build of
`830c243`, against a warm `drive.mjs --keep-storage` page
(`performance.timeOrigin` unchanged, no navigation), with thermal pressure 0
before and after, and a keydown and its keyup per row:

| target     | event                                            | `ir.hud.debug.on` | Instruments toggle            |
| ---------- | ------------------------------------------------ | ----------------- | ----------------------------- |
| `window`   | ``{key: '`', bubbles: true}``                    | unset → unset     | unchanged                     |
| `window`   | ``{code: 'Backquote', key: '`', bubbles: true}`` | unset → `true`    | on; four panel toggles appear |
| `document` | ``{code: 'Backquote', key: '`', bubbles: true}`` | `true` → `false`  | off; the four toggles go      |
| `document` | ``{key: '`', bubbles: true}``                    | `false` → `false` | unchanged                     |

The keymap's only keydown listener is on `window`, so the `document` dispatch
reaches it by bubbling. An untrusted event is still not a key press: it does
not hand the prompts and the cursor to the keyboard, and an `isTrusted` check in
`handleKeyDown` would remove the route without a sound. The driver has no
trusted key step. Not run: a `document` dispatch without `bubbles`, a dispatch
on a focused element, and CDP's `Input.dispatchKeyEvent`.

**The noise floor (N1, N4).** Five fresh-context runs per point, cool, at
1600×900@1: `ir.gpu` as the minimum of three `ir.gpu(120)` calls has a CV of
0.56% at far-shore and 1.56% at earthrise, and heap after GC 0.1%. Cool, the
between-run variance at far-shore is near zero — 0.007 ms against 0.331
within a run — so repeats in one context beat fresh contexts, each of which
costs 29–40 s cool and 51–57 s stepped, mostly settle. Seven interleaved pairs
of DPR 1 against 1.05 at far-shore, on the stepped machine: `ir.gpu` +0.88 ms
(+6.5%), paired t = 25, sd(d) 0.093 ms on a 13.55 ms mean, which resolves
0.85% at five pairs (95% confidence). rAF p95 moved 0.00 ms, because headless
rAF is a fixed 60 Hz clock and detects nothing under the 16.7 ms budget. The
CPU-only spans moved with the GPU: `Engine/snapshot` +28%, `Render/sensor`
+24%.

**The fanless Air steps up about 35% after about 3.5 minutes of load (N5).** At
far-shore 1600×900@1: `ir.gpu` 10.2 → 13.4–15.3 ms, settle 12–18 → 28–31 s,
boot 5 → 7–8 s, main-thread task time 400 → 510–790 ms/s, and the CPU spans
with them. Five idle minutes restored it, two cool sessions disagreed by 8%,
and `pmset` recorded no thermal warning. Onset and recovery are one observation
each, and the cause is inferred, because `powermetrics` needs sudo. A candidate
measured against a stored baseline on this machine measures the room, so the
rule — interleave first, idle between short arms only, name the thermal state
— is a caveat in [perf](design/plans/perf.md#caveats-that-shape-these-numbers)
and a trap in both driving cards.

**The Mac mini held flat (M2, M3, M5)**, on N1's protocol at `521c494`, served
by `pnpm dev:client`, with thermal pressure
(`notifyutil -g com.apple.system.thermalpressurelevel`) 0 before and after every
run. At far-shore 1600×900@1, 27 runs over 10.4 minutes: `ir.gpu` 6.79 ms
against the Air's 10.2 cool, a CV of 0.76% leaving out one excursion, the last
three runs within 0.1% of the first three. The excursion was runs 10 and 11,
3.8–4.6 minutes in, at 7.03–7.77 ms and rising within each run, while a code
review and citation scripts ran on the machine; the next 15 read 6.77–6.82 ms
under the same load, and the cause is unattributed. At 1440×900@2 (buffer
2880×1800), 18 runs over 10.4 minutes: 21.24 ms against the Air's 39.8, a CV of
0.27%, the last three 0.19% below the first, rAF 41–42. That is one session at
each window, not a between-session spread, so the rule holds there too. The
headed rig there, off the 1920-point desktop at x=2400, gets 100.7–102.9 rAF/s
with the display asleep and 98.6–100.7 awake, gaps to 16.8–18.2 ms, never the
panel's 120.

**Rejected:** marking perf.md's earlier figures "possibly confounded". None of
them records its thermal state, so the mark could not be acted on; the rule
asks it of every figure taken from here.

## Every GPU job takes the lock, and a vitest fork outlives the process that holds it (7 Nov 2026)

P01's wiring, the second wave's first unit, stacked on #188. The lock built
in the first wave (`scripts/gpuLock.mjs`) is now taken by `pnpm test:gpu`
through the GPU config's `globalSetup` (`scripts/gpuSuiteLock.mjs`), by
`drive.mjs` from before its Chrome launches until `--down`
(`scripts/driveLock.mjs`), and once by `presets:compare` and
`presets:plates`, whose `drive.mjs` children join under the token in their
environment. The skill's "One GPU job at a time" is the working rule.

**A vitest fork outlives its main process.** The suite's holder is vitest's
main process and the Dawn devices are in its fork workers. In a probe under
vitest 5.0.5 on the Mac mini, with a 30 s test running, a fork ran about 20 s
past a SIGKILL of the main process, and was
still running 4 s after a SIGTERM that ended the main process within 1 s.
Released with the main process's own entry, the lock would have let the next
job start beside a worker mid-file, which is the overlap it exists to stop. A
holder that takes the lock with `keepChildren` records the children `pgrep -P`
still finds when it ends by SIGINT, SIGTERM or an exit before its release, and
the lock is stale only once they are gone. vitest's teardown releases
explicitly, so a finished suite leaves no lock. A SIGKILL runs no handler and
still leaves the workers unrecorded.

**Joining takes the live token, whichever it is.** A rig invocation can be
handed two tokens, its port's session's and a parent's in
`IR_GPU_LOCK_TOKEN`, and either can be stale: a session outlives a Chrome that
died, and a shell can carry a token from a finished command. Offering the
parent's unchecked had a rig refused by the lock its own Chrome held, so the
one offered is the one `holding()` reads in the live file. `--down` drops
Chrome from the lock only after Chrome has exited, because a queued job starts
within one poll of the drop.

**vitest misreports a refused `globalSetup`.** The first refused run exited 1
in 0.42 s and named the rig, then printed "No test files found, exiting with
code 1" with the include pattern, a stack and the lock serialized. The first
line sends a reader to the config's glob. The setup now writes the lock's own
refusal and exits 1 itself; no worker exists yet.

**Checked on the Mac mini** (Mac18,5, M6), display asleep, thermal pressure 0
throughout, served by `pnpm dev:client`: the first two checks at `5a5e836`, the
rest at `376d002`, which added the clean refusal. The times are what the
checks observed, not measurements. `pnpm test:gpu` with no lock: 52 files and
232 tests pass, and no lock file is left. Beside a rig on 9333 it exits 1 in
0.40 s with the refusal alone, and a rig on 9334 is refused in 0.15 s with no
Chrome, profile or session created. A `--keep-storage` attach joins under the
rig's token. Queued under `IR_GPU_WAIT=180`, the suite took the lock 417 ms
after `--down` removed it, inside one 500 ms poll, then passed.
`presets:compare earthrise` held one token across both captures' children and
Chrome, refused `test:gpu` in 0.62 s while it ran, and left the lock to the
Chrome until `--down`. A SIGKILLed `drive.mjs` left its dead entry beside its
live Chrome and the lock held; with the Chrome ended, `holding()` read the file
as nobody and the next `test:gpu` reclaimed it. A rig's first boot against a
cold dev server ran out of budget while Vite re-optimized its dependencies and
reloaded twice; the second boot took 3.6 s.

**The review's four defects, fixed with a test each.** The lock path came from
`process.cwd()`. From a scratch thread outside every repository,
`node <clone>/scripts/drive.mjs` found no common dir, and from inside another
repository it took that repository's `.git/inertialref-gpu.lock`, which no job
here checks. It now comes from the directory `gpuLock.mjs` is in. `--down`
sent SIGTERM to the session's chromePid and SIGKILL 10 s later, and a session
outlives a reboot, so the pid could name anything. The session now records
`chromeStart`, the same `ps -o lstart=` reading the lock takes. A pid whose
start differs is left running and only dropped from the lock. SIGKILL goes
only to a start-time match, and a session with no start time gets SIGTERM
alone. The preset commands printed the rig line from inside the try
(compare) or after the finally (plates), so a capture that threw left a
Chrome holding the lock with only the error on screen. The line now comes
from the finally, on stderr, and only while that Chrome is up under the live
token. With compare's rig up, a compare pointed at a URL nothing serves exits
1 and prints the line. The pre-fix compare, run in the same state, exits 1
without it. Taking over a rig an older driver left up had no test and no
check. With the first wave's drive.mjs booting 9335 unlocked, this driver's
first call attached to the same Chrome (pid unchanged) and took a fresh lock
recording it. It wrote the token and start time into the session, `test:gpu`
was refused naming that Chrome, and `--down` released the lock. The eight
checks above re-ran at `b78b953` with the same outcomes.

**Codex's workspace-write sandbox cannot take the lock.** Probed on the Mac
mini with codex-cli 0.166.0's `codex sandbox --permission-profile :workspace`.
Writing in the clone's `.git` is refused with EPERM from a linked worktree and
from the main checkout. Codex keeps `.git`, and a worktree's resolved gitdir,
read-only inside every writable root, and `acquire()` there fails closed. A
legacy `writable_roots` entry changes nothing under the profile. A
permissions profile granting `<clone>/.git` write works. Codex refuses a glob
write grant for the lock's files alone, and exact paths cannot cover the edit's
pid-named scratch file. So a Codex thread runs GPU work with full access or
with that broader grant. The `EnterWorktree` session is unprobed, because
making one creates a worktree.

**Rejected:** a lock path from the environment, for tests, because pointing a
job at a different file is a bypass by another name; tests pass `path`
instead. A unit test that lets `capturePlates` spawn `drive.mjs`, because it
would launch Chrome from the root suite; the preset wiring is checked on the
real rig.

**Not done:** `pnpm gpu:who`, the acquisition log, the Stop gate's warning
while the lock is held, the lease policy for long holders, and an idle-rig
exemption, which is Jon's call on G5's figures. The module's two gaps from
#188's review stand: two waiters breaking one stale edit mutex can both
enter, and `acquire` is not re-entrant within one process, so nothing here
calls it twice in one. Which of the two Codex remedies a thread uses is the
host's configuration and Jon's call.

## A rig knows which tree it serves, and a cold Vite fails the first boot (7 Nov 2026; resolved the same day — it was the ladder's loader check)

X3's identity half, the second wave's second unit, stacked on #189.
`ir.build()` returns `BUILD_ID` and, on the dev server only, the served
tree's root. `drive.mjs` holds the tree against the tree under test after
every boot and attach, and refuses a page another checkout serves before
the first step, naming both. `docs/agents/driving.md` § "Which checkout is
served" is the working rule. The comparison is `compareIdentity` in
`scripts/driveLaunch.mjs`, and P03's guard calls it, so unit C gets it from
`assertOperatingPoint`.

**The build id cannot tell two checkouts apart.** It is
`git describe --always --dirty --abbrev=8`, and worktrees cut from one
commit describe it alike. On the mini this worktree and a sibling at
`ce9a4b1` both booted as `ce9a4b18`, and a rig pointed at the sibling's
port would have photographed it as this tree. The tree root is the half
that differs.

**The tree is decided in a `config` hook, because only the hook knows the
command.** `gameVite()` runs once, when Astro loads its config, before
anything says whether it will serve or build, so an entry in `define`
beside the id cannot switch on it. The `inertialref:served-tree` plugin
defines `__SERVED_TREE__` as the root when Vite serves and null when it
builds. The production App chunk reads `build:{id:Oh,tree:null}`, and the
checkout's path is in none of `dist`'s 2584 files (240 MB).
`scripts/check-site.mjs` asserts it for 142 pages and 165 scripts. With the
hook made to define the tree on build too, the build exits 1 there, naming
`assets/build.D9n_CpKd.js`.

**A page that names no tree is unchecked, not refused.** That covers a
production build, and any build older than the verb. Refusing either breaks
`--url` at `pnpm preview` on 8787 and every `presets:compare --base` at an
older commit. The cost is that a foreign Vite running a build from before
this change is still accepted, so the check holds only for builds that have
the verb. Trees compare after realpath. git answers with the physical path,
and on macOS `/tmp` and `/var` are symlinks into `/private`. A string
comparison refused the tree it served in the test that pins this. The
preset commands' children run `--quiet --json`, so `--json` carries the
verdict, and a capture prints "served from <tree>" once per origin.

**Checked on the Mac mini** (Mac18,5, M6), display asleep, thermal pressure
0, at `ce9a4b1`. The times are what the checks observed, not measurements,
and the plate result is not a pixel measurement. Against this worktree's
`pnpm dev:client` on 5173, `drive.mjs` printed "served from …/wave2-identity
(build ce9a4b18)" and ran its steps. A detached sibling worktree at the
same commit, on `astro dev --port 5185`, was refused after the boot with
both trees named. No `--js` step ran and no shot was written. The same page
was refused again on a warm attach. With `--tree` naming the sibling it
proceeded, and a symlinked `--tree` with a trailing slash matched too.
`presets:compare earthrise --base HEAD` printed "served from
…/.data/presets/base/ce9a4b18ce58" for the base set and this worktree for
the head, and the table read `same`. Against `pnpm preview` on 8787 the
driver printed "identity unchecked: the page names no tree", `ir.build()`
answered `{"id":"ce9a4b18","tree":null}`, and the steps ran.

**A cold Vite fails the first boot.** The first boot against each fresh dev
server failed with "renderer never became ready": this worktree's 5173, the
sibling's 5185, and compare's base on 5184 twice. Vite optimized its
dependencies twice and reloaded the page twice inside the boot, and the app
logged "Failed to fetch dynamically imported module: …/src/App.tsx".
The second boot on a warm cache came up in 3.3–4.1 s. compare deletes its
base worktree at the end, so every `--base` run was cold and failed at the
base's warm-up, and the check above went through as `--keep` once, then
`--keep` again on the kept worktree. The identity check runs after the boot
and plays no part in it. The cause is the ladder's check of the navigation's
loader, and the entry on the cold dev server's reload, below, fixes it.

**The review's four findings: three defects fixed with a test each, and one
miscount.** The refusal ended "or name <served> as the tree under test
(drive.mjs --tree)", with the sibling's path filled in, and said nothing about
serving this tree while a sibling holds 5173. drive.mjs starts no server
while the port answers and `pnpm dev` refuses a taken one, so the one remedy
on screen drove the sibling as this tree. The refusal now leads with
`pnpm dev:client --port <n>` and `--url http://localhost:<n>/ --no-serve`,
and spells `--tree <path>` with a placeholder. `pnpm dev:client --port 5186`
reaches `astro dev --port 5186` through both script layers, and served this
worktree there. The harness's copy case compared `ir.build()` with the
literal the session keeps by reference. With `build()` returning the host's
object it still passed, 3 of 3. It now holds the answer against a copy taken
before the edit, and fails under that mutation. `--tree ''` resolved to the
shell's directory, and only after a full boot. It is now refused before the
lock. The PR body counted seven touched test files and 122 cases where there
are six and 120. The four GPU checks re-ran at `6050da6` with the outcomes
above. Each fresh Vite's first boot failed again and the second went
through. The sibling on 5185 was refused with the new wording after a boot
and on a warm attach. `presets:compare --base HEAD` went through on the
second `--keep` run.

**Not done:** `--status` running the guard, which is P03's drive.mjs half
and unit C. A probe of the foreign server before the boot, which would save
the boot a refused run costs: the tree is in the page, so the page has to
load.

## Every drive.mjs boot runs the guard, and a page between invocations is at no rig's point (7 Nov 2026)

P03's drive.mjs half, the second wave's third unit, stacked on #191. After
every boot, attach and `--reload`, `enter` in `scripts/drivePage.mjs` runs
the boot ladder, then the served-tree check on its own, so its refusal keeps
the remedy unit B gave it, then `assertOperatingPoint`, kind `webgpu`, or
`shell` under `--document`. A refusal exits 1 before any step. The record is
one narrated line, the `operatingPoint` of `--json` and each `--reload`
step's `point`. `--status` reads it again through the same guard.
`docs/agents/driving.md` § "The operating point" is the working account.

**Chrome drops an invocation's emulation when its socket closes.** Between
invocations the rig's page sits at the window's own size and ratio. On the
Mac mini's display that was 1600×933 at DPR 2 for a page booted at 1600×900
at 1, and the app's canvas was 1600×933, still at ratio 1. The first
`--status`, which read the page as it stood, would have held it against
3200×1866 and refused every webgpu rig. A warm attach sets 1600×900 back,
and the canvas follows a frame or two later, so a guard that reads at once
races the resize. The guard now waits two animation frames, capped at a
second, before it reads a buffer, and not for a document, whose scripts may
be off. `--status` sets focus emulation and the window the session recorded
before it reads. The session records the kind, the tree and the window only
once a page has passed: written before the guard, a refused `--tree` became
what `--status` held the page to.

**The stale buffer the guard is for did not reproduce on Chrome 157.** A
page booted at 1440×900 at DPR 2 and attached warm at DPR 1 drew 1440×900,
so the app's ratio followed the emulated change while focus emulation ran.
A buffer set behind the app with `renderer.setPixelRatio(2)` was put back to
1600×900 by R3F at the next invocation, because the window changes size
between invocations. Trap 5's remount, 3200×1800 for 1600×900 at DPR 1, is
therefore refused in the unit cases and was not produced in the browser.
The ratio did not follow when the emulation was dropped with the window
occluded, which is the 1600×933 above.

**Two refusals were narrowed so a legitimate rig passes.** A page that names
no picture is refused, unless it also answers no `ir.build()`: `engine.picture`
landed on 11 Oct 2026 (#129), a month before `ir.build()`, so such a page is
a baseline from before both, and refusing it refuses every
`presets:compare --base` at that age. The record's `expectedBuffer` is null
there and the line says `unchecked`. A page the guard finds with nothing
booted in it is booted once more, unforced, and refused the second time,
because a fresh Vite's dependency reload can land in the ladder's cover
loop, whose probe reads a page it cannot evaluate as booted. None of the
runs below printed that re-entry, so it rests on its unit case.

**Checked on the Mac mini** (Mac18,5, M6, Chrome 157.0.8103.39), display
probably asleep and thermal state not read, so no time or pixel figure here
is a measurement. Against this worktree's `pnpm dev:client`, at the build
`43d0c10d` it stamped: the default URL, `--preset earthrise` and
`--preset far-shore` passed at apple/metal-3 on webgpu, 1600×900 for
1600×900 at DPR 1, system sol, sol and generated, served from this tree.
1440×900 at DPR 2 passed at 2880×1800. No bundled preset carries a picture,
so none has a supersampling factor above 1; earthrise with
`--query picture=supersample:native` passed at 3200×1800, supersampled ×2.
`--color-profile srgb` recorded `dynamicRangeHigh` false and proceeded; the
display-profile runs read false on this display too. A `--keep-storage`
attach passed, a `--reload` step carried its own point in `--json`, and
`--status` printed the line and the full record and exited 0. `--tree`
naming the main checkout was refused, exit 1, with no step run. A session
edited to record 156.0.7999.10 warned of the change, proceeded, and recorded
the running version. `--no-javascript` passed as `shell`. The first boot
against the cold server failed with "renderer never became ready" after
Vite's two dependency reloads, before the guard ran, as the entry above
found; the second boot came up.

**The review's six findings: five defects fixed with a test each, and one
cause the measurement contradicted.** `--status` set the session's window
on the page and closed its socket with no check for a live invocation, and
Chromium's `EmulationHandler::Disable` clears the shared main-frame widget's
device emulation for every session, so a `--status` beside a cast dropped
it to the window's own 1600×933 at DPR 2 mid-run. Each invocation now lists
itself in the session, pid and start time, until it exits, and `--status`
touches nothing while one is live. The guard also holds the page's viewport
and ratio to `--width`, `--height` and `--dpr`, compared as float32 because
Chrome reads 1.05 back as 1.0499999523162842: a dropped page whose app ratio
followed drew 3200×1866 and passed the buffer rule. Chrome's version was
recorded before the boot, so a first run that failed at boot consumed the
warning; it is now written with the point, once a page passes, by
`enterSession`. `--status` printed nothing until a page that might be stalled
answered, for up to the socket's 120 s; it now prints the rig first and gives
the page 5 s. `enter` warned twice when it booted the page again; it now says
each warning once per entry, because holding the second read against the
version just read loses the warning when the first read dies before the
operating point. Trap 5 in `driving.md` gave the remount's buffer a cause the
DPR-2-to-1 attach above contradicts; it now states the buffer and points
here. On the Mac mini at `0dcd5689`, the eight checks above passed again with
the same results, after a first cold boot that failed before the guard and
recorded no version. A session edited to record 156.0.7999.10 kept it
through a run refused for its `--tree`, then warned once and recorded 157 on
the next. A `sleep` listed as a driver made `--status` read nothing and name
its pid, and once it exited `--status` read the page. Two `drive.mjs`
invocations on one rig at once were not run, because two GPU commands may
not overlap on this machine; the observer case rests on its unit case.

**Not done:** the version record goes with the session at `--down`, so a
Chrome that updated between a `--down` and the next launch is not warned
about. A record that outlives the session would catch it.

## A cold dev server's own reload is the document that boots, and the ladder refused it (7 Nov 2026)

Every unit of the second wave reported the first boot against a fresh dev
server failing with "renderer never became ready", eleven times in all, on
5173, 5185 and compare's base on 5184, and called it a cold-Vite defect older
than the wave. It was the first wave's. C4 made renderer mode wait, as document
mode already did, for the frame tree to hold the loader `Page.navigate`
returned, so a booted page being left could not answer `booted` for the page
being entered. A fresh Vite pre-bundles what the first load imports and
reloads the page on its own: on the Mac mini at `b37f7fb`, "optimized
dependencies changed. reloading" at 3 s and again at 7 s into the boot. The
document that boots is the reload's, with a loader that is neither the page
left nor the navigation's, so the check never matched and the ladder ran
out its 200 polls. G1, on `830c243` before C4, crossed the same two reloads
and booted, because renderer mode then took any document as committed.

The ladder now reads the frame's loader before it navigates and takes the
commit as any other loader, or the navigation's own. A frame tree that
cannot be read beforehand leaves the navigation's loader as the only sign.
Matching only "not the old loader" was not enough for the scripted Chrome
in `drivePage.test.mjs`, which reports one loader throughout, so the
equality stays. The new case boots through a third loader in renderer and
document mode, and both failed "never became ready" against the old check.

On the Mac mini at `b37f7fb` with this change, display state not checked and
no thermal warning recorded by `pmset`: with this worktree's `.vite` cache moved
aside and `pnpm dev:client` started fresh, the first `drive.mjs` boot passed.
It crossed both reloads, settled on the reloaded document (navigation type
`reload`), passed the guard at 1600×900 at DPR 1 and was ready in 11.1 s.
`pnpm presets:compare earthrise --base HEAD`, with no `--keep`, built a fresh
base worktree, photographed both trees on their first boots, read 0 px over
3% and exited 0 in 72 s. Its base worktree was removed afterward.
`capture.mjs`'s `--wait 4000` warm-up stays: it covers a reload that lands
after the boot.

A warm attach now carries the guard's read and its two frames. Five
`--keep-storage --js "ir.summary()"` invocations on the same rig, Mac mini at
`a5da726` with no thermal warning recorded, took 679 ms for the first after
the boot and 216–234 ms for the other four, wall clock per invocation, against
26 ms for a bare `node -e 0`. The driver's header and the skill said 80 ms
and about 0.1 s; they say about 0.2 s now.

## The rig's three decisions are an ADR, and a new GPU runner takes the lock (7 Nov 2026)

The lock, the guard and the served tree landed in the second wave, and Rule 47
moves a landed phase's decisions out of its plan:
[ADR-0062](docs/adr/0062-one-gpu-lock-for-every-job-and-a-rig-held-to-its-point-and-tree.md)
records them with the alternatives they beat, and the Playwright plan's P01,
P03 and X3 sections keep only the work that remains. The lock is also an
invariant an agent can break without reading the plan, by writing a GPU runner
that never takes it, so it is Rule 68 in `AGENTS.md` and
`docs/agents/invariants.md`; `.claude/rules/browser.md` carries the refusal's
half. An advisory `flock` is the obvious alternative and does not fit: the lock
must outlive the invocation that launched the rig's Chrome, and Node 26.13's
`fs`, `fs/promises` and `FileHandle` expose no lock call at all.

One trade is Jon's to confirm. Codex's workspace-write sandbox cannot write the
lock's home in the clone's `.git`, and #188 keeps the home and documents the
remedy, full access or a profile that grants write on `<clone>/.git`, rather
than moving the lock out of `.git`.

## The tour keeps pacing itself (8 Nov 2026)

Phase 1 of `design/plans/the-guide.md`: findings 5 to 9 of the November
council. [ADR-0042](docs/adr/0042-the-guide-speaks-in-one-voice.md) holds
the rules under "the browser starts backend work" and "a meter that cannot
hear", [ADR-0041](docs/adr/0041-the-guide-requests-the-view.md) the move's
deadline and the host-reported takeover. What the plan's fixes got wrong, and
what the tests taught.

**A held prompt beats a queued one.** The plan's fix for the lost linger was
to keep retrying `start()` the way the deferred arrival does. The deferred
arrival's note is already on the wire when it is deferred, which is why the
backend read "continue the tour" inside the visitor's question. The runtime
holds the prompt's _text_ and sends it only at a tick the loop can start on,
so a prompt a question overtakes was never sent. The resume prompt and the
failed-arrival prompt use the same hold; the arrival failure prompts rather
than merely queues, because a note the next response reads is a tour that
waits for the visitor to speak, which is the stall this phase removes.

**The sub-floor rule is keyed to the last reading, not to the arming.** The
first draft required one sub-floor sample _after_ the beat was armed. The
runtime samples the level before it arms the beat in the same tick, so a
narration that began on the next tick was taken for the filler and every
beat in the runtime suite read silent at 8 s. The clock remembers whether
its most recent sample was loud: a voice sounding then must break once; one
already quiet is heard from its next word.

**The voice's delegation is the cue to stand down, not the backend's
response.** A quiet prompt held through the visitor's question has to be
dropped when they ask for something. The loop reports a delegation on
`session.delegation.created`, the voice's own event, and a test that modeled
the question as a bare backend response kept the prompt and sent it after
the answer. The fake carries the event; the test emits it.

**The off-screen rig now holds instead of advancing.** With no audio
pipeline a rig session's meter is not `ok`, so the tour holds at its first
linger rather than falling back to the clock's start timeout.
`ir.guideStatus().meter` says so, and `docs/roadmap.md` says the listen is
with the window on screen.

## The transport survives what it can (8 Nov 2026)

Phase 2 of `design/plans/the-guide.md`: findings 10 to 14 of the November
council. [ADR-0042](docs/adr/0042-the-guide-speaks-in-one-voice.md) holds
the rule under "the transport survives what it can". What the plan's fixes
got wrong, and what the tests taught.

**There is no ICE restart to attempt.** The plan asked for `restartIce()`
inside the grace. An ICE restart is a new offer and answer, the Worker
exchanges one SDP at session creation, and the Live API has no renegotiation
route. `disconnected` returns to `connected` by itself once packets flow,
which is what the 10 s grace waits for.

**The verbs no longer throw out of the tick; the host can.** Finding 11
named `note`, `answer`, `respond` and `ask` as the throwers; phase 0's
`#try` reports a failed send instead. What can still throw under a tick is a
host read, an analyser on a closed context, so the guard stays and its test
patches the fake's level.

**A beat the gap interrupted is listened for again.** Not sampling the clock
during the grace holds a linger, and on recovery the first sample would have
read the whole gap as the quiet after the last word and prompted the next
stop at once; the runtime cancels the beat and holds the linger until the
meter hears speech begin, or the start timeout says the narration is over.

**Resume follows the capture.** `channel.mute(false)` awaited nothing and
sent the unmute at once, and two runtime tests read "listening"
synchronously after `resume()`, which was the defect in test form. The
fake's unmute settles a microtask later so a test can see paused while the
capture is coming.

## A pushed branch is merged up to date, and the working card is imported (10 Nov 2026)

Two places where the instructions a session loads here contradicted the ones
above them. Both were found by reading one session's context from the outside
in, on the Mac mini.

**No push is forced.** `branching.md`, `working.md`, `/ship` and `/parallel`
each ended a rebase of a pushed branch in `git push --force-with-lease` and
called it the ordinary end of a rebase. The user-level settings on the
machines this is built on deny every `git push --force*` in every permission
mode, so that step could only stall, and the rule above it says to merge the
base in instead. The four now agree: rebase until the first push, then
`git merge origin/main` and an ordinary push. The earlier entry "Rebase, never
merge" reasoned that a merge commit cannot land on a branch with
`required_linear_history`. That is true of `main` and says nothing about a
pull request's branch, because the squash collapses the branch into the one
commit that lands. `/ship` gains `git merge origin/main` in its allowed tools
so it still asks nothing. The project's own deny matcher is unchanged at
`git push -f`; the wider refusal is the user's.

**`AGENTS.md` is imported, not linked.** `CLAUDE.md` opened by telling the
reader to read `AGENTS.md` first. With a `CLAUDE.md` present Claude Code does
not load `AGENTS.md`, so a session held the 68 invariant lines only if it
obeyed that sentence, and then as a 12 KB tool result. `CLAUDE.md` now opens
with `@AGENTS.md`, the shape T3 Code's own repository uses, and the card is in
context from the first turn.

**Fan-out in a T3 Code thread is `delegate_task`.** `/parallel` named only
Claude Code's `Agent(isolation: "worktree")`, while T3 makes a child's
checkout itself. The skill now sends a T3 thread to `delegate_task` with
`isolation: "worktree"` and keeps one brief for both.

**The Dev action stops when its thread settles.** `pnpm dev` binds 5173 and
8787 by name, so a server left running in a finished thread's worktree holds
both ports against every other worktree. `t3.json` marks the action
`stopOnSettle`. T3 does not read actions live from `t3.json`: the change takes
effect when the action is imported again under Settings → Projects.

## The weather's frame is measured on the Mac mini, and its four choices are made (10 Nov 2026)

Phase 0 of [the weather plan](design/plans/the-weather.md) built every cloud
pass in its final place behind `?clouds=1`, drawing a placeholder field, with
every candidate for four choices in the tree at once. Two campaigns on the Mac
mini (Mac18,5, Apple M6, 32 GB; Chrome 157.0.8103.40; production build;
1920×1080 and 2880×1800) measured them by rules fixed in
[the design](design/plans/weather/phase0/design.md) §8.7 before any figure
existed, and five commits then deleted the losers: 6,822 lines out and 1,718
in, from `99fa5fe2` to `d03b8420`. Four records hold the result.
[ADR-0063](docs/adr/0063-the-weather-draws-between-a-scene-pass-under-the-clouds-and-one-over-them.md)
is the frame and the composite,
[ADR-0064](docs/adr/0064-the-clouds-march-the-field-and-the-suns-depth-is-a-grid-summed-through-the-volume.md)
the march, the sun's depth and the far field,
[ADR-0065](docs/adr/0065-a-scene-unit-is-the-sun-above-the-air-and-the-sensors-white-is-half-a-stop-under-it.md)
the scene unit and
[ADR-0066](docs/adr/0066-the-droplets-phase-is-lorenz-mie-at-one-narrow-width-generated-offline.md)
the droplets' phase table. The plan lost its decided sections and cites them,
and the OVER layer is Rule 69.

**What the campaigns found that the plan did not expect.** Campaign 1 ran at
`8a01d311`, 78 A/B rows in 78 minutes, a sweep and 18 image comparisons, every
counted row on a quiet machine.

- **The bake is not the lever.** The plan called a baked local volume "likely
  the largest lever". It is 0.8 to 1.5 ms cheaper than marching the field
  under a clear sky and 0.3 to 1.0 ms dearer with cloud in view, and it draws a
  broken-cloud horizon 6.3 to 6.9% from the field's against a gate of 3%. The
  volume stays only because the sun's grid sums through it.
- **The second scene pass is campaign 1's largest cloud cost:** 1.5 to
  2.1 ms at 1080p and 3.9 to 5.1 at Retina, where the plan budgeted 0.3 for
  the composite and the split together. A break of the scene pass with nothing
  drawn in it costs 1.0 and 2.4 ms. The trace costs less at Retina than at
  1080p, because it follows the CSS axes.
- **A fetch is cheap and a step is not.** At constant work the base noise
  fetches at 1.2 × 10¹¹ a second, R8 and RGBA8 alike, and a step's own
  arithmetic costs 2.5 to 2.7 times one more fetch.
- **Both far fields let through about half again the light of the fine
  march** over broken cumulus (0.306 and 0.309 against 0.207), and nearly ten
  times on a grazing ray at sunset. The atlas won by the rule, on one case of
  four and four cloudy bins. The working hypothesis is that the far march
  mixes cover once a 24 to 39 km texel where the fine march mixes once a cell;
  nothing has tested it.
- **The grid makes a reset frame 19.7 ms.** It is rebuilt whole in one frame
  on a cut, on a scrub, and whenever the sun turns 0.05°.

The clouds are over the plan's budget at both sizes. Campaign 2, at
`bbea04da` on the landed defaults, measured the landed frame at 7.12 ms under
cumulus on the ground and 3.03 from orbit at 1080p, against 2.9 and 1.6, and
8.91 and 5.54 at Retina; all 86 of its rows were quiet. Its four taps move the
trace past the second scene pass at 1080p on `ground`, `horizon`, `decks`
and both pairs
(3.72 ms against 1.70 on `ground`); at Retina the second pass is still the
largest. The first frames with the clouds on are a hitch, 50.80 to 66.80 ms at
1080p against a steady 16.7 and 75.00 to 92.50 at Retina against 25.0, the
size of the caches' first build and not shown to be a compile. Declared memory
is 91.62 MB at 1080p and 85.01 at Retina, over the plan's 76. The figures and
their conditions are the ADRs', and the documents are committed under
[`design/plans/weather/phase0/measurements/`](design/plans/weather/phase0/measurements/README.md).

**The rig measured itself twice, and both are worth recognizing.**

- **A campaign's CPU profiles ran at 60 frames a second and the same rows by
  hand at 120.** Every `ir.profile` window of campaign 1 delivered 179 to 182
  frames in 3 s with the clouds off, at both sizes. Two repeats of the
  placement rows, started from a shell at `25df44ab`, ran the 1080p base at
  109 to 120 frames a second. The `sensor` span followed the rate, 6.80 ms
  against 3.05 on one base, and `ir.gpu`'s Δ did not, 0.1 ms across both. The
  cause was not found: a dark display and a detached launch under `caffeinate`
  each present at 115 to 119 Hz when tried alone. What is known is the other
  direction. `caffeinate -u` wakes the display, an unattended mini's session
  is locked, and a lit lock screen over the rig's window presented at 51, 54
  and 68 Hz, unevenly. So a campaign leaves a dark display dark, every row
  records `presentHz`, and a frame-paced figure is compared only at one rate.
- **`ground` stood in a clear cell.** Fair cumulus on far-shore is a hash of
  cells about 80 km across, and the basin stands in a clear one: cloud in
  2.0% of the trace's texels, a clear sky in the still, at every heading
  (1.1 to 4.2% round twelve). The stance moved one degree north along the
  line of equal sun, to 38.8% cloud at the same 37.5°. A scenario named for
  its weather is not evidence the frame holds any: read the cloud mask before
  a batch stands on a stance.
- **The Stop-hook gate's marker belongs to the project directory, not to a
  session.** Any session's Stop claims a marker another left and runs the
  gate, which is a `pnpm` and a `vitest` beside a measurement. During a
  campaign nothing in the worktree may touch a `.ts`, `.mjs` or `.json` file,
  the scratch directory included.

**Tried and rejected.** The alternatives the ADRs name are there. These are
the smaller ones, from
[the packages' reports](design/plans/weather/phase0/package-reports.md):

- **A fixed in-cloud step** takes thousands of steps through a grazing cirrus.
  The step is 0.3 of an optical depth with a floor that grows with distance.
- **Reading the weather cube every step** does not fit the trace's 16 sampled
  textures beside the clipmap, so the clipmap is baked from the cube and the
  march reads the clipmap alone.
- **`tanh` for the depth moments' share.** On the Metal device `tanh` is
  `(e^2y − 1)/(e^2y + 1)`, and past an argument of about 44 that is inf over
  inf: a cloud a kilometer in front of a surface gave a NaN share at every
  pixel. The share is the logistic the same expression equals, its exponent
  held to ±80.
- **One filtered read of a pair of half floats.** The cascades stored their
  front depth as a value and a residual so a linear filter could sum them; on
  this hardware the filtered pair does not sum, and the read became four
  `textureLoad`s. The cascades are gone, and the lesson is the pair's.
- **Lighting a far column through half its own depth,** `e^(−τ/2μ)`. It is
  right to second order while a column is thin and nothing once it is not: a
  cumulus column of τ 30 to 90 passed 10⁻¹⁰ to 10⁻³⁰ of the sun, and every
  cumulus cell seen from orbit was a hole.
- **The sweep, the RGBA8 noise and the curl texture** went with the losers
  once the sweep had been read. The curl itself is folded into the base noise
  at the bake.

**Not measured.** `lightTaps` 4 has no larger rung beside it, so its rule
leaves it unset and 4 ships. `farFootprint` 800 was read on the ground and
inside a cloud and on no orbit stance, and no comparison of the two far
candidates exists at 800 m: campaign 1 scored 400 and 1,600, and the atlas
alone was scored at 800 after the spheres went. `force: 'reset'`, the
immediate regime alone, has no row, and no warp row was recorded. Every figure
is the M6 mini's; the plan's M5 basis is unmeasured.

**The placement is an exception to its rule, not a pass.** §8.7's CPU clause,
as fixed, fires at Retina inside a cloud, where A's `sensor` mean is 1.51,
3.51 and 4.64 ms over B's in the three samples, and on `horizon` at 1080p in
campaign 1's sample, 18 late frames against none. The reading that cleared
both added a condition §8.7 does not state, twice the larger sample standard
deviation, and was fixed after campaign 1's result was in hand; it cleared the
Retina cell by 0.06 ms on samples pooled across two presentation rates, and
on the paired differences' own deviation it does not clear. ADR-0063 keeps A
as the exception §8.7 allows with figures, provisional on the CPU evidence,
and both placements exist at `25df44ab` for phase 1's retake of that cell at
one rate. A rule's reading is fixed before the result it reads. The fine march takes a step's source at
the step's start, so every radiance in the far comparison is against a
reference biased high. And the placeholder's density and light mean nothing:
no image from phase 0 says how a cloud looks.

## The weather's forced rows looked through the moon's lens, and the placement is an exception (10 Nov 2026)

Three council seats reviewed phase 0 of the weather at `51c96da4` and scored
it 7 of 10 each. What they found that the records did not say, and what came
of it.

**Campaign 2's forced rows measured another lens's frame.** The runner serves
every far-shore run of a size from one page, and `pair-moon`, sixth of the
steady rows, stands by a picture with a rise framing, which fits the flight
lens and keeps it. `ir.visit` sets none, so every `cut`, `scrub` and `fly` row
and both `pair-neighbor` rows after it stood where specified and looked
through the moon's lens. The base said so and nobody read it: `ground` at
1080p 5.87 ms steady, 6.92, 7.29 and 7.21 forced; `decks` at Retina 6.97
against 11.24. The four scenarios campaign 2's summary named as two operating
points were these rows, not a moving rate. Every stance now starts from its
preset's picture, and the 40 rows were taken again at `f9746fd3` with the
display dark, `pair-moon` first at each size as the control: `pair-neighbor`
right after it reads a base of 5.88 ms. The costs barely moved. The reset
frame on `horizon` is 20.30 ms at 1080p and 22.14 at Retina, where campaign 2
read 20.61 and 21.78; `pair-neighbor` steady 7.18 and 8.84 against 6.96 and
8.30; the grid's share of a cut 9.11 to 16.82 ms against 10.48 to 16.52. A
base that differs from the same stance's steady base is a stance that is not
the one specified; compare them before reading a forced row.

**The placement's CPU clause fires as fixed.** The reading that cleared it
added a condition §8.7 does not state and was chosen after the result it
read; the build log's entry above says so, and ADR-0063 now keeps A as an
argued exception, provisional on the CPU evidence.

**The landed set has a ladder.** The `choices` campaign at `51c96da4` took
the three ladders on the grid with 4 taps at 800 m. `maxSteps` 192 holds
(0.02% and 0.01% against 256); `farFootprint` 800 is set by Retina, 7.23%
from 400, with 200 passing at 1080p; `lightTaps` 2 against 4 is 1.03% and
1.13%, and 4 has no rung above it, so the rule leaves it unset and 4 ships.
The far comparison now scores the atlas at 800 m, alone: the spheres were
gone before it could.

**Two runner defects, one composite defect.** A row refused, empty or taken
on an unsettled scene finished its run; it no longer does, and over every
document on the mini the new check rejects no quoted figure and four rows on
a scene still building, one of them campaign 1's B row on `orbit` at 1080p,
in no cell the placement's rule fired in. And a cloud frame that threw
composited stale cloud; the composite is now inert on such a frame.

**Declared, not fixed: what phase 1 inherits.** Under the game's own warp at
60 Hz every frame from 100× up is a jump and rebuilds the grid whole; the
knots mean the first four clipmap columns on the real field; the drift is
built in the eye's tangent basis, so the field depends on the eye; the far
atlas filters log τ against clear texels' zero; the motion reset has no floor
near a layer's boundary; the grid's window ends in a hard edge; the step-start
bias reaches +52% at 8 km and more at the far handover; and the three accuracy
instruments assert only finiteness. Every figure is the M6 mini's, and the
plan's M5 basis is unmeasured. The weather README lists each.

## Takram's clouds draw in our scene unmodified, and three of their presets do not compile on a first frame (14 Nov 2026)

A spike, on `spike/takram-clouds`, to answer one question: whether takram's
volumetric clouds can draw here through the unofficial WebGPU port as it ships,
or need a fork. They draw. `three-clouds-webgpu` 0.1.0-alpha.6 runs on three
0.185.1 with no change to it, behind `?clouds=takram`, in the slot ADR-0063
gives the native composite: the port's resolved layer is the first opaque of
the scene pass over the clouds, against our depth, so the planet, the ground
and the sea are ours and an object marked over the clouds still draws over
them. alpha.8 on three 0.187 was not tried. No ADR records this: the choice
between the two renderers is not made.

**The adapter is four modules and no shader.** The port draws over a WGS84
ellipsoid in ECEF and takes the scene through one matrix. `takramFrame.ts`
stands a point of the body's datum on Earth's equator and keeps the eye's true
height, heading and sun; `takramDepth.ts` copies the scene's 4× MSAA depth to
one sample, because the port samples depth by uv; `takramClouds.ts` builds the
pass and takram's atmosphere; `takramTunables.ts` is the port's 174 tunables
and five presets as a table, written through `engine.takram`. The port's
luminance is scaled by arithmetic: an albedo-one surface under its sun is its
illuminance over π, which is one scene unit (ADR-0065).

**What it costs.** The whole frame with the clouds on less the same page with
them off, on G1, on the Mac mini (M6), production build `28903d80`, one fresh
page a row, `ir.gpu(135)` taken three times and the least kept, three pairs
and their median, thermal pressure 0 throughout. The frame without clouds is
5.2 ms at 1920 × 1080 and 11.9 ms at 2880 × 1800.

| Row                               | 1920 × 1080 | 2880 × 1800 |
| --------------------------------- | ----------- | ----------- |
| The native renderer               | 7.87 ms     | 8.86 ms     |
| Takram `lowEnd`                   | 2.49        | 5.63        |
| Takram `low`                      | 4.50        | 7.10        |
| Takram `medium`                   | 10.22       | 16.39       |
| Takram `high`                     | 19.82       | 26.60       |
| Takram `ultra`                    | 54.89       | 70.12       |
| `high`, no layer casting a shadow | 8.82        | 15.72       |
| `high`, `shadow.maxFar` 200 km    | 9.10        | 16.61       |
| `high`, `lightShafts` off         | 19.46       | not taken   |
| `high`, `temporalUpscale` off     | 55.11       | not taken   |

The native row agrees with the weather's own `ground` row, 7.82 ms. Takram
marches a quarter of the buffer on each axis and resolves at the whole of it,
720 × 450 into 2880 × 1800, where the native trace is 360 × 225 into 720 × 450.
`ultra` reads 60.1 ms right after the clouds go off and on and 64.1 ms held
on; the table's is the first.

**The port fits its shadow maps to the camera's far plane, and ours is
10¹⁰ m.** `shadow.maxFar` is null in every preset, which means the far plane
times `farScale`. Fitted to that, the cascades' texels span thousands of
kilometers: the clouds barely shadow themselves, and the pass is more than
half of `high`. At `shadow.maxFar` 200,000 the bases darken and the frame
costs 9.10 ms in place of 19.82.

**Five things that must not come back.**

- **The port's composite samples at the mesh's own uv, and is written for
  three's `QuadMesh`,** whose v is 0 at the top of the screen. A
  `PlaneGeometry`'s is 1 there, and the first frame drew the sky's clouds on
  the ground.
- **`low`, `medium` and `lowEnd` do not compile on a first frame.** They turn
  `accurateSunSkyLight` off, and on three 0.185 that graph fails with
  `Member "bottomRadius" not found in struct "AtmosphereParameters"`, at boot
  and on the first frame after the clouds were off alike. Rebuilt on the
  frame after one the port drew, it compiles. Nothing fails in the picture:
  the march's pipeline is refused and the frame costs less than the preset's.
  `high` read 15.66 ms after two refused presets in one page, where a fresh
  page reads 19.82. The first cost table was taken in that state
  and is void. A setting is now written only after a frame the port drew, and
  a cost row is refused when the console holds a `THREE.TSL` error. The cause
  is not found.
- **A setting changed after a run of back-to-back `ir.gpu` frames can leave
  the port's shadow program stale.** With no layer casting, the shadow pass
  cost 4.6 ms a frame after such a run and 0.3 ms on a fresh page. Each cost
  row is its own page, with its settings applied before any read.
- **A lazy chunk that shares a module with the page re-partitions it.** The
  takram chunk imported `cloudsServed`, the bundler split the procedural hash
  out beside it, and `index.html` loaded 59 chunks where
  `check-site-chunks.mjs` says 58. `App` hands the function in.
- **pnpm refuses a tarball URL below the direct dependencies**
  (`ERR_PNPM_EXOTIC_SUBDEP`). The geospatial fork build is the atmosphere's
  dependency, so it is vendored as a file, one of the policy's trusted
  sources, with its MIT text beside it.

**What the port does not do here.** From 400 km it draws almost nothing: its
march ends at `maxRayDistance`, 200 km, so the native far atlas stays for
orbit. Its weather is a 512² map tiled a hundred times round the globe, and
at G1's place its texels show as square-footprint cells 400 to 800 m across.
The light on a cloud and the haze in front of it are takram's Earth's, so the
far clouds meet our horizon in another color. No cloud shadows the ground or
the sea, though `cloudShadowAt` answers the sun's transmittance at any point.
A cloud writes no motion vector. The port has no compile-ahead, and with
`high` drawing during boot the cover lifts 34 s after the page attaches at
1920 × 1080, and not within 90 s at `ultra`. Under a slow turn its temporal
upscale shows grain.

## The cloud renderer is takram's, its adapter is `clouds*.ts`, and a cost is read after the page's own loop has turned (16 Nov 2026)

The spike of 14 Nov merged into `the-weather` (#212), and the renderer it
proved is the one the game goes forward with:
[the clouds](design/plans/the-clouds.md) is its plan, and
[the weather](design/plans/the-weather.md) no longer designs a march. No ADR
records it yet; the plan's phase C writes it, when `?clouds=1` builds this
renderer.

**The adapter carries no upstream's name.** The 14 Nov entry's
`takramClouds.ts`, `takramFrame.ts`, `takramDepth.ts` and `takramTunables.ts`
are `clouds.ts`, `cloudsFrame.ts`, `cloudsDepth.ts` and `cloudsTunables.ts`,
and `engine.takram` is `engine.cloudTunables`. The stem is plural because the
native march's `cloudFrame.ts` and `cloudDepth.ts` still stand beside them.
`?clouds=takram` is still the selector.

**A review of the spike found fifteen defects, and three of them must not come
back.**

- **What the page holds for "the" cloud context is held for each context.** A
  picture change builds the next chain beside the one still drawing. The
  settings store followed the newest context while the old chain's frames
  flushed into it, so a context that had drawn nothing was written `low`
  because another chain drew: the first-frame compile failure the store exists
  to prevent. Each followed context carries what it is owed.
- **A write is what changed.** The port's setters clear its history and
  rebuild its graph on a change of value. Writing the preset beside every
  tunable turned a held `temporalUpscale: false` on and off, two rebuilds for
  one uniform.
- **A write the port refuses is refused where the caller is.** Thrown from the
  flush it took the frame, and every later frame that owed a write.

**What the fixes measured,** on the Mac mini's production build of `a0c731d0`,
G1 at 1920 × 1080, one page:

| State                                           | Whole frame |
| ----------------------------------------------- | ----------- |
| `high`                                          | 25.01 ms    |
| `preset('low')`, sixty page frames, read        | 12.36       |
| `preset('high')` again, sixty page frames, read | 24.93       |
| `preset('high')` again, read with no page frame | 21.94       |
| Both layers' `shadow` off after boot            | 24.98       |
| `shadow.maxFar` 200 km                          | 14.82       |
| A fresh page at `?clouds=takram:low`            | 9.61        |

- **A figure is read after the page's own loop has turned.** Read straight
  after back-to-back `ir.gpu` frames, the march is rebuilt and the shadow
  atlas keeps the last preset's 256² until three's own frame turns. The
  composite node now updates once a render call, as the pass does, and that
  is half the cure. This is the "stale shadow program" of 14 Nov, bounded: it
  does not happen in play, where every frame is three's.
- **A layer's `shadow` flag is a uniform.** Set false after boot it costs
  nothing less, where a page that set it before its first read costs 14.0 ms:
  the mask changes at once and the atlas's cost follows only the next graph
  rebuild.
- **`low` reached from `high` is not `low` from boot,** 12.36 ms against
  9.61. Not explained. The settings panel is not shipped until a preset costs
  the same by any path.

**Four findings stand.** `jitterFrame` pins the port's interleave with its
jitter, because the port has one counter for both. `context.time` wraps at a
day. The sky table still bakes under this renderer with no reader. The
served-body rule, the sun and the blend stay copied in the adapter, which is
what keeps the page at 58 chunks.

**What else changed hands.** [The frame](design/plans/the-frame.md) sorts
Ben Houston's posts on three.js's WebGPU renderer by where each lands here.
Two of its findings are about this tree as it stands: a hull has no
environment to reflect, only the star, an ambient term and a fill light; and
three 0.185.1's bump node normalizes its position derivatives, so `bumpMap`
changes relief with camera distance and is not to be used before the fix.
The port's releases from alpha.7 require three 0.187.

## A second face loses the warm target during a canvas rebuild (17 Nov 2026)

The output-range and volumetric clouds switches rebuild the renderer. The
replacement can start warming the landing effects before the sensor installs
its cloud providers. Three r185 queues two draws for each two-sided transparent
mesh. The second runs after a yield, with the warm target restored and a
different shader cache key because the providers changed. The entry sheath and
pad dust each produced one fragment output for a pipeline with three color
attachments. Dawn refused both at attachment 1 and the validation handler
retired the replacement device.

The texture exception came after that retirement. On the output switch the
trace caught a surface map and an air lookup table initialized twice against the
same backend. With G1 held, the uncaught exception came from the port's pending
transmittance compute. Three's renderer disposal clears the texture manager's
records while the backend still marks the textures initialized. A change to the
page's baked cloud texture cache only changes which inputs a new chain binds.

The scene warm-up asks three to queue each two-sided transparent item once
during its synchronous compile walk. The live scene still draws both faces.
The physical GPU regression changes the context midway through one mesh's
compile and records the same missing-output rejection with the two-draw walk.

A quick off–on–off–on run also reached the port's pending transmittance
compute with both its context and its renderer disposed, even with the two
pipelines fixed. The port defers texture disposal until its idle slices finish.
The adapter ends the iterator before its next dispatch when the chain retires,
so the port's cleanup still runs. The GPU regression counts four compute
pipelines after disposal with the original iterator and zero with cancellation.

**The single pass is a clouds page's, and the page says so before its
renderer exists.** A page without clouds warms as `main` does, both faces
queued. The canvas factory sets the flag as it is invoked
(`render/cloudBuild.ts`). A mark set once the cloud load landed came too
late: the preload is keyed on the renderer's output, which `onReady`
publishes inside the factory, so on a cold cache it warmed the ring and the
sheath on an unmarked renderer while the textures were still arriving.

**In dev, the first cloud load of a session reloads the page.** Vite finds
`three-clouds-webgpu` and `@takram/three-atmosphere/webgpu` at the first
`import()`, re-optimizes, and reloads, so a picture taken with `ir.preset`
and no URL comes back as the planetarium's default, Earth, where the clouds
serve nothing. That was the view that "came back on Earth" after a toggle.
The production build pre-bundles both: on `pnpm preview`, a cold first
toggle keeps G1 and draws its clouds.

**No warm-up here reaches a two-sided transparent mesh's two faces.** After a
warm compile, the chain's first frame builds both face pipelines and its quad,
three in all, with the single-pass warm-up, with the both-faces queue `main`
has, and with a compile call per face. The fix loses nothing `main` had;
`sensor.gpu.test.ts` holds the count at three so it cannot grow unseen.

**What the setting leaves alone, measured on the Mac mini at 1600 × 900.**
With the setting off and no `?clouds=`, `pnpm presets:compare --all --base
origin/main` moves 0 px on all thirteen presets at `76e0537d`, the peak
per-pixel difference 3 of 255. With the clouds on, Mars's air checks draw the
air the page draws with them off: the limb from 400 km is 0 px apart; on the
ground at dusk the clouds-on frame is 0.67% RMSE from a clouds-off boot, where
two clouds-off boots are 6.7% apart, the auto exposure settling at a different
level on one of them.

## three r187 under the clouds' port: four presets compile on their own first frame, and the cover lifts in 14 s (25 Nov 2026)

The renderer is three 0.187.0 with upstream's `compileAsync` rewrite patched
in, and the cloud port is 0.1.0-alpha.9 on fork release 8
([ADR-0075](docs/adr/0075-three-r187.md)). What the clouds plan's phase B
asked to be taken again, on the Mac mini (Mac18,5, Apple M6), the production
build of `00ab9437` served by `astro preview`, Chrome, WebGPU, cornerstone
`weather-g1-fair`:

**The cost table.** The whole frame with the clouds on less the same page with
them off, `ir.gpu(135)` read three times and the least kept, sixty page frames
between a toggle and its reads, three pairs a row and their median, one fresh
page a row, the preset written after a page built at `high`, thermal pressure
0 throughout. The r185 columns are the 14 Nov entry's.

| Row                               | 1080p, r185 | 1080p, r187 | 2880 × 1800, r185 | 2880 × 1800, r187 |
| --------------------------------- | ----------- | ----------- | ----------------- | ----------------- |
| The frame without clouds          | 5.2 ms      | 5.14 ms     | 11.9 ms           | 11.73 ms          |
| The native renderer               | 7.87        | 5.43        | 8.86              | 7.06              |
| `lowEnd`                          | 2.49        | 2.62        | 5.63              | 5.58              |
| `low`                             | 4.50        | 7.13        | 7.10              | 7.18              |
| `medium`                          | 10.22       | 11.27       | 16.39             | 15.93             |
| `high`                            | 19.82       | 19.93       | 26.60             | 28.13             |
| `ultra`                           | 54.89       | 54.60       | 70.12             | 62.14             |
| `high`, no layer casting a shadow | 8.82        | 19.21       | 15.72             | 15.39             |
| `high`, `shadow.maxFar` 200 km    | 9.10        | 9.53        | 16.61             | 16.28             |

Each pair's spread is under 0.3 ms but `low` at 2880 × 1800 (0.7). The 1080p
`medium` and `high` rows are a second take: the first ran beside a typecheck,
load 5, and read 11.22 and 19.68. The no-shadow row at 1080p reads 19.55 and
19.21 on two fresh pages, so on r187 turning both layers' shadows off after
the page drew `high` saves nothing at 1080p where it saves 12.7 ms at
2880 × 1800. That is §5.5's "the shadow pass's cost follows the flag only at
the next graph rebuild", and the row is a measurement of that defect, not of
the shadow. `low` set after `high` is the same defect's: built at `low` from
its first frame the page reads 9.47 ms whole, 4.33 over the frame without.

**The first-frame compile.** `?clouds=takram:<preset>` builds the port at
that preset from its first frame. On r185 `low`, `medium` and `lowEnd` failed
there with `Member "bottomRadius" not found in struct
"AtmosphereParameters"`. On r187 all five build and draw with no
`THREE.TSL`, pipeline or shader-module error in the console, and the clouds
are on the plate. Navigation to first light is 4.25 s at `lowEnd`, 4.04 at
`low`, 4.24 at `medium` and 14.9 at `high`, where r185 lifted the cover 34 s
after attach; `ultra`, which did not lift within 90 s on r185, is ready at
13.6 s. The warm-up's clouds step is 80 ms below `high` and 2.0 s at it.

**The slow turn.** The head turning 2.4° a second of wall clock through
`ir.aim`, `--cast 300`: 32.6 fps at 1080p and 29.1 fps at 2880 × 1800, no
isolated frame in either, and both under the rig's 40 fps, so neither is an
all-clear. The r185 cast read 38.4. A cast frame is downscaled to 1280 px,
where a dot every four pixels cannot show, so the grain is judged on a
2880 × 1800 still taken mid-turn at 1:1: no grid of dots, and a few isolated
bright texels in clear sky.

## The cloud layer is an input to the composite program (26 Nov 2026)

A genuinely cold low preset on three r187 failed with
`Member "bottomRadius" not found in struct "AtmosphereParameters"`.
The 25 Nov run built high and applied low on a later frame. Registering
the parameter structure in each shader stage that builds it fixes the
cold path. A fresh renderer per preset now exercises all five on Metal.

The second failure looked like a performance improvement. High reached
from low cost 10.04 ms against 14.38 ms from boot. The TSL callback
captured the cloud layer, so three could reuse the first preset's program.
Passing the layer as a function input made the material's key change with
the graph. The following figures are whole-frame milliseconds at G1 on the
M6 mini, Chrome 158 WebGPU, SDR, production assets. Each row keeps the
least of three `ir.gpu(135)` reads. The 1080p switch and return each had
60 page frames to settle. Thermal pressure read zero before and after.

| Preset  | Cold 1920 × 1080 | After round trip | Cold 2880 × 1800 |
| ------- | ---------------: | ---------------: | ---------------: |
| Off     |             5.03 |                — |            11.63 |
| Minimum |             7.42 |             7.51 |            17.15 |
| Low     |             8.80 |             8.88 |            17.83 |
| Medium  |            12.50 |            12.57 |            25.03 |
| High    |            14.46 |            14.58 |            25.84 |
| Ultra   |            17.98 |            18.13 |            32.25 |

High went through low. The other four went through high. At high the two
casting layers turned off together took the frame from 14.42 to 13.62 ms
and back to 14.49 when restored. The port's graph version advanced on
both writes. At the same preset, depth, march, resolve, history and
shadow targets totaled 102,925,824 bytes at 1080p and 219,565,824 bytes
at 2880 × 1800. These figures exclude lookup tables, downloaded noise and
driver allocation overhead. The 175 tunables and five quality presets
remain available to the author. [ADR-0076](docs/adr/0076-the-webgpu-cloud-renderer-is-takrams-port.md)

At 2880 × 1800, G1's cloud history was ready 13.37 s after navigation.
The cover lifted at 20.67 s. G3 settled at 14.02 s and reached first light at
22.76 s. In the first six takes, G1, G3 and G5 photographed the cover even
though their body, history and luminance were correct. The weather capture
waits for `ir.status().boot` to reach `booted` before settling, and checks
the phase again on the read kept with the plate. All six replacement PNGs
show the scene on production build `377787ae`. [Capture ledger](design/plans/weather/phase1/measurements/clouds-c-2026-11-26.json)

## The port's clouds stand in the served body's air, and takram's table misses 100 m of it (28 Nov 2026)

The port lit and hazed every cloud through takram's Earth, Bruneton's
parameters: an aerosol column of 0.005 against ADR-0056's measured 0.12. At
G1, at 1440 × 900 on the dev build, the cloud band just over the horizon read
(165, 176, 214) over a ground horizon of (197, 203, 224); built from the
recipe the ground's tables hold, it reads (190, 187, 205). On
`P21w_9_3_d/b:1`, whose aerosol is 0.4 deep and orange, the clouds drew white
and blue under Earth's sky and now draw orange.
[ADR-0077](docs/adr/0077-the-port-draws-a-cloud-through-the-served-bodys-own-air.md)

Our density fades to zero at the ceiling and takram's cannot, so the mapped
coefficient keeps the column. The first property run took the ozone's tent
to have its whole area inside the shell; a generated gas 40 km tall puts its
ozone over a 40 km ceiling, and the shell holds none of it.

The GPU test reads the baked transmittance's first texel, the vertical path
at the ground. Each medium alone came back short by e^(−h/H) for one h:
the aerosol's column 8.1%, the gas's 1.2%, the ozone, which starts
kilometers up, exact: the column reads as though its lowest 100 m were
missing. takram maps that texel to the ground radius, so the cause is in the
bake, and it is not found. takram's own Earth hides it, because its aerosol is
too thin to show it.

The local gate passed and CI refused the page at 60 chunks against 59: the
clouds chunk had imported `densityColumn` and `AEROSOL_ASYMMETRY` from
`@inertialref/rendering`, and then `cloudsAirKey` from a module `App` also
imports. The gate's `chunks` stage reads the last build; `pnpm build` in
`apps/game` is what counts them. The mapping is handed to `loadClouds`, as
`cloudsServed` is, and the chunk forms the rig's key itself.

## A cloud shadows the ground, the sea and the sphere, and a cascade with no far edge drew a rectangle from orbit (28 Nov 2026)

The ground, the sea and the sphere multiply their direct beam by one
`cloudSunlight` term, which reads a page-owned copy of the port's cascades.
[ADR-0078](docs/adr/0078-a-clouds-shadow-is-one-term-in-the-ground-the-sea-and-the-sphere.md)
From 4 km over G1 each cumulus lays a soft blue patch on the ground, offset
toward the low side of a 74° sun. From 40 m the lowland past the rise lies
under the shadows of its clouds, and its straight edge is the crest, not a
cascade.

The first build drew the shadow out to wherever the atlas reached. From
600 km and 1,200 km up, looking down, a rectangle of shadow sat in the middle
of the disk with hard edges. The port's last cascade has no far edge, and
under a high sun its atlas, fitted to the view's first 200 km, lies on the
ground below the eye. The term now fades back to 1 between 150 and 200 km
from the eye. The descent gate on G1's world is between 1,200 and 2,500 km,
so it has no shadow on either side.

At G1, at 1920 × 1080 on the dev build, the term costs 0.70 ms, 14.46 to
15.18 ms over the least of three `ir.gpu(135)` reads.

## The port draws orbit by its stride, and `maxRayDistance` never bound it (28 Nov 2026)

From 400 km the port drew a scatter of specks, and the plan's first
experiment, `maxRayDistance` past the limb, changed no pixel: over the layers'
top the march starts at its own entry into the shell. The weather reads at
mip 0 there. The stride was the bind: the first step is
`minStepSize + (perspectiveStepScale − 1)·d`, 4 km at 400 km, and an empty
step takes up to `maxStepSize`. Over the layers' top the stride now eases to
steps of 200 to 300 m.
[ADR-0079](docs/adr/0079-from-orbit-the-ports-march-steps-by-the-layers-depth.md)

On the M6 mini at G1, 1920 × 1080 on the dev build, 400 km up: 10.96 ms with
`high`'s stride, 22.13 ms at 200 to 300 m steps, 34.64 ms at 100 to 150 m,
the last two drawing one picture. The ground's frame stays 15.12 ms.

The slow G6 descent at 1440 × 900 and DPR 2 held 28.7 Hz with the clouds on,
and the capture refused it three times at 4.1 to 4.5% missed frames against
its 3%. A fourth take, kept by hand with the capture's own arguments
(`castArgs`), went to `castSteps.mjs` against the kept clouds-off control: no
strobe, 32 steps the control lacks and 346 it shares. The 32 are one or two
levels of a cell's mean, most where the path did not move between frames,
from 296 km to 50 km. The first gate run on the commit failed in `test` while
the production preview ran beside it; a forced rerun on the same tree passed.

## The port draws our weather through its own map, and its weather coordinate snaps on its face's middle (28 Nov 2026)

The port reads a weather texel as a potential and draws cloud past one
global threshold, so a place's cover is the share of the map's texels past
it. A patched weather read shifts each lane so the map's quantile of our
cover falls on the threshold.
[ADR-0080](docs/adr/0080-the-port-draws-our-weather-through-its-own-map.md)
At G1, fair-weather cumulus, the stock map drew a stratocumulus deck under
cirrus; ours draws separate cumulus over a clear sky. Under the climate, two
places 500 km apart draw different skies, and three hours on the clouds have
moved.

The first climate stills 500 km apart drew the same cloud shapes in the same
places: every anchor stands the eye on one point of the port's map. The
map's offset now puts each anchor's own place there, and drifts with the low
level's wind.

The stock map's R and G channels are a quarter and two fifths exact zeros,
which no shift of the threshold can take past three quarters cover without
every clear texel turning at once. A thirty-second of another channel breaks
the ties.

The square cells at G1 at device resolution survived a bilinear read, a cubic
B-spline on each mip's own grid (0.63 ms more), a constant cover, and the
shape detail and turbulence off. The port's east cube coordinate is
`sqrt(1.5 + mx² − my² − 0.5·sqrt(q² − 24mx²))`, and in float32 the
difference is ε on the face's middle meridian: steps of 3e-4, 1.4 km of
weather, on a north–south line through every anchor. Standing the anchor at
cube coordinate 0.5 cured it with the plain read. The CPU twin in
`cloudsCover.test.ts` meets the same cancellation at float64's √ε.

`weatherClimate.ts` imported `GENUS_TABLE` from the module that imports the
Mie tables, 190 kB gzipped; `check-chunks` refused `App`'s static chunks the
moment the page asked for a body's weather. The table has a module of its own.

## The native march is retired, and the front handle reads clear air (28 Nov 2026)

`?clouds=march`, `createCloudSystem` and everything only they reached are
deleted: 37 modules and 40 test files, with three landed measurement files.
The code and the documents, against `c3b41072`, are 142 files, 607 insertions and 87,935
deletions. `pnpm build` puts the game's page at 56 chunks where it was 59.
[ADR-0081](docs/adr/0081-the-native-cloud-march-is-retired.md)

Reachability decided every module. The worker registry imported the
statistics task and the phase convolution statically, so they were on every
page and went with the march; nothing else outside `render/cloud*.ts` held
one. Three things looked like the march's and are not:

- **The Mie tables.** The field's genera read the droplets' table for a
  level's diffraction share (`genusDiffractionShare`), and `apps/ingest`
  generates and reads the light's tables, so they stay, and ADR-0066 with
  them. The glory and the cloudbow go anyway: only the native light drew
  them.
- **The front handle.** The ring, the plumes and the entry trace build on it.
  The port's handle follows nothing, so they read clear air; the reader keeps
  the knots' layout.
- **`CloudFrameInputs`.** It lived in the deleted `cloudFrame.ts` and the
  sensor hands it to the port, so it moved into `cloudSystem.ts`, which is now
  types alone.

The capture's still count rose from 8 to 10: under the port G5 and G6 are
the casts' baselines, so every cornerstone is a still.

## The port's boot adds under two seconds locally, and its largest texture arrives uncompressed (28 Nov 2026)

At G1 on the production build served locally, 1440 × 900 at DPR 2 on the M6
mini with a fresh profile's `high`, the time from navigation to `ir.status().boot === 'booted'`, after the
cover has faded, was 5.53,
4.90 and 6.04 s with the clouds and 4.89, 4.90 and 4.49 s without: 0.64 s at
the median and at most 1.55 s across the samples. The plan's done-when is the
page's ≤4 s cold boot on a 20 Mbit connection plus two seconds, and the 6.04 s
sample is over that 6 s even locally; the 20 Mbit boot is unmeasured. The runs
used the page's warm-up, whose census includes the cloud chain; the
off-screen warm-up of the port's draw passes is untested.

`shape.bin` is 2,097,152 bytes, 1,335,986 under brotli and 1,643,727 under
gzip. Brotli would save 761,166 bytes a transfer. `shape_detail.bin` saves 7,980 bytes under
brotli, and the two PNGs nothing. The deployed `shape.bin` answered
`content-type: application/octet-stream` with no `content-encoding`.

The motion question of the plan's §5.6 is open. `frameDiff` flags no strobe
in the fast G6 descent under `temporal:native` or `msaa:quality` (390 frames
each, averaging 43.6 and 55.8 fps), and a descent has no stop for
`castSteps.mjs`'s trail measure to read.

## The port's clouds never converged under a running clock, because render space moves under a standing eye (29 Nov 2026)

Standing on Earth with the clock at 1×, every frame drew another realization
of the cloud field, and paused it settled in a second. The port finds last
frame's cloud by the view matrix it was handed then, in the world it is
handed now, and it was handed render space. At 39.3°N 102.8°W, 58 m up, the
scene camera's render position moves 485 m a frame at 60 Hz, Earth's
velocity, and goes back 3.6 km every tenth frame when the origin is taken
again, while the eye's place in the port's ECEF does not move.
[ADR-0083](docs/adr/0083-the-ports-world-is-the-anchors-frame.md)

The port's world is the anchor's frame and its camera the scene's carried
into it (`render/cloudsCamera.ts`). Neighboring frames' mean luminance
difference at 160 × 90, at that stance at 1600 × 900 and 60 Hz, went from a
median of 1.80 with peaks of 3.49 to 0.20, against 0.05 with the clock held.
At the size of the recording that reported it, 1653 × 989 at DPR 2, where
the rig holds 26 Hz, it went from 7.93 with 38 of 240 frames flashing to
0.11 with none.

- **A world handed to a renderer with a history has to be one its subject
  stands still in.** Render space is not, for anything fixed to a body, once
  the clock runs: the same holds for any later pass that reprojects.
- **Every still and cast taken of the port held its instant.** A held
  instant is what makes two takes the same frames, and it is also the one
  condition this cannot show under. The catalogue's clock casts
  (`weather-g1-fair` at `clock-1x`) run the clock, and the step detector
  reads 196 cloud-only steps in that cast with render space as the world and
  none with the anchor's frame, both with a quarter of the path's 300 frames
  missing where its ruling allows 3%.
- **A defect that scales with a frame's length shows at the reporter's
  frame rate.** At 1600 × 900 and 60 Hz the rig drew a shimmer; at the
  recording's 1653 × 989 and DPR 2 it drew the report. `castSteps.mjs` takes
  `--path-frames`: without it the coverage it prints is of the log's frames,
  29% where the record says 75%.
- **`three` keeps a camera's reversed-depth flag in a private its renderer
  writes.** `reversedDepth` has a getter alone, so a camera that stands in
  for the scene's copies `_reversedDepth`.

## A browser with only a compatibility adapter took WebGPU, and the scene pass does not build there (30 Nov 2026)

PostHog's two live issues on 24 Nov 2026 were one session: a fatal
`GPUValidationError`, "Color blending srcFactor (BlendFactor::SrcAlpha) or
dstFactor (BlendFactor::OneMinusSrcAlpha) is reading alpha but it is missing
from fragment output", and nine `DOMException`s, "Device lost during
popErrorScope". Both strings are Chrome's, Dawn's and Blink's, so neither is
the iPhone crash of issue #79, which stays unreproduced: no device was to
hand, and CoreSimulator did not answer on the Air.

- **three asks for its adapter at `featureLevel: 'compatibility'`, so its
  WebGL fallback does not fire where only a compatibility adapter exists.**
  It takes that device, sets `backend.compatibilityMode`, and gives every
  attachment of a multiple-target pass the material's own blend. `meterMask`
  is one channel, and a transparent material's source-alpha factors on it are
  the refusal above, at `targets[2]`. Setting the flag by hand on the suite's
  core Dawn device reproduces the message word for word, for normal and
  additive blends, because the refusal is core validation of the descriptor
  that branch writes (`sceneLayout.gpu.test.ts`).
- **The probe's own adapter request is at the default level, core, and its
  null is the signal.** `OutputCapability.core` carries it and `buildRenderer`
  forces the WebGL backend. With the probe made to report no core adapter,
  Chrome 158 in the rig boots to first light on WebGL with no notice.
- **Rejected: four channels on every row for such a device.** It passes this
  validation and leaves the whole WebGPU path on a configuration nothing here
  draws with or tests. Dawn does hand out a compatibility device on Metal —
  `requestAdapter({ featureLevel: 'compatibility' })` and a device with no
  required features has no `core-features-and-limits` — so that path is
  measurable from `pnpm test:gpu` the day it is wanted.
- **A device three takes for compatibility is any device without the
  `core-features-and-limits` feature name.** Chrome before 136 has core
  devices without it, and those still take three's branch: the core adapter
  answers the probe. Not corrected.
- **Our own `device.destroy()` does not reject a pop.** A pop pending across
  the destroy and one issued after it both resolve null, in Chrome 158 and on
  Dawn in Node. The nine rejections were a loss the browser reported. three's
  synchronous pipeline path chains `.then` on the pop with no rejection
  handler, so each was an unhandled rejection the SDK captured outside the
  page's cap; the watcher in `rendererErrors.ts` resolves a balanced pop's
  rejection as a scope that caught nothing.
- **The loss itself recorded nothing, and the cap is the likely reason.**
  `FailureReporter` counted the cap at the send, so five failures reported
  inside the 250 ms hold spent it and the loss that replaced the held report
  was dropped. Inferred from the reporter's arithmetic and the absence of a
  `gpu-device-lost` issue, not read from the session. The held report takes
  its place under the cap when it is held.

## The sun's reach is one product, and a surface was lit from where its star is drawn (22 Dec 2026)

Phases 1 and 2 of the shadows, ADR-0084: one product for how much of a star
reaches a point, a view that draws it, an eclipse, the rings on every surface,
and a share for each hull. The pre-pass experiment ran beside them.

- **A drawn position is good for one direction, the eye's.** Every body is
  compressed by a factor of its own, and the sun a surface was lit by was the
  difference of two of them: 4.7° out over a red dwarf's planet. An eclipse is
  decided inside half a degree at Earth and a twentieth of one at Saturn.
  `starDirection` undoes the compression in float64 first. That alone moved
  five of the thirteen plates, `the-rings` by 15,201 px.
- **`presets:compare`'s 200 px is under the clouds' own noise.** Two takes of
  one build of `far-shore` differ by 858 px. `--twice` says so, and a cloudy
  plate's move is read against it.
- **CosmoScout's overlap squares distances in the star's radii,** and in
  float32 the difference of two such squares has lost the star's width where
  the limb is a radian across. The gap between the star's center and the limb,
  taken first, holds the graph within 1.7 × 10⁻⁵ of the float64 twin.
- **A TSL `select` is an `if`, and a node first met inside one is built there
  and again outside.** It cost twice. The eclipse stood in every program three
  times by the view's branches. Then the view's last select took a whole
  surface's color inside, and the ground's albedo was formed again for the
  bake: 0.30 ms of a 2880 × 1800 ground, for a view that was off. A variable
  before the branch is the cure, and `cloudsShadow.gpu.test.ts` counts both.
- **Four written-out copies of a branch nothing takes cost 0.14 ms there.** A
  loop over a uniform array is under what a read resolves. The whole reach is
  0.20 ms on a ground with nothing in its sun, 0.79 over Saturn's rings and
  0.41 under Io's shadow.
- **A share is not a place.** The flare took the overlap at the star's center,
  and `solar-crescent`, an annular eclipse in a long lens, grew a lamp in the
  middle of the Moon's dark face. Only the full plate run found it: the unit
  test asserted the share. The glare stands on the crescent, and a ring of the
  star has none.
- **R3F sets `renderer.shadowMap.enabled` from `<Canvas shadows>` at
  configure,** so the factory's own switch is turned off again, and the switch
  is in every pipeline's cache key. Both set it. No map is drawn: a light with
  its own `shadowNode` brings none, and a real one composes in the same node.
- **The station's sun sets in nine seconds.** The plan had under three. The
  penumbra is 21 km wide at that height and the orbit crosses it at a slant.
- **A depth pre-pass looked like 15% off a Retina ground, and was a sphere
  drawn in the wrong order.** 13.07 to 11.05 ms at `tau-ceti-dusk`, slower at
  none of five views. But the datum sphere under the streamed ground stood at
  `renderOrder` −1, so it was shaded whole, its air marched, and painted over.
  Drawn after the ground it gives 11.39 ms, the same picture to four counts in
  255, and no second draw of 393 patches. The pre-pass is worth 0.37 ms past
  that and 1.1 ms of CPU, and is not taken. An experiment that hides
  everything does not say what it hid: move one suspect at a time.

## Known gaps

- **The cloud guide still needs a human on headphones.** Spoken delivery across
  voices, the introduction's wording aloud, pronunciation, and whether a
  cheaper backend than Astra paces a routine beat well are judged by listening,
  not by a test or a model name. The functional beat, correction, pause, end,
  concurrent-query, and one-move-per-turn behavior are verified against the
  provider; the off-screen drive rig produces no audio pipeline, so a rig
  session reads every beat as silent and falls back to the clock's start
  timeout. Measure pacing with the window on screen.
- **The cloud guide still needs deployed acceptance.** Browser and device
  coverage, and a small Astra-versus-cheaper-backend comparison for routine
  beats, require measured runs. Local Chromium has exercised the beat, spoken
  replies, camera arrival, and Live closure against the provider. The Worker
  implements no Durable Object now
  ([ADR-0042](docs/adr/0042-the-guide-speaks-in-one-voice.md)), so Cloudflare
  generates a version preview URL for it and deployed verification uses an
  ordinary preview rather than a separate staging Worker. Optional image
  questions and composition assistance are not implemented.

- **Portable pictures do not record catalog versions.** A changed catalog can
  move the restored view without a warning. The intended restoration policy
  across catalog revisions is not settled by ADR-0033.

Fuller treatment, with the seam for each, in [`docs/roadmap.md`](docs/roadmap.md).

- **The timeline has no span inside `packages/simulation`, so `pnpm sim
--profile` reports only the worker pool.** That is deliberate rather than
  unfinished — the simulation depends on the integer tick and wall clock enters
  at one call — but it means a bare `--ticks` loop has nothing to decompose and
  the headless half of the profile story is thinner than
  [ADR-0022](docs/adr/0022-the-timeline.md) hoped. The seam for changing that is
  ADR-0022's `void` return, which is what would keep a tick span from becoming a
  canonical read.
- **A worker's entries are invisible to `ir.timing.drain()`.** They live on the
  worker's own performance timeline because each side times against its own
  `timeOrigin`, so a `full`-level drain on the main thread covers Engine,
  Terrain, Render and Boot and stops there. The worker tracks are in a _trace_ —
  `pnpm drive --trace`, then `pnpm timing --threads` — and closing the gap means
  collecting from both sides over `postMessage`, which is a protocol change
  nobody has needed yet.
- **The entry-cost figures were taken with no DevTools recording active.**
  46.5 ns for `console.timeStamp` and 988.5 ns for `performance.measure` are the
  numbers that decide whether _turning the level on_ costs anything, which is the
  question that matters for shipping. What they do not answer is the cost under a
  live recording, where the category is enabled and the entry is actually written
  somewhere. `--trace` now exists to measure that and it has not been done.
- **Nothing checks the timeline against a real browser, including the one claim
  ADR-0022 calls out as failing silently.** The inertness check is
  `apps/game/src/engine/timingInert.test.ts` — a Node unit test with a stubbed
  clock counting `performance.now` calls — and `pnpm sim --self-test` exercises
  none of it. The figures the whole three-level design rests on (46.5 ns and
  988.5 ns an entry, 0.87 µs a frame at `trace`) came from one manual browser
  session, and no automated check reproduces them. The seam for closing it is
  the same one the twelve capability checks use; the reason it is not a
  thirteenth is in the ADR.
- **A 3-second trace is 41 MB and 204,000 events.** `pnpm timing` carries
  `--max-old-space-size=8192` for that reason. The categories are already the
  narrow set — the V8 CPU profiler is deliberately excluded — and most of the
  volume is `disabled-by-default-v8.gc`, which comes along with
  `devtools.timeline`. A longer recording wants streaming rather than one
  `JSON.parse`, and `traceFrames.mjs` has the same shape of limit.
- **The planetarium has no general measure tool or discovery Almanac.** Personal
  photographic presets and predicate catalog filters exist. They do not supply
  the discovery progression or spatial measurement tools in the design bible.
- **Node route tests do not prove compositor behavior.** `shellSSR.test.ts`,
  `ModeRoutes.preload.test.ts` and `modeLoader.test.ts` cover server output,
  preload and loader behavior; paths, link builders and dock arithmetic have
  their own tests. Focus, pointer routing and the live canvas still need browser
  evidence when changed.
- **Piloting on a touchscreen is not designed.** The flight modes are
  desktop-only and the menu says so. The planetarium and the cinema player are
  the mobile surface.
- Binary and multiple-star systems are modeled as single stars (`components`
  in the catalog records the truth for all 375 of them within 150 ly).
- Moons outside the Solar System are all projections, which is right — no
  exoplanet moon has been confirmed. Sol's sixty-two moons are real and observed.
- **Most small bodies have no vendored surface map** — Titan, Enceladus,
  Iapetus, Triton, the Uranian moons, Deimos, Eros, Itokawa, Ryugu and every
  asteroid and comet below Bennu — and render from their measured albedo and
  tint. For the moons that is a size-versus-return judgment. For the small bodies
  no global mosaic exists in a public archive: NEAR, Hayabusa and Hayabusa2
  archived images and shape models rather than projected maps. Twenty-five of
  them do have their _figure_ vendored, which for a body a few kilometers across
  is the half that shows.
- **67P/Churyumov–Gerasimenko and Ryugu have no shape model here.** Both are
  archived — ESA's Planetary Science Archive and JAXA's DARTS respectively — and
  the shape ingest only speaks PDS. 67P is the most recognizable small-body
  silhouette in existence and it is currently a generated figure on its measured
  half-extents.
- **`radius` means the bounding box for a measured body and the reference
  ellipsoid for a generated one.** The two cannot agree: a lumpy body with an
  ellipsoid's volume has a larger bounding box than that ellipsoid, and
  `irregularFigure` picks volume because the mass depends on it. Measured
  consequence: a generated body's silhouette exceeds its stated `radius` by
  about 17% at the median roughness and up to 55% at the top of the range. The
  only thing downstream is the angular radius the LOD tiers are chosen from,
  which is a tier boundary rather than a fact.
- **The renderer has no per-body photometric normalization.** A surface map's
  mean linear luminance ranges from 0.048 (Callisto) to 0.32 (the Moon) across
  the shipped set, against published geometric albedos that do not track it —
  Vesta's map is four times darker than Mercury's on a body three times brighter.
  Mapped surfaces retain the map's reflectance and use a normalized hue tint.
  That avoids multiplying albedo twice but does not calibrate the map's mean.
  The remaining step is for the texture ingest to record each map's mean and
  the renderer to scale toward `1.5 p`, which changes every mapped world's
  illumination and needs its own calibration.
- **Three of the four Galilean maps are monochrome.** That is how Voyager and
  Galileo returned them. They are tinted with published colors, which is a
  different and smaller lie than rendering them gray.
- The atmosphere is still an analytic uniform-density shell with authored
  scattering colors, not the Bruneton LUTs spike 2 made a requirement. The
  colors are per body now, which was the loudest half of the problem.
- **A catalog drift is reported, not resolved.** `versionDrift` compares the two
  manifests wherever they meet — the handshake, the save loader, the health
  panel — so a save written against a moved catalog says so on the way in. What
  is still missing is the _revision notice_: nothing tells a player which of
  their bodies moved, or offers to re-resolve the references. That is a
  roadmap seam, not a comparison problem.
- The 50 systems whose only identifier is HYG's own row key (0.7%) have ids a
  rebuild can move. They are counted on every ingest and asserted under 1%.
- **The procedural fill's IMF is not conditioned on what the catalog is missing.**
  It draws B stars at their true 0.13% frequency, so a 40 ly sweep can put an
  invented 5,000 L☉ B star in the sky brighter than anything real in it — and real
  B stars that close do not exist, which is precisely why the catalog has none.
  The fix is a per-spectral-class completeness curve, which
  `docs/design/galaxy.md` already argues the horizon of knowledge needs anyway.
- Proper motion and radial velocity are not stored, so the sky is a snapshot at
  J2000 rather than a sky. Two columns and a `positionAt(epoch)`; the sentinel
  that would have to be handled (`9999.99 mas/yr`) is already detected and
  counted by the ingest.
- A handful of HYG rows carry a spectral string that parses cleanly to the wrong
  answer rather than failing: Capella's is `M1: comp`, so a G-type giant binary is
  rendered as a red dwarf. Two rows in 7,123 fail outright; this class is not
  counted because nothing distinguishes it from a correct parse.
- No n-body perturbation; patched conics only.
- Terrain has no persistence of modifications yet (the schema anticipates it).
- Character collision covers canonical terrain and flat support disks. Rock
  scatter, hull walls, ceilings, other entities, and rendered irregular figure
  meshes are outside the contact model. Suit survival, inventory, tools, and
  moving ship interiors remain unimplemented. Flight permission comes from the
  trusted session; there is no online admin authentication.
- The atmosphere is an analytic shell — exponential density and a twilight
  ring as of 21 Aug, but still geometry rather than scattering. The Bruneton
  LUTs spike 2 made a requirement remain the specified replacement.
- No indirect draw or GPU-driven culling yet: the heightfield producer is the one
  compute pass (ADR-0023); selection and the mesh are CPU-side.
- Cold network startup still needs a budget on representative connections.
  The Astro shell, game runtime and modes now load separately, and the catalog
  loads alongside the runtime. Local production startup measurements do not
  establish how quickly the game starts on a constrained network.
- **No performance number in this file was measured on a handheld.** The
  pixel-ratio ceiling for a coarse pointer is reasoned about rather than
  profiled; so is the claim that the near-planet frame is fragment-bound on a
  tile-based GPU. `render/measure.ts` on the device is what settles both.
- Early performance records use an Apple M5 in a 1000×760 window. The camera
  completion record adds native 1920×1080 and 2880×1800 operating points on
  that M5. The 2023-class laptop target still needs measurements on its own
  hardware; a larger drawing buffer does not establish that hardware budget.
- `World.updateInterest` is the core's own system-streaming policy and has no
  production caller: both apps load one system and never stream another, and the
  client runs a separate starfield survey with its own radius and hysteresis.
  It is tested and left in place deliberately — wiring it into the frame loop
  changes what unloads mid-flight, which is a gameplay decision, not a cleanup.
