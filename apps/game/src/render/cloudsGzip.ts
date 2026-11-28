/*
 * The port's baked cloud textures, fetched together, the shape noise as its
 * gzip copy and inflated in the page.
 *
 * The port's shape noise is 2,097,152 bytes, and the site serves a `.bin` as
 * `application/octet-stream`, a type Cloudflare's default compression leaves
 * alone, so a cold boot downloads every byte of it. Brotli would save 761,166
 * of them, and no browser inflates brotli in a stream; gzip saves 453,425, and
 * every browser that runs this inflates it (`DecompressionStream`). The build
 * writes `<file>.gz` beside the file (`vite.config.ts`, `gzipCloudShape`), and
 * this reads it back.
 *
 * Every way it can fail falls back to the file itself: no copy (the dev
 * server writes none), no `DecompressionStream`, a refused fetch, anything
 * but a 200, or a body that does not come out at the texture's own size,
 * which is what an HTML page served in a missing file's place and a partial
 * or wrong copy all come to. A copy a server has already decoded under
 * `Content-Encoding` is the raw texture, and is used as it arrives.
 *
 * The port's loader fetches its four textures at once. The inflation is
 * awaited before the loader starts, so the other three are fetched here
 * beside it, as blobs, and the loader reads all four from memory.
 */

/** What the port's loader takes for a texture, and when to let it go. */
export interface TextureSource {
  readonly url: string
  /** Revokes the fetched copy's object URL; nothing for the file itself. */
  release(): void
}

export interface TextureHost {
  readonly fetch: (input: string) => Promise<Response>
  /** False under the dev server, which writes no copy, and where the loader fetches. */
  readonly built: boolean
}

/** gzip's two magic bytes (RFC 1952 §2.3.1). */
const GZIP_MAGIC = [0x1f, 0x8b] as const

const plainOf = (url: string): TextureSource => ({ url, release: () => {} })

function sourceOf(blob: Blob): TextureSource {
  const url = URL.createObjectURL(blob)
  return { url, release: () => URL.revokeObjectURL(url) }
}

/** A 200's body as bytes, or null for anything else or a fetch that fails. */
async function bodyOf(
  host: TextureHost,
  url: string,
): Promise<Uint8Array<ArrayBuffer> | null> {
  try {
    const response = await host.fetch(url)
    if (response.status !== 200) return null
    return new Uint8Array(await response.arrayBuffer())
  } catch {
    return null
  }
}

/**
 * `url`'s gzip copy, inflated into an object URL of exactly `bytes` bytes,
 * or `url` itself wherever such a copy cannot be had.
 */
export async function gunzippedSource(
  url: string,
  bytes: number,
  host: TextureHost,
): Promise<TextureSource> {
  if (!host.built || typeof DecompressionStream === 'undefined')
    return plainOf(url)
  const body = await bodyOf(host, `${url}.gz`)
  if (body === null) return plainOf(url)
  const zipped = body[0] === GZIP_MAGIC[0] && body[1] === GZIP_MAGIC[1]
  let blob: Blob
  try {
    blob = zipped
      ? await new Response(
          new Blob([body])
            .stream()
            .pipeThrough(new DecompressionStream('gzip')),
        ).blob()
      : new Blob([body])
  } catch {
    return plainOf(url)
  }
  return blob.size === bytes ? sourceOf(blob) : plainOf(url)
}

/** `url` fetched into an object URL beside the inflation, or `url` itself. */
export async function fetchedSource(
  url: string,
  host: TextureHost,
): Promise<TextureSource> {
  if (!host.built) return plainOf(url)
  const body = await bodyOf(host, url)
  return body === null ? plainOf(url) : sourceOf(new Blob([body]))
}
