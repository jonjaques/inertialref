import { gzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { fetchedSource, gunzippedSource } from './cloudsGzip.ts'

/*
 * The shape noise's gzip copy, read back: inflated when it is gzip, used as
 * it arrives when a server has decoded it already, and the file itself
 * wherever the copy cannot be had, which includes every body that does not
 * come out at the texture's size.
 */

const URL_ = '/assets/shape.C0zrEmxc.bin'
/** A texture's worth of bytes with structure enough to compress. */
const TEXTURE = Uint8Array.from({ length: 65_536 }, (_, k) => (k * 7) % 251)
const BYTES = TEXTURE.byteLength

const serving =
  (
    body: Uint8Array<ArrayBuffer> | string | null,
    status = 200,
    expected = `${URL_}.gz`,
  ) =>
  (input: string): Promise<Response> => {
    expect(input).toBe(expected)
    return Promise.resolve(
      body === null
        ? new Response(null, { status: 404 })
        : new Response(body, { status }),
    )
  }

const read = async (url: string): Promise<Uint8Array> =>
  new Uint8Array(await (await fetch(url)).arrayBuffer())

const zipped = new Uint8Array(gzipSync(TEXTURE))

describe('the shape noise’s gzip copy', () => {
  it('inflates the copy to the texture, byte for byte', async () => {
    expect(zipped.byteLength).toBeLessThan(BYTES)
    const source = await gunzippedSource(URL_, BYTES, {
      fetch: serving(zipped),
      built: true,
    })
    expect(source.url).not.toBe(URL_)
    expect(await read(source.url)).toEqual(TEXTURE)
    source.release()
  })

  it('takes a copy a server has already decoded as the texture it is', async () => {
    const source = await gunzippedSource(URL_, BYTES, {
      fetch: serving(TEXTURE),
      built: true,
    })
    expect(await read(source.url)).toEqual(TEXTURE)
    source.release()
  })

  it('falls back to the file for any body that does not come out at the texture’s size', async () => {
    const cases: readonly [string, Uint8Array<ArrayBuffer> | string, number][] =
      [
        // A page served in a missing file's place.
        ['an HTML shell', '<!doctype html><title>InertialRef</title>', 200],
        // A range, or a copy cut short.
        ['a partial copy', zipped, 206],
        ['a truncated copy', zipped.slice(0, zipped.byteLength >> 1), 200],
        // A good gzip of the wrong thing.
        [
          'a copy of another file',
          new Uint8Array(gzipSync(TEXTURE.slice(1))),
          200,
        ],
        // gzip's magic and then nothing a stream can inflate.
        ['a broken copy', Uint8Array.from([0x1f, 0x8b, 8, 0, 1, 2, 3]), 200],
      ]
    for (const [, body, status] of cases) {
      const source = await gunzippedSource(URL_, BYTES, {
        fetch: serving(body, status),
        built: true,
      })
      expect(source.url).toBe(URL_)
    }
  })

  it('falls back to the file with no copy, a refused fetch, or under the dev server', async () => {
    const missing = await gunzippedSource(URL_, BYTES, {
      fetch: serving(null),
      built: true,
    })
    expect(missing.url).toBe(URL_)
    const refused = await gunzippedSource(URL_, BYTES, {
      fetch: () => Promise.reject(new TypeError('offline')),
      built: true,
    })
    expect(refused.url).toBe(URL_)
    const dev = await gunzippedSource(URL_, BYTES, {
      fetch: () => {
        throw new Error('the dev server writes no copy, and none is asked for')
      },
      built: false,
    })
    expect(dev.url).toBe(URL_)
  })
})

describe('the other textures, fetched beside it', () => {
  const PNG = '/assets/turbulence.DqexPSLa.png'

  it('fetches a texture into memory, and falls back to its file for anything but a 200', async () => {
    const body = Uint8Array.from([137, 80, 78, 71, 1, 2, 3])
    const fetched = await fetchedSource(PNG, {
      fetch: serving(body, 200, PNG),
      built: true,
    })
    expect(await read(fetched.url)).toEqual(body)
    fetched.release()
    const partial = await fetchedSource(PNG, {
      fetch: serving(body, 206, PNG),
      built: true,
    })
    expect(partial.url).toBe(PNG)
    const dev = await fetchedSource(PNG, {
      fetch: () => {
        throw new Error('the dev server’s loader fetches for itself')
      },
      built: false,
    })
    expect(dev.url).toBe(PNG)
  })
})
