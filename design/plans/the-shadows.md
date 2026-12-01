# The shadows: one answer to how much of the sun reaches a point

One thing in the frame casts a shadow on another: a cloud, on the ground, the
sea and the sphere within 200 km of the eye. Everything else is dark where it
faces away from the star and lit everywhere else: a crater rim lays nothing
across its floor, a hull lays nothing on its pad, Io's shadow never crosses
Jupiter, and the station flies lit through the 36 minutes of each orbit it
spends behind Earth. This plan gives every material one question to ask, how
much of the sun's disk reaches this point, and answers it in layers, each from
the cheapest thing that can answer at its scale. The cloud's answer is the
first layer in the tree, and the rest stand beside it.

It is a plan, so it promises. When a phase lands, its decision moves into an
ADR and the section here goes.

| Reads with                                                                                                   | For                                                                        |
| ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| [ADR-0078](../../docs/adr/0078-a-clouds-shadow-is-one-term-in-the-ground-the-sea-and-the-sphere.md)          | The cloud's shadow: one term in the direct beam, which this product joins  |
| [The clouds](the-clouds.md) §5.1                                                                             | What the cloud's shadow still lacks: orbit, the hull and the flare         |
| [The weather](the-weather.md) §6                                                                             | What a cloud's shadow does to the ground, the air, the hull and the flare  |
| [The air](the-air.md#the-terminator-steps-at-the-descent-gate)                                               | The terminator's step at the gate, which §5.2 closes                       |
| [The frame](the-frame.md) §4, §6                                                                             | One depth for many readers, and the hull's light from everywhere but a sun |
| [Stations](satellites.md#not-in-this-plan)                                                                   | The hull eclipse it left out                                               |
| [ADR-0027](../../docs/adr/0027-the-rings.md)                                                                 | The two ring shadows that exist                                            |
| [ADR-0063](../../docs/adr/0063-the-weather-draws-between-a-scene-pass-under-the-clouds-and-one-over-them.md) | The two scene passes a shadow map is drawn beside                          |
| [Perf](perf.md#the-camera)                                                                                   | The frame the shadows have to fit in                                       |

**Where the numbers come from.** One cost here is measured in this tree: the
cloud shadow's, which is ADR-0078's, at its own operating point. A length or a
width is arithmetic from a body's radius and the sun's angular size. Any other
cost is its author's, on their hardware, and is named with it. A state of
three.js is
the `r187` tag's, read on 28 Nov 2026. A size is an estimate of mine in lines
of our own code, made from reading and not from building, and is marked as
one.

---

## 1. What casts today

Five terms darken a point for something other than its own facing, and each is
a body's own feature:

- **The volume's shadow on the ground, the sea and the sphere.**
  `cloudSunlight` multiplies each material's direct beam where the beam is
  formed (`render/cloudsSunlight.ts`). It reads the port's shadow cascades
  through uniforms and an atlas stand-in the page owns
  (`render/cloudsShadow.ts`), and fades to the whole beam between 150 and
  200 km from the eye. It is the one term of the five that all three surfaces
  take
  ([ADR-0078](../../docs/adr/0078-a-clouds-shadow-is-one-term-in-the-ground-the-sea-and-the-sphere.md)).
- **The planet's shadow on its rings.** A cylinder behind the body along the
  sun, on the ring material alone (`render/planet.ts`, `createRingMaterial`).
  Its edge is a fixed ±3% of the body's radius, whatever the sun's size there.
- **The rings' shadow on the sphere.** The sun ray is met with the ring plane
  and the strip's alpha read at that radius, with a hard step at the ring's
  two radii (`createPlanetMaterial`). The ground and the sea do not take it,
  and `solar/smallBodies.ts` gives four solid bodies rings.
- **The 2D deck's shadow on the sphere,** a displaced read of the deck's map,
  scaled by the deck's share of the clouds. Earth wears the one deck, which
  draws from 316 km up, with the volume under it
  ([ADR-0082](../../docs/adr/0082-earths-clouds-are-the-volumes-under-the-decks-ceiling.md)).
- **The planet's own shadow in its air,** in the transmittance table: a ray
  that meets the datum sphere is zero.

`sunVisibility` in `render/flareMath.ts` is a fifth, on the CPU, for the eye
alone: it dims the flare behind a body's limb.

Who shadows whom, today:

| Caster ↓ / receiver → | Sphere                             | Ground and sea | Rocks         | Hulls, stations, the pad, the walker | Rings | Air                | Volumetric clouds |
| --------------------- | ---------------------------------- | -------------- | ------------- | ------------------------------------ | ----- | ------------------ | ----------------- |
| The body's own bulk   | yes                                | yes            | yes           | no                                   | yes   | yes                | yes               |
| Its relief            | no                                 | no             | no            | no                                   | —     | no                 | no                |
| Another body          | no                                 | no             | no            | no                                   | no    | no                 | no                |
| Its rings             | yes                                | no             | no            | no                                   | —     | sphere's veil only | no                |
| Its clouds            | within 200 km; Earth's deck beyond | within 200 km  | within 200 km | no                                   | no    | no                 | themselves        |
| A hull, a pad, a rock | no                                 | no             | no            | no                                   | no    | no                 | no                |

The rocks take the cloud's shadow because they wear the ground's material.
From orbit over a generated wet world nothing casts: the cascades stop at
200 km from the eye, and only Earth has a deck.

The one shadow map any material reads is the clouds' atlas. `castShadow` and
`receiveShadow` appear nowhere under `apps/game/src`.

**Two lighting systems meet in the frame.** Everything planetary is a
`MeshBasicNodeMaterial` with a hand-written light: the sphere, the ground, the
sea, the rocks (which wear the ground's material), the rings and the shells.
Every glTF model is a `MeshStandardNodeMaterial` lit by three.js lights that
`scene/CameraRig.tsx` mounts: a point light at the key star's drawn position,
an ambient term and a fill. A shadow has to enter both.

## 2. What a shadow is here

**The sun is a disk, and its size is the body's.** Its angular radius is
0.267° at Earth and 0.028° at Saturn, and a generated world close to its star
sees one over a degree. A shadow's edge is `d · 2 tan r` wide at a distance
`d` behind what casts it: 9.3 m per kilometer at Earth. The edge is the
measurement a hard step gets wrong, and the ring's fixed 3% is one.

**Relief casts farther than any shadow map reaches.** A 5 km peak under a sun
2° up lays 143 km of shadow, and 57 km at 5°. Fifty kilometers along it the
edge is 465 m wide. From 400 km, with a 60° field over 1,080 rows, a pixel at
the nadir is about 430 m, so that shadow is a few hundred pixels long: it is
[the terminator detail](../../docs/design/art.md#the-beauty-budget) every
orbital photograph is taken for. A depth map from the sun is at its worst
there. Its texels stretch without bound along ground the light grazes, and
what casts lies up to hundreds of kilometers outside the view.

**A hull's shadow is short.** A body 46 m across has an umbra 4.9 km long at
Earth's distance. Above that height over the ground its shadow is all
penumbra and fades to nothing.

**An eclipse is decided inside the sun's own width.** Earth's umbra is
1.38 × 10⁶ km long. The station crosses the edge of it 2,293 km behind the
limb, where the penumbra is 21 km wide: under three seconds at 7.66 km/s,
before the air's refraction stretches it.

So no one mechanism answers. A moon is a sphere and its shadow is geometry.
Relief is a heightfield and its shadow is a horizon. A hull is a mesh a few
tens of meters across and its shadow is a small depth map. A rock is smaller
than a texel of any of them.

## 3. Constraints that bind

**A compressed body is not metric against the near field.** Past 2 × 10⁶ m of
surface distance a body is drawn nearer and smaller, radially about the eye
(`packages/rendering/src/placement.ts`), and two bodies' drawn positions can
reverse their depth order. One light-space map cannot hold a moon and the
ground under the eye. Each layer is evaluated in the frame its receiver is
true in: body-fixed meters from the patch anchor on the ground, the body's own
radii on the sphere, render meters near the eye for a model.

**The sun's direction is taken two ways, and a shadow needs the true one.**
The sphere and the ground take the difference of two drawn positions
(`render/bodyUniforms.ts`, `scene/TerrainPatches.tsx`). The cloud adapter
takes the difference of the two true offsets from the eye, "never of the two
render positions, which carry compression's parallax"
(`render/cloudsFrame.ts`). An eclipse is decided inside a quarter of a degree,
so every occluder and the sun reach a shadow term as true offsets from the
receiver, formed in float64 on the CPU. The cloud's shadow is cast along the
true direction, which is the port's sun, onto a ground lit along the other.
What the two differ by on a plate is not measured.

**The ground and the sphere shade alike** (rule 59). Every factor that lands
on `render/terrain.ts` lands on `render/planet.ts` and `render/water.ts` in
the same change, through one node, and a GPU test holds them to one value at
the descent gate. The cloud's term lands that way. The ring's and the deck's,
two of the five terms of §1, break the rule as they stand.

**No shader sees an absolute planetary position** (rules 52 and 58). The
ground's point is `positionLocal`, anchor-relative, with the eye as
`eyeLocal`. ADR-0078 set the form a surface hands a light term that is asked
at a point: the point in render space, in true meters about the eye. The
ground and the sea hand `positionWorld`, and the sphere undoes its compression
about the eye first. The product takes the same point, so the cloud's factor
and these enter by one convention.

**A material holds nodes of the page's own, and never a rig's.** The cloud's
shadow is built once a page over its own uniforms and a stand-in with the real
atlas's sampling contract, and the chain on screen copies its values in each
frame, because a material built over a rig's nodes holds a disposed pass once
the rig is rebuilt (ADR-0078). A caster's map and the near map are read the
same way: a fixed set of slots, filled a frame, so that a caster arriving
changes a value and no program.

**Tiles are not on the GPU.** The producer's buffers are read back and reused
a batch at a time; the CPU keeps the fields, 36 KB each, up to 3,840 of them
(`engine/terrainStreamer.ts`). ADR-0023 names a GPU-resident tile cache as the
next seam and does not build it. A shadow that marches the heightfield per
pixel has nothing to march.

**The frame is forward, at four samples, with no depth before lighting.** The
scene pass writes reversed depth32float at 4× MSAA (`render/sensor.ts`,
`render/createRenderer.ts`), from a near plane of 0.05 m to a far one of
10¹⁰ m. A single-sample copy exists only where the clouds draw
(`render/cloudsDepth.ts`). A screen-space shadow reads depth before the pixel
is lit, which this frame cannot yet give it.

**The ground misses vsync on a Retina window before any of this.** 12.39 ms at
1920 × 1080 and 26.20 ms at 2880 × 1800 on the M5 ([perf](perf.md#the-camera)).
A term a fragment pays is paid there. A term a vertex pays is not.

**The sun moves fast under warp.** Anything rebuilt when the sun moves is
rebuilt every frame at a high rate. A record that does not depend on the sun
is not.

**A binary has two suns, and the frame lights from one.** `scene.stars[0]` is
the direction; a body's `sunlight` sums every star's irradiance along it
(`packages/rendering/src/scene.ts`). A second direction is a second
evaluation of every layer, so each layer says what a second sun costs it.

## 4. Borrow first

By the order in [the clouds](the-clouds.md) §2: a setting, an adapter, a
patch, a fork. What exists, with its license and its state on 28 Nov 2026:

| What                                                                                                                                                            | Where, and license                                                                                                                                                                                       | Serves       | State                                                                                                                  |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | ---------------------------------------------------------------------------------------------------------------------- |
| Eclipse shadows for up to four spherical occluders, with a limb-darkened table                                                                                  | [CosmoScout VR](https://github.com/cosmoscout/cosmoscout-vr), `resources/shaders/eclipseShadows.glsl`, MIT; [Schneegans et al. 2022](https://serwiss.bib.hs-hannover.de/files/2556/Ahlers_Real_Time.pdf) | §5.1         | 243 lines of GLSL to port to a TSL node and a CPU twin                                                                 |
| Horizon maps as a truncated Fourier series per texel, in a quadtree, evaluated in one pass                                                                      | [Fritsch et al., HPG 2025](https://doi.org/10.2312/hpg.20251171); the implementation is CosmoScout's, MIT                                                                                                | §5.2         | The evaluation is borrowed. Their horizons are made offline, three minutes a 256² patch                                |
| `ShadowNode(light, shadow)`: a second argument takes a `LightShadow` that is not the light's own                                                                | three.js core, MIT                                                                                                                                                                                       | §5.3         | In r187. One sun can own several small maps                                                                            |
| `SunLight` and `SunShadowNode`: two cascades in one atlas, fitted by bounding sphere, texel-snapped                                                             | three.js addon, `examples/jsm/lights/`, MIT                                                                                                                                                              | §5.4         | In r187. The cascade count is a module constant of 2                                                                   |
| `CSMShadowNode`: N cascades, `maxFar`, reversed depth                                                                                                           | three.js addon, `examples/jsm/csm/`, MIT                                                                                                                                                                 | §5.4, second | In r187. One depth texture a cascade in every receiver; a fixed up axis; a custom filter is not copied to the cascades |
| `ScreenSpaceShadowNode`: Bend Studio's screen-space shadows as a compute pass, 60 samples                                                                       | `@takram/three-geospatial`, vendored here already and credited in `NOTICE`; Sony's Apache-2.0 notice on the file                                                                                         | §5.5         | Needs single-sample depth before lighting                                                                              |
| `createCloudShadowNode`: the sun's transmittance through the port's cascades, at any point                                                                      | `three-clouds-webgpu`, a dependency                                                                                                                                                                      | §5.6         | In the tree as `cloudSunlight` (ADR-0078), to 200 km from the eye                                                      |
| Sky visibility from a height map: a horizon search in 16 directions, the cosine-weighted sky above it in closed form, and the hidden share lit by what hides it | [Houston, "Enhancing Slop New York's Lighting"](https://ben3d.ca/blog/enhanced-slop-new-york-lighting), code in `bhouston/slop-newyork`, MIT                                                             | §5.7         | A fork's branch. The contract is what is taken                                                                         |

A three.js addon enters `apps/game` by name in rule 60's list, as `GLTFLoader`
does ([the frame](the-frame.md) §8).

## 5. The layers

Every layer is a factor in 0..1 of one product, **the sun's reach**: the share
of the sun's disk a point sees. It multiplies the direct beam and nothing
else, at the one line where each material forms that beam,
`dayColor · sunThrough(…) · cloudSunlight(…)`. The skylight a surface keeps
in shadow is §5.7's. A layer with nothing
to say is a uniform branch not taken, so a dry airless moon with no neighbor
in the sky pays for its own relief and no more.

Each factor that is geometry has a CPU twin in `packages/rendering`, which
imports no three.js, and a `*.gpu.test.ts` holding the graph to it.

### 5.1 One body's shadow on another, and the rings'

**The defect.** No body shadows any other. A Galilean moon's shadow does not
cross Jupiter, Earth does not darken the Moon, and a hull behind a planet is
lit ([stations](satellites.md#not-in-this-plan)). The ring's edge ignores the
sun's size, and the ring's shadow stops at the sphere.

**The route is arithmetic.** An occluder is a sphere, and the share of the
sun's disk it hides from a point is the overlap of two circles. CosmoScout's
shader is that test for four occluders with six evaluations, from the plain
overlap to a table that carries limb darkening, which their paper shows a
linear edge gets visibly wrong. It is ported as one TSL node and one function
in `packages/rendering`.

- **Occluders are chosen on the CPU, per receiver, per frame,** from true
  positions: a body's parent, its moons and its siblings. One is kept only
  when its disk and the sun's can overlap somewhere on the receiver; the rest
  leave the branch untaken. `SunFlare.tsx` builds the same list for the eye,
  and the two share it.
- **An oblate occluder** is a sphere in a space scaled along its axis.
- **The rings join the product on every surface.** The ring's shadow becomes
  a slant optical depth, `exp(−τ / |cos θ|)`, read over the penumbra's width,
  on the ground and the sea as on the sphere. The planet's shadow on its ring
  is this section's occluder test with the true penumbra, in place of the
  cylinder.
- **A model takes it per object.** A hull is small against any penumbra that
  crosses it, so the reach is evaluated at its center on the CPU and enters
  the key light through three's own shadow seam, `light.shadow.shadowNode`,
  as a uniform updated per object. The seam takes a node, so the cloud's
  factor at the hull's center multiplies in on the GPU with no readback, which
  is how [the weather](the-weather.md) §6.4 asks for it. Whether that seam
  composes with §5.3's map in one node is its first experiment.
- **The flare and the clouds take one scalar each:** the eye's, which the
  flare has, and the served body's under the eye, which scales the sun the
  cloud adapter hands the port.

**What it does not do.** The air inside a moon's umbra dims at its surface
point and not along the ray. The red light Earth's air bends into its own
umbra ([Schneegans et al. 2025](https://cgvr.cs.uni-bremen.de/papers/cgf25/paper1037_CRC-1.pdf),
MIT) waits for a lunar-eclipse picture to ask.

**A second sun** is a second evaluation, a few dozen operations a fragment.

**Size, estimated:** 500 lines. **Done when** the graph and its twin agree in
a GPU test; an annular case reads `1 − (r_occ / r_sun)²`; a moon's shadow
lies on the line through the star and the moon to within a pixel on a Jupiter
plate and on a generated giant's; a cast of the station entering Earth's
shadow dims over the penumbra's width and not in one frame; and a ringed
world's ground and sphere agree across the gate.

### 5.2 The ground's own shadow

**The defect.** Relief casts nothing. The ground carries the sun past the
horizon by `√(2h/R)` of each point's own height and the sphere by its whole
relief's, which is a step at the gate
([the air](the-air.md#the-terminator-steps-at-the-descent-gate)). The sky a
point sees is read from its normal's tilt alone.

**The route is a horizon record on every vertex, not a map of the sun.** For
each vertex the record holds the elevation of the horizon as a function of
azimuth, as a truncated Fourier series, after Fritsch et al. The sun reaches
the vertex by the share of its disk above the horizon at its azimuth. That
answer has the properties §3 asks for:

- **It does not depend on the sun.** Warp, a second sun and planetshine each
  cost one more evaluation and no rebuild.
- **It lives in the tile's own frame.** No world position, no origin snap, no
  depth encoding and no MSAA touch it.
- **It needs nothing outside the frustum at draw time.** What casts from
  200 km away is already in the record.
- **Its penumbra is right by construction:** the step is the sun's diameter
  wide in elevation, so the edge widens with the distance to what casts it.
- **It is the sky visibility too** (§5.7).

**It rides the way the cover rides.** Tiles are not textures here, so the
record is bytes on the vertex beside `terrainCover`, with its morph twin, and
it is evaluated in the vertex stage. Their own table has the vertex stage as
the cheap one: on an RTX 2050 at 1920 × 1080, sixteen coefficients a vertex
draw their frame in about 4.1 ms and eight a fragment in about 5.4. The
existing `daylight` term and its `pastHorizon` are this term's special case
for a point with nothing round it, and they go.

**What the paper does not give is the making.** Theirs is a brute-force march
of a DEM offline: 150 compute hours for Mars at 800 m. Ours is made with the
tile, on any body, in milliseconds. The proposal, which the first experiment
judges:

1. **The root is marched once per body.** The 96 level-2 tiles the orbital
   bake already holds are the whole globe at about 40 km a cell on Earth. Each
   vertex marches its azimuths over them on the curved body, with steps that
   double with distance
   ([Snyder and Nowrouzezahrai 2008](https://cim.mcgill.ca/~derek/files/publication-files/hfvisib.pdf)).
   The horizon's dip under a high point, the `√(2h/R)` the ground computes
   today, comes out of that march.
2. **A child inherits.** Its horizon at an azimuth is the higher of two: its
   parent's record at that place, which holds everything farther than the
   parent's own cell, and a short sweep of the child's own bordered field for
   what the parent's lattice was too coarse to see
   ([Timonen and Westerholm 2010](http://wili.cc/research/hfshadow/hfshadow.pdf)
   sweep a whole line in linear time). The streamer draws a parent until its
   child is built, so the parent's record is at hand when the child asks.
3. **It is presentation.** It is made from the drawn field (rule 53) in
   `packages/rendering`, on the pool beside the mesh, enters no state hash and
   is never persisted (rule 15).

**What has to be true first, and is not known.**

- **The error of inheritance.** A parent's horizon is interpolated to a child
  vertex that stands higher or lower than the parent's surface there. The
  instrument is a float64 march of `drawnElevation` in Node, at Luna's Tycho
  under a 2° sun and at one generated body's highest relief, and the record
  is held to it in degrees of horizon.
- **How many coefficients.** Their best is sixteen complex pairs at half
  precision. Eight bytes a vertex resolve 45° of azimuth and blur a narrow
  valley's walls; sixteen cost a quarter more than the 64 bytes a patch
  vertex carries now (`render/groundWear.ts`). The oracle's sites decide.
- **The azimuth's frame.** East and north from the body's pole, which the
  relief record already uses, are singular at two points.
- **Memory.** A record of 16 bytes on 4,761 samples is 76 KB beside a field's
  36 KB, in a cache of 3,840, on a tour that ends at 906 MB of heap
  ([perf](perf.md#memory-and-the-resident-world)).

**Who reads it.** The ground and the sea, per vertex. The rocks, per
instance, as they read the cover. The sphere, from a third target of the
orbital bake drawn from the same 96 tiles: a 40 km texel holds the mean of
what its ground would say, which is what a disk at that distance shows. A
hull on the ground reads it at its own position on the CPU, as one scalar.

**What it does not do.** A point above the ground, a ship in a valley or the
air itself, is answered by the ground under it. Shafts of sun through a
mountain's gap ([art](../../docs/design/art.md#the-beauty-budget)) need the
shadow along a ray, which is a different record (§9). Its edge is as sharp as
a mesh cell and no sharper; what is under a cell is §5.5's.

**Fallback,** if the series cannot hold a crater's rim: a height of shadow
swept across a clipmap round the eye for the sun as it stands
([Willmott's height-map shadows](https://www.andrewwillmott.com/tech-notes)),
rebuilt as the sun moves and held under warp.

**Size, estimated:** 1,100 lines, the largest item here: 500 for the making,
300 to carry the record where the cover goes, 150 to read it, 150 for the
bake's target. **Done when** the record agrees with the oracle within the
bound the experiment sets, at a site in Sol and one in a generated system; a
cast across the descent gate at a terminator shows no frame that steps; a
plate of Luna's terminator from orbit shows rims on floors; the ground row at
2880 × 1800 moves by under 0.5 ms on `ir.gpu`; and the bytes are stated.

### 5.3 A hull, a station, a pad, a walker

**The defect.** A hull does not shadow itself, a truss does not shadow its
arrays, and nothing a model stands on is darker under it.

**The route is three.js's own shadow map, fitted to what casts.**

- **The key becomes a direction.** It is a point light at the star's drawn
  place, whose shadow is a cube. A star at these distances is a direction: the
  true one of §3, which also ends the hull's light and the ground's light
  disagreeing.
- **One small map a caster.** A `LightShadow` with an orthographic camera
  fitted to the caster's bounding sphere in the light's frame, built as
  `shadow(light, thatShadow)`. A 46 m hull in 1,024² is 4.5 cm a texel at any
  distance from any origin, and the map moves with the hull, so the origin's
  snap never moves its texels. A budget of two to four maps, given to the
  nearest casters.
- **The ground under it reads the same map.** The ground's material calls the
  node itself, through the page's own slots (§3), with the point it hands the
  cloud's shadow. A hull is always in true
  meters, and a structure is drawn only within 100 km on a body that is not
  compressed (`packages/rendering/src/scene.ts`), so the frame is metric
  there. The map's far plane reaches the ground along the
  light, and the shadow fades out by the hull's own umbra length, 4.9 km for
  the Rocinante at Earth.
- **A caster that does not move against its light,** a pad, is redrawn when
  the sun has moved a texel (`shadow.autoUpdate`).
- **The walker** is inside its ship's map near it, and has a 256² map of its
  own on open ground.

**What has to be true first.**

- **A bare `ShadowNode` in a material no three light touches.** The ground is
  a `MeshBasicNodeMaterial`. Whether the node's own update runs there is one
  prototype.
- **Two scene passes.** A map is drawn lazily, inside the first render that
  needs it, once a camera a frame. The frame draws the scene twice where the
  clouds draw, on two layer masks (rule 69), and the shadow camera's layers
  decide what casts. The casters are on both layers.
- **The jitter.** Under temporal reconstruction the upscaler jitters the
  projection before the scene pass. The clouds' atlas, prepared before the
  jitter, was rendered twice a frame, and it is prepared in the sensor's
  `beforeScene` for that reason (ADR-0078). A caster's map is fitted to the
  caster and not to the view, so the jitter should not move it; a count of
  shadow passes a frame under `temporal:native` says.
- **Compile-ahead.** `compileAsync` builds no shadow pipeline
  ([three.js #35086](https://github.com/mrdoob/three.js/issues/35086)), so
  `render/warmup.ts` draws each map once behind the cover (rule 61).
- **`depthNode`.** A material's is copied into the shadow pass. Three of ours
  set one (`cinematicStage.ts`, `entryTrace.ts`, `galaxyVolume.ts`); none
  casts, and the phase says so in a test.

**The edge.** three's WebGPU path has a five-tap PCF and no contact
hardening. The radius is set from the caster's size and the sun's. A
hardening filter is taken when a plate asks.

**A second sun** is a second set of maps, for the player's hull only.

**Size, estimated:** 500 lines. **Done when** the Rocinante in Mars orbit
shades its own hull and the same hull on the Mars pad lays a shadow whose edge
is `h · 2 tan r` wide at the pad, within a texel, in a GPU test on an analytic
box; a plate in a generated system shows the same; the station's truss crosses
its arrays; and the frame moves by under 0.5 ms a map at 1920 × 1080.

### 5.4 Everything near the eye on the ground

**The defect.** Up to 4,000 rocks stand on the ground with nothing under
them. ADR-0021 records that under a high sun a rock reads as a black
silhouette, with no channel left to tell it from the ground.

**The route starts as a setting.** One map round the eye for the things on
the ground: the rocks, the structures, any hull and the walker. The ground
does not cast into it, because §5.2 is its shadow, which keeps several
hundred patches out of every shadow pass. `SunLight` as shipped is two
cascades in one atlas, sphere-fitted and texel-snapped, with its far set to a
few hundred meters. It fades to the whole beam over the last quarter of its
reach, as the cloud's does, so its edge is never a line on the ground. The
rocks are four instanced draws.

**If two cascades do not serve,** `CSMShadowNode` behind a subclass that
gives it an up axis that holds still on a planet and snaps against the anchor
frame.

**Size, estimated:** 250 lines. **Done when** a rock field at a standing
stance under a 20° sun has a shadow under every rock within the map's reach,
on a plate at one Sol site and one generated; a walk across a rebase shows no
frame where the shadows shift, on a cast; and the ground row moves by under
1 ms at 1920 × 1080.

### 5.5 What is smaller than a texel

**The defect.** The gullies, the micro band and the grain are slopes on a
normal and cast nothing. A pebble is under any map's texel.

**The route is takram's screen-space shadow node,** which is in the tree. It
marches the depth buffer toward the sun for sixty samples in a compute pass.

**What has to be true first: depth before lighting.** That is a depth
pre-pass, with the beauty pass drawn on its depth. Houston's rebuilt frame
does exactly that and reports that each pixel is then shaded once. On a
ground that is fill-bound that may pay for itself, and it draws seven million
triangles twice. The experiment is the Retina ground row with the pre-pass on
and nothing reading it. It is run before phase 1, because its answer is a
perf figure on its own and decides [the frame](the-frame.md) §4's pyramid as
well as this layer. If the row gets no slower, the pre-pass is taken, the
nearest of its four samples is level zero of [the frame](the-frame.md) §4's
pyramid, and this layer is a setting. If it gets slower, this layer waits.

**Size:** one rig session to decide.

### 5.6 The clouds

A cloud shadows the ground, the sea and the sphere through `cloudSunlight`
(ADR-0078). It is the first factor of this product in the tree, and where it
multiplies the beam is where the product goes: phase 1 puts the sun's reach
on the same line of the three materials and moves the ring's and the deck's
factors onto it from `lit`. `cloudSunlight` stays its own node, asked for by
name through the renderer's context, because the port is a chunk a page may
never load.

Its cost is the one measured row here: eight PCF taps a fragment on the three
materials take G1's frame from 14.46 to 15.18 ms at 1920 × 1080 on the dev
build.

What it lacks is [the clouds](the-clouds.md)' to close (§5.1 and §5.4
there), and three parts of that meet this plan:

- **A hull.** The cloud's factor enters the key light by the seam §5.1 opens
  for the eclipse.
- **Orbit.** Past 200 km from the eye nothing casts, and the descent gate on
  G1's world, between 1,200 and 2,500 km, has no cloud shadow on either side.
  `experimental.distantCloudShadows` is that plan's candidate. The sphere's
  relief shadow at that range is the horizon record in the orbital bake
  (§5.2), and the two are judged on one orbital plate.
- **Inside a deck.** The clean descent steps for one frame at 911 m, with the
  shadow on the ground spreading as the march turns grainy. Phase 1's view
  draws each factor alone,
  the cloud's among them, which says whether the cascades step or the history
  does.

This plan owes that one two things: the eclipse's scalar on the sun the
adapter hands the port (§5.1), and no edit to `render/clouds*.ts` outside a
change agreed there.

### 5.7 The light that is left

**The defect.** With a shadow in the frame, what fills it is the picture.
Under air the fill is the sky, which the ground already takes out of the beam.
On an airless world the fill is the 3% that Enhanced adds and nothing in the
photographic modes, where a real crater floor is lit by its own sunlit wall.

**The route.**

- **The sky a point sees is the record's.** The share of the hemisphere above
  the horizon replaces the tilt of the normal in `skyView`, on the ground and
  the sphere alike.
- **The hidden share is lit by what hides it.** Houston's contract: a source
  answers with its light and its coverage, and what it covers is not also lit
  by the sky behind it. The ground that hides the sky is sunlit ground of the
  body's own albedo. One bounce, one color.
- **Planetshine** is a second direction: the parent's disk, its albedo and
  its phase. It takes §5.1 and §5.2 at a vertex's cost.
- **A hull in shadow** has [the frame](the-frame.md) §6's environment or it
  is black. That item lands before §5.3 turns a hull's far side dark.

**Size, estimated:** 250 lines. **Done when** a seeded Monte Carlo over the
same heightfield in Node, as §6.2 of the weather uses for a deck, agrees with
a shadowed crater floor's radiance within a bound the phase states; and the
blind panel prefers the plate.

## 6. One setting, and the budget

Shadows are one row of the display's settings, held in `state/preferences.ts`
and carried to the engine by `state/engineKnobs.ts`, in the manner of
`render/quality.ts`: each step is one lever with a measured cost, and not a
ladder of looks.

| Lever                 | Steps               | Pays                                       |
| --------------------- | ------------------- | ------------------------------------------ |
| The eclipse (§5.1)    | Always on           | A few operations a fragment                |
| The horizon (§5.2)    | Always on           | A vertex, and memory                       |
| A caster's map (§5.3) | 0, 1 or 3 maps      | A depth pass a map, one compare            |
| The near map (§5.4)   | Off, 1,024², 2,048² | Two depth passes, two compares             |
| Contact (§5.5)        | Off, on             | A pre-pass and a compute pass              |
| The clouds' (§5.6)    | On with the clouds  | Eight taps a fragment: 0.72 ms, as in §5.6 |

The two that are always on are also the two that run on the WebGL 2 path,
which has no compute and takes no maps in this plan. The clouds' row is not
this setting's: it follows the clouds' own switch and preset.

**The default** is the two that are always on, one caster's map and the
1,024² near map. Contact is off until its experiment says. The MacBook Air's
default is set from a run on the Air and not from the mini's figures.

**The budget is a target until a row is measured,** and one is. At the
default the Retina ground row moves by no more than 1.5 ms over the frame
with the clouds' shadow in it, and the watchdog's ladder drops the near map
before it drops the render scale.

**Bindings.** On a page that loads the clouds, the ground, the sea and the
sphere each hold the clouds' atlas, one sampled array texture more than a
static reading of their materials shows. A caster's map and the near atlas
are one each. The compiled counts on the three are taken, with the clouds
on, before a map is added to any surface.

## 7. The order

Each phase lands green on its own, with its picture and its numbers, as a
pull request targeting `main`. Every plate set has one point in a generated
system, and the dark pictures are compared with `presets:compare --all`.

| Phase | Lands                                                                                                                                                                                                                                                                 | Done when                                                                                   |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| 1     | **The instrument and the seam.** A debug view of the sun's reach on a white world, whole and a factor at a time; the Node oracle; the product on the cloud term's line, with the ring's and the deck's factors moved onto it; the true sun direction on every surface | `presets:compare` shows no picture moved but by the direction, and that move is stated      |
| 2     | **The eclipse and the rings** (§5.1)                                                                                                                                                                                                                                  | §5.1                                                                                        |
| 3     | **The horizon** (§5.2): the experiment, then the ground, the sea and the rocks, then the sphere and the gate                                                                                                                                                          | §5.2                                                                                        |
| 4     | **The light that is left** (§5.7), with the hull's environment from [the frame](the-frame.md) §6                                                                                                                                                                      | §5.7                                                                                        |
| 5     | **A caster's map** (§5.3)                                                                                                                                                                                                                                             | §5.3                                                                                        |
| 6     | **The near map** (§5.4)                                                                                                                                                                                                                                               | §5.4                                                                                        |
| 7     | **Contact** (§5.5), if its experiment says so                                                                                                                                                                                                                         | A plate at a standing stance where a gully has a dark side the normal alone did not give it |

Phases 1 and 2 are the first work of this plan, [the scans](the-scans.md)
and [generated assets](generated-assets.md) together, and §5.5's pre-pass
experiment is one rig session beside them.

Phase 1 comes first because every later phase is judged through its view. It
edits the three materials at the line where ADR-0078 put `cloudSunlight`, and
nothing under `render/clouds*.ts`. [The clouds](the-clouds.md)' open phases,
F, G and H, work the port's side of that seam: its air, its descent and its
motion. Phase 4 comes before the maps so that no plate is taken of a hull
that is black on its far side.

## 8. Traps others have paid for

- **`shadowPositionNode` is gone** from r183. The hooks are
  `castShadowPositionNode` and `receivedShadowPositionNode`.
- **Logarithmic depth is ignored under reversed depth** from r187. The WebGL
  fallback is logarithmic; it takes no maps here.
- **A custom shadow filter is not copied to `CSMShadowNode`'s cascades,**
  silently. The pull request that fixed it was closed unmerged.
- **`BatchedMesh.setVisibleAt` hides an instance from its own shadow**
  ([#35087](https://github.com/mrdoob/three.js/issues/35087)). The rocks are
  `InstancedMesh`.
- **`presets:compare` skips the dark pictures** unless asked, and a shadow
  plan's pictures are dark.
- **A cost row is refused when the console holds a `THREE.TSL` error.** A
  pipeline the device refuses makes the frame cheaper
  ([the clouds](the-clouds.md) §7).
- **A last cascade has no far edge.** The port's, fitted to the view's first
  200 km, lay on the ground below the eye under a high sun, and from 600 km
  up drew a rectangle of shadow in the middle of the disk (ADR-0078). Every
  map here fades out inside its own reach.
- **A far cascade's texel is wider than what casts.** From 100 km up a
  cumulus's shadow is a blot several times the cloud (ADR-0078). The near
  map's reach is set by the texel a rock needs, and not by the view.

## 9. Not in this plan

| Left out                                    | Why                                                                                                                                                                                            |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Virtual shadow maps                         | three's `VirtualShadowNode` was closed unmerged on 6 Nov 2026, at about 30 fps on a Mac mini by its reviewer. The one library, Sundial (MIT), takes a fixed scene box and a narrow three range |
| Ray-traced shadows                          | No browser ships WebGPU ray tracing; the `rayQuery` proposals were opened on 13 Oct 2026. `three-mesh-bvh`'s WGSL traversal is marked unstable and has no published timing                     |
| The ground in a cascade                     | §2. It is also 877 patches a shadow pass                                                                                                                                                       |
| Shafts of sun through relief                | takram's shadow length reads a cascade the ground is not in. The seam is a height of shadow along a ray, §5.2's fallback record, and it is named, not scheduled                                |
| Relief's shadow on a cloud                  | It needs the shadow along a ray above the ground (§5.2), read inside the port's march                                                                                                          |
| A cloud's shadow on the air, and its shafts | [The weather](the-weather.md) §6.3, with the port's `lightShafts`                                                                                                                              |
| Variance and moment filters                 | Two blur passes a map and light that leaks. three's own sun shadow refuses them                                                                                                                |
| Shadows inside a station                    | [The frame](the-frame.md) §6: r188's kit                                                                                                                                                       |

## 10. Decided, and what is still open

**Decided,** by the owner on 30 Nov 2026:

1. **A second sun casts through the cheap layers and one map.** It has the
   eclipse, the horizon and the player's hull's map, and no near map of its
   own. The first binary plate may ask for more.
2. **The default** is the eclipse, the horizon, one caster's map and the
   1,024² near map (§6).
3. **An eclipse's edge is the plain overlap first.** The limb-darkened table
   is taken when a plate of an edge is judged against a photograph, and
   whether it ships as a file or is baked at boot is decided then.
4. **The pre-pass experiment is run early** (§5.5), before the shadow phases.
5. **Phases 1 and 2 are built first** (§7).

**Open.**

- **The default on the Air.** Every figure here will be the mini's until a
  run on the Air sets it.

## Related

- [The clouds](the-clouds.md) — what the cloud's shadow still lacks, and the borrowing order
- [ADR-0078](../../docs/adr/0078-a-clouds-shadow-is-one-term-in-the-ground-the-sea-and-the-sphere.md) — the cloud's shadow as it stands
- [The weather](the-weather.md) — what a shadow does to the air under it
- [The frame](the-frame.md) — the depth pyramid and the hull's environment
- [The air](the-air.md) — the terminator's step, and the sky a shadow keeps
- [Rendering](../../docs/concepts/rendering.md) — the frame as it stands
- [Fritsch et al., "Fast Planetary Shadows using Fourier-Compressed Horizon Maps"](https://doi.org/10.2312/hpg.20251171), HPG 2025
- [Sanders, "Between Tech and Art: The Vegetation of Horizon Zero Dawn"](https://media.gdcvault.com/gdc2018/presentations/gilbert_sanders_between_tech_and.pdf), GDC 2018 — a height-field cascade for the far sun, and one map for the player alone
- [Patry, "Real-Time Samurai Cinema"](https://www.glowybits.com/talks/real-time_samurai_cinema/) — the sun's shadow on forward scattering, sky visibility on the rest
- [Bend Studio, "Inside Bend: Screen Space Shadows"](https://www.bendstudio.com/blog/inside-bend-screen-space-shadows/)
