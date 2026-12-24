import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping } from 'three'

const size = 512
export const boneTextureBytes = size * size * 4
const url = new URL('../../assets/textures/boneTexture.bin', import.meta.url)

/** 预生成的骨面像素：R、G、B、A 依次存基色、横向高度差、粗糙度和纵向高度差。 */
export async function loadBoneTexturePixels(signal: AbortSignal): Promise<Uint8Array> {
  const response = await fetch(url, { signal })
  if (!response.ok) throw new Error(`骨面纹理读取失败（HTTP ${response.status}）`)
  const data = await response.arrayBuffer()
  if (data.byteLength !== boneTextureBytes) {
    throw new Error(`骨面纹理长度与索引不符，期望 ${boneTextureBytes} 字节，收到 ${data.byteLength} 字节`)
  }
  return new Uint8Array(data)
}

/** R、B 存基色与粗糙度，G、A 存横纵两个方向上的高度差。 */
export function createBoneTexture(maxAnisotropy: number, pixels: Uint8Array) {
  if (pixels.byteLength !== boneTextureBytes) throw new Error('骨面纹理像素长度不符')
  const texture = new DataTexture(pixels as Uint8Array<ArrayBuffer>, size, size)
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.minFilter = LinearMipmapLinearFilter
  texture.magFilter = LinearFilter
  texture.generateMipmaps = true
  texture.anisotropy = Math.min(2, maxAnisotropy)
  texture.needsUpdate = true
  return texture
}
