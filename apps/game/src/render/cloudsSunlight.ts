import { Node, type NodeBuilder } from 'three/webgpu'
import { float } from 'three/tsl'

/*
 * The clouds' shadow on a lit surface: the share of the sun's beam the clouds
 * let through to a point, 1 in the clear and toward 0 under a cumulus.
 *
 * The ground, the sea and the sphere each multiply their direct beam by it,
 * at the one place each forms that beam (`sunThrough`), so a shadow crosses
 * the descent gate as one term on both sides of it (rule 59).
 *
 * The shadow is the port's, and the port is a chunk of its own that a page
 * may never load. So a material asks for it by name, through the renderer's
 * context, when its program is built: the clouds chunk puts
 * `getCloudSunlight` there before the renderer builds anything
 * (`render/clouds.ts`), and a renderer without it builds 1, a program with
 * no cloud in it. What the provider builds reads uniforms and a texture that
 * live as long as the page, and the adapter fills them each frame, so a
 * served body of another air, or none, changes a value and no program.
 */

/** What the clouds chunk puts on the renderer's context. */
export type CloudSunlightProvider = (position: Node<'vec3'>) => Node<'float'>

interface CloudSunlightContext {
  readonly getCloudSunlight?: CloudSunlightProvider
}

class CloudSunlightNode extends Node<'float'> {
  static get type(): string {
    return 'CloudSunlightNode'
  }

  readonly #position: Node<'vec3'>

  constructor(position: Node<'vec3'>) {
    super('float')
    this.#position = position
  }

  override setup(builder: NodeBuilder): Node {
    const provider = (builder.context as CloudSunlightContext).getCloudSunlight
    return provider === undefined ? float(1) : provider(this.#position)
  }
}

/**
 * The sun's transmittance through the clouds at `position`, a point in render
 * space with true meters about the eye.
 */
export function cloudSunlight(position: Node<'vec3'>): Node<'float'> {
  return new CloudSunlightNode(position)
}
