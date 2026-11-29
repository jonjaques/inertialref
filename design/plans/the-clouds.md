# The clouds: takram's renderer, made the game's

The cloud renderer is takram's. Their volumetric clouds draw in our scene
through `three-clouds-webgpu`, the unofficial WebGPU port
([build log, 14 Nov 2026](../../CONTEXT.md)). This plan makes that renderer the
game's own: its presets and tunables in the picture's settings, its shadow on
our ground and sea, our weather in its map, our air in its light. And it
is the one cloud renderer: the march phases 0 and 1 of
[the weather](the-weather.md) built is retired
([ADR-0081](../../docs/adr/0081-the-native-cloud-march-is-retired.md)).

The weather plan still says what the weather is: a function of time, with
storms, rain and night riding on it. This plan says what draws it.

It is a plan, so it promises. When a phase lands, its decision moves into an
ADR and the section here goes.

| Reads with                                                                                                             | For                                                             |
| ---------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| [The weather](the-weather.md)                                                                                          | The field, the pictures, and everything the clouds do to others |
| [The frame](the-frame.md)                                                                                              | The sampling, history and upsample rules both renderers share   |
| [ADR-0063](../../docs/adr/0063-the-weather-draws-between-a-scene-pass-under-the-clouds-and-one-over-them.md)           | Where a cloud composite stands in the frame, and rule 69        |
| [ADR-0065](../../docs/adr/0065-a-scene-unit-is-the-sun-above-the-air-and-the-sensors-white-is-half-a-stop-under-it.md) | The scene unit the port's luminance is scaled to                |
| [ADR-0056](../../docs/adr/0056-the-air-is-measured-and-its-gain-is-pi.md)                                              | Our air, which the port's light does not yet read               |
| [Perf](perf.md)                                                                                                        | The frame the clouds have to fit in                             |

**Where the numbers come from.** Every cost here is the Mac mini's (Mac18,5,
Apple M6, 32 GB): the production build, Chrome, WebGPU, on cornerstone
`weather-g1-fair`, the whole frame with the clouds on less the same page with
them off, `ir.gpu(135)` read three times and the least kept. No figure is the
MacBook Air's. A size is an estimate of mine in lines of our own code, made
from reading the port's source and not from building the thing, and it is
marked as one.

---

## 1. What draws today

- **The port is the WebGPU volume.** A saved off switch disables it. A link
  can select the port (`?clouds=1`), its quality, or the deck alone
  (`?clouds=0`).
  On Earth the volume draws under the deck's ceiling, 316 km, and the
  textured deck draws over it
  ([ADR-0082](../../docs/adr/0082-earths-clouds-are-the-volumes-under-the-decks-ceiling.md)). [ADR-0076](../../docs/adr/0076-the-webgpu-cloud-renderer-is-takrams-port.md)
- **The adapter supplies the frame, depth, settings and composite.** `render/clouds.ts` builds the
  port's pass and takram's atmosphere and draws the port's resolved layer as
  the first opaque of the scene pass over the clouds. `render/cloudsFrame.ts`
  puts our eye in the port's world: a point of the body's datum stands on
  Earth's equator in ECEF, and the eye keeps its true height, heading and sun,
  in float64. `render/cloudsDepth.ts` copies the scene's 4× MSAA depth to one
  sample. The settings table in `render/cloudsTunables.ts` writes to the port
  through `engine.cloudTunables`.
- **The native march is retired,** and with it every module only it reached
  ([ADR-0081](../../docs/adr/0081-the-native-cloud-march-is-retired.md)).
- **The 14 November spike costs** at 1920 × 1080 and at 2880 × 1800, against a frame
  that costs 5.2 and 11.9 ms without clouds:

  | Row                            | 1920 × 1080 | 2880 × 1800 |
  | ------------------------------ | ----------- | ----------- |
  | The native march               | 7.87 ms     | 8.86 ms     |
  | `lowEnd`                       | 2.49        | 5.63        |
  | `low`                          | 4.50        | 7.10        |
  | `medium`                       | 10.22       | 16.39       |
  | `high`                         | 19.82       | 26.60       |
  | `ultra`                        | 54.89       | 70.12       |
  | `high`, `shadow.maxFar` 200 km | 9.10        | 16.61       |

  The port marches a quarter of the buffer on each axis and resolves at the
  whole of it, 720 × 450 into 2880 × 1800. The native trace is 360 × 225 into
  720 × 450.

- **The port's air is the served body's.** takram's atmosphere is built from
  the recipe the ground's tables hold, and an air is a rig of its own.
  [ADR-0077](../../docs/adr/0077-the-port-draws-a-cloud-through-the-served-bodys-own-air.md)
- **A cloud shadows the ground, the sea and the sphere** through one term in
  their direct beam, out to 200 km from the eye.
  [ADR-0078](../../docs/adr/0078-a-clouds-shadow-is-one-term-in-the-ground-the-sea-and-the-sphere.md)
- **The port draws orbit.** Over the layers' top its march steps by the layers'
  depth. [ADR-0079](../../docs/adr/0079-from-orbit-the-ports-march-steps-by-the-layers-depth.md)
- **The port draws our weather.** Its stock map is read through a weather read
  of ours, which shifts each lane to the map's quantile of the body's cover.
  [ADR-0080](../../docs/adr/0080-the-port-draws-our-weather-through-its-own-map.md) A cloud writes no motion
  vector and no transmittance for a transparent object in front of it. It has
  no compile-ahead. §5 takes each in turn.

## 2. Borrow, then patch, then fork

**The port stays a dependency for as long as it serves.** Its source is 25,075
lines of TypeScript. Owning a line costs four times: writing it, testing it,
understanding it again when a new agent takes over, and extending a design
that encoded one screen's needs
([Houston, "Coding Agents Underestimate the Cost of Code They Own"](https://ben3d.ca/blog/coding-agents-underestimate-the-cost-of-code)).
A copy of the port in this tree is 25,000 lines every later change pays for,
and the port's author ships a release a week: alpha.6 on 30 Oct 2026, alpha.9
on 15 Nov. A fork stops receiving those.

So a gap is closed by the first of these that closes it:

1. **A setting.** `shadow.maxFar`, `maxRayDistance`, a texture input, an
   experimental switch. The port has 174 tunables and a table of experimental
   options, and most gaps in §5 start as one of them.
2. **The adapter.** A module of ours beside the four, on the port's public
   surface: `cloudShadowAt`, `localWeatherTexture`, `prepareShadow`, the
   atmosphere's parameters.
3. **A patch.** `pnpm patch` on the pinned release, for a change of a few
   lines, with the same change offered upstream. A patch is refused by the
   next release that moves under it, which is the signal to look again.
4. **A fork,** vendored under `packages/`, with the MIT text beside it. Only
   when a gap needs a change to the march's own shader that no input reaches,
   and after the size of the change is known. A fork is recorded in an ADR,
   because it is the decision to stop receiving upstream's fixes.

**"Integral" is about our side of the seam, not about copying theirs.** The
adapter carries no upstream's name. The engine has one cloud system, one set
of levers and one settings table. The cornerstones, the plates and the cost
rows are taken with this renderer. A reader of `apps/game` meets "the clouds".

**The dependency is young, and that is priced.** The port is an alpha with one
maintainer. Its release archives are pinned by URL and their SHA-256 sums are
in `pnpm-workspace.yaml`. The geospatial fork build is vendored as a file,
because pnpm refuses a tarball URL below the direct dependencies. takram's own
packages are the stable part: `@takram/three-geospatial` is MIT, at 1,773
stars, and the port tracks it file by file with citations in its source.

## 3. What the port ships that the game takes

Each row is something the weather plan asked the native march to grow. The
port has it, most of it behind a switch that is off. None is judged here; the
phase that turns one on takes its picture and its cost.

| The port has                                                       | Behind                                              | Serves, in [the weather](the-weather.md)          |
| ------------------------------------------------------------------ | --------------------------------------------------- | ------------------------------------------------- |
| Five quality presets and 174 tunables                              | `qualityPreset`, `engine.cloudTunables`             | §9, the budget; the picture's settings            |
| A quality governor: steps a level down on late frames, back up     | `QualityGovernor`                                   | §12, the Retina ground is already late            |
| Four cloud layers with density profiles, and cloud-type presets    | `cloudLayers.*`, `applyCloudTypePreset`             | §5.1, the genera; §4, the regimes                 |
| Beer shadow cascades, and the sun's transmittance at any point     | `shadow.*`, `cloudShadowAt(worldPosition)`          | §6.1, one shadow                                  |
| Shadows past the cascades                                          | `experimental.distantCloudShadows`                  | §6.1, the sphere from orbit                       |
| Light shafts                                                       | `lightShafts`, the shadow-length march              | §2, underlit at dusk; §6.3, the shadowed air      |
| Ground bounce on cloud bases                                       | the secondary ground march                          | §5.3, the ground lights the base                  |
| An environment of sky and cloud for reflections and image lighting | `experimental.cloudEnvironment`                     | §6.5, what the sea reflects; a hull's environment |
| Skylight by direction                                              | `experimental.directionalSkylight`                  | §6.2, under a deck                                |
| Weather that evolves, and procedural weather                       | `experimental.evolvingWeather`, `proceduralWeather` | §4.5, texture moves with the wind                 |
| Reprojection through the wind                                      | `experimental.windReprojection`                     | §5.5, reproject through the cloud's own motion    |
| Rain shafts                                                        | `experimental.rainShafts`                           | §7.1, rain far off                                |
| Lightning                                                          | `experimental.lightning`                            | §7.4                                              |
| Moonlight                                                          | `experimental.moonlight`                            | §6.6, night                                       |
| A cirrus deck                                                      | `experimental.cirrusDeck`                           | §5.1, cirrus                                      |
| A convective profile                                               | `experimental.convectiveProfile`                    | §5.1, dense tops and thin bases                   |

## 4. Ours: what stays and what goes

The native march, its light, its history and composite, its far field, its
knots and its references are gone with their tests
([ADR-0081](../../docs/adr/0081-the-native-cloud-march-is-retired.md)). What
of ours is left:

| Ours                                                                                                                                    | Verdict                                                                                                            | Goes with |
| --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | --------- |
| The weather as a function of time: `weatherField`, `weatherGenus`, `weatherClimate`, `weatherScenario`                                  | **Stays.** It is the plan's own subject, and the port has no climate                                               | —         |
| The frame's contract: `cloudSystem` (its interfaces), `cloudLevers`, `cloudLayers`, `cloudOverPass`                                     | **Stays.** The port's system is built on them, and rule 69 is theirs                                               | —         |
| The cornerstones, the capture, the instruments, the panel's tools (phase 1's K, U, I and J)                                             | **Stay.** They judge a picture, whoever drew it                                                                    | —         |
| The scene unit and the `motion` row (ADR-0065, phase 1's V)                                                                             | **Stay**                                                                                                           | —         |
| The front handle and its reader: `cloudFront`                                                                                           | **Stays.** The port records no knots, so the handle reads clear air until it grows a transmittance by depth (§5.6) | H         |
| Phase 1's open packages that build the native light: the reference transport, the phase tables, the higher orders, the irradiance table | **Stopped.** No further radiometric package is started ([the weather](the-weather.md) §10)                         | Now       |

## 5. The gaps, each with its route

### 5.1 One shadow

ADR-0078's. What is left is orbit's: nothing casts past 200 km from the eye,
and `experimental.distantCloudShadows` is the candidate there (§5.4). The
hull and the flare take no shadow yet.

### 5.2 Our weather in its map

ADR-0080's. What is left: the lanes read the shift at the map's own mip,
whose distribution the table does not hold, so far cover drifts from ours;
the port's 3D shape noise repeats at every anchor; and the cloud-type
presets do not yet follow our genera.

### 5.3 Our air in its light

The first route, takram's atmosphere built from our recipe, is ADR-0077's.
What is left is the haze in front of a cloud: the port draws it from
takram's tables over our parameters, and the ground draws it from our own
march through our own tables.

**The residual.** At G1 the band of cloud just over the horizon reads
(190, 187, 205) against the ground's (197, 203, 224) under it, at
1440 × 900 on the dev build: the same brightness to within 16 in a channel,
and a neutral against the ground's blue. Before ADR-0077 the band read
(165, 176, 214).

**Two routes are left, cheapest first.**

1. **The composite.** The port's own aerial perspective on a cloud is turned
   off, and our composite applies our air in front of the cloud, as
   ADR-0063's identity does for the native march. The port has no switch for
   its haze, so this is a patch of a few lines, and the cloud's depth is the
   layer's second texture, a quarter of the buffer on each axis with no
   history, under a color resolved through one: its edges are the work.
2. **Our tables in its march.** The port's sun and sky terms read our
   transmittance and irradiance tables. This is the fork, and it is the last
   resort: it is the one gap that reaches into `lighting/sunSkyLight.ts`.

**Size, estimated:** 300 lines for the first, and the second is not sized
until the first is judged. **Done when** the blind panel cannot pick the
cloud's horizon color from the ground's at G1 and at G3. The panel has not
sat on ADR-0077's plates; it decides whether either route is taken.

### 5.4 Orbit

ADR-0079's: over the layers' top the port's march steps by the layers' depth,
so the port draws orbit. What is left is a descent that does not step.

**The rate holds.** On the production build at the rubric's 1440 × 900 at
DPR 2, the slow descent from 400 km to 2 m draws at 43.7 Hz with 12 of its
1,102 frames dropped, 1.1%, and four more takes of its path at 44.1 to
45.0 Hz with 7 to 14: each is kept under the capture's 3%. Its clouds-off
control draws at 52.1 to 53.2 Hz.

**The detector's floor is under the take-to-take difference.** With no held
cast, or with G6's held one (whose noise times three is under it), the floor
is 0.4% of full scale, about one level. Over that floor two takes of the
same descent flag about a hundred steps each of one to three levels the
control lacks, above the deck, and share about 65 of them. What the shared
ones are, repeatable change or noise that happens to repeat, is open; the
spread of two takes' residuals at matched path frames is what would set a
floor between them.

**A step the port draws is a ramp, unless its history is cut.** The port's
history spreads any change it draws over 60 to 90 frames: on the rig at
65 km over G6's deck, the low lane's density from 0.2 to 2 moves the frame's
mean 4 levels in its first three frames and 25 by the ninetieth, a ramp the
detector does not see. A cut of the sensor's history, the instant set to
itself, lands at once but is the sensor's: with the clouds off it drops the
whole frame 15.8 levels, exposure and the upscaler restarting with the port.
Another weather on the same body cuts the port's history alone. So the
positive control, `g6/stepped`, changes G6's weather to overcast at frame
150, against its own clouds-off arm, and the detector flags it there and
nowhere the off arm steps: two cells at frame 151 whose residuals, what is
left of their differences once the motion their windows predict is taken
out, are −6.90 and −6.64 against thresholds of 2.55 and 2.09.

**The clean descent steps inside the deck.** At frame 504, 911 m up and
inside the deck's 800 to 1,300 m, one cell of the frame drops 28 levels and
recovers 27 the next. In that one frame the clouds' shadow on the ground
spreads and darkens and the clouds nearest the eye turn sharp and grainy, as
a history thrown away would draw them; frame 505 is as 503 was. Both takes
have it, at the same frame. From 800 to 600 m, as the eye leaves the deck's
base, frames 516 to 538 flag steps of 4 to 14 levels the control lacks. It
is a discontinuity that repeats, with its cause open. The shadow and the
march stepping together point at something they share for a frame, the shadow's cascades or the history's reprojection; which, is the
next work, and the done-when is not met until the frame does not step.

### 5.6 Motion, and what draws in front of a cloud

**The defect.** A cloud writes no motion vector, so temporal reconstruction
has no velocity for it, and the port's `reactive` share is unwritten. Nothing
reads the cloud in front of a transparent object: a ring or a plume beyond a
cloud draws over it.

**The candidate route.** The port resolves its own history at display
resolution, so under temporal reconstruction the cloud layer could be
composited after the upscaler and not before it, and need no velocity. That
is a change to where the composite stands, taken only if a smear the
settled-still comparison below finds asks for it, and measured against
ADR-0063's placement first. For transparents, the front handle answers from the port's layer
depth where it has one, and otherwise an object over the clouds stays marked
for the over pass, which is rule 69 as it stands.

**What is measured.** `frameDiff` flags no strobe in either 390-frame cast
of the fast G6 descent on the production build at 1440 × 900 at DPR 2, under
`temporal:native` and `msaa:quality`. A descent has no stop, so its trail is
unmeasured; `g1/turn` is the cast that stops. From G1's stance it turns the
heading 0.4° a frame for 200 frames and holds for a hundred, on the same
build and rig, with the composite where it stands, before the upscaler. At
the cadence each clouds-on take held over frames 0 to 200, 41.0 and 49.0 Hz,
the turn is 16.4° a second under temporal reconstruction and 19.6° under
MSAA.

| Picture           | Clouds on, dropped, coverage | Clouds off, dropped | After the stop, no blur | 3 px box | Floor |
| ----------------- | ---------------------------- | ------------------- | ----------------------- | -------- | ----- |
| `temporal:native` | 41.2 Hz, 0, 69%              | 60.6 Hz, 0          | 0.0018                  | 0.0013   | 0.005 |
| `msaa:quality`    | 49.0 Hz, 2, 79%              | refused, 7.7%       | 0.0020                  | 0.0014   | 0.005 |

The rates and drops in the table are the capture's own `checkCast`, over the
whole recorded path. The figure after the stop is `castSteps.mjs`'s trail
measure: the mean absolute difference of the frames three and thirty-two
after the stop. A trace texel is 1.78 px of the cast's 1280 × 800 frames, and
the measure's box is a whole number of pixels, so it is given unblurred and
with the 3 px box a size of 2 takes. Both are under the default floor of
0.005 in both takes; the scene's own floor, twice the measure on a held cast
at the turn's last heading, is not taken. Of four takes of the temporal
turn, three miss one of the two frames the measure reads and the fourth
holds both, and MSAA's clouds-off arm drops past the capture's 3%.

So in these two takes the composite before the upscaler leaves no
difference after a stop over the default floor. Whether a cloud smears while
the camera turns, as one with no motion vector could, and settles before the
third frame after the stop, is what the comparison against settled stills of
the same path at frames 50, 100 and 150 (rubric C8) answers, with the
composite where it stands; it is not taken.

**Size:** not estimated. [The frame](the-frame.md) §3 has the history rules
both paths are held to.

### 5.7 Boot and the first frame

**The done-when** is the boot budget [perf](perf.md) holds for the page
without clouds, ≤4 s cold on a 20 Mbit connection, plus two seconds, at
`high`: 6 s. The page without clouds does not hold its own 4 s, so the
criterion as written cannot be met by the clouds. The time is from
navigation to `ir.status().boot === 'booted'`, after the cover has faded, at
G1, on the production build served by `cf dev`, 1440 × 900 at DPR 2 on the
M6 mini with a fresh profile's `high`.

| Connection                                      | With clouds           | Without               | The clouds add   |
| ----------------------------------------------- | --------------------- | --------------------- | ---------------- |
| Local, warm cache                               | 5.53, 4.90, 6.04 s    | 4.89, 4.90, 4.49 s    | 0.64 s at median |
| 20 Mbit, 40 ms, cold (`drive.mjs --network 20`) | 29.28, 29.30, 29.28 s | 26.67, 26.57, 26.64 s | 2.64 s at median |

Cold, the page transfers 59.4 MiB before it boots with the clouds off and
61.8 MiB with them, by the resources' own `transferSize`. Of the first, the
two hull models are 27.6 MiB (`rocinante.glb` 14.3 MiB, `enterprise-d.glb`
13.3 MiB) and the surface maps 24.9 MiB. That is the page's boot, and perf's.
The clouds' 2.64 s at 20 Mbit is over the two seconds the criterion allows
them; their four textures, 2.4 MB with the gzip copy, would take about a
second of it on the connection alone.

**The download.** The deployed `shape.bin` answers `content-type:
application/octet-stream`, a type Cloudflare's default compression leaves
alone, so it crossed the wire whole. The build now writes a gzip copy beside
it, which the page inflates (`render/cloudsGzip.ts`): 1,643,727 bytes in
place of 2,097,152. At 20 Mbit those bytes alone take 0.66 s against 0.84 s;
sharing the connection with the rest of the boot, the request took 4.1 s
against 5.1 s from start to end, and the page booted at a median of
29.28 s against 29.51 s, three runs each, 0.23 s sooner. Brotli would save 307,741 bytes
more, and Chrome's `DecompressionStream` inflates no brotli (Chrome 158); a zone compression rule
for `.bin` is the site's configuration and would give it. `shape_detail.bin`
saves 5,469 bytes under gzip and is left. The service worker keeps every
`/assets/` file cache-first, so a boot after the first fetches none of them.

**The route.** The cloud chain is in the boot's census, so the page waits for
the clouds before its cover fades. A boot that reveals without them and
fades the volume in once its textures land takes their 2.64 s off the boot;
the off-screen warm-up of the port's draw passes behind the cover is the
other candidate. Neither is measured.

### 5.8 The grain

**The defect.** On alpha.9 a 2880 × 1800 still taken mid-turn, at 2.4° a
second, shows no grid of dots at 1:1, and a few isolated bright texels in
clear sky (build log, 25 Nov 2026). The turning cast reads 32.6 fps at
1920 × 1080 and 29.1 at 2880 × 1800, both under the rig's 40 fps all-clear,
so no cast has yet cleared the turn.

**The route.** A cast at a rate the rig can trust first: a smaller window or
`scripts/traceFrames.mjs` over a trace of the same turn. Then the bright
texels, against alpha.9's `experimental.freshTexelBlend` off and on.

## 6. The order

Each phase lands green on its own, with its picture and its numbers, as a pull
request targeting `main`. Dependent phases can stack while a predecessor is in review.

| Phase | Lands                                                     | Done when                                                                         |
| ----- | --------------------------------------------------------- | --------------------------------------------------------------------------------- |
| F     | **Our air** in front of a cloud, if the panel asks (§5.3) | §5.3                                                                              |
| G     | **The descent cast** (§5.4): the stride is ADR-0079's     | A cast from 400 km to standing, at a rate the rig holds, with no frame that steps |
| H     | **Motion and the front** (§5.6), **boot** (§5.7)          | §5.6, §5.7                                                                        |

There is no phase I: beside a numbered phase the letter reads as a numeral.
The six phase C plates are the reference for later phases. F's first route
is ADR-0077, and the panel judges the cloud and ground horizons together at
G1 and G3 before the rest of F is taken.
[Default renderer and presets](../../docs/adr/0076-the-webgpu-cloud-renderer-is-takrams-port.md)

## 7. The traps already paid for

The build log's entries of 14 and 16 Nov 2026 hold them with their numbers.
The ones a later phase would otherwise find again:

- The port's composite assumes three's `QuadMesh`, whose v is 0 at the top. A
  plane's uv draws the sky's clouds on the ground.
- A pipeline the device refuses fails silently in the picture and makes the
  frame cheaper. On three 0.185 every preset that turns
  `accurateSunSkyLight` off did so on its first frame. A cost row is refused
  when the console holds a `THREE.TSL` error.
- A figure is read after the page's own loop has turned. Read straight after
  back-to-back `ir.gpu` frames, the march is rebuilt and the shadow atlas
  keeps the last preset's size: `high` after `low` reads 21.94 ms with no page
  frame between, and 24.93 with sixty.
- A chain is built beside the one still drawing. Anything the page holds for
  "the" cloud context is held per context.
- A lazy chunk that imports a module the page also loads re-partitions the
  page's chunks. The adapter takes the served predicate, the air's mapping
  and the weather's as arguments, and the gate's `chunks` stage reads the last build:
  `pnpm build` in `apps/game` is what counts them.
- The port's weather coordinate snaps in float32 along its cube face's middle
  meridian, 1.4 km of weather a step. An anchor there drew cumulus with square
  sides; the frame stands it at the face's cube coordinate (0.5, 0).

## 8. Open, and whose

- **Earth's far field.** Earth draws the volume under the deck's ceiling and
  the deck over it (ADR-0082). From the whole face the volume draws nothing,
  so E3's picture, which names Earth, is blank; a far picture baked from our
  climate, crossing by footprint as the weather plan's §5.4 asks, would draw
  the face and retire the deck. Not sized.
- **A low deck inside high ground.** The port measures its layers from the
  datum, and over 1,099 m of ground at 5°S 60°W `overcast`'s stratus, 300 to
  1,000 m up, lies under the drawn surface: from above the scene's depth
  hides it, and from 6 km up its share of the trace is 0. Standing the
  layers on the ground under the anchor is the candidate.
- **What goes upstream.** The far-plane fit of the shadow cascades and the
  first-frame compile are defects any consumer with a large far plane meets,
  and the face-middle cancellation any consumer whose camera stands there.
  The weather-read seam is carried as a patch (ADR-0080) and offered with
  them. Offering them to the port's author is cheaper than carrying patches.
- **The glory and the cloudbow.** They left with the native light; the Mie
  tables stay, read by the field's genera and by `apps/ingest`. "Over the
  deck" is one of the weather's pictures, and it is judged without a glory
  until someone asks for one.

## Related

- [The weather](the-weather.md) — the field, the pictures, the phases above the renderer
- [The frame](the-frame.md) — sampling, history, upsample and the three.js upgrade
- [three-clouds-webgpu](https://github.com/johnfewell/three-clouds-webgpu) (MIT) — the port, with `docs/EXPERIMENTAL.md` for every switch in §3
- [takram three-geospatial](https://github.com/takram-design-engineering/three-geospatial) (MIT) — the original, and the atmosphere
- [The look council](look-council.md) — the protocol the pictures are judged by
