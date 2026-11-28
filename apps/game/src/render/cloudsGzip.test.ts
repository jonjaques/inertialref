import { gzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { gunzippedSource } from './cloudsGzip.ts'

/*
 * The shape noise's gzip copy, read back: inflated when it is gzip, used as
 * it arrives when a server has decoded it already, and the file itself
 * wherever the copy cannot be had.
 */

const URL_ = '/assets/shape.C0zrEmxc.bin'
/** A texture's worth of bytes with structure enough to compress. */
const TEXTURE = Uint8Array.from({ length: 65_536 }, (_, k) => (k * 7) % 251)

const serving =
  (body: Uint8Array<ArrayBuffer> | null, status = 200) =>
  (input: string): Promise<Response> => {
    expect(input).toBe(`${URL_}.gz`)
    return Promise.resolve(
      body === null
        ? new Response(null, { status: 404 })
        : new Response(body, { status }),
    )
  }

const read = async (url: string): Promise<Uint8Array> =>
  new Uint8Array(await (await fetch(url)).arrayBuffer())

describe('the shape noise’s gzip copy', () => {
  it('inflates the copy to the texture, byte for byte', async () => {
    const zipped = new Uint8Array(gzipSync(TEXTURE))
    expect(zipped.byteLength).toBeLessThan(TEXTURE.byteLength)
    const source = await gunzippedSource(URL_, {
      fetch: serving(zipped),
      built: true,
    })
    expect(source.url).not.toBe(URL_)
    expect(await read(source.url)).toEqual(TEXTURE)
    source.release()
  })

  it('takes a copy a server has already decoded as the texture it is', async () => {
    const source = await gunzippedSource(URL_, {
      fetch: serving(TEXTURE),
      built: true,
    })
    expect(await read(source.url)).toEqual(TEXTURE)
    source.release()
  })

  it('falls back to the file with no copy, a refused fetch, a broken copy, or under the dev server', async () => {
    const missing = await gunzippedSource(URL_, {
      fetch: serving(null),
      built: true,
    })
    expect(missing.url).toBe(URL_)
    const refused = await gunzippedSource(URL_, {
      fetch: () => Promise.reject(new TypeError('offline')),
      built: true,
    })
    expect(refused.url).toBe(URL_)
    // gzip's magic and then nothing a stream can inflate.
    const broken = await gunzippedSource(URL_, {
      fetch: serving(Uint8Array.from([0x1f, 0x8b, 8, 0, 1, 2, 3])),
      built: true,
    })
    expect(broken.url).toBe(URL_)
    const dev = await gunzippedSource(URL_, {
      fetch: () => {
        throw new Error('the dev server writes no copy, and none is asked for')
      },
      built: false,
    })
    expect(dev.url).toBe(URL_)
  })
})
