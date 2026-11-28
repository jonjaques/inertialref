# ADR-0082: Earth's clouds are the volume's under the deck's ceiling

Status: accepted · 28 Nov 2026. Amends
[ADR-0070](0070-the-weather-is-a-bodys-own-and-a-layer-turns-with-its-world.md)'s
served set: every wet world, Earth among them. Amends
[ADR-0076](0076-the-webgpu-cloud-renderer-is-takrams-port.md): an ordinary
Earth view draws the volume under the ceiling and the deck over it.

## Context

The volume served a body unasked only when it was wet and wore no authored
deck. Earth wears one, a photograph on a shell lifted 0.4% of the radius,
which clears over the last quarter of that height as the eye descends into
it. So an ordinary Earth view drew the deck, and only a picture that named
Earth drew the volume there. The weather plan kept that rule until the volume
could draw Earth with its shadow, its light and its climate. ADR-0078 gives
it the shadow, ADR-0077 the light and ADR-0080 the climate, and the author
decided that Earth goes over to the volume.

The volume cannot take the deck's place at every height. The port's world is
a tangent fit about one anchor under the eye (`cloudsFrame.ts`), and our
cover is baked over a window of ±0.454 of a cube coordinate round it
(`cloudsCover.ts`), whose nearest edge is 1,989 km of arc away. On the rig, at 1440 × 900 on
the dev build, under `overcast` over the Atlantic:

| Eye over the datum | Share of the trace's texels holding cloud |
| ------------------ | ----------------------------------------- |
| 3,189 km           | 0.35%                                     |
| 7,622 km           | 0.14%                                     |
| 13,622 km          | 0.04%                                     |

From the whole face the volume draws nothing, where the deck draws the
planet's weather. At 1,000 km under the climate it draws a cloud field whose
stock-map repeat shows as a regular tiling, and the deck reads better there.
At 400 km, E1's height, it holds.

## Decision

**The served set is every wet world. The volume serves a body that wears a
deck unasked only while the eye is under the deck's ceiling, 316 km over its
datum, and over the last fifth under it the volume fades out as the deck
fades in. A picture still names a decked body, so the picture's weather
draws whole at the picture's own height.**

- **The ceiling is where the ground's horizon meets the cover window's
  nearest edge.** From height `h` the horizon stands `acos(R/(R + h))` of arc
  out. The window's boundary, walked in the port's cube-sphere mapping, is
  1,989 km of arc from the anchor at its nearest, and the anchor stands up to
  20 km behind the eye before it is taken again (`CLOUDS_ANCHOR_REACH`). The
  arc θ that leaves gives `h = R·(1/cos θ − 1)`, 316,449 m at WGS84's
  equatorial radius, and `DECK_CEILING` in `render/cloudLevers.ts` is
  316,400. `cloudsCover.test.ts` walks the boundary and holds the constant at
  or under it. The horizon is the spherical datum's, the one the port's
  world is drawn on: Earth's flattened ground has another, and over a pole
  at 300 km it reaches about 1,993 km, a few kilometers past the window's
  nearest edge. A cloud top stands over the horizon, so the farthest clouds the
  eye sees, under 400 km past it at 12 km up, read the edge's cover clamped:
  a continuation of the window's last row, not our climate.
- **The volume and the deck cross over one band.** `volumeShare` is 1 on a
  body with no deck, and on a decked one falls by a smoothstep from 1 at 80%
  of the ceiling to 0 at it; `deckShare` on a body served unasked is its
  complement. The chain writes the volume's share into its composite, which
  scales the layer's premultiplied light and opacity, and the deck's scales
  the deck's opacity and the shadow its map casts on the sphere. A body
  whose share is 0 is not a candidate, so the chain stops serving Earth
  exactly where its clouds have faded out.
- **A deck yields to clouds that composite, in the same frame.** What the
  deck reads is the body whose clouds the frame composites, not the body the
  chain serves: a chain whose air's tables are still baking composites
  nothing, and the deck stays whole until the volume over it draws
  (`cloudsComposite`). The scene's frame callbacks run before the chain
  picks its body, so the sensor names it once the clouds' frame has begun
  and before the scene draws, through `engine.deckYield`, with how strongly
  the frame composites it and the levers it drew under, and the decks are
  set again from that: on the body composited, the complement of the
  volume's share (`deckShareOf`). A deck and the volume over it are decided
  by one frame, a cut and a forced lever included, and sum to one whatever
  height each would have read: the scene's eye and the chain's camera stand
  apart in a chase view.
- **The volume's shadow fades with it.** The ground, the sea and the sphere
  take the volume's shadow at the composite's share, so a volume fading out
  does not cast at full strength from under the deck.
- **A picture forces a decked body.** The hold writes the picture's address
  into `served` when the body is outside the set or wears a deck, so E1 at
  400 km and E3's whole face keep the volume and report their weather.
- **A canvas with no cloud renderer keeps every deck.** The WebGL fallback
  never serves, so its share is 1 everywhere.
- **The share reaches the clouds chunk as an argument.** `App` hands the
  lazy chunk `cloudsServed` and `volumeShare` folded into one function of a
  body and a height. Imported by the chunk, `cloudLevers.ts` would be a
  module the page and the chunk share, and the page's chunks re-partition.

## Alternatives considered

**The served set with no ceiling**, the deck hidden wherever the volume
serves Earth. Outside every air the volume serves the largest wet body in
view, which in Sol is Earth from anywhere, and past 3,000 km it draws nothing
there: an Earth with no clouds from every distance farther out.

**The deck always on, under the volume's composite.** The deck is drawn on
the scene's under pass, so the volume would cover it where it draws cloud and
leave it showing where the volume is clear. Between the deck's own fade and
orbit that is two weathers on one planet, the deck's photograph between the
climate's clouds.

**A hard switch at the ceiling.** One frame of a climb would trade the
volume's clouds for the deck's. The crossfade costs one smoothstep and a
uniform the composite already has.

**Making the volume draw the whole face.** It needs a cover over the whole
disk and a frame that is not a tangent fit about one anchor. That is the
port's world, not a setting, and it is not sized.

## Consequences

On the rig, an unasked stance over the Atlantic under the climate, looking
35° down: the volume serves Earth at 2, 240, 270, 285 and 300 km, thinning
from 270 km as the deck comes up under it, and at 330 and 1,000 km the
volume serves nothing and the deck draws alone.

- **E3's whole face is still blank under a picture.** The picture forces the
  volume, and the volume draws nothing from there. The capture refuses a
  still that reports another weather, so the plate stays the volume's until
  the volume can draw the face.
- **A low deck can stand inside high ground.** The port measures its layers
  from the datum, so over 1,099 m of ground at 5°S 60°W `overcast`'s stratus,
  300 to 1,000 m up, lies under the drawn surface and the scene's depth hides
  it from above. That is ADR-0080's frame, and the deck's ceiling does not
  touch it.
- **The handover breaks two rules of the weather plan's far field (§5.4).**
  It crosses by altitude, where the plan crosses two representations by
  pixel footprint so that a zoom and a descent meet one band, and the far
  picture is the photograph, not a picture made from the field the near one
  reads. Between 253 and 316 km the climate's clouds give way to another
  weather, and a long lens from over the ceiling shows the deck at a
  footprint the volume would draw. Both rules hold of a far representation
  baked from our climate; until one is built, the deck is the only cloud the
  page has past the window, and the ceiling is the window's own geometry.
