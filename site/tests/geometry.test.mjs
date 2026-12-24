import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { createHash } from 'node:crypto'
import { BufferAttribute, BufferGeometry } from 'three'
import { decodeGeometry, meshes } from '../src/model/geometry.ts'
import { createBoneTexture } from '../src/scene/materials/boneTexture.ts'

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
    assert.ok(Buffer.from(geometry.getAttribute('normal').array.buffer)
      .equals(Buffer.from(reference.getAttribute('normal').array.buffer)), mesh.id + ' 法线与 Three 默认算法一致')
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

test('骨面纹理和原版算法输出逐字节一致', () => {
  const texture = createBoneTexture(8)
  assert.equal(texture.anisotropy, 2)
  assert.equal(createHash('sha256').update(texture.image.data).digest('hex'),
    '9ee371b8e71771c2ef1aa7ef591c079bb71d36780cf30623d7a881eb66213e52')
  texture.dispose()
})
