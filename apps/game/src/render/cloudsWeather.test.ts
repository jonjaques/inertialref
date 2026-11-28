import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { inflateSync } from 'node:zlib'
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { Vector2 } from 'three/webgpu'
import type { BodyWeather } from '@inertialref/rendering'
import { coverBasis } from './cloudsCover.ts'
import {
  type CloudsWeatherFrame,
  TIE,
  WEATHER_QUANTILES,
  weatherOffset,
} from './cloudsWeather.ts'

/*
 * The weather read's tables against the pinned map they were measured from,
 * and the shift against the port's own threshold: at every cover the share
 * of the map's texels the port draws cloud at is the cover asked for.
 */

/** An 8-bit RGBA, non-interlaced PNG's pixels: the pinned map's format. */
function decodePng(bytes: Buffer): { width: number; pixels: Uint8Array } {
  let at = 8
  let width = 0
  let height = 0
  const data: Buffer[] = []
  while (at < bytes.length) {
    const length = bytes.readUInt32BE(at)
    const type = bytes.toString('latin1', at + 4, at + 8)
    const body = bytes.subarray(at + 8, at + 8 + length)
    if (type === 'IHDR') {
      width = body.readUInt32BE(0)
      height = body.readUInt32BE(4)
      expect([body[8], body[9], body[12]], 'RGBA8, no interlace').toEqual([
        8, 6, 0,
      ])
    } else if (type === 'IDAT') data.push(body)
    at += 12 + length
  }
  const raw = inflateSync(Buffer.concat(data))
  const stride = width * 4
  const pixels = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)]!
    for (let x = 0; x < stride; x += 1) {
      const value = raw[y * (stride + 1) + 1 + x]!
      const left = x >= 4 ? pixels[y * stride + x - 4]! : 0
      const up = y > 0 ? pixels[(y - 1) * stride + x]! : 0
      const corner = x >= 4 && y > 0 ? pixels[(y - 1) * stride + x - 4]! : 0
      const paeth = (): number => {
        const p = left + up - corner
        const [pa, pb, pc] = [
          Math.abs(p - left),
          Math.abs(p - up),
          Math.abs(p - corner),
        ]
        return pa <= pb && pa <= pc ? left : pb <= pc ? up : corner
      }
      const predicted = [
        0,
        left,
        up,
        (left + up) >> 1,
        filter === 4 ? paeth() : 0,
      ][filter]!
      pixels[y * stride + x] = (value + predicted) & 0xff
    }
  }
  return { width, pixels }
}

const require = createRequire(import.meta.url)
const MAP = decodePng(
  readFileSync(require.resolve('three-clouds-webgpu/assets/local_weather.png')),
)
/** Each channel's potential over every texel, sorted: R+B, G+A, B+R, A+G. */
const POTENTIALS = (
  [
    [0, 2],
    [1, 3],
    [2, 0],
    [3, 1],
  ] as const
).map(([own, tie]) => {
  const values = new Float64Array(MAP.pixels.length / 4)
  for (let k = 0; k < values.length; k += 1)
    values[k] =
      MAP.pixels[k * 4 + own]! / 255 + (TIE * MAP.pixels[k * 4 + tie]!) / 255
  return values.sort()
})

/** A lane's quantile from the table, linear between knots, as the GPU reads it. */
function quantile(lane: number, p: number): number {
  const knots = WEATHER_QUANTILES[lane]!
  const at = Math.min(Math.max(p, 0), 1) * (knots.length - 1)
  const below = Math.floor(at)
  const above = Math.min(below + 1, knots.length - 1)
  return knots[below]! + (knots[above]! - knots[below]!) * (at - below)
}

describe('the weather read', () => {
  it('holds each lane’s quantiles of the pinned map', () => {
    expect(MAP.width).toBe(512)
    POTENTIALS.forEach((sorted, lane) => {
      WEATHER_QUANTILES[lane]!.forEach((value, k) => {
        const at = Math.round((k / 32) * (sorted.length - 1))
        // The table is written to four decimals.
        expect(Math.abs(sorted[at]! - value)).toBeLessThan(6e-5)
      })
    })
  })

  it('draws cloud over the share of the map it is asked to, at any threshold the port sets', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 3 }),
        fc.double({ min: 0.02, max: 0.98, noNaN: true }),
        fc.double({ min: 0.1, max: 0.9, noNaN: true }),
        fc.double({ min: 0, max: 0.8, noNaN: true }),
        (lane, cover, coverage, width) => {
          // Where the port's threshold stands at or under the filter's floor,
          // `1 − C ≤ f`, it draws cloud at every texel whatever the map holds.
          fc.pre(1 - coverage - width > 0.02)
          // The port's threshold, `mix(w, 1, f) > 1 − C` with exponent 1,
          // on the potential: t = (1 − C − f)/(1 − f).
          const t = Math.max((1 - coverage - width) / (1 - width), 0)
          const shift = t - quantile(lane, 1 - cover)
          const sorted = POTENTIALS[lane]!
          let cloudy = 0
          for (const w of sorted) {
            const shifted = Math.min(Math.max(w + shift, 0), 1)
            if (shifted * (1 - width) + width > 1 - coverage) cloudy += 1
          }
          // A knot is 1/32 of the cover; between knots the table is linear
          // where the map's distribution is not.
          expect(Math.abs(cloudy / sorted.length - cover)).toBeLessThan(1 / 32)
        },
      ),
      { numRuns: 60 },
    )
  })

  it('carries the map with the field: east with the wind, and along the field’s drift', () => {
    const repeat = new Vector2(100, 100)
    fc.assert(
      fc.property(
        fc.double({ min: -0.8, max: 0.8, noNaN: true }),
        fc.double({ min: -3, max: 3, noNaN: true }),
        fc.double({ min: 1e-7, max: 5e-5, noNaN: true }),
        fc.double({ min: 0, max: 1e9, noNaN: true }),
        fc.double({ min: 1, max: 600, noNaN: true }),
        fc.double({ min: -5, max: 5, noNaN: true }),
        (latitude, longitude, turn, time, step, drift) => {
          const radius = 4e6
          const point = {
            x: radius * Math.cos(latitude) * Math.sin(longitude),
            y: radius * Math.sin(latitude),
            z: radius * Math.cos(latitude) * Math.cos(longitude),
          }
          const frame = (at: number): CloudsWeatherFrame => ({
            weather: { turn: [turn, 0, 0], drift } as unknown as BodyWeather,
            basis: coverBasis(point),
            sun: { x: 0, y: 1, z: 0 },
            time: at,
            key: '',
          })
          const before = weatherOffset(frame(time), repeat)
          const after = weatherOffset(frame(time + step), repeat)
          // The ground the wind covers east, in map units east.
          const east = radius * Math.cos(latitude) * turn * step
          const unit = 6_378_137 / ((Math.sqrt(7) / 2) * 0.5 * repeat.x)
          const moved = after.x - before.x
          const wrapped = moved - Math.round(moved + east / unit)
          // Float64 through 1e9 seconds of turn: a millionth of a unit.
          expect(
            Math.abs(wrapped + east / unit - Math.round(wrapped + east / unit)),
          ).toBeLessThan(1e-6)
          // The field adds its drift to the coordinate it samples
          // (`levelOrigin`), which carries a structure south: the map's
          // offset rises by the drift's ground.
          const unitY = 6_378_137 / (1.4771 * 0.5 * repeat.y)
          const north = after.y - before.y - (drift * step) / unitY
          expect(Math.abs(north - Math.round(north))).toBeLessThan(1e-6)
        },
      ),
    )
  })
})
