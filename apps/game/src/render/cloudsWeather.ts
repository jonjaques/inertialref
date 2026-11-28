import {
  ClampToEdgeWrapping,
  DataTexture,
  DataUtils,
  HalfFloatType,
  LinearFilter,
  type Node,
  RGBAFormat,
  type TextureNode,
  UnsignedByteType,
  Vector2,
  Vector3,
} from 'three/webgpu'
import {
  float,
  Fn,
  mix,
  saturate,
  texture,
  uniform,
  vec2,
  vec4,
} from 'three/tsl'
import type { CloudsContext } from 'three-clouds-webgpu'
import type { BodyWeather } from '@inertialref/rendering'
import type { Vec3 } from '@inertialref/spatial'
import {
  bakeCoverRows,
  COVER_CENTER,
  COVER_HALF,
  COVER_SIZE,
  type CoverBasis,
} from './cloudsCover.ts'

/*
 * Our weather in the port's weather map: how much of each level is cloud
 * where, read through the map's own cloud-scale structure.
 *
 * The port reads a weather texel as a potential and draws cloud where it
 * passes a threshold its one global `coverage` sets: per lane, cloud where
 * `mix(w^e, 1, f) > 1 − C` (`sampleWeather`, with `e` the lane's weather
 * exponent and `f` its coverage filter width). So the share of the ground
 * under cloud is the share of the map's texels past the threshold, the
 * map's own distribution. To draw a cover `c` at a place, its potential is
 * shifted there so the threshold falls at the map's quantile `1 − c`:
 * `w' = w + t − Q(1 − c)`, with `t` the potential the threshold lands on. The
 * map's structure, which is what makes a cloud read as one, is untouched;
 * where the clouds are and how many is ours.
 *
 * The stock map's cloud channels hold a quarter and two fifths of their
 * texels at exactly zero, so no shift could take their cover past three
 * quarters without every clear texel turning at once. A thirty-second of
 * another channel breaks the ties (`TIE`), and the quantiles here are of
 * that sum, measured from the pinned map (`cloudsWeather.test.ts` holds them
 * to it).
 *
 * The cover comes from the body's climate, baked on the CPU over a window
 * of the port's +X face round the anchor (`cloudsCover.ts`), and this reads
 * it through the port's own weather coordinate: the march's texture
 * coordinate, less the offset and over the repeat, is the face's.
 */

/** How much of the tie channel each lane's potential carries. */
export const TIE = 1 / 32

/**
 * Each channel's potential, `w + TIE·w_tie`, at the 33 quantiles 0, 1/32, … 1
 * of the pinned `local_weather.png`'s texels: R with B, G with A, B with R and
 * A with G. A lane reads the channel its layer names.
 */
export const WEATHER_QUANTILES: readonly (readonly number[])[] = [
  [
    0.0, 0.0077, 0.0109, 0.0131, 0.0151, 0.0174, 0.0199, 0.0224, 0.0259, 0.0385,
    0.0661, 0.0949, 0.1241, 0.1533, 0.1816, 0.2108, 0.2396, 0.2689, 0.298,
    0.3279, 0.3582, 0.3895, 0.4218, 0.4555, 0.4908, 0.5273, 0.5664, 0.6083,
    0.6538, 0.706, 0.7667, 0.8463, 1.0249,
  ],
  [
    0.0, 0.0028, 0.0047, 0.0064, 0.008, 0.0096, 0.011, 0.0126, 0.0142, 0.0159,
    0.0178, 0.0199, 0.0222, 0.025, 0.0284, 0.0344, 0.0487, 0.0664, 0.0871,
    0.1115, 0.1382, 0.1683, 0.2013, 0.2364, 0.2765, 0.3195, 0.3667, 0.4199,
    0.4814, 0.5501, 0.6339, 0.7436, 1.0211,
  ],
  [
    0.0, 0.137, 0.1887, 0.2314, 0.263, 0.2914, 0.3176, 0.3408, 0.3615, 0.3817,
    0.4004, 0.4196, 0.4375, 0.4549, 0.4734, 0.4902, 0.5081, 0.5255, 0.5425,
    0.5603, 0.5778, 0.5961, 0.6157, 0.6353, 0.6549, 0.6759, 0.6988, 0.7249,
    0.7529, 0.7869, 0.8273, 0.8814, 1.0206,
  ],
  [
    0.0, 0.0553, 0.0863, 0.1114, 0.1357, 0.157, 0.1804, 0.2001, 0.2214, 0.2431,
    0.2627, 0.2841, 0.3059, 0.326, 0.3485, 0.3686, 0.3914, 0.4132, 0.4355,
    0.4593, 0.4836, 0.5098, 0.5355, 0.5638, 0.5922, 0.624, 0.6588, 0.6968, 0.74,
    0.7882, 0.8434, 0.9118, 1.0272,
  ],
]

/** Each channel's tie: R with B, G with A, B with R, A with G. */
const TIES = { r: 'b', g: 'a', b: 'r', a: 'g' } as const
const CHANNELS = ['r', 'g', 'b', 'a'] as const

const KNOTS = WEATHER_QUANTILES[0]!.length

/** Seconds of the weather's clock past which a bake is taken again. */
const REBAKE_SECONDS = 30
/** Rows a frame a progressive bake takes: the window in eight frames. */
const ROWS_A_FRAME = COVER_SIZE / 8
/**
 * Frames a new bake fades in over: no more than a bake takes, so the next
 * one never lands on a fade still running.
 */
const FADE_FRAMES = COVER_SIZE / ROWS_A_FRAME

/** The cover window's middle as the port's face coordinate: the anchor's. */
const WINDOW_MIDDLE = new Vector2(0.5 + COVER_CENTER / 2, 0.5)

/**
 * The +X face's cube coordinate per radian of arc at the anchor, (0.5, 0):
 * east √7/2, north 1.4771, measured from the relaxation (at the face's
 * middle both are √2).
 */
const FACE_SLOPE = new Vector2(Math.sqrt(7) / 2, 1.4771)

/** Meters: WGS84's equatorial radius, the port's ECEF sphere. */
const R = 6_378_137

/**
 * The weather map's offset at an instant: the anchor's own place on the body
 * under the face's middle, carried east by the low level's turn and north by
 * the weather's drift, as the field carries its own. Near the anchor the port's weather coordinate moves
 * `repeat·slope/(2R)` a meter, so a map unit is 96 km of ground east and
 * 86 km north at the port's repeat of 100. The anchor's place is its east and north from
 * the body's prime meridian and equator in meters of its own ground, so a
 * re-anchor 20 km east shifts the map by those 20 km, as the ground under the
 * eye shifted, to the first order; the re-anchor is a cut in any case.
 *
 * Formed here in float64 and reduced to the map's period of one unit, which
 * the map wraps at and the read inverts with the same value: the port's own
 * velocity is multiplied by its context's time, which the adapter wraps at a
 * day, and would jump there.
 */
export function weatherOffset(
  frame: CloudsWeatherFrame,
  repeat: Vector2,
): Vector2 {
  const { point } = frame.basis
  const radius = Math.hypot(point.x, point.y, point.z)
  const latitude = Math.asin(Math.min(Math.max(point.y / radius, -1), 1))
  const longitude = Math.atan2(point.x, point.z)
  const parallel = radius * Math.cos(latitude)
  // The march adds the offset to its coordinate, so a structure carried east
  // by the wind is the offset carried west. The field adds its drift to the
  // coordinate it samples (`levelOrigin`), carrying a structure south, and
  // the map's offset follows it.
  const east =
    parallel * longitude - parallel * frame.weather.turn[0] * frame.time
  const north = radius * latitude + frame.weather.drift * frame.time
  // Near the anchor a meter east moves the face coordinate by
  // (∂a/∂east)/2; at (0.5, 0) the relaxation's slopes are measured, not √2.
  const unitX = R / (FACE_SLOPE.x * 0.5 * repeat.x)
  const unitY = R / (FACE_SLOPE.y * 0.5 * repeat.y)
  // The march's coordinate at the anchor is middle·repeat + offset.
  const x = east / unitX - WINDOW_MIDDLE.x * repeat.x
  const y = north / unitY - WINDOW_MIDDLE.y * repeat.y
  return new Vector2(x - Math.floor(x), y - Math.floor(y))
}

function coverTexture(name: string): DataTexture {
  const map = new DataTexture(
    new Uint8Array(COVER_SIZE * COVER_SIZE * 4),
    COVER_SIZE,
    COVER_SIZE,
    RGBAFormat,
    UnsignedByteType,
  )
  map.minFilter = LinearFilter
  map.magFilter = LinearFilter
  map.wrapS = ClampToEdgeWrapping
  map.wrapT = ClampToEdgeWrapping
  map.generateMipmaps = false
  map.name = name
  map.needsUpdate = true
  return map
}

function quantileTexture(): DataTexture {
  const data = new Uint16Array(KNOTS * 4)
  for (let k = 0; k < KNOTS; k += 1)
    for (let channel = 0; channel < 4; channel += 1)
      data[k * 4 + channel] = DataUtils.toHalfFloat(
        WEATHER_QUANTILES[channel]![k]!,
      )
  const map = new DataTexture(data, KNOTS, 1, RGBAFormat, HalfFloatType)
  map.minFilter = LinearFilter
  map.magFilter = LinearFilter
  map.wrapS = ClampToEdgeWrapping
  map.wrapT = ClampToEdgeWrapping
  map.generateMipmaps = false
  map.name = 'clouds weather quantiles'
  map.needsUpdate = true
  return map
}

/** A frame's weather, as the adapter knows it. */
export interface CloudsWeatherFrame {
  readonly weather: BodyWeather
  readonly basis: CoverBasis
  /** Body-fixed unit sun. */
  readonly sun: Vec3
  /** The weather's clock, seconds from J2000. */
  readonly time: number
  /** Changes on a cut: another body, weather or anchor. */
  readonly key: string
}

export interface CloudsWeather {
  /**
   * What `context`'s `weatherSampler` takes. It routes the read by the
   * context's own layers when the graph builds, which the port does again
   * when a layer's channel or the set of its lanes changes.
   */
  samplerFor(
    context: CloudsContext,
  ): NonNullable<CloudsContext['weatherSampler']>
  /** The next frame is a cut: its cover is baked whole, and a bake in flight is dropped. */
  cut(): void
  /**
   * Bakes what the frame owes and writes the context's layers and the read's
   * uniforms, leaving alone what `authored` says the author holds.
   */
  update(
    context: CloudsContext,
    frame: CloudsWeatherFrame,
    authored: (path: string) => boolean,
  ): void
}

export function createCloudsWeather(): CloudsWeather {
  const from = coverTexture('clouds cover, fading out')
  const to = coverTexture('clouds cover')
  const quantiles = quantileTexture()
  const fromNode = texture(from)
  const toNode = texture(to)
  const quantileNode = texture(quantiles)
  const repeat = uniform(new Vector2(100, 100))
  const offset = uniform(new Vector2())
  /** Each lane's potential the port's threshold falls on, `t`. */
  const threshold = uniform(new Vector3(0.5, 0.5, 0.5))
  const blend = uniform(1)

  const staging = new Float32Array(COVER_SIZE * COVER_SIZE * 4)
  let bakedKey: string | null = null
  let bakedTime = 0
  let baking: { frame: CloudsWeatherFrame; row: number } | null = null
  /** A cut the sensor declared: a picture or a held instant changed. */
  let cutOwed = false

  const upload = (into: DataTexture, cover: Float32Array): void => {
    const bytes = into.image.data as Uint8Array
    for (let k = 0; k < bytes.length; k += 1)
      bytes[k] = Math.round(Math.min(Math.max(cover[k]!, 0), 1) * 255)
    into.needsUpdate = true
  }
  const settle = (): void => {
    const bytes = from.image.data as Uint8Array
    bytes.set(to.image.data as Uint8Array)
    from.needsUpdate = true
  }

  const samplerFor: CloudsWeather['samplerFor'] =
    (context) => (weather: TextureNode) =>
      Fn(([texCoord, mipLevel]: [Node<'vec2'>, Node<'float'>]) => {
        // Level-explicit reads: this runs inside the march's loops.
        const w = weather.sample(texCoord).level(mipLevel)
        // The face's coordinate, then the window's.
        const face = texCoord.sub(offset).div(repeat)
        const at = face
          .sub(vec2(WINDOW_MIDDLE.x, WINDOW_MIDDLE.y))
          .div(COVER_HALF)
          .add(0.5)
        const cover = mix(
          fromNode.sample(at).level(float(0)),
          toNode.sample(at).level(float(0)),
          blend,
        )
        // The table's texel centers are its knots, so a linear read is the
        // quantile function between them.
        const knot = (share: Node<'float'>) =>
          vec2(
            float(1)
              .sub(share)
              .mul(KNOTS - 1)
              .add(0.5)
              .div(KNOTS),
            0.5,
          )
        const levels = [cover.r, cover.g, cover.b]
        const thresholds = [threshold.x, threshold.y, threshold.z]
        /*
         * The port swizzles this read by each layer's channel, so each channel
         * carries the shifted potential of one of our three lanes that names it,
         * read from that channel of the map: the first that has thickness, else
         * the first. Two lanes on one channel take one value from the swizzle,
         * and so one cover. A channel none of them names carries the map as it
         * is. Read from the context when the graph builds; the port builds it
         * again when a channel or the set of lanes changes.
         */
        const layers = context.cloudLayers
        const out = CHANNELS.map((channel) => {
          const named = [0, 1, 2].filter((k) => layers[k]!.channel === channel)
          const lane = named.find((k) => layers[k]!.height > 0) ?? named[0]
          if (lane === undefined) return w[channel]
          const potential = w[channel].add(w[TIES[channel]].mul(TIE))
          const quantile = quantileNode
            .sample(knot(levels[lane]!))
            .level(float(0))[channel]
          return saturate(potential.add(thresholds[lane]!).sub(quantile))
        })
        return vec4(out[0]!, out[1]!, out[2]!, out[3]!)
      }) as unknown as ReturnType<ReturnType<CloudsWeather['samplerFor']>>

  return {
    samplerFor,
    cut() {
      cutOwed = true
    },
    update(context, frame, authored) {
      // Our three levels on the port's first three lanes, unless the author
      // holds a lane's height or its base. An absent level has no thickness,
      // and the port turns its lane off.
      const layers = context.cloudLayers
      frame.weather.levels.forEach((level, k) => {
        const layer = layers[k]!
        if (!authored(`cloudLayers.${k}.altitude`)) layer.altitude = level.base
        if (!authored(`cloudLayers.${k}.height`))
          layer.height = Math.max(level.top - level.base, 0)
      })
      // The potential each lane's threshold lands on: mix(w^e, 1, f) = 1 − C.
      // Where 1 − C ≤ f the port draws cloud at every texel of the lane, and
      // no shift thins it: its own coverage set that high is the author's.
      const lanes: number[] = []
      for (let k = 0; k < 3; k += 1) {
        const layer = layers[k]!
        const f = Math.min(layer.coverageFilterWidth, 0.999)
        const level = (1 - context.coverage - f) / (1 - f)
        lanes.push(
          Math.max(level, 0) ** (1 / Math.max(layer.weatherExponent, 1e-3)),
        )
      }
      threshold.value.set(lanes[0]!, lanes[1]!, lanes[2]!)
      repeat.value.copy(context.localWeatherRepeat)

      // The map where the anchor stands on the body, drifting with the low
      // level's wind: every anchor stands the eye at the face's middle, and
      // without this every place draws the same clouds over it. The author's
      // offset or velocity, where held, stands instead.
      if (!authored('localWeatherVelocity'))
        context.localWeatherVelocity.set(0, 0)
      if (!authored('localWeatherOffset'))
        context.localWeatherOffset.copy(
          weatherOffset(frame, context.localWeatherRepeat),
        )
      // What the march will add, as the port derives it (`updateOffsets`).
      offset.value
        .copy(context.localWeatherOffset)
        .addScaledVector(context.localWeatherVelocity, context.time)

      // A cut — another anchor, body, weather or air, or one the sensor
      // declared for a new picture or held instant — bakes the window whole,
      // and drops a bake left unfinished for another instant.
      if (frame.key !== bakedKey || cutOwed) {
        cutOwed = false
        // A cut: the whole window now, no fade.
        bakeCoverRows(
          staging,
          frame.weather,
          frame.basis,
          frame.sun,
          frame.time,
          0,
          COVER_SIZE,
        )
        upload(to, staging)
        settle()
        blend.value = 1
        bakedKey = frame.key
        bakedTime = frame.time
        baking = null
        return
      }
      blend.value = Math.min(blend.value + 1 / FADE_FRAMES, 1)
      if (baking === null && Math.abs(frame.time - bakedTime) > REBAKE_SECONDS)
        baking = { frame, row: 0 }
      if (baking === null) return
      const end = Math.min(baking.row + ROWS_A_FRAME, COVER_SIZE)
      const at = baking.frame
      bakeCoverRows(
        staging,
        at.weather,
        at.basis,
        at.sun,
        at.time,
        baking.row,
        end,
      )
      baking.row = end
      if (end < COVER_SIZE) return
      // The new bake fades in over the last.
      settle()
      upload(to, staging)
      blend.value = 0
      bakedTime = at.time
      baking = null
    },
  }
}
