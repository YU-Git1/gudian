import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { createHash } from 'node:crypto'
import { BufferAttribute, BufferGeometry, Mesh, Raycaster, Vector3 } from 'three'
import { decodeGeometry, meshes } from '../src/model/geometry.ts'
import { createBoneTexture, loadBoneTexturePixels } from '../src/scene/materials/boneTexture.ts'

test('解码所有分件、角膜和肌束，顶点及三角面索引在有效范围内', () => {
  const load = name => new Uint8Array(readFileSync(new URL('../src/assets/models/' + name, import.meta.url))).buffer
  const vertices = load('geometry.bin'), fibers = load('bundles.bin')
  let muscles = 0
  for (const mesh of meshes) {
    const geometry = decodeGeometry(mesh, vertices, fibers)
    assert.equal(geometry.getAttribute('position').count, mesh.vcount)
    assert.equal(geometry.getAttribute('normal').count, mesh.vcount)
    const reference = new BufferGeometry()
    reference.setAttribute('position', new BufferAttribute(geometry.getAttribute('position').array, 3))
    reference.setIndex(new BufferAttribute(geometry.index.array, 1))
    reference.computeVertexNormals()
    reference.computeBoundingBox()
    reference.computeBoundingSphere()
    assert.ok(Buffer.from(geometry.getAttribute('normal').array.buffer)
      .equals(Buffer.from(reference.getAttribute('normal').array.buffer)), mesh.id + ' 法线与 Three 默认算法一致')
    assert.ok(geometry.boundingBox.min.equals(reference.boundingBox.min) &&
      geometry.boundingBox.max.equals(reference.boundingBox.max), mesh.id + ' 包围盒与 Three 默认算法一致')
    assert.ok(geometry.boundingSphere.center.equals(reference.boundingSphere.center) &&
      Object.is(geometry.boundingSphere.radius, reference.boundingSphere.radius), mesh.id + ' 包围球与 Three 默认算法一致')
    reference.dispose()
    assert.ok(geometry.boundingSphere.radius > 0)
    assert.equal(geometry.index.count, mesh.icount)
    assert.equal(mesh.icount % 3, 0)
    assert.ok(geometry.index.array.every(i => i < mesh.vcount), mesh.id)
    for (const [axis, name] of ['x', 'y', 'z'].entries()) {
      assert.ok(Math.abs(geometry.boundingBox.min[name] - mesh.min[axis]) < 0.001, mesh.id)
      assert.ok(Math.abs(geometry.boundingBox.max[name] - mesh.max[axis]) < 0.001, mesh.id)
    }
    if (geometry.hasAttribute('aBundle')) {
      muscles++
      assert.equal(geometry.getAttribute('aBundle').count, mesh.vcount)
      assert.equal(geometry.getAttribute('aTendon').count, mesh.vcount)
      assert.ok(geometry.getAttribute('aTendon').array.every(v => v >= 0 && v <= 1))
    }
    geometry.dispose()
  }
  assert.equal(muscles, 70)
})

test('鼻尖由两侧大鼻翼软骨支撑，仰视两侧鼻孔均可看到内壁', () => {
  const load = name => new Uint8Array(readFileSync(new URL('../src/assets/models/' + name, import.meta.url))).buffer
  const vertices = load('geometry.bin'), fibers = load('bundles.bin')
  const nose = new Map()
  for (const mesh of meshes.filter(item => /^(N0[1-5]|S01|S02\.[LR])$/.test(item.id))) {
    nose.set(mesh.id, new Mesh(decodeGeometry(mesh, vertices, fibers)))
  }
  const front = id => nose.get(id).geometry.boundingBox.max.z
  // 从鼻底下方向上投射，比较同一截面上鼻小柱、鼻孔中心和鼻翼下缘的深度（毫米）。
  const upward = new Vector3(0, 1, 0)
  const sample = x => new Raycaster(new Vector3(x, -61, 110), upward).intersectObjects([...nose.values()])[0]
  const column = sample(0)
  assert.equal(column.object, nose.get('S01'))
  for (const [side, sign, tip, lateral] of [['L', 1, 'N02', 'N03'], ['R', -1, 'N01', 'N05']]) {
    assert.ok(front(tip) > Math.max(front('N04'), front(lateral)) && front(tip) < front('S01'))
    const rim = sample(sign * 14)
    const inside = sample(sign * 8)
    assert.equal(rim.object, nose.get('S02.' + side))
    assert.equal(inside.object, rim.object)
    assert.ok(inside.distance > Math.max(column.distance, rim.distance) + 5)
  }
  for (const mesh of nose.values()) mesh.geometry.dispose()
})

test('颧大肌、颧小肌和笑肌的中段保持宽窄差异与左右对称', () => {
  const load = name => new Uint8Array(readFileSync(new URL('../src/assets/models/' + name, import.meta.url))).buffer
  const vertices = load('geometry.bin'), fibers = load('bundles.bin')
  // 取肌束纵坐标中间 3.6% 的窄带，以最长弦近似宽度。范围仅用于回归当前网格。
  for (const [key, min, max] of [['F13', 5.6, 6.4], ['F14', 8.1, 9.0], ['F16', 5.1, 5.9]]) {
    const widths = ['L', 'R'].map(side => {
      const id = key + '.' + side
      const mesh = meshes.find(item => item.id === id)
      const { position, aBundle } = decodeGeometry(mesh, vertices, fibers).attributes
      const z = Array.from({ length: mesh.vcount }, (_, i) => aBundle.getZ(i))
      const lo = Math.min(...z), span = Math.max(...z) - lo
      const band = z.flatMap((v, i) => Math.abs((v - lo) / span - 0.5) < 0.018
        ? [new Vector3().fromBufferAttribute(position, i)] : [])
      const width = Math.max(...band.flatMap(a => band.map(b => a.distanceTo(b))))
      assert.ok(width > min && width < max, id + ' 中段跨度 ' + width)
      return width
    })
    assert.ok(Math.abs(widths[0] - widths[1]) < 0.2, key)
  }
})

test('预生成骨面纹理与原版算法输出逐字节一致，并创建相同的 DataTexture', async t => {
  const bytes = readFileSync(new URL('../src/assets/textures/boneTexture.bin', import.meta.url))
  assert.equal(bytes.length, 512 * 512 * 4)
  assert.equal(createHash('sha256').update(bytes).digest('hex'),
    '9ee371b8e71771c2ef1aa7ef591c079bb71d36780cf30623d7a881eb66213e52')
  t.mock.method(globalThis, 'fetch', async () => new Response(bytes))
  const pixels = await loadBoneTexturePixels(new AbortController().signal)
  assert.ok(Buffer.from(pixels).equals(bytes))
  const texture = createBoneTexture(8, pixels)
  assert.equal(texture.image.width, 512)
  assert.equal(texture.image.height, 512)
  assert.equal(texture.anisotropy, 2)
  assert.equal(texture.generateMipmaps, true)
  assert.ok(Buffer.from(texture.image.data).equals(bytes))
  texture.dispose()
})

test('骨面纹理资源缺失、截断或取消时给出明确错误', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 404 }))
  await assert.rejects(loadBoneTexturePixels(new AbortController().signal), /骨面纹理读取失败.*HTTP 404/)
  globalThis.fetch.mock.mockImplementation(async () => new Response(new Uint8Array(1024)))
  await assert.rejects(loadBoneTexturePixels(new AbortController().signal), /骨面纹理长度与索引不符/)
  const controller = new AbortController()
  globalThis.fetch.mock.mockImplementation((_, { signal }) => new Promise((_, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason))
  }))
  const loading = loadBoneTexturePixels(controller.signal)
  controller.abort()
  await assert.rejects(loading, { name: 'AbortError' })
})
