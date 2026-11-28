import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  type CloudsStride,
  cloudsStride,
  holdStride,
  ORBIT_EASE,
  ORBIT_STRIDE,
} from './cloudsStride.ts'

const base = fc.record({
  perspectiveStepScale: fc.double({ min: 1, max: 1.05, noNaN: true }),
  minStepSize: fc.double({ min: 5, max: 400, noNaN: true }),
  maxStepSize: fc.double({ min: 400, max: 4_000, noNaN: true }),
  maxIterationCount: fc.integer({ min: 50, max: 2_000 }),
})

const HIGH: CloudsStride = {
  perspectiveStepScale: 1.01,
  minStepSize: 50,
  maxStepSize: 1000,
  maxIterationCount: 500,
}

describe('cloudsStride', () => {
  it('is the base at or under the top, and orbit’s from the ease up', () => {
    fc.assert(
      fc.property(
        base,
        fc.double({ min: -20_000, max: 0, noNaN: true }),
        fc.double({ min: ORBIT_EASE, max: 1e7, noNaN: true }),
        (stride, under, above) => {
          expect(cloudsStride(under, stride)).toEqual({
            ...stride,
            maxIterationCount: Math.round(stride.maxIterationCount),
          })
          const orbit = cloudsStride(above, stride)
          expect(orbit.perspectiveStepScale).toBe(1)
          expect(orbit.minStepSize).toBeCloseTo(ORBIT_STRIDE.minStepSize, 9)
          expect(orbit.maxStepSize).toBeCloseTo(ORBIT_STRIDE.maxStepSize, 9)
          expect(orbit.maxIterationCount).toBe(
            Math.max(stride.maxIterationCount, ORBIT_STRIDE.maxIterationCount),
          )
        },
      ),
    )
  })

  it('moves by little for a little height: no frame of a descent steps', () => {
    // A smoothstep's slope is at most 1.5 over its span, so a meter of
    // height moves a field by at most 1.5/ORBIT_EASE of its whole travel.
    fc.assert(
      fc.property(
        base,
        fc.double({ min: -1_000, max: ORBIT_EASE + 1_000, noNaN: true }),
        (stride, over) => {
          const a = cloudsStride(over, stride)
          const b = cloudsStride(over + 1, stride)
          const bound = (from: number, to: number) =>
            (1.5 / ORBIT_EASE) * Math.abs(to - from) + 1e-9
          expect(
            Math.abs(b.perspectiveStepScale - a.perspectiveStepScale),
          ).toBeLessThanOrEqual(bound(stride.perspectiveStepScale, 1))
          expect(Math.abs(b.minStepSize - a.minStepSize)).toBeLessThanOrEqual(
            bound(stride.minStepSize, ORBIT_STRIDE.minStepSize),
          )
          expect(Math.abs(b.maxStepSize - a.maxStepSize)).toBeLessThanOrEqual(
            bound(stride.maxStepSize, ORBIT_STRIDE.maxStepSize),
          )
        },
      ),
    )
  })

  it('takes `high` from 4 km first steps at 400 km to 200 m ones', () => {
    // The port's first step: minStepSize + (perspectiveStepScale − 1)·distance.
    const first = (s: CloudsStride, distance: number) =>
      s.minStepSize + (s.perspectiveStepScale - 1) * distance
    expect(first(HIGH, 398_000)).toBeGreaterThan(4_000)
    expect(first(cloudsStride(398_000, HIGH), 398_000)).toBeCloseTo(200, 6)
  })
})

describe('holdStride', () => {
  it('keeps a configured value that equals the eased one through a descent', () => {
    const fields = { ...HIGH }
    const hold = holdStride(fields)
    // In orbit: the march steps by the orbit stride, the context holds
    // `high`'s between frames.
    expect(hold.ease(400_000).minStepSize).toBeCloseTo(200, 9)
    hold.restore()
    expect(fields.minStepSize).toBe(50)
    // Between frames the author writes `lowEnd`'s 200 m: the orbit value.
    fields.minStepSize = 200
    hold.ease(400_000)
    hold.restore()
    // Back on the ground the configured 200 m stands, not `high`'s 50.
    expect(hold.ease(0).minStepSize).toBe(200)
    hold.restore()
    expect(fields).toEqual({ ...HIGH, minStepSize: 200 })
  })

  it('holds nothing to restore on a frame it did not ease', () => {
    const fields = { ...HIGH }
    const hold = holdStride(fields)
    hold.restore()
    fields.maxStepSize = 640
    hold.restore()
    expect(fields.maxStepSize).toBe(640)
  })
})
