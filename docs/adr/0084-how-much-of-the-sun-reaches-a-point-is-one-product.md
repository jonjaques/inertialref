# ADR-0084: How much of the sun reaches a point is one product, over true offsets

Status: accepted · 22 Dec 2026. Builds on
[ADR-0078](0078-a-clouds-shadow-is-one-term-in-the-ground-the-sea-and-the-sphere.md),
whose cloud shadow becomes one factor of it, and on
[ADR-0027](0027-the-rings.md), whose strip a ring's shadow is read from.

## Context

A cloud shadowed the ground, and beyond that nothing in the frame stood in
another thing's light. Io's shadow did not cross Jupiter. The station flew lit
through the 35 minutes of each orbit it spends behind Earth. The key light
shone through planets.

What shadows there were had each been written where it was wanted. The rings'
shadow and the deck's were on the sphere alone, and rode with the terminator
into the diffuse light and the glint, with the ring multiplied again by hand
into the veil. The planet's shadow on its rings was a cylinder with an edge of
3% of the radius, whatever the star's size in that sky.

The direction the light came from was wrong too. Six materials took it as the
difference of two drawn positions. Distance compression
([ADR-0003](0003-render-coordinates.md)) is radial about the eye and each body
has a factor of its own, so that difference is nowhere's direction. From
5,000 km over a red dwarf's planet it left the true one by 4.7°. The clouds'
port took the true one, so a cloud's shadow and the ground it fell on were lit
from two places.

An eclipse is decided inside the star's own width, half a degree at Earth and a
tenth of one at Jupiter. Nothing off by degrees can draw one.

## Decision

**The share of its star that reaches a point is one product, `sunReach`, formed
once in each material from factors that are geometry, over offsets taken in
float64 from true positions.**

- **One direction and one field.** `starDirection` recovers a true offset from
  the eye out of a placement's drawn direction and its true distance, and is
  the only place a surface's sun comes from. `sunField` holds a frame's
  shadows: for each body, its star, what can hide some of it from somewhere on
  the body, and its ring. Everything asks it: the surfaces, the flare's
  exposure, the clouds and the hulls. Every body is a candidate for every
  other, and no table of parents and moons is kept.
- **Two answers, by where the thing stands.** What is past the air dims the
  star before the air has it: the beam, the skylight, and the air's own light.
  What is in the air dims the beam alone. So `above` is the eclipse and the
  rings, and `beam` is that with the deck and the clouds.
- **An eclipse is the overlap of two disks,** as CosmoScout VR's
  `eclipseShadows.glsl` takes it, asked of the gap between the star's center
  and the body's limb. An oblate body is a sphere in the space stretched along
  its axis. Four slots a surface, fullest first, in one loop.
- **A ring is a slant optical depth,** `exp(−τα / |cos θ|)`, read from the
  strip the ring is drawn with over the width of the star's own disk. Every
  surface of a ringed body takes it, the ground and the sea among them.
- **A hull is told one number.** `sunField.at` answers for its center on the
  CPU, and the key light carries it through three's `light.shadow.shadowNode`
  with the clouds' factor beside it (`render/hullSun.ts`). three draws no map
  for a light that brings its own node.
- **The uniforms are in the body's own radii about its center.** The unit
  survives compression, and the axes are the asking material's: render space
  for the sphere, body-fixed for the ground.
- **A view draws it.** `ir.reach(view)` shows a white world lit by the whole
  product or by one factor, through a uniform, so no program is rebuilt for it.
  A ray oracle in Node (`sunOracle.ts`) is what the arithmetic is held to.

## Alternatives considered

**CosmoScout's test as written.** It squares the distance between two centers
in units of the star. A limb a radian across is two hundred of the Sun's radii
at Earth and a thousand at Jupiter, and in float32 the difference of two such
squares has lost the star's width. Taking the gap first keeps it: the graph is
within 1.7 × 10⁻⁵ of the float64 function over seven pairs, from Phobos on Mars
to a red dwarf's moon.

**CosmoScout's limb-darkened table.** The owner's ruling is the plain overlap
first. A star is darker toward its limb, so a shadow's outer edge is a few
percent deeper here than it should be, and a plate judged against a photograph
is what asks for the table.

**A shadow map for a moon.** A drawn scene is not metric past the near field.
Two bodies' drawn positions can stand in the wrong order, and no one light
space holds a moon and the ground under the eye.

**One share for a whole body.** A moon's shadow is a spot. Io's is 3,700 km on a
planet 143,000 km across.

**Giving each hull its own light.** three keys a program on its lights, so a
station arriving would rebuild every hull's.

**The reach in a hull's `userData`.** `Object3D.clone` copies that through
JSON, and each clone of a cached model would hold a dead copy of its
template's record. It is a WeakMap from the mesh.

**The flare's occluders from the field.** The flare has to agree with the disk
that is drawn, sunk datum and lifted ground included, so it keeps its own list
and shares the arithmetic. Against a body within 30 of the star's own radii it
takes the overlap; past 60 it keeps its ramp, 4.5% of the body's radius, which
a planet's limb needs under air.

**The flare at the star's center.** A share is not a place. In a lens that
resolves the disk, a glare drawn at the center of an eclipsed star is a lamp on
the moon's dark face. It rides the moon's edge into the crescent and ends in
the middle of it, and a ring of the star, which has no such point, has no
glare.

**A slot at a time, written out.** Four copies of the overlap behind four
tests cost the ground 0.14 ms at 2880 × 1800 where no slot is filled. The loop
costs one more uniform buffer.

## Consequences

On a Jupiter plate Io's shadow stands 0.05 px from the line through the Sun and
Io, and on a generated giant's its moon's stands 0.15 px from it. An annular
eclipse reads `1 − (r / r☉)²`. The ground and the sphere under one shadow agree
within 2.2 × 10⁻⁴ for a moon's and 0.0084 for a ring's, the second being the
chord of the sphere's facets.

The station's sun sets in nine seconds. Its penumbra is 21 km wide and the
orbit crosses that at a slant. In a cast at 60 Hz the largest change between
two frames is 0.4% of the whole fall.

On the Mac mini, an M6, at 2880 × 1800, the least of three `ir.gpu(135)` reads
interleaved with the build before it:

| View                                     | Before   | After    |
| ---------------------------------------- | -------- | -------- |
| Tau Ceti II's ground, nothing in its sun | 12.85 ms | 13.04 ms |
| Saturn over its rings                    | 3.69 ms  | 4.48 ms  |
| Jupiter under Io's shadow                | 3.71 ms  | 4.13 ms  |

On the CPU the field is 4 µs a frame for seven bodies and 18 µs for the
seventeen beside Saturn, and each hull asks it for 1 µs. With the clouds on, a
sphere's fragment stage binds 10 textures and 5 uniform buffers, and the
ground's 7 and 5.

Of the thirteen plates, five move and eight do not, and it is the direction
that moves them: 9.1% of the pixels of `the-rings`, 4.7% of `tau-ceti-dusk`,
2.1% of `centauri-daybreak`, 1.7% of `far-shore`, a third of that the clouds'
own difference between two takes, and 1.6% of `far-ringrise`, whose giant is at
the half phase its star gives it and not gibbous. No plate has a moon's shadow
in it.

- **A model is black where only its star lit it.** The staged fill and ambient
  hold a hull in the enhanced picture. In a photographic one nothing does until
  a hull has an environment.
- **The air is dimmed at a point and not along a ray.** Under a moon's umbra
  the sky takes the share at the surface under it, and at the shell the share
  at the ray's lowest point. The red light Earth's air bends into its own umbra
  is not drawn, so a totally eclipsed Luna is black.
- **The clouds take one share for the whole sky,** the one at the place under
  the eye, and none of the rings'.
- **A ring shades no hull,** and the 2D deck shades the sphere alone.
- **One star is eclipsed.** A frame takes its direction from the brightest star
  in its sky and its strength from the sum of them all, so in a binary an
  eclipse of the one takes the other's light with it. The owner's ruling gives
  a second sun its own eclipse, and it needs its own direct light on every
  surface first.
- **An oblate body the size of its star's disk is out by up to 0.16** at a
  tenth of flattening, where the disk's ellipse is taken for a circle. A giant
  is never that small from anything it shadows.
- **Two bodies in front of one star multiply,** which counts their overlap
  twice.
- **A measured figure is a spheroid here,** of its equator's mean radius.
- **`renderer.shadowMap.enabled` is on,** with no map drawn. It is part of
  every pipeline's key, so the factory sets it before anything compiles and
  `<Canvas shadows>` keeps it. A real map composes with the reach in the same
  node, which `hullSun.gpu.test.ts` draws.
