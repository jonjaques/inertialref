import { afterEach, describe, expect, it } from 'vitest'
import { float, vec3, vec4 } from 'three/tsl'
import { openGpu } from './gpuHarness.ts'
import { REACH_VIEWS, setReachView, sunReach } from './sunReach.ts'

/** One texel of a graph, as floats. */
const TEXEL = { width: 1, height: 1, float: true } as const

afterEach(() => setReachView('off'))

describe('the product', () => {
  const factors = {
    horizon: float(0.5),
    eclipse: float(0.8),
    rings: float(0.7),
    deck: float(0.6),
    clouds: float(0.9),
  }

  it('dims the sky by what stands past the air, and the beam by all of it', async () => {
    const gpu = await openGpu()
    try {
      const reach = sunReach(factors)
      const read = await gpu.drawGraph(
        vec4(reach.above, reach.beam, 0, 1),
        TEXEL,
      )
      const [above, beam] = read.at(0, 0)
      expect(above).toBeCloseTo(0.8 * 0.7, 5)
      expect(beam).toBeCloseTo(0.8 * 0.7 * 0.6 * 0.9, 5)
    } finally {
      gpu.dispose()
    }
  })

  it('draws the picture, or a white world by one factor, from one program', async () => {
    const gpu = await openGpu()
    try {
      const graph = vec4(
        sunReach(factors).shown(vec3(0.1, 0.2, 0.3), float(2)),
        1,
      )
      const expected = {
        off: 0.1,
        whole: 2 * 0.5 * 0.8 * 0.7 * 0.6 * 0.9,
        horizon: 2 * 0.5,
        eclipse: 2 * 0.8,
        rings: 2 * 0.7,
        deck: 2 * 0.6,
        clouds: 2 * 0.9,
      }
      for (const view of REACH_VIEWS) {
        setReachView(view)
        const [r] = (await gpu.drawGraph(graph, TEXEL)).at(0, 0)
        expect(r, view).toBeCloseTo(expected[view], 5)
      }
    } finally {
      gpu.dispose()
    }
  })
})
