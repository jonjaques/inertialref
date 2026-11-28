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
(`cloudsCover.ts`), which is ±2,048 km of arc. On the rig, at 1440 × 900 on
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
deck unasked only while the eye is under the deck's ceiling, 343 km over its
datum, and the deck fades in over the last fifth under it. A picture still
names a decked body, so the picture's weather draws at the picture's own
height.**

- **The ceiling is where the eye's horizon meets the cover window's edge.**
  From height `h` the horizon stands `acos(R/(R + h))` of arc out, so the
  window's arc θ gives `h = R·(1/cos θ − 1)`, 343,400 m at WGS84's equatorial
  radius (`DECK_CEILING` in `render/cloudLevers.ts`). Under it every cloud
  the eye can see is baked from our climate. `cloudsCover.test.ts` holds the
  constant to the window, so a wider window moves the ceiling with it.
- **The volume picks a decked body under the ceiling alone.** The chain's
  pick of the served body takes the predicate `servesUnasked(decked, height)`
  beside `cloudsServed`, with the height the eye's true height over the
  body's datum. Over the ceiling a decked body is not a candidate, and the
  volume serves another wet body or none.
- **The deck yields by a share, not a switch.** `deckShare` is 0 under
  `deck: 'hidden'` and on a body a lever names, 1 on a body the volume does
  not serve, and on a body served unasked a smoothstep from 0 at 80% of the
  ceiling to 1 at it. The share scales the deck's opacity and the shadow its
  map casts on the sphere, so a climb crossfades the deck in under the
  volume's last frames.
- **A picture forces a decked body.** The hold writes the picture's address
  into `served` when the body is outside the set or wears a deck, so E1 at
  400 km and E3's whole face keep the volume and report their weather.
- **A canvas with no cloud renderer keeps every deck.** The WebGL fallback
  never serves, so its share is 1 everywhere.
- **The ceiling reaches the clouds chunk through `wet`.** `App` hands the
  lazy chunk `cloudsServed` and `servesUnasked` folded into one predicate of
  a body and a height. Imported by the chunk, `cloudLevers.ts` would be a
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
volume's clouds for the deck's. The fade costs one smoothstep.

**Making the volume draw the whole face.** It needs a cover over the whole
disk and a frame that is not a tangent fit about one anchor. That is the
port's world, not a setting, and it is not sized.

## Consequences

On the rig, an unasked stance over the Atlantic under the climate: the volume
serves Earth at 2, 250, 300 and 330 km, the deck fades in from 275 km, and
at 1,000 km the volume serves nothing and the deck draws alone.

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
  reads. Between 275 and 343 km the climate's clouds give way to another
  weather, and a long lens from over the ceiling shows the deck at a
  footprint the volume would draw. Both rules hold of a far representation
  baked from our climate; until one is built, the deck is the only cloud the
  page has past the window, and the ceiling is the window's own geometry.
