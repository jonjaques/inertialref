# The scans: photographed ground for generated worlds

The ground is drawn from a palette and one baked noise. Every deposit on every
world has the same grain, because the grain is a 128³ texture of gradient
noise and nothing else. The design bible calls a biome's material set
[the art budget](../../docs/design/content.md#biomes) and no set exists. This
plan brings them in from what other people have already photographed and
given away: scanned ground, scanned rock, and the license bookkeeping a public
repository needs before the first file lands.

It is a plan, so it promises. When a phase lands, its decision moves into an
ADR and the section here goes.

| Reads with                                                                      | For                                                                |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| [ADR-0020](../../docs/adr/0020-the-face.md)                                     | The palette and the cover a scan is laid under                     |
| [ADR-0021](../../docs/adr/0021-the-ground.md)                                   | The grain a scan replaces, and the rocks that wear the ground      |
| [ADR-0059](../../docs/adr/0059-the-planetarium-plays-music-anyone-may-share.md) | The closed license set this plan copies                            |
| [Terrain](terrain.md#2-open-work)                                               | "Authored material sets, and the two techniques that wait on them" |
| [The frame](the-frame.md) §7, §9                                                | A bump has a unit; no one block format covers our players          |
| [Perf](perf.md#boot)                                                            | The boot line a compressed container also serves                   |
| [Generated assets](generated-assets.md)                                         | The deposits no scan covers                                        |
| [Art](../../docs/design/art.md#where-license-is-granted-and-where-it-is-not)    | Albedo is the body's; roughness and detail are art                 |

**Where the numbers come from.** A library's count, a license's words and an
asset's slug were read from the library's own page or API on 28 Nov 2026. No
pixel of any scan was looked at: a candidate is named for its title, its tags
and its capture method, and a plate decides. A byte count for a compressed
set is an estimate from a codec's published bitrates, and is marked as one.
A frame cost is [ADR-0026](../../docs/adr/0026-the-liquid.md)'s, on its own
operating point. A boot figure is [perf](perf.md#boot)'s, measured on the
production build with `scripts/drive.mjs --network 20`.

---

## 1. What the ground wears today

- **A palette of eight deposits.** Rock, regolith, basalt, sand, evaporite,
  ice, seabed and pigment, each a reflectance ratio against the body's own
  color, a roughness, a grain and a bump
  (`packages/rendering/src/terrainPalette.ts`). An eight-byte cover a vertex
  says where each lies (`packages/universe/src/cover.ts`), and
  `render/terrain.ts` layers them with `mix`.
- **One noise for all of them.** A 128³ RGBA8 texture, a value and its
  gradient, made in JavaScript at first use, 8 MB with no mips
  (`render/noiseTexture.ts`). The ground reads it three times a pixel: once
  for the 7 m micro band and twice for the grain under it, from 70 cm down.
  A deposit's `grain` and `bump` scale that one signal.
- **Roughness lights nothing on dry land.** The ground's light is
  lunar-Lambert with no specular lobe. `surfaceRoughness` reaches the water's
  glint and nowhere else.
- **Four rocks.** Displaced icosahedra from `packages/rendering/src/rockMesh.ts`,
  drawn as four instanced meshes in the ground's own material.
- **No compressed textures.** The 25 surface maps are WebP through
  `TextureLoader`, 25 MB in the repository, and warming them is 1,569 ms of an
  1,843 ms preload. They are 24.9 MiB of the 59.4 MiB a cold boot transfers
  with the clouds off, and that boot takes 26.6 s over 20 Mbit. Nothing loads
  KTX2.
- **Credits that stop at the repository.** `data/textures/` and `data/models/`
  each carry a manifest and a `LICENSE.md`. `NOTICE` credits the surface maps
  and not the models. The `/credits` page shows the soundtrack, the software
  and the techniques: `TEXTURE_ATTRIBUTION`, `SHAPE_ATTRIBUTION` and
  `MODEL_ATTRIBUTION` are exported and nothing reads them. Two hulls and
  nine of the maps are CC BY 4.0, and
  [the sustainability page](../../docs/design/sustainability.md) says
  attribution "must be in the game, not just the repository".

## 2. The license set is closed

A public repository and a static site hand every file they hold to anyone who
asks. ADR-0059 read the audio libraries against that and kept four licenses.
The same reading holds for a texture, and one clause is stronger: a texture is
never shipped as it was published. It is cropped, resampled, recolored, packed
with others into an array and compressed, and each of those makes an adapted
work.

| Taken                                                          | From                                                                                                                                                                      | What it owes                                                                                    |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| **CC0 1.0,** from a library that captures its own material     | [Poly Haven](https://polyhaven.com/license), [ambientCG](https://docs.ambientcg.com/license/), [cgbookcase](https://www.cgbookcase.com/textures), Smithsonian Open Access | Nothing. A credit is given anyway                                                               |
| **United States public domain,** with the agency's credit line | NASA, JPL, USGS, and LROC and HiRISE products taken from the PDS                                                                                                          | Acknowledgment; no insignia; no implied endorsement. Recorded as its own identifier, not as CC0 |
| **CC BY 4.0,** one asset at a time                             | The Mastcam-Z team's Perseverance outcrops on Sketchfab                                                                                                                   | Title, author, source, license and a statement of what was changed, on `/credits`               |

| Refused                                                     | Why                                                                                                                                                                                                                                                                     |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Any ShareAlike license                                      | A packed, recolored layer is an adaptation, and an array that holds one is one adapted work. ESA's imagery and its Gaia sky are CC BY-SA 3.0 IGO. USGS lists its blended Mars DEM as "MOLA (CC0) and HRSC (CC BY-SA 3.0 IGO)"; the MOLA-only product is the one to take |
| NonCommercial and NoDerivatives                             | The first contradicts what Apache-2.0 grants downstream. The second forbids the pipeline                                                                                                                                                                                |
| Megascans, and anything else under the Fab Standard License | Free again since 5 Nov 2026, and still not ours: no redistribution "on a standalone basis", and end users must be kept from extracting the content. A public repository and an open bucket are both                                                                     |
| Textures.com, Poliigon                                      | Textures.com names open-source release as forbidden                                                                                                                                                                                                                     |
| ShareTextures                                               | "Custom CC0 … with specific restrictions", among them no redistribution in collections. That is not CC0                                                                                                                                                                 |
| JAXA, CNSA, and ESA's standard license                      | Commercial use needs consent, and this repository grants it downstream                                                                                                                                                                                                  |
| A dataset with no stated license, or an aggregator's label  | OpenSVBRDF states none. VasTexture marks crops of other people's photographs CC0. MatSynth is an index to search, and a file is fetched from its first publisher                                                                                                        |

**A label is as good as the labeler's title.** CC0's own text disclaims
clearing anyone else's rights. So "first-party capture" is part of the rule:
Poly Haven's API names the photographer of each asset, and ambientCG's states
how each was made.

**The set is a type, not a review.** `apps/ingest/src/textureSources.ts`
already closes `License` to `'public-domain' | 'cc-by-4.0'`. It gains
`'cc0-1.0'`, and an asset under anything else is not representable.

**This amends one line of the bible.**
[The sustainability page](../../docs/design/sustainability.md) licenses
"authored art and audio" CC BY-SA 4.0. A borrowed asset inherits its source,
as the catalog does, and the record of this plan's first phase says so.

## 3. Constraints that bind

**The hue is the planet's.** A body's color is derived from its own facts,
its geometric albedo is on the list that is never tuned, and the palette
states every deposit as a ratio against that color. A scan of red Namibian
sand cannot bring its red. A scan brings what
[the art page](../../docs/design/art.md#where-license-is-granted-and-where-it-is-not)
licenses: detail.

**A term on the ground is a term on the sphere, or it is gone by the gate**
(rule 59). Every band of the ground's detail reaches zero by 0.9 of the
gate's footprint (ADR-0053).

**No fine coordinate comes from a float32 planetary position** (rules 52 and
58). The grain's domain is the anchor reduced modulo `GRAIN_PERIOD` on the
CPU in float64 (`grainWrap`), plus the patch-local offset. A scan is sampled
in that domain or one made the same way, with its mip level taken from the
pixel's footprint and never from a screen derivative.

**The ground is paid for by the fetch.** Standing two meters over the sea at
1920 × 1200 over a pixel ratio of 2, ten fetches a pixel drew 11.9 fps and
five drew 16.3 (ADR-0026). The ground reads three today.

**A stand-in is the program** (rules 56 and 57). The material compiles before
any array has loaded, against a stand-in filtered as the array will be, one
stand-in object a node.

**Boot is the download on a slow connection and the texture warm on a fast
one** ([perf](perf.md#boot)). Cold over 20 Mbit the page is more than 22 s
over its 4 s budget before a scan exists. Nothing here joins the preload or the boot's
download. A set loads when a descent first asks for the ground, and the
ground draws its noise until the set lands.

## 4. Borrow first

| What                                                                                             | Where, and license                                                                                                     | State on 28 Nov 2026                                                                                        |
| ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| 873 scanned textures and 522 models, each with its photographer, its real size and an MD5 a file | [Poly Haven's API](https://github.com/Poly-Haven/Public-API), CC0                                                      | Free for any use, with a user agent that names the caller                                                   |
| 2,047 materials, 361 of them photogrammetry                                                      | [ambientCG's API](https://docs.ambientcg.com/api/), CC0                                                                | Filter on the `creationMethod` code. The name beside it reads "Height field photogrammetry" for every asset |
| Lunar regolith simulant: 20 textures at up to 16K, and seven rocks dusted in it                  | [Poly Haven's Lunar Landscape](https://polyhaven.com/collections/moon), CC0                                            | Simulant from a lab floor, not regolith. Its own post claims nothing about albedo                           |
| Apollo samples and Antarctic meteorites as photogrammetry meshes                                 | [NASA Astromaterials 3D](https://ares.jsc.nasa.gov/astromaterials3d/faqs.htm), public domain                           | Real lunar basalt and breccia, at hand scale                                                                |
| Perseverance outcrops as meshes                                                                  | [Mastcam-Z on Sketchfab](https://sketchfab.com/mastcam-z), CC BY                                                       | Mars's own rock, already reconstructed                                                                      |
| `KTX2Loader`: builds a `CompressedArrayTexture` from a multi-layer KTX2, on `WebGPURenderer`     | three.js addon, MIT; the Basis transcoder beside it, Apache-2.0                                                        | In r187. Knows ETC1S, UASTC and UASTC HDR, and transcodes UASTC to ASTC, then BC7, then ETC2                |
| `ktx create`                                                                                     | [KTX-Software](https://github.com/KhronosGroup/KTX-Software) 4.4.2, Apache-2.0                                         | Stable. 5.0 is a release candidate                                                                          |
| Hex tiling                                                                                       | [Mikkelsen 2022](https://jcgt.org/published/0011/03/05/), [reference code](https://github.com/mmikk/hextile-demo), MIT | No TSL port was found. Three samples for one. Not taken first (§5.3)                                        |

`KTX2Loader` and its transcoder enter `apps/game` by name in rule 60's list.
`ktx` joins ImageMagick and ffmpeg in
[the development guide](../../docs/guides/development.md).

## 5. The design

### 5.1 A scan is a deposit's detail, as a ratio and a slope

Each deposit of the palette takes one layer of an array. A layer holds what a
scan knows and the palette does not:

- **Its albedo as a ratio to its own mean.** In linear light, each texel is
  divided by the scan's mean. On the ground it multiplies the deposit's
  palette color, where `mottle` multiplies it now. The body keeps its hue and
  its albedo exactly, and the scan's structure survives.
- **Its relief as a slope in meters per meter.** Poly Haven states each
  scan's real size, so its height has a unit. The slope adds to
  `slopeOfDetail` under `bumped()`, which is how the grain enters, and two
  layers' slopes blend linearly.
- **Its height,** for the blend of §5.2.

**The far field does not move.** A ratio's mean is one and a slope's is zero,
so a scan faded to its mean by the gate is the ground as it is drawn today.
The sphere needs nothing, and no plate taken above the fade changes.

**A mapped body takes it too.** Where a photograph supplies the albedo, the
ratio multiplies the photograph.

**What is dropped.** A scan's own hue, and with it the two tones of dust on
rock, unless a plate asks for a mask channel. Its roughness, until dry land
has a specular term to spend it on; ice is where that is asked first, and it
is its own decision.

### 5.2 Where two deposits meet

The stack is `mix` by the cover's weights. With a height on each layer the
mix can take the higher of the two inside a band, so sand lies between stones
and does not fade across them
([Mishkinis, "Advanced Terrain Texture Splatting"](https://www.gamedeveloper.com/programming/advanced-terrain-texture-splatting)).
Outside the band one layer is read. The band is a branch, as the gullies are.

### 5.3 The fetches

The currency is fetches a pixel, and the naive sum is ruinous: two textures,
three planes of a triplanar projection, three taps of a hex tile and two
layers in a blend are 36.

- **One texture a layer, if it holds.** Slope x, slope y, luminance ratio and
  height in four channels is one fetch where the grain is two. Four
  uncorrelated channels in one block is the weak point of BC7 and ASTC. The
  first experiment compares it with two textures on three scans, at a
  standing stance, on a normal buffer.
- **One projection a pixel.** The candidates are the body-fixed axes with the
  dominant plane taken and a blend only near a change of plane, and the cube
  face's own two axes with a second plane on steep ground. The first is
  continuous everywhere and blends over more of the globe. The second is one
  fetch on most ground and has twelve edges to hide. A cast along a cube edge
  and one along a 45° parallel decide.
- **No hex tiling at first.** The macro band above the scan never repeats
  (ADR-0053), the scan fades once a pixel covers a few of its texels, and
  the rocks stand on it. If a period shows on a plate at a hover, Mikkelsen's
  node is the port, on the dominant plane alone.
- **A tile divides the wrap.** Each layer is resampled so its tile divides
  `GRAIN_PERIOD`, or the period becomes the least common multiple and stays
  under the 45 m at which float32 still resolves microns.

**The target is the three fetches the ground reads now.** The micro band at
7 m stays noise; the two grain octaves are what a scan replaces.

**If the fetches do not fit,** the named out is to draw a patch's blended
material once into a tile of its own when the patch arrives, as
[Far Cry 5](https://www.gdcvault.com/play/1025261/Terrain-Rendering-in-Far-Cry)
does, and read one texture after. It costs memory a patch and a second cache
to evict. It is named, not scheduled.

### 5.4 Which scan for which deposit

Candidates, by name and tag. All are CC0 photogrammetry unless marked.

| Deposit   | Poly Haven                                                          | ambientCG                       | Covered?                                                                                 |
| --------- | ------------------------------------------------------------------- | ------------------------------- | ---------------------------------------------------------------------------------------- |
| Regolith  | `moon_01` to `moon_04`, `moon_dusted_01` to `_05`, `moon_macro_01`  | `Ground048`, `Gravel043`        | Yes, and best of all                                                                     |
| Rock      | `rock_face`, `cliff_side`, `aerial_rocks_02`, `rocks_ground_05`     | `Rock044`, `Rock045`, `Rock050` | Yes. Several carry moss; the bare ones are taken                                         |
| Basalt    | `dark_rock`, `dark_rock_02`, `rock_ground`                          | `Rock041`, `Rock047`, `Rock048` | Dark rock, yes. No scan of a pahoehoe or an aa field                                     |
| Sand      | `aerial_sand`, `sand_02`, `dense_sand`, `gravelly_sand`, `red_sand` | `Ground054`, `Ground080`        | Beach and gravel, yes. No scan of wind ripples; the dune sets are procedural             |
| Evaporite | `dry_ground_01`, `mud_cracked_dry_03`, `cracked_red_ground`         | `Ground031` (one photograph)    | **A stand-in.** Cracked mud, not salt polygons                                           |
| Ice       | `snow_02`, `snow_field_aerial`                                      | `Snow005`, `Snow014`            | **Snow only.** No glacier, no ridged ice, no nitrogen ice; the `Ice` sets are procedural |
| Seabed    | `coral_mud_01`, `damp_beach_sand`, `brown_mud_03`                   | `Ground026`, `Ground057`        | Intertidal, which is what a camera can reach                                             |
| Pigment   | `aerial_grass_rock`, `mossy_rock`, `lichen_rock`                    | `Ground037`, `Moss001`          | Yes, as a mat on the ground. The pigment's hue is the body's                             |
| Riverbed  | `dry_river_pebbles`, `ganges_river_pebbles`, `river_small_rocks`    | `Gravel008`, `Gravel035`        | Yes. Not a deposit of the palette: the bed the cover marks wet                           |

**The ratio is what makes a stand-in honest.** A scan gives structure and the
planet gives color, so cracked mud under an evaporite's 1.9 reflectance is a
salt pan's color on a mud pan's cracks, and dusted simulant under a tholin
world's palette is dark dust. That is a likeness of form and not of
substance. Every stand-in in the table ships, and each is a layer a better
one replaces with no change to code.

**What no scan covers,** on either library: salt-crust polygons, fresh lava,
sulfur plains, glacier and ridged ice, nitrogen ice, tholin deposits and a
rubble pile's surface. Nobody has photographed Io's ground. Those are
[generated assets](generated-assets.md)' first subjects.

### 5.5 The files

- **Sources stay out of git.** An entry in a sources file names the upstream
  URL and its checksum; the build fetches into `.data/`, as the surface maps'
  does. A 16K scan is hundreds of megabytes and the upstream holds it.
- **`apps/ingest` builds the arrays.** Resample to 1K, divide by the mean,
  derive the slope from the height at the scan's stated size, pack, and
  `ktx create` to UASTC with mips. One array a world family, so an airless
  moon loads three layers and not nine.
- **Outputs are committed and content-named,** beside a manifest of every
  source: its id, title, authors, source URL, license, the license page as it
  read on the day, the retrieval date, both checksums, what was changed and
  the credit line.
- **The manifest writes the credits.** `/credits`, `NOTICE` and the per-file
  license annotations are generated from it, so a credit cannot be dropped by
  a rename.

**Bytes, estimated.** A 1K layer with its mips is 1.4 MB on the GPU in ASTC
or BC7. Over the wire, UASTC with rate-distortion and Zstandard is assumed at
3 to 5 bits a pixel: 0.5 to 0.9 MB a layer. Nine layers, the eight deposits
and the riverbed, are 4 to 8 MB in the one-texture layout and twice that in
two. That is under
[the technical budget](../../docs/design/technical.md)'s 12 MB a biome by an
order, and it replaces the 40 to 120 MB
[the modes page](../../docs/design/modes.md) feared. At 20 Mbit, 4 to 8 MB is
1.6 to 3.2 s of the connection alone, which is why a set trails a descent
and never the boot. Three scans are encoded and weighed before a budget is
written down.

**Where they are served from** follows the bytes: a file under 25 MiB can be
a static asset, cached across builds by the service worker, and
[hosting](../../docs/hosting.md) already names material sets as R2's third
tenant if the set outgrows that.

### 5.6 Rocks

**The defect.** Four shapes, each a noise on a sphere, on every world.

**The route.** A scanned rock is a shape. Poly Haven's seven lunar rocks are
6,000 to 19,000 triangles as published; Astromaterials 3D has Apollo's own
samples. `apps/ingest` welds, simplifies and writes each as the arrays
`rockMesh` returns, at about a thousand triangles, and the scatter picks
among them by angularity as it does now.

**They keep the ground's material.** ADR-0021 refused a rock its own, and a
scan's texture would be a rock the color of Namaqualand on every world. The
scan of §5.1 gives its faces their grain.

**This amends the bible,** which counts the rocks as "generated — displaced
icospheres" and twenty meshes the art budget does not spend
([content](../../docs/design/content.md#content-volume-at-launch)). A scanned shape costs no
art either, and each one is a pipeline to compile at boot, so the count stays
near eight.

**Size, estimated:** 250 lines. **Done when** a plate of a rock field on Luna
and on one generated world is preferred by the blind panel over the four
icosahedra, and the boot's compile census grows by the count stated.

### 5.7 What else was looked at

| Asset                                                       | Verdict                                                                                                                                                              |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hull wear: ambientCG's scratch, smear and imperfection sets | Roughness-only overlays, which is the cheap way to make a clean hull read as used. Taken with [the frame](the-frame.md) §6, when a hull has something to reflect     |
| Real ground photographs from rovers and Apollo              | Public domain, and poor texture sources: hard sun, perspective, no height. They are the reference a palette and a rock field's size distribution are checked against |
| Environment maps and star maps                              | The game computes its own sky from its own catalog. NASA's Deep Star Maps and ESA's Gaia images are not needed, and ESA's are ShareAlike                             |
| Published global maps for the moons that have none          | NASA's 3D Resources holds Titan, Enceladus, Triton and others. That is the surface maps' pipeline, not this one, and `textureSources.ts` says why each was left      |
| Spark's real-time GPU codecs                                | The shaders are under an EULA. Not for an Apache-2.0 tree                                                                                                            |
| XUASTC                                                      | A third to a half smaller than UASTC on paper. r187's transcoder does not read it                                                                                    |

## 6. The order

Each phase lands green on its own, as a pull request targeting `main`. Every
plate set has one site in Sol and one in a generated system, in daylight.

| Phase | Lands                                                                                                                                                                                      | Done when                                                                                                                                                                                       |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | **The ledger.** The license set as a type; one manifest schema for textures, models and scans; `/credits` and `NOTICE` generated from it; a check stage that fails on a file with no entry | The surface maps, the hulls, the station and the walker are credited on `/credits`; a file added with no entry fails `pnpm check`                                                               |
| 2     | **The loader and the layout.** `KTX2Loader` and an array node behind the stand-in rules; three scans encoded both ways                                                                     | A GPU test reads each layer of a two-layer array at a stated level; the two layouts are weighed in bytes, in transcode time and on a normal buffer; the layout is chosen                        |
| 3     | **One family, end to end.** Regolith, rock and basalt, on Luna and on a generated airless moon                                                                                             | The blind panel prefers the plates at a stance and at a hover; a cast across the gate shows no step; `presets:compare` moves no picture above the fade; the ground row is no slower on `ir.gpu` |
| 4     | **The other deposits,** with §5.4's stand-ins, and the blend of §5.2                                                                                                                       | A plate a deposit on a world that has it, stand-ins among them                                                                                                                                  |
| 5     | **Rocks** (§5.6)                                                                                                                                                                           | §5.6                                                                                                                                                                                            |
| 6     | **The surface maps in the same container,** which is [the frame](the-frame.md) §12's item 7 and [perf](perf.md#boot)'s boot line                                                           | `warming surface maps` is re-measured on a cold boot at two window sizes, and the maps' 24.9 MiB and the 20 Mbit boot are re-measured beside it: neither may grow                               |

Phase 1 comes first and changes no pixel. It closes a debt the tree already
has, and every later file, a scan or [a generated one](generated-assets.md),
lands through it. Phase 3 edits `render/terrain.ts` where the grain is read.
The cloud's shadow multiplies the beam some hundreds of lines away
([ADR-0078](../../docs/adr/0078-a-clouds-shadow-is-one-term-in-the-ground-the-sea-and-the-sphere.md)),
as one factor of `sunReach`
([ADR-0084](../../docs/adr/0084-how-much-of-the-sun-reaches-a-point-is-one-product.md)).

Phase 6 trades one boot line for another. A block-compressed container ends
the decode, which is the fast connection's cost. The 25 maps are 172
megapixels in 24.9 MiB, 1.2 bits a pixel as WebP, read from the files'
headers. At the 3 to 5 bits §5.5 assumes for UASTC they are 61 to 103 MiB,
which is the slow connection's cost two to four times over. So the phase
weighs ETC1S against UASTC on the same maps, lets the maps of bodies out of
view trail the reveal as [perf](perf.md#boot) asks, and takes a container
only if both figures hold.

## 7. Risks

- **A label that was not the labeler's to give.** The manifest is the
  defense: one asset is removed and the arrays rebuilt.
- **A library changes its terms.** Megascans changed twice in two years, in
  opposite directions. CC0 cannot be withdrawn from a copy already taken, and
  the license page as it read on the day is kept beside the manifest.
- **Scans read as Earth.** A beach is a beach. The ratio removes its color
  and not its pebbles, and a world with no water has no rounded pebbles. The
  plate review is the control, and the lunar set is the proof that a scan can
  read as somewhere else.
- **A period at a hover.** §5.3's hex tiling is the answer held back.
- **Bytes on a slow connection.** The boot is download-bound at 20 Mbit, and
  every set is more download. A set is fetched on a descent, one family at a
  time, and a build stage states the bytes each world's ground asks for.
- **Taste.** "Reads as a Moon, not as noise" is [terrain](terrain.md)'s open
  plate review, and this is what it has been waiting to judge.

## 8. Decided, and what is still open

**Decided,** by the owner on 30 Nov 2026:

1. **Every stand-in ships.** Cracked mud as a salt pan and snow as an icy
   moon's shell go in with the rest, with no review a plate. A
   [generated layer](generated-assets.md) or a real scan replaces one when
   it exists (§5.4).
2. **The build names itself to a library.** The fetch from Poly Haven's API
   sends a user agent that names this project and its repository, as their
   terms ask.
3. **CC BY is taken one asset at a time,** each on the owner's yes, with its
   full credit on `/credits` (§2). The Mastcam-Z outcrops are the first
   asked for.
4. **The credits the tree owes today are paid ahead of phase 1.** A small
   change renders the surface maps', the shape models' and the hulls'
   attribution lists on `/credits` and adds the models to `NOTICE`. Phase 1
   replaces those hand-kept lists with the manifest's.
5. **The Phobos map keeps USGS's label, and its credit names its authors.**
   The map is the Mars Express SRC mosaic, made by DLR's HRSC team
   ([Willner et al. 2008](https://doi.org/10.1051/0004-6361:200809787)) and
   published by USGS, whose
   [page](https://astrogeology.usgs.gov/search/map/phobos_mars_express_src_global_mosaic_12m)
   gives "public domain" as its access constraint and "please cite authors"
   as its use constraint. ESA's own terms for Mars Express images are
   ShareAlike (§2), and the publisher of record states otherwise for this
   product, which the owner accepts. The credit, which names NASA and USGS
   and not the authors, is corrected with decision 4's change.
6. **Ceres and Vesta keep `public-domain`, with the basis stated.** Both
   mosaics are NASA Dawn data in the PDS that DLR produced. USGS's
   [page for Ceres](https://astrogeology.usgs.gov/search/map/ceres_dawn_fc_global_mosaic_400m)
   gives "None" as its access constraint and "please cite authors" as its
   use constraint, and states no license. The label is this repository's
   reading of that and not a grant, and the source record says so. Pluto's
   and Charon's pages read the same way. So phase 1's manifest carries, for
   every `public-domain` entry, the sentence the label rests on and where it
   was read.

**Open.**

- **A hue channel.** Dropping a scan's two tones is the cheap layout. Whether
  regolith reads flat without them is phase 3's first plate.

## Related

- [Terrain](terrain.md) — the open work this closes a line of
- [Generated assets](generated-assets.md) — the deposits no scan covers
- [The shadows](the-shadows.md) — what gives a scanned rock its ground
- [Content § biomes](../../docs/design/content.md#biomes) — the sets the bible commits to
- [Hosting](../../docs/hosting.md) — R2, and the 25 MiB a static asset may weigh
- [Heitz and Neyret, "High-Performance By-Example Noise using a Histogram-Preserving Blending Operator"](https://eheitzresearch.wordpress.com/722-2/) and [Burley, "On Histogram-Preserving Blending for Randomized Texture Tiling"](https://jcgt.org/published/0008/04/02/) — the blends hex tiling is built on
- [REUSE 3.3](https://reuse.software/spec-3.3/) — per-file license annotations for binary files
