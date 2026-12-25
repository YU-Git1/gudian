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
  for (int i = 0; i < 16; i++) {
    float radius = 0.7 + float(i) * 0.44;
    vec2 at = uv + dir * radius * mm;
    dir = mat2(-0.737369, 0.67549, -0.67549, -0.737369) * dir;
    if (any(lessThan(at, vec2(0.0))) || any(greaterThan(at, vec2(1.0)))) continue;
    float depth = texture2D(uContactDepth, at).x;
    vec4 p = uContactInverse * vec4(vec3(at, depth) * 2.0 - 1.0, 1.0);
    vec3 delta = p.xyz / p.w + vViewPosition;
    float d = length(delta);
    float facing = max(0.0, (dot(delta, n) - 0.16) / max(d, 0.01));
    occlusion += facing * (1.0 - smoothstep(3.0, 17.0, d));
  }
  return min(0.72, occlusion * (1.95 / 16.0));
}
`

export function createContact(renderer: WebGLRenderer, scene: Scene, entries: Entry[]) {
  const size = new Vector2()
  const inverse = new Matrix4()
  const depth = new DepthTexture(1, 1)
  const target = new WebGLRenderTarget(1, 1, { depthTexture: depth })
  const material = new MeshDepthMaterial({ colorWrite: false })
  for (const { boneMat } of entries) {
    const prepare = boneMat.onBeforeCompile
    boneMat.onBeforeCompile = (shader, gl) => {
      prepare.call(boneMat, shader, gl)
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
          reflectedLight.directDiffuse *= 1.0 - 0.68 * contactShade;`)
    }
  }

  function render(camera: PerspectiveCamera) {
    // 只在原色软组织观察时采集深度。透明观察不应残留被隐藏组织的遮蔽。
    if (entries.some(e => e.isSoft && e.mesh.receiveShadow) && !entries.some(e => !e.hidden && e.mesh.material.transparent)) {
      renderer.getDrawingBufferSize(size)
      inverse.copy(camera.projectionMatrixInverse)
      const ratio = Math.min(1, 1024 / Math.max(size.x, size.y))
      target.setSize(Math.ceil(size.x * ratio), Math.ceil(size.y * ratio))
      const mask = camera.layers.mask
      const shadows = renderer.shadowMap.enabled
      try {
        camera.layers.set(1)
        renderer.shadowMap.enabled = false
        scene.overrideMaterial = material
        renderer.setRenderTarget(target)
        renderer.render(scene, camera)
      } finally {
        renderer.setRenderTarget(null)
        scene.overrideMaterial = null
        renderer.shadowMap.enabled = shadows
        camera.layers.mask = mask
      }
    } else {
      size.set(0, 0)
    }
    renderer.render(scene, camera)
  }

  function dispose() {
    target.dispose()
    material.dispose()
  }
  return { render, dispose }
}
