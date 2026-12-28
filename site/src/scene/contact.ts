import {
  DepthTexture, Matrix4, MeshDepthMaterial, Vector2, WebGLRenderTarget,
  type PerspectiveCamera, type Scene, type WebGLRenderer,
} from 'three'
import type { Entry } from './model'

// 取样半径按模型毫米计算。用投影逆矩阵还原相邻表面，兼容侧栏偏移、近看和截图。
const contact = /* glsl */ `
float tissueOcclusion() {
  if (uContactSize.x == 0.0) return 0.0;
  vec2 uv = gl_FragCoord.xy / uContactSize;
  vec2 mm = 0.5 / (vViewPosition.z * vec2(uContactInverse[0].x, uContactInverse[1].y));
  vec3 n = normalize(vNormal);
  float occlusion = 0.0;
  vec2 dir = vec2(1.0, 0.0);
  #ifdef ATLAS_PRO
    const int samples = 16;
  #else
    const int samples = 16;
  #endif
  for (int i = 0; i < samples; i++) {
    #ifdef ATLAS_PRO
      float r = float(i) / float(samples);
      float radius = 0.85 + 21.0 * r * r;
    #else
      float radius = 0.7 + float(i) * 0.44;
    #endif
    vec2 at = uv + dir * radius * mm;
    dir = mat2(-0.737369, 0.67549, -0.67549, -0.737369) * dir;
    if (any(lessThan(at, vec2(0.0))) || any(greaterThan(at, vec2(1.0)))) continue;
    float depth = texture2D(uContactDepth, at).x;
    vec4 p = uContactInverse * vec4(vec3(at, depth) * 2.0 - 1.0, 1.0);
    vec3 delta = p.xyz / p.w + vViewPosition;
    float d = length(delta);
    float facing = max(0.0, (dot(delta, n) - 0.16) / max(d, 0.01));
    #ifdef ATLAS_PRO
      occlusion += facing * (1.0 - smoothstep(7.0, 34.0, d));
    #else
      occlusion += facing * (1.0 - smoothstep(3.0, 17.0, d));
    #endif
  }
  #ifdef ATLAS_PRO
    return min(0.66, occlusion * (2.52 / float(samples)));
  #else
    return min(0.58, occlusion * (1.72 / 16.0));
  #endif
}
`

export function createContact(renderer: WebGLRenderer, scene: Scene, entries: Entry[]) {
  const size = new Vector2()
  const inverse = new Matrix4()
  const cameraWorld = new Matrix4()
  let dirty = true
  const depth = new DepthTexture(1, 1)
  const target = new WebGLRenderTarget(1, 1, { depthTexture: depth })
  const material = new MeshDepthMaterial({ colorWrite: false })
  for (const surface of entries.flatMap(e => [e.boneMat, e.proMat])) {
    const prepare = surface.onBeforeCompile
    surface.onBeforeCompile = (shader, gl) => {
      prepare.call(surface, shader, gl)
      shader.uniforms.uContactDepth = { value: depth }
      shader.uniforms.uContactSize = { value: size }
      shader.uniforms.uContactInverse = { value: inverse }
      shader.fragmentShader = shader.fragmentShader
        .replace('void main() {', `
          uniform sampler2D uContactDepth;
          uniform vec2 uContactSize;
          uniform mat4 uContactInverse;
          ${contact}
          void main() {`)
        .replace('#include <aomap_fragment>', `
          #include <aomap_fragment>
          float contactShade = tissueOcclusion();
          reflectedLight.indirectDiffuse *= 1.0 - contactShade;
          reflectedLight.indirectSpecular *= 1.0 - contactShade;
          #ifdef ATLAS_PRO
            reflectedLight.directDiffuse *= 1.0 - 0.58 * contactShade;
            reflectedLight.directSpecular *= 1.0 - 0.45 * contactShade;
          #else
            reflectedLight.directDiffuse *= 1.0 - 0.48 * contactShade;
          #endif`)
    }
  }

  // 屏幕深度只取决于取景和几何。调光或悬停时复用上一帧，截图则按独立相机重新判断。
  function updateDepth(camera: PerspectiveCamera) {
    renderer.getDrawingBufferSize(size)
    const ratio = Math.min(1, 1024 / Math.max(size.x, size.y))
    const width = Math.ceil(size.x * ratio), height = Math.ceil(size.y * ratio)
    camera.updateMatrixWorld()
    if (!dirty && width === target.width && height === target.height &&
      cameraWorld.equals(camera.matrixWorld) && inverse.equals(camera.projectionMatrixInverse)) return
    target.setSize(width, height)
    const mask = camera.layers.mask
    try {
      camera.layers.set(1)
      scene.overrideMaterial = material
      renderer.setRenderTarget(target)
      renderer.render(scene, camera)
      inverse.copy(camera.projectionMatrixInverse)
      cameraWorld.copy(camera.matrixWorld)
      dirty = false
    } finally {
      renderer.setRenderTarget(null)
      scene.overrideMaterial = null
      camera.layers.mask = mask
    }
  }

  // 交互帧里每两帧更新一次深度图：遮蔽半径柔和，单帧延迟在运动中不可察觉，静止后立即补齐。
  let phase = 0
  function render(camera: PerspectiveCamera, deferred = false) {
    // 专业模式也采集纯骨面，强调骨缝、牙间隙和眼窝。透明观察时停用遮蔽。
    const contactVisible = entries.some(e => e.hidden ? false : e.mesh.material.transparent ? false :
      e.mesh.receiveShadow && (e.isSoft || e.mesh.material === e.proMat))
    if (contactVisible && !entries.some(e => !e.hidden && e.mesh.material.transparent)) {
      if (!deferred || (phase++ & 1) === 0) updateDepth(camera)
    } else size.set(0, 0)
    renderer.render(scene, camera)
  }

  function warm(camera: PerspectiveCamera) {
    updateDepth(camera)
  }

  function dispose() {
    target.dispose()
    material.dispose()
  }
  return { render, warm, dispose, invalidate() { dirty = true } }
}

export type Contact = ReturnType<typeof createContact>
