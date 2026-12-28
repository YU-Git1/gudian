import assert from 'node:assert/strict'
import test from 'node:test'
import { PerspectiveCamera, Vector2 } from 'three'
import { createContact } from '../src/scene/contact.ts'

// 接触阴影深度图的逐帧一致性回归：缩放时相机每帧都在移动，颜色通道必须读取与当前相机匹配的深度图。
function setup(options = {}) {
  const renderer = {
    buffer: new Vector2(800, 600),
    current: null,
    log: [],
    failNextRender: false,
    getDrawingBufferSize(v) {
      return v.copy(this.buffer)
    },
    setRenderTarget(target) {
      this.current = target
      if (target) this.lastTarget = target
    },
    render(scene, camera) {
      if (this.failNextRender) {
        this.failNextRender = false
        throw new Error('depth render failed')
      }
      this.log.push({ target: this.current, mask: camera.layers.mask, override: scene.overrideMaterial })
    },
  }
  const scene = { overrideMaterial: null }
  const material = () => ({ transparent: false, onBeforeCompile(shader) { shader.uniforms ??= {} } })
  const makeEntry = (overrides = {}) => {
    const boneMat = material(), proMat = material()
    const entry = {
      hidden: false, isSoft: true, boneMat, proMat,
      mesh: { material: boneMat, receiveShadow: true, visible: true },
      ...overrides,
    }
    if (!('material' in overrides)) entry.mesh.material = options.pro ? proMat : boneMat
    return entry
  }
  const entries = options.entries ?? [makeEntry()]
  const contact = createContact(renderer, scene, entries)
  // 触发 onBeforeCompile 包装，读取着色器实际使用的 uniform 对象。
  const shader = { uniforms: {}, fragmentShader: 'void main() {\n#include <aomap_fragment>\n' }
  entries[0].proMat.onBeforeCompile(shader, null)
  const camera = new PerspectiveCamera(40, 800 / 600, 1, 3000)
  camera.position.set(0, 0, 520)
  camera.lookAt(0, 0, 0)
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
  const depthPasses = () => renderer.log.filter(item => item.target !== null).length
  const screenPasses = () => renderer.log.filter(item => item.target === null).length
  const reset = () => { renderer.log = [] }
  return {
    renderer, scene, entries, contact, camera, shader,
    size: shader.uniforms.uContactSize.value,
    inverse: shader.uniforms.uContactInverse.value,
    depthTexture: shader.uniforms.uContactDepth.value,
    depthPasses, screenPasses, reset,
  }
}

function move(camera, dx, dz) {
  camera.position.x += dx
  camera.position.z += dz
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld()
}

test('连续多帧相机位移时，每一帧都先更新接触深度且与当前相机一致', () => {
  const ctx = setup({ pro: true })
  const { camera, contact, renderer, size, inverse, depthTexture } = ctx
  for (let frame = 0; frame < 6; frame++) {
    move(camera, frame % 2 ? -4 : 4, -(18 + frame * 3))
    ctx.reset()
    contact.render(camera)
    assert.equal(ctx.depthPasses(), 1, `第 ${frame + 1} 帧应绘制一次接触深度`)
    assert.equal(ctx.screenPasses(), 1, `第 ${frame + 1} 帧应绘制一次颜色通道`)
    assert.deepEqual(renderer.log.map(item => item.target !== null), [true, false], '深度通道必须先于颜色通道')
    const [depthPass, colorPass] = renderer.log
    assert.ok(depthPass.override, '深度通道使用深度覆盖材质')
    assert.equal(depthPass.mask, 2, '深度通道只绘制第 1 层（接触阴影采样层）')
    assert.equal(colorPass.override, null, '颜色通道恢复场景材质')
    assert.equal(colorPass.mask, 1, '颜色通道恢复相机全部默认层')
    assert.equal(renderer.current, null, '渲染结束后恢复默认渲染目标')
    assert.equal(ctx.scene.overrideMaterial, null)
    assert.ok(inverse.equals(camera.projectionMatrixInverse), '接触深度逆投影矩阵匹配当前相机')
    assert.deepEqual([size.x, size.y], [800, 600])
    assert.deepEqual([renderer.lastTarget.width, renderer.lastTarget.height], [800, 600])
    assert.equal(depthTexture, renderer.lastTarget.depthTexture, '着色器采样目标深度纹理')
  }
})

test('同机位无变化时命中接触深度缓存，不重复绘制深度', () => {
  const ctx = setup({ pro: true })
  const { camera, contact } = ctx
  contact.render(camera)
  assert.equal(ctx.depthPasses(), 1)
  for (let i = 0; i < 4; i++) {
    ctx.reset()
    contact.render(camera)
    assert.equal(ctx.depthPasses(), 0, '相机与尺寸不变时应复用缓存')
    assert.equal(ctx.screenPasses(), 1)
  }
})

test('末帧停在任意奇偶位置都立即更新，不残留隔帧状态', () => {
  for (const frames of [1, 2, 3, 4, 5]) {
    const ctx = setup({ pro: true })
    const { camera, contact } = ctx
    for (let i = 0; i < frames; i++) {
      move(camera, 0, -12)
      ctx.reset()
      contact.render(camera)
      assert.equal(ctx.depthPasses(), 1, `第 ${i + 1}/${frames} 帧`)
    }
    // 无论前面累计多少帧，紧跟的一帧位移都要更新；再跟一帧同机位必须命中缓存。
    move(camera, 0, -12)
    ctx.reset()
    contact.render(camera)
    assert.equal(ctx.depthPasses(), 1, `累计 ${frames} 帧后的下一帧位移`)
    ctx.reset()
    contact.render(camera)
    assert.equal(ctx.depthPasses(), 0, `累计 ${frames} 帧后同机位复用缓存`)
    assert.equal(contact.render.length, 1, 'render 只接收相机参数，不再有 deferred 开关')
  }
})

test('透明观察关闭接触遮蔽，恢复后重新启用且无需重建仍有效的深度图', () => {
  const ctx = setup({ pro: true })
  const { camera, contact, entries, size, depthTexture } = ctx
  contact.render(camera)
  assert.equal(ctx.depthPasses(), 1)
  assert.deepEqual([size.x, size.y], [800, 600])

  // 当前分件进入透明观察：尺寸清零，跳过深度绘制。
  entries[0].proMat.transparent = true
  entries[0].mesh.material = entries[0].proMat
  for (let i = 0; i < 3; i++) {
    move(camera, 0, -9)
    ctx.reset()
    contact.render(camera)
    assert.equal(ctx.depthPasses(), 0, '透明观察期间不绘制接触深度')
    assert.equal(ctx.screenPasses(), 1)
    assert.deepEqual([size.x, size.y], [0, 0], '透明观察期间接触遮蔽半径清零')
  }

  // 一个不透明分件与一个透明分件同时可见时同样停用。
  const opaque = ctx.entries[0]
  opaque.proMat.transparent = false
  const ghost = { ...opaque, proMat: { transparent: true, onBeforeCompile(shader) { shader.uniforms ??= {} } }, boneMat: { transparent: false, onBeforeCompile(shader) { shader.uniforms ??= {} } } }
  ghost.mesh = { material: ghost.proMat, receiveShadow: true, visible: true }
  const mixed = createContact(ctx.renderer, ctx.scene, [opaque, ghost])
  ctx.reset()
  mixed.render(camera)
  assert.equal(ctx.depthPasses(), 0, '存在透明分件时停用接触遮蔽')
  assert.deepEqual([size.x, size.y], [0, 0])
  opaque.mesh.material = opaque.proMat
  ghost.mesh.material = ghost.boneMat

  // 恢复不透明：相机已在透明期间移动，立即按当前机位重绘一次并把尺寸还原为当前绘图缓冲。
  ghost.hidden = true
  ctx.reset()
  contact.render(camera)
  assert.equal(ctx.depthPasses(), 1, '恢复后按当前相机重绘接触深度')
  assert.deepEqual([size.x, size.y], [800, 600], '恢复后接触遮蔽尺寸立即还原')
  assert.deepEqual([ctx.renderer.lastTarget.width, ctx.renderer.lastTarget.height], [800, 600])
  // 随后同机位复用该缓存。
  ctx.reset()
  contact.render(camera)
  assert.equal(ctx.depthPasses(), 0, '同机位复用缓存')

  // 恢复后相机移动，接触深度重新按当前相机绘制。
  move(camera, 0, -20)
  ctx.reset()
  contact.render(camera)
  assert.equal(ctx.depthPasses(), 1)
  assert.ok(ctx.inverse.equals(camera.projectionMatrixInverse))
})

test('绘图缓冲尺寸变化时即使相机不动也重绘接触深度', () => {
  const ctx = setup({ pro: true })
  const { camera, contact, renderer, size, depthTexture } = ctx
  contact.render(camera)
  assert.equal(ctx.depthPasses(), 1)

  renderer.buffer.set(1920, 1080)
  ctx.reset()
  contact.render(camera)
  assert.equal(ctx.depthPasses(), 1, '尺寸变化必须重绘深度图')
  assert.deepEqual([size.x, size.y], [1920, 1080], 'uniform 使用当前绘图缓冲尺寸')
  assert.deepEqual([renderer.lastTarget.width, renderer.lastTarget.height], [1024, 576], '深度目标按最长边 1024 缩放')
  assert.equal(renderer.lastTarget.depthTexture, depthTexture)

  // 同一新尺寸再次渲染命中缓存。
  ctx.reset()
  contact.render(camera)
  assert.equal(ctx.depthPasses(), 0)

  // 缩小缓冲（动态分辨率变化）同样立即生效。
  renderer.buffer.set(640, 480)
  ctx.reset()
  contact.render(camera)
  assert.equal(ctx.depthPasses(), 1)
  assert.deepEqual([size.x, size.y], [640, 480])
  assert.deepEqual([renderer.lastTarget.width, renderer.lastTarget.height], [640, 480])
})

test('显式失效与启用条件：内容变化重绘，纯骨骼或隐藏分件不启用', () => {
  // 内容变化（几何/显隐/下颌）通过 invalidate 触发下一帧重绘。
  const ctx = setup({ pro: true })
  const { camera, contact, entries, size } = ctx
  contact.render(camera)
  ctx.reset()
  contact.invalidate()
  contact.render(camera)
  assert.equal(ctx.depthPasses(), 1, 'invalidate 后同机位也重绘')
  ctx.reset()
  contact.render(camera)
  assert.equal(ctx.depthPasses(), 0)

  // 非软组织的原色骨骼材质不启用接触遮蔽。
  const boneOnly = setup({ entries: [{ hidden: false, isSoft: false, boneMat: { transparent: false, onBeforeCompile(s) { s.uniforms ??= {} } }, proMat: { transparent: false, onBeforeCompile(s) { s.uniforms ??= {} } }, mesh: { material: null, receiveShadow: true, visible: true } }] })
  boneOnly.entries[0].mesh.material = boneOnly.entries[0].boneMat
  boneOnly.reset()
  boneOnly.contact.render(boneOnly.camera)
  assert.equal(boneOnly.depthPasses(), 0)
  assert.equal(boneOnly.screenPasses(), 1)
  assert.deepEqual([boneOnly.size.x, boneOnly.size.y], [0, 0])

  // 同一分件切到专业材质后启用；专业模式同样采集纯骨面。
  boneOnly.entries[0].mesh.material = boneOnly.entries[0].proMat
  boneOnly.reset()
  boneOnly.contact.render(boneOnly.camera)
  assert.equal(boneOnly.depthPasses(), 1)
  assert.deepEqual([boneOnly.size.x, boneOnly.size.y], [800, 600])

  // 隐藏或不接收阴影时停用。
  entries[0].hidden = true
  ctx.reset()
  contact.render(camera)
  assert.equal(ctx.depthPasses(), 0)
  assert.deepEqual([size.x, size.y], [0, 0])
  entries[0].hidden = false
  entries[0].mesh.receiveShadow = false
  ctx.reset()
  contact.render(camera)
  assert.equal(ctx.depthPasses(), 0)
  entries[0].mesh.receiveShadow = true
  ctx.reset()
  contact.render(camera)
  assert.equal(ctx.depthPasses(), 0, '同机位仍有效的深度图直接复用')
  assert.deepEqual([size.x, size.y], [800, 600], '重新启用后立即恢复遮蔽尺寸')
  move(camera, 0, -10)
  ctx.reset()
  contact.render(camera)
  assert.equal(ctx.depthPasses(), 1, '重新启用后相机变化立即重绘')
})

test('深度通道异常后仍恢复渲染目标、覆盖材质与相机层', () => {
  const ctx = setup({ pro: true })
  const { camera, contact, renderer, scene } = ctx
  renderer.failNextRender = true
  assert.throws(() => contact.render(camera), /depth render failed/)
  assert.equal(renderer.current, null)
  assert.equal(scene.overrideMaterial, null)
  assert.equal(camera.layers.mask, 1)
  // 失败不会污染缓存：下一次渲染重新绘制深度并成功输出颜色通道。
  ctx.reset()
  contact.render(camera)
  assert.equal(ctx.depthPasses(), 1)
  assert.equal(ctx.screenPasses(), 1)
})
