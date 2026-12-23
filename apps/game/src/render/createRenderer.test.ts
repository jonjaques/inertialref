import { DEFAULT_PICTURE } from './picture.ts'
import { afterEach, expect, it, vi } from 'vitest'

const mock = vi.hoisted(() => ({
  init: vi.fn(),
  dispose: vi.fn(),
  backendDispose: vi.fn(),
  floating: true,
  core: true,
  built: [] as Record<string, unknown>[],
  probe: vi.fn(),
  canceled: false,
  ready: vi.fn(),
  failure: vi.fn(),
}))
vi.mock('three/webgpu', () => ({
  HalfFloatType: 1016,
  FloatType: 1015,
  WebGPURenderer: class {
    initialized = false
    reversedDepthBuffer: boolean
    logarithmicDepthBuffer = false
    shadowMap = { enabled: false }
    readonly options: { reversedDepthBuffer: boolean; trackTimestamp?: boolean }
    constructor(options: {
      reversedDepthBuffer: boolean
      trackTimestamp?: boolean
    }) {
      this.options = options
      mock.built.push(options)
      this.reversedDepthBuffer = options.reversedDepthBuffer
    }
    _getFallback = () => this.backend
    async init() {
      await mock.init()
      this._getFallback()
      this.initialized = true
    }
    dispose = mock.dispose
    backend = {
      isWebGLBackend: true,
      parameters: { reversedDepthBuffer: true },
      dispose: mock.backendDispose,
      getContext: () => ({ getExtension: () => (mock.floating ? {} : null) }),
    }
    info = { autoReset: true }
    setClearColor = vi.fn()
    setOpaqueSort = vi.fn()
    setTransparentSort = vi.fn()
    onDeviceLost = vi.fn()
    onError = vi.fn()
  },
  getConsoleFunction: () => null,
  setConsoleFunction: vi.fn(),
}))
vi.mock('./capability.ts', () => ({
  probeOutputCapability: async () => {
    await mock.probe()
    return {
      webgpu: true,
      core: mock.core,
      dynamicRangeHigh: false,
      extendedCanvas: false,
    }
  },
}))
vi.mock('./rendererErrors.ts', () => ({
  watchRendererErrors: () => () => {},
  watchRendererValidation: () => () => {},
}))
vi.mock('../runtimeFailure.ts', () => ({
  runtimeFailure: {
    getSnapshot: () =>
      mock.canceled ? { kind: 'graphics', detail: 'Device lost' } : null,
    report: vi.fn(),
  },
}))
vi.mock('./gamut.ts', () => ({
  createCanvasGamut: () => ({ dispose: vi.fn(), colorSpace: 'srgb' }),
}))
vi.mock('./tonemap.ts', () => ({
  installToneCurve: vi.fn(),
  selectToneCurve: vi.fn(),
}))

afterEach(async () => {
  const { releaseRenderer } = await import('./createRenderer.ts')
  releaseRenderer()
  vi.clearAllMocks()
  mock.floating = true
  mock.core = true
  mock.built.length = 0
  mock.canceled = false
})

it('reports async initialization failure before handing a rejected factory to R3F', async () => {
  const { createRenderer } = await import('./createRenderer.ts')
  const cause = new Error('No graphics device')
  mock.init.mockRejectedValueOnce(cause)
  await expect(
    createRenderer(
      'standard',
      DEFAULT_PICTURE,
      mock.ready,
      mock.failure,
    )({
      canvas: new EventTarget(),
    }),
  ).rejects.toThrow('No graphics device')
  expect(mock.failure).toHaveBeenCalledWith(cause)
  expect(mock.ready).not.toHaveBeenCalled()
  expect(mock.dispose).not.toHaveBeenCalled()
  expect(mock.backendDispose).toHaveBeenCalledOnce()
})

it('rejects a WebGL fallback without floating-point targets before mounting the scene', async () => {
  const { createRenderer } = await import('./createRenderer.ts')
  mock.floating = false
  mock.init.mockResolvedValueOnce(undefined)
  await expect(
    createRenderer(
      'standard',
      DEFAULT_PICTURE,
      mock.ready,
      mock.failure,
    )({
      canvas: new EventTarget(),
    }),
  ).rejects.toThrow('EXT_color_buffer_float')
  expect(mock.ready).not.toHaveBeenCalled()
  expect(mock.failure).toHaveBeenCalledOnce()
})

it('uses a capable WebGL fallback in standard output', async () => {
  const { createRenderer } = await import('./createRenderer.ts')
  await createRenderer(
    'auto',
    DEFAULT_PICTURE,
    mock.ready,
    mock.failure,
  )({ canvas: new EventTarget() })
  expect(mock.ready.mock.calls[0]?.[0].description).toMatchObject({
    backend: 'webgl',
    mode: 'standard',
  })
  expect(mock.ready.mock.calls[0]?.[0].renderer.reversedDepthBuffer).toBe(false)
  expect(mock.ready.mock.calls[0]?.[0].renderer.logarithmicDepthBuffer).toBe(
    true,
  )
  expect(
    mock.ready.mock.calls[0]?.[0].renderer.backend.parameters
      .reversedDepthBuffer,
  ).toBe(false)
  const renderer = mock.ready.mock.calls[0]?.[0].renderer
  // Three's own painter sorts: r187 negates the depth key for a reversed
  // camera itself and keeps authored order, so a sort that compensates for a
  // reversal inverts the order it means to keep.
  expect(renderer.setOpaqueSort).not.toHaveBeenCalled()
  expect(renderer.setTransparentSort).not.toHaveBeenCalled()
  // Three's own timestamp tracking is off from construction, the option its
  // backend reads once at init: `ir.passes` times every pass with a query set
  // of its own.
  expect(renderer.options.trackTimestamp).toBe(false)
  expect(mock.failure).not.toHaveBeenCalled()
})

it.each([
  ['leaves the backend to three where a core adapter answers', true, false],
  ['forces WebGL where no core adapter answers', false, true],
])('%s', async (_name, core, forced) => {
  const { createRenderer } = await import('./createRenderer.ts')
  mock.core = core
  await createRenderer(
    'auto',
    DEFAULT_PICTURE,
    mock.ready,
    mock.failure,
  )({ canvas: new EventTarget() })
  // Without the force three takes the compatibility device, and its
  // WebGL fallback, which fires on a missing adapter alone, never runs.
  expect(mock.built).toEqual([
    expect.objectContaining(
      forced
        ? {
            forceWebGL: true,
            reversedDepthBuffer: false,
            logarithmicDepthBuffer: true,
          }
        : { reversedDepthBuffer: true },
    ),
  ])
  expect('forceWebGL' in mock.built[0]!).toBe(forced)
})

it('shares a pending replacement renderer through a duplicate factory call', async () => {
  const { createRenderer } = await import('./createRenderer.ts')
  const factory = createRenderer(
    'standard',
    DEFAULT_PICTURE,
    mock.ready,
    mock.failure,
  )
  await factory({ canvas: new EventTarget() })
  let resolve!: () => void
  let entered!: () => void
  const started = new Promise<void>((done) => {
    entered = done
  })
  mock.init.mockImplementationOnce(() => {
    entered()
    return new Promise<void>((done) => {
      resolve = done
    })
  })
  const canvas = new EventTarget()
  const first = factory({ canvas })
  await started
  const second = factory({ canvas })
  resolve()
  expect(await first).toBe(await second)
  expect(mock.init).toHaveBeenCalledTimes(2)
  expect(mock.dispose).toHaveBeenCalledOnce()
})

it('reports capability probe failures too', async () => {
  const { createRenderer } = await import('./createRenderer.ts')
  mock.probe.mockRejectedValueOnce(new Error('Capability request failed'))
  await expect(
    createRenderer(
      'auto',
      DEFAULT_PICTURE,
      mock.ready,
      mock.failure,
    )({ canvas: new EventTarget() }),
  ).rejects.toThrow('Capability request failed')
  expect(mock.failure).toHaveBeenCalledOnce()
  expect(mock.init).not.toHaveBeenCalled()
})

it('retires a pending renderer when the runtime fails before initialization finishes', async () => {
  const { createRenderer } = await import('./createRenderer.ts')
  let resolve!: () => void
  let entered!: () => void
  const started = new Promise<void>((done) => {
    entered = done
  })
  mock.init.mockImplementationOnce(() => {
    entered()
    return new Promise<void>((done) => {
      resolve = done
    })
  })
  const pending = createRenderer(
    'auto',
    DEFAULT_PICTURE,
    mock.ready,
    mock.failure,
  )({ canvas: new EventTarget() })
  await started
  mock.canceled = true
  resolve()
  await expect(pending).rejects.toThrow('canceled')
  expect(mock.ready).not.toHaveBeenCalled()
  expect(mock.dispose).toHaveBeenCalledOnce()
})
