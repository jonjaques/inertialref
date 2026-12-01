# Generated assets: what a model may make for the game

The project holds OpenAI keys for the guide's voice. This plan is what else a
model can make for the game in November 2026, read against what the game is: a
deterministic universe whose data is real and whose ground is a function. The
short answer is that the best use of a model here is to write a generator, and
the second best is to make a picture offline that a person then judges. A
model makes nothing while the game runs, and nothing a player can check
against a catalog.

It is a plan, so it promises. When a phase lands, its decision moves into an
ADR and the section here goes.

| Reads with                                                                      | For                                                                  |
| ------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| [The scans](the-scans.md)                                                       | The ledger, the form a ground layer takes, and the deposits it lacks |
| [Art](../../docs/design/art.md#where-license-is-granted-and-where-it-is-not)    | What is never tuned, and where detail is licensed                    |
| [ADR-0059](../../docs/adr/0059-the-planetarium-plays-music-anyone-may-share.md) | The soundtrack's closed license set, which no model widens           |
| [The guide](the-guide.md)                                                       | The one provider call the tree makes                                 |
| [The look council](look-council.md)                                             | The blind protocol a generated picture is judged by                  |
| [The frame](the-frame.md) §6                                                    | The hull's light, which a hull's detail waits on                     |

**Where the numbers come from.** A model's name, a price and a license were
read from the vendor's own page or model card on 28 Nov 2026, and a claim read
only at second hand says so. Nothing was called and nothing was paid for. A
cost is arithmetic on a published rate. No seconds-a-picture was measured on
either Mac. Nothing here is legal advice.

---

## 1. What the tree does today

- **One provider call.** `apps/server/src/tour/openaiLive.ts` opens the
  guide's session. The key is a Worker secret, `OPENAI_API_KEY`. No code
  calls an image model.
- **No rule on generated content.** The guide discloses that its voice is
  synthetic (ADR-0041). Nothing says what a generated file is, where one may
  go, or how one is credited.
- **The repository is written by coding agents,** under review, with its
  rules in `AGENTS.md`. A model writing a shader is how the tree is built.
- **Every authored file has a source.** Each surface map, shape model and
  track names its origin, its license and its checksum, and
  [the scans](the-scans.md) phase 1 extends that to one manifest. A generated
  file has no origin to name unless it is written down when it is made.

## 2. What a model can make, in November 2026

| Kind                  | The state of it                                                                                                                                                                                                                                                                                        | For this game                                                                                       |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| **Code that draws**   | The mainline models write TSL, WGSL and Blender Python that compiles. What makes it work is a loop that draws the result and judges it: the agents of [LL3M](https://arxiv.org/abs/2508.08228) write Blender Python, then "self-critique using code and visuals"                                       | **The fit.** The output is source: seeded, repeatable, zero bytes to ship, and ours to license      |
| **A picture**         | OpenAI's `gpt-image-2.5` and `2.6`, each as Sunburst and Flare. Any size to 3,840 on an edge and 8.3 megapixels, transparent backgrounds, sixteen reference images, masked edits, SVG and animated GIF out                                                                                             | A base for a material, a decal sheet, a stencil. **No seed and no tiling** (§3)                     |
| **A material**        | A picture is light baked onto a surface; a material is albedo, relief and roughness apart. Open models that give the parts: StableMaterials (tileable, five maps), Marigold's intrinsic decomposition, PBRFusion 4. The two strongest estimators, Ubisoft's CHORD and Adobe's RGB↔X, are research-only | Usable offline with the open three. A person sets the roughness: none of them has seen sulfur frost |
| **A mesh**            | Hosted and open models turn a picture into a textured mesh in under a minute. Rocks come out usable. Hard surfaces do not: bevels soften, parts merge, panel lines wander                                                                                                                              | Rock shapes, and a blockout to model a hull over. Not a hull                                        |
| **A vector**          | `gpt-image-2.6` and Recraft V4.1 return SVG                                                                                                                                                                                                                                                            | Stencils and hazard marks for a hull                                                                |
| **Video**             | OpenAI shut the Sora API on 24 Sep 2026 and names no replacement                                                                                                                                                                                                                                       | Nothing                                                                                             |
| **Music and effects** | OpenAI sells neither. Suno and Udio are restructuring under label settlements, and Udio's output cannot leave its site                                                                                                                                                                                 | Nothing. Rule 66 stands                                                                             |

OpenAI offers no model that makes a mesh.

**Models do not last.** `gpt-image-2` shipped on 21 Apr 2026 and its page
marks it deprecated seven months later. A pipeline names its model and its
date in every record and assumes neither exists next year.

## 3. What OpenAI's image API gives, exactly

Read from [its guide](https://developers.openai.com/api/docs/guides/image-generation),
[its reference](https://developers.openai.com/api/reference/resources/images)
and [its prices](https://developers.openai.com/api/docs/pricing).

- **No seed.** Neither endpoint takes one. The same prompt is a different
  picture each call.
- **No seamless output.** The guide does not mention tiling. The routes are
  to roll a picture by half and repaint the cross through a masked edit,
  whose mask the guide calls "entirely prompt-based" and not exact; to take
  the base picture from a model that tiles; or not to need a seam (§5.2).
- **Price.** $30 a million image output tokens. The only table by picture is
  the deprecated model's: $0.006, $0.053 and $0.211 at 1,024² for low,
  medium and high. For the current two there is a calculator. A planning
  figure is five to twenty-five cents a 1K picture.
- **Time.** "Complex prompts may take up to 2 minutes."
- **Provenance.** A picture from the API carries C2PA metadata and a SynthID
  watermark. The metadata does not survive conversion to another format.
- **Ownership.** The [Services Agreement](https://openai.com/policies/services-agreement/)
  of 1 Jan 2026 assigns all output to the customer.

**The law, read conservatively.** The US Copyright Office's
[second report](https://www.copyright.gov/ai/) holds that a picture made by
prompt alone has no author. So a generated file is labeled CC0, which is a
waiver that works whether or not there was a right to waive, and never
Apache-2.0, which would assert one. The EU's transparency duties began on
2 Aug 2026; marking falls on the provider, and a deployer's label on
deepfakes. A texture of an invented plain, made offline, appears to need
none, and that reading waits on the Commission's guidelines. Steam asks a
game to disclose generated content a player sees, and itch.io to tag it. A
shader an agent wrote is neither.

## 4. Constraints that bind

**A generated picture cannot be made again.** With no seed and a model that
is gone in a year, the file is the only copy. It is an authored asset, kept
and credited like a scan. It is never a cache, and so never made at run time:
rule 15 keeps regenerable things out of a save, and this is the other half,
that a thing which cannot be regenerated is not generated on demand.

**Generation is seeded, and its order does not matter** (rules 2 and 4). A
model's draw is neither. Nothing canonical comes from one.

**The data is real.**
[The art page](../../docs/design/art.md#where-license-is-granted-and-where-it-is-not)
lists what is never tuned: anything a player can check against a catalog. A
model makes no map of a real body, no ring's profile, no star, no figure. It
lists what is licensed too: "roughness and detail are art". Detail is where a
model may work, on a real body as on a generated one.

**The hue is the planet's.** A ground layer is a ratio to its own mean and a
slope ([the scans](the-scans.md) §5.1). That form takes from a generated
picture the two things a generator gets most wrong, its color and the mean of
the light baked into it.

**The license set is the scans'.** It binds the tools as well as the files.
Weights under a research-only or non-commercial license make no shipped
asset: CHORD, RGB↔X, FLUX.2's `dev` and 9B `klein`, SUPIR. Tencent's
Hunyuan3D 2.1 license does not extend to the EU, the UK or South Korea. A
free tier that licenses its output CC BY, as Meshy's does, is not relabeled.

**A file is download.** Cold over 20 Mbit the page transfers 59.4 MiB and
boots in 26.6 s with the clouds off, against a budget of 4 s, and the two
hull models are 27.6 MiB of it ([perf](perf.md#boot)). A generator ships as
source and its baked layer loads with the ground's set on a descent
([the scans](the-scans.md) §3). Nothing a model makes joins the boot.

**The key is not the Worker's.** The guide's secret stays where it is. An
offline run reads a key from the developer's environment, under its own
spend cap, and no key is in the client, in a committed file, or in the
environment of a tool that runs a model's code unguarded.

**The soundtrack's set is closed** (rule 66), and a model's output is none of
its four licenses.

## 5. What the game takes

### 5.1 A generator, written by a model and judged by the rig

**The need.** [The scans](the-scans.md) §5.4 lists what nobody has
photographed: salt-crust polygons, fresh lava, sulfur plains, glacier and
ridged ice, nitrogen ice, tholin deposits. Each has a form that is known and
a ground no camera has stood on.

**The route.** A coding agent writes the deposit's detail as a function: the
polygons of a drying crust, the ropes of a cooled flow, the blades of
sublimated ice. The function is periodic over its tile and its height is in
meters, both by construction. `apps/ingest` runs it once and writes a layer
of the scans' array, a ratio, a slope and a height, with the header the
generated tables carry: rerun it, do not edit it.

It is baked and not run in the frame, because the ground is paid for by the
fetch and a second lattice a pixel is not free: the macro band alone is
4.1 ms three meters over a shore (ADR-0053).

**The loop is the part that is new.** Write, draw through `render/gpuHarness.ts`,
measure, look, revise:

- **Numbers gate.** The same seed draws the same bytes twice. The tile's
  edge has no more gradient than its middle. The ratio's mean is one. No
  period shows in the autocorrelation of a 4 × 4 tiling at a grazing angle.
- **A model may look first.** A vision model catches a wrong form, a seam, a
  flat normal. It does not decide taste.
- **The blind panel decides,** on plates in daylight at a hover and a
  stance, on one world in Sol that has the deposit and one generated.

**Why this first.** The result is source: seeded, repeatable, no bytes on the
wire beyond its layer, Apache-2.0, and not generated content by any store's
definition. It is also how every other detail on the ground is made.

**Borrow.** [Infinigen](https://infinigen.cs.princeton.edu/) (BSD-3-Clause)
is a library of procedural rock and terrain generators in Blender, written by
people. It is read before a rock generator is written.

**Size, estimated:** 150 lines a deposit and the loop's 300. **Done when**
two deposits no scan covers, the evaporite's polygons and one of sulfur
frost or lava crust, pass the numbers and are preferred by the panel over
[the scans](the-scans.md)' stand-in for the same deposit.

### 5.2 A picture as a material's base, offline

**The route.** Where a form is too irregular to write, a picture supplies
it.

1. **The base.** Top-down, flat-lit, nothing in it larger than a tenth of the
   tile. Three sources are compared: `gpt-image-2.6-sunburst`; a model that
   tiles and takes a seed, of which Z-Image Turbo is Apache-2.0; and
   StableMaterials on the mini. Where a photograph of the real ground exists,
   a rover's close-up of Mars or an Apollo frame, it goes in as the
   reference, and the record names the instrument and the day.
2. **Flatten.** The low frequencies are taken out, so the tile holds what is
   smaller than itself and the planet's own field holds the rest. It is also
   why a seam matters less: a tile with no gradient across it has little to
   mismatch at its edge.
3. **Take it apart.** Albedo from Marigold's decomposition (OpenRAIL++-M);
   slope from PBRFusion 4 (Apache-2.0); height by integrating the slope over
   a periodic domain, which tiles exactly when the slope does. Roughness is
   not taken: the ground does not read one.
4. **The numbers of §5.1,** and one more: the shading the decomposition
   removed has no direction. A gradient there is a sun in the base picture.
5. **The scans' pack,** and the scans' ledger.

**What is not known.** Whether any of the open models runs on the mini at
all, and how long a set takes. Whether an estimator trained on rooms says
anything true about frost.

**Done when** the same two deposits as §5.1 are made this way and the three
candidates, the generator, the picture and the stand-in, are judged blind on
the same plates. The deposit ships whichever the panel prefers, and a
picture ships only if it beats both.

### 5.3 A rock's shape

Rocks are where a mesh model is reliable, and a rock here wears the ground's
material, so the model's weakest output, its texture, is discarded. The
candidates for a shape are a scanned rock ([the scans](the-scans.md) §5.6), a
generated one from TRELLIS.2, whose weights are MIT, an Infinigen one, and
the four icosahedra. **Done when** the four are judged blind at fifty meters
on a rock field, and the cheapest that is not picked last is kept.

### 5.4 A hull's detail

A hull is modeled by hand in Blender ([`design/ships/`](../ships/README.md)).
A model's part in it is flat: a tileable panel-and-greeble height sheet, a
decal sheet on transparency, stencils as SVG. They are taken with
[the frame](the-frame.md) §6, because a hull with nothing to reflect shows no
wear. A generated mesh is a sketch to model over and is never exported.
The hulls are already the heaviest files the boot fetches, 14.3 and
13.3 MiB, so a sheet is shared by every hull that wears it and is stated in
bytes before it lands.

## 6. Not taken

| Not taken                                 | Why                                                                                                                                                                            |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Generation while the game runs            | §4. No seed, a model's life under a year, a cost a visitor, up to two minutes a picture, and a cache nothing can rebuild                                                       |
| A map of a real body, or a ring           | The data is real. A ring is a measured profile, and `render/proceduralRings.ts` makes a generated world's                                                                      |
| Key art, loading art, preset thumbnails   | The rig's own captures are pictures of the game. A generated one is a picture of something else                                                                                |
| A sky, a nebula                           | The sky is a catalog and a galaxy the game computes                                                                                                                            |
| A giant's bands as a picture              | A generated giant's bands are a flow, and a flow is a function: §5.1's kind of work, if a plate asks                                                                           |
| Music, and any voice but the guide's      | Rule 66, and §2                                                                                                                                                                |
| A whole hull                              | §2                                                                                                                                                                             |
| A model's judgment as the acceptance test | A vision model is a filter before a person. [The look council](look-council.md) found that one number cannot tell "different" from "better", and a model's score is one number |

## 7. The record, and what the game says

**A generated file's entry** in [the scans](the-scans.md)' manifest carries
what a scan's does and what only it needs:

- that it is generated, and by which route: a generator's source, or a
  model's picture;
- the model, its version or the checksum of its weights, the endpoint and the
  day;
- the prompt, and every reference image with its own source and license;
- the size, the quality, how many were drawn and which was kept;
- each step after it, with the tool, its version and its license;
- what it cost, and who looked at it in the game before it landed;
- where the untouched output is kept, with its C2PA manifest, outside the
  bundle;
- `CC0-1.0`.

**The game says so first.** `/credits` lists generated assets under their own
heading, from the manifest. Every case found of players turning on a game
over this was a file that was not disclosed or was left in by mistake. A
stated, bounded rule is also the answer to a store's form.

**Every generated layer can be replaced.** It is a layer of the same array as
a scan, so a photograph of the real thing, the day one exists, replaces it
with no change to code.

**The rule,** for the ADR phase 1 writes: a model may write code under
review, as now. A model's pixels and meshes may ship for the ground's detail,
a rock's shape and a hull's flat detail, made offline, entered in the
manifest, looked at in the game by a person, labeled CC0 and listed on
`/credits`. Nothing a model made stands for real data, plays in the
soundtrack, or is made at run time.

## 8. The order

Each is a pull request targeting `main`. Cost is an estimate at published
rates.

| Phase | Lands                                                                                                 | Cost, estimated                                     | Done when                                                                                               |
| ----- | ----------------------------------------------------------------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| 1     | **The rule and the record.** The ADR of §7, the manifest's generated entry, the heading on `/credits` | Nothing                                             | A generated file with no entry fails `pnpm check`. Lands with [the scans](the-scans.md) phase 1         |
| 2     | **The generator loop** (§5.1), on two deposits                                                        | Tokens, some tens of dollars                        | §5.1                                                                                                    |
| 3     | **The picture pipeline** (§5.2), on the same two                                                      | About 150 pictures, $30 to $60, and the mini's time | §5.2, with the seconds a set takes on the mini written down                                             |
| 4     | **Rock shapes** (§5.3)                                                                                | Under $20                                           | §5.3                                                                                                    |
| 5     | **A hull's detail** (§5.4)                                                                            | Under $25                                           | A plate of the Rocinante in Mars orbit that the panel prefers, after [the frame](the-frame.md) §6 lands |

Phases 2 and 3 need [the scans](the-scans.md) phase 3 in the tree: a layer
has to have somewhere to go and a stand-in to be judged against.

## 9. Risks

- **A model is withdrawn mid-work.** The record names it. Nothing depends on
  drawing the same picture twice.
- **Reception.** An open project's contributors are the audience that
  matters, and they are skeptical. Godot refuses substantial generated code,
  and the developers of the open-source game Widelands drafted a ban on
  generated code, graphics and music in February 2026 (both read at second
  hand). The rule of §7 is short and stated before the first file.
- **The reading of the law moves.** The Commission's guidelines on the
  transparency duties are still to come. The record is what lets a label be
  added to every file in one change.
- **A loop buys fifty pictures of the same thing.** Each run has a cap on
  draws and on dollars.
- **A tool runs a model's code.** Blender's MCP server executes what it is
  sent. It runs in a directory it may lose, with no key in its environment.

## 10. Open, and whose

- **Whether a model's pixels ship at all.** The plan's default is that code
  does and a picture does only when it wins a blind plate against a generator
  and a scan. The owner may close §5.2 outright.
- **Whose key, and its cap.** A project key apart from the guide's, with a
  monthly limit, is the owner's to make.
- **A second vendor.** The tiling model and the mesh models are served by
  fal. An account there is the owner's decision.
- **The wording on `/credits`.**

## Related

- [The scans](the-scans.md) — the ledger and the array a generated layer joins
- [Terrain](terrain.md) — the ground a deposit's detail is laid on
- [The look council](look-council.md) — the protocol, and what a number cannot say
- [OpenAI, image generation](https://developers.openai.com/api/docs/guides/image-generation) — the models, the sizes, the limits
- [StableMaterials](https://huggingface.co/gvecchio/StableMaterials), [Marigold](https://github.com/prs-eth/Marigold), [PBRFusion 4](https://huggingface.co/9I11/PBRFusion4) — the open models §5.2 uses, each with its license on its card
- [TRELLIS.2](https://huggingface.co/microsoft/TRELLIS.2-4B) — the mesh model whose weights are MIT
- [Steam's content survey](https://partner.steamgames.com/doc/gettingstarted/contentsurvey) — what a store asks a game to disclose
