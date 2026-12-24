import bundles from '../assets/models/bundles.json' with { type: 'json' }
import geometry from '../assets/models/geometry.json' with { type: 'json' }

export interface ModelBuffers {
  vertices: ArrayBuffer
  fibers: ArrayBuffer
}

// 索引顺序与文件中的分件排列一致，最后一个分件的结束位置就是文件长度。
const lastMesh = geometry[geometry.length - 1]
const lastBundle = bundles[bundles.length - 1]
const vertexBytes = lastMesh.idxOffset + lastMesh.icount * Uint16Array.BYTES_PER_ELEMENT
const fiberBytes = lastBundle.off + lastBundle.vcount * 4 * Uint16Array.BYTES_PER_ELEMENT

async function readBuffer(url: URL, label: string, bytes: number, signal: AbortSignal) {
  const response = await fetch(url, { signal })
  if (!response.ok) throw new Error(`${label}读取失败（HTTP ${response.status}）`)
  const data = await response.arrayBuffer()
  // 静态托管可能在缺文件时返回状态码为 200 的首页，须在创建 WebGL 资源前拦截。
  if (data.byteLength !== bytes) throw new Error(`${label}长度与索引不符，期望 ${bytes} 字节，收到 ${data.byteLength} 字节`)
  return data
}

/** Vite 在线构建生成带内容哈希的 URL，离线构建生成 data URL。两者共用解码路径。 */
export async function loadModelBuffers(signal: AbortSignal): Promise<ModelBuffers> {
  const [vertices, fibers] = await Promise.all([
    readBuffer(new URL('../assets/models/geometry.bin', import.meta.url), '网格', vertexBytes, signal),
    readBuffer(new URL('../assets/models/bundles.bin', import.meta.url), '肌束', fiberBytes, signal),
  ])
  return { vertices, fibers }
}
