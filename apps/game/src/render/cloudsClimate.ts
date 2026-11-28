import {
  bodyWeather,
  CLIMATE_REGIME,
  regimeWeather,
  type BodyWeather,
} from '@inertialref/rendering'
import type { Body } from '@inertialref/universe'
import type { CloudWeather } from './cloudLevers.ts'

/**
 * The weather a body's clouds are drawn with under the `weather` lever: a
 * named regime held over it, or its own climate, and the climate regime for a
 * body with none of its own (a dry one a lever forces by address).
 *
 * The page's, handed to the clouds chunk as `cloudsServed` is: the weather's
 * modules shared with that chunk would re-partition the page.
 */
export function cloudsWeatherOf(body: Body, lever: CloudWeather): BodyWeather {
  if (lever !== 'climate') return regimeWeather(body, lever)
  return bodyWeather(body) ?? regimeWeather(body, CLIMATE_REGIME)
}
