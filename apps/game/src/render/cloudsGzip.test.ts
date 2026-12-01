import { gzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import {
  type TextureHost,
  type TextureUrls,
  textureSources,
} from './cloudsGzip.ts'

/*
 * The port's four textures, fetched together: the shape noise inflated from
 * its gzip copy, used as it arrives when a server has decoded it, and the
 * file itself wherever a copy of the texture's size cannot be had; and the
 * files for all four the moment one of the other three fails.
 */

const FILES: TextureUrls = {
  localWeather: '/assets/local_weather.DSzanC6h.png',
  shape: '/assets/shape.C0zrEmxc.bin',
  shapeDetail: '/assets/shape_detail.Tuf-gW3D.bin',
  turbulence: '/assets/turbulence.DqexPSLa.png',
}
/** A texture's worth of bytes with structure enough to compress. */
const TEXTURE = Uint8Array.from({ length: 65_536 }, (_, k) => (k * 7) % 251)
const BYTES = TEXTURE.byteLength
const PNG = Uint8Array.from([137, 80, 78, 71, 1, 2, 3])
const DETAIL = Uint8Array.from({ length: 4096 }, (_, k) => k % 7)
const SIZES = { shape: BYTES, shapeDetail: DETAIL.byteLength }
const zipped = new Uint8Array(gzipSync(TEXTURE))

type Body = Uint8Array<ArrayBuffer> | string | null
/** A server answering `bodies` by path, a 404 for the rest; `[body, status]` for another status. */
function serving(
  bodies: Readonly<Record<string, Body | readonly [Body, number]>>,
): TextureHost & { readonly asked: string[]; readonly aborted: string[] } {
  const asked: string[] = []
  const aborted: string[] = []
  return {
    asked,
    aborted,
    built: true,
    fetch: (input, init) => {
      asked.push(input)
      init?.signal?.addEventListener('abort', () => aborted.push(input))
      const entry = bodies[input]
      if (entry === 'stall') return new Promise(() => {})
      const [body, status] = Array.isArray(entry)
        ? (entry as readonly [Body, number])
        : [entry as Body | undefined, 200]
      return Promise.resolve(
        body === undefined || body === null
          ? new Response(null, { status: 404 })
          : new Response(body, { status }),
      )
    },
  }
}

const others = {
  [FILES.localWeather]: PNG,
  [FILES.shapeDetail]: DETAIL,
  [FILES.turbulence]: PNG,
}

const read = async (url: string): Promise<Uint8Array> =>
  new Uint8Array(await (await fetch(url)).arrayBuffer())

describe('the shape noise’s gzip copy', () => {
  it('inflates the copy to the texture, byte for byte, and reads the others from memory', async () => {
    expect(zipped.byteLength).toBeLessThan(BYTES)
    const sources = await textureSources(
      FILES,
      SIZES,
      serving({ ...others, [`${FILES.shape}.gz`]: zipped }),
    )
    expect(sources.urls.shape).not.toBe(FILES.shape)
    expect(await read(sources.urls.shape)).toEqual(TEXTURE)
    expect(await read(sources.urls.turbulence)).toEqual(PNG)
    sources.release()
  })

  it('takes a copy a server has already decoded as the texture it is', async () => {
    const sources = await textureSources(
      FILES,
      SIZES,
      serving({ ...others, [`${FILES.shape}.gz`]: TEXTURE }),
    )
    expect(await read(sources.urls.shape)).toEqual(TEXTURE)
    sources.release()
  })

  it('falls back to the shape’s file for any copy that does not come out at its size', async () => {
    const copies: readonly (Body | readonly [Body, number])[] = [
      // A page served in a missing file's place.
      '<!doctype html><title>InertialRef</title>',
      // A range, or a copy cut short.
      [zipped, 206],
      zipped.slice(0, zipped.byteLength >> 1),
      // A good gzip of the wrong thing.
      new Uint8Array(gzipSync(TEXTURE.slice(1))),
      // gzip's magic and then nothing a stream can inflate.
      Uint8Array.from([0x1f, 0x8b, 8, 0, 1, 2, 3]),
      // No copy at all.
      null,
    ]
    for (const copy of copies) {
      const sources = await textureSources(
        FILES,
        SIZES,
        serving({ ...others, [`${FILES.shape}.gz`]: copy }),
      )
      expect(sources.urls.shape).toBe(FILES.shape)
      // The others still come from memory.
      expect(sources.urls.turbulence).not.toBe(FILES.turbulence)
      sources.release()
    }
  })

  it('hands the loader every file at once when another texture fails, and aborts what is still running', async () => {
    const host = serving({
      [FILES.localWeather]: PNG,
      [`${FILES.shape}.gz`]: 'stall',
      [FILES.shapeDetail]: DETAIL,
      // The turbulence map is missing.
    } as never)
    const sources = await textureSources(FILES, SIZES, host)
    expect(sources.urls).toEqual(FILES)
    expect(host.aborted).toContain(`${FILES.shape}.gz`)
  })

  it('counts a page served in a texture’s place as that texture failing', async () => {
    for (const wrong of [
      { [FILES.turbulence]: '<!doctype html><title>InertialRef</title>' },
      { [FILES.shapeDetail]: DETAIL.slice(1) },
    ]) {
      const host = serving({
        ...others,
        [`${FILES.shape}.gz`]: 'stall',
        ...wrong,
      } as never)
      const sources = await textureSources(FILES, SIZES, host)
      expect(sources.urls).toEqual(FILES)
      expect(host.aborted).toContain(`${FILES.shape}.gz`)
    }
  })

  it('leaves the loader to fetch for itself under the dev server', async () => {
    const sources = await textureSources(FILES, SIZES, {
      built: false,
      fetch: () => {
        throw new Error('the dev server writes no copy, and none is asked for')
      },
    })
    expect(sources.urls).toEqual(FILES)
  })
})
