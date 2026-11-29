/*
 * The port's baked cloud textures, fetched together, the shape noise as its
 * gzip copy and inflated in the page.
 *
 * The port's shape noise is 2,097,152 bytes, and the site serves a `.bin` as
 * `application/octet-stream`, a type Cloudflare's default compression leaves
 * alone, so a cold boot downloads every byte of it. Brotli would save 761,166
 * of them, and Chrome's `DecompressionStream` inflates no brotli (Chrome 158,
 * the rig's); gzip saves 453,425, and every browser that runs this inflates
 * it. The build writes `<file>.gz` beside the file (`vite.config.ts`,
 * `gzipCloudShape`), and this reads it back.
 *
 * The copy falls back to the file itself in every way it can fail: no copy
 * (the dev server writes none), no `DecompressionStream`, a refused fetch,
 * anything but a 200, or a body that does not come out at the texture's own
 * size, which is what an HTML page served in a missing file's place and a
 * partial or wrong copy all come to. A copy a server has already decoded
 * under `Content-Encoding` is the raw texture, and is used as it arrives.
 *
 * The port's loader fetches its four textures at once and reports the first
 * that fails. The inflation is awaited before the loader starts, so the other
 * three are fetched here beside it, as blobs, and the loader reads all four
 * from memory. One of those three failing ends the wait at once: the fetches
 * still running are aborted, and the loader is handed the files, so it meets
 * the failure itself and reports it as it would have.
 */

/** The port's four textures, by the names its loader takes. */
export interface TextureUrls {
  readonly localWeather: string
  readonly shape: string
  readonly shapeDetail: string
  readonly turbulence: string
}

export interface TextureHost {
  readonly fetch: (
    input: string,
    init?: { readonly signal?: AbortSignal },
  ) => Promise<Response>
  /** False under the dev server, which writes no copy, and where the loader fetches. */
  readonly built: boolean
}

/** What the port's loader reads, and when to let it go. */
export interface TextureSources {
  readonly urls: TextureUrls
  /** Revokes every fetched copy's object URL. */
  release(): void
}

/** gzip's two magic bytes (RFC 1952 §2.3.1). */
const GZIP_MAGIC = [0x1f, 0x8b] as const

/** A 200's body, or null for anything else or a fetch that fails. */
async function blobOf(
  host: TextureHost,
  url: string,
  signal: AbortSignal,
): Promise<Blob | null> {
  try {
    const response = await host.fetch(url, { signal })
    if (response.status !== 200) return null
    return await response.blob()
  } catch {
    return null
  }
}

/** `blob` inflated when it is gzip, as it is when it is not, or null. */
async function inflated(blob: Blob): Promise<Blob | null> {
  try {
    const head = new Uint8Array(await blob.slice(0, 2).arrayBuffer())
    if (head[0] !== GZIP_MAGIC[0] || head[1] !== GZIP_MAGIC[1]) return blob
    return await new Response(
      blob.stream().pipeThrough(new DecompressionStream('gzip')),
    ).blob()
  } catch {
    return null
  }
}

/**
 * The port's textures in memory: the shape noise from its gzip copy when it
 * comes out at `shapeBytes`, else from its file, and the other three fetched
 * beside it. The files themselves under the dev server, without
 * `DecompressionStream`, or as soon as one of the other three fails.
 */
export async function textureSources(
  files: TextureUrls,
  shapeBytes: number,
  host: TextureHost,
): Promise<TextureSources> {
  const plain: TextureSources = { urls: files, release: () => {} }
  if (!host.built || typeof DecompressionStream === 'undefined') return plain
  const controller = new AbortController()
  const { signal } = controller
  let failed!: () => void
  const failure = new Promise<null>((resolve) => {
    failed = () => resolve(null)
  })
  const required = (url: string): Promise<Blob | null> =>
    blobOf(host, url, signal).then((blob) => {
      if (blob === null) failed()
      return blob
    })
  const shape = blobOf(host, `${files.shape}.gz`, signal).then(async (copy) => {
    const blob = copy === null ? null : await inflated(copy)
    return blob !== null && blob.size === shapeBytes ? blob : null
  })
  const fetched = Promise.all([
    required(files.localWeather),
    shape,
    required(files.shapeDetail),
    required(files.turbulence),
  ])
  const blobs = await Promise.race([fetched, failure])
  if (
    blobs === null ||
    blobs[0] === null ||
    blobs[2] === null ||
    blobs[3] === null
  ) {
    controller.abort()
    return plain
  }
  const made: string[] = []
  const urlOf = (blob: Blob | null, file: string): string => {
    if (blob === null) return file
    const url = URL.createObjectURL(blob)
    made.push(url)
    return url
  }
  return {
    urls: {
      localWeather: urlOf(blobs[0], files.localWeather),
      shape: urlOf(blobs[1], files.shape),
      shapeDetail: urlOf(blobs[2], files.shapeDetail),
      turbulence: urlOf(blobs[3], files.turbulence),
    },
    release: () => {
      for (const url of made) URL.revokeObjectURL(url)
    },
  }
}
