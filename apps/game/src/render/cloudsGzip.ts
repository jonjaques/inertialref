/*
 * A baked cloud texture fetched as its gzip copy and inflated in the page.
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
 * server writes none), no `DecompressionStream`, a refused fetch, or a copy a
 * server has already decoded under `Content-Encoding`, which is the raw
 * texture and is used as it arrives.
 */

/** What the port's loader takes for a texture, and when to let it go. */
export interface TextureSource {
  readonly url: string
  /** Revokes the inflated copy's object URL; nothing for the file itself. */
  release(): void
}

/** gzip's two magic bytes (RFC 1952 §2.3.1). */
const GZIP_MAGIC = [0x1f, 0x8b] as const

/**
 * `url`'s gzip copy, inflated into an object URL, or `url` itself wherever the
 * copy cannot be had.
 */
export async function gunzippedSource(
  url: string,
  host: {
    readonly fetch: (input: string) => Promise<Response>
    /** False under the dev server, which writes no copy. */
    readonly built: boolean
  },
): Promise<TextureSource> {
  const plain: TextureSource = { url, release: () => {} }
  if (!host.built || typeof DecompressionStream === 'undefined') return plain
  let bytes: Uint8Array<ArrayBuffer>
  try {
    const response = await host.fetch(`${url}.gz`)
    if (!response.ok) return plain
    bytes = new Uint8Array(await response.arrayBuffer())
  } catch {
    return plain
  }
  const zipped = bytes[0] === GZIP_MAGIC[0] && bytes[1] === GZIP_MAGIC[1]
  let blob: Blob
  try {
    blob = zipped
      ? await new Response(
          new Blob([bytes])
            .stream()
            .pipeThrough(new DecompressionStream('gzip')),
        ).blob()
      : new Blob([bytes])
  } catch {
    return plain
  }
  const inflated = URL.createObjectURL(blob)
  return { url: inflated, release: () => URL.revokeObjectURL(inflated) }
}
