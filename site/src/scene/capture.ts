import { Vector2, Vector3, type PerspectiveCamera, type WebGLRenderer } from 'three'
import type { CameraRig } from './camera'
import type { Entry } from './model'
import type { Viewport } from './viewport'

export type ImageFormat = 'png' | 'jpg'

export function capturePortrait(
  renderer: WebGLRenderer, render: (camera: PerspectiveCamera) => void, rig: CameraRig, viewport: Viewport,
  entries: Entry[], focused: boolean, format: ImageFormat,
) {
  const width = 1200, height = 1600
  const jpeg = format === 'jpg'
  const camera = rig.camera.clone()
  const region = viewport.region()
  camera.clearViewOffset()
  camera.aspect = width / height
  // 去掉侧栏对镜头的偏移，保留用户的缩放、平移和视角。
  const frameHeight = Math.min(region.y1 - region.y0, (region.x1 - region.x0) / camera.aspect)
  camera.zoom *= region.h * 0.88 / frameHeight
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
  const { distance, target } = rig.snapshot()
  const atDefaultZoom = Math.abs(rig.controls.getDistance() - distance) < distance * 0.02
  if (!focused && atDefaultZoom && rig.bounds().center.distanceTo(target) < 1) {
    const view = camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse)
    const transform = view.clone()
    const point = new Vector3()
    let extent = 0
    for (const entry of entries) {
      if (entry.hidden) continue
      const positions = entry.geo.attributes.position
      transform.multiplyMatrices(view, entry.mesh.matrixWorld)
      for (let i = 0; i < positions.count; i++) {
        point.fromBufferAttribute(positions, i).applyMatrix4(transform)
        extent = Math.max(extent, Math.abs(point.x) / 0.84, Math.abs(point.y) / 0.78)
      }
    }
    if (Number.isFinite(extent) && extent > 0) {
      camera.zoom /= extent
      camera.updateProjectionMatrix()
    }
  }

  const size = renderer.getSize(new Vector2())
  const ratio = renderer.getPixelRatio()
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { alpha: true })
  if (!ctx) throw new Error('无法创建截图画布')
  if (jpeg) {
    ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()
    ctx.fillRect(0, 0, width, height)
  }
  try {
    renderer.setDrawingBufferSize(width, height, 1)
    render(camera)
    ctx.drawImage(renderer.domElement, 0, 0, width, height)
  } finally {
    renderer.setDrawingBufferSize(size.width, size.height, ratio)
    render(rig.camera)
  }
  return new Promise<Blob | null>(resolve =>
    canvas.toBlob(resolve, jpeg ? 'image/jpeg' : 'image/png', jpeg ? 0.92 : undefined))
}
