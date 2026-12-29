import { Vector2, Vector3, type PerspectiveCamera, type WebGLRenderer } from 'three'
import logoUrl from '../assets/icons/logo.svg'
import type { CameraRig } from './camera'
import type { Entry } from './model'
import type { Viewport } from './viewport'

export type ImageFormat = 'png' | 'jpg'

let logoPromise: Promise<HTMLImageElement> | null = null

function loadLogo() {
  if (!logoPromise) {
    logoPromise = new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image()
      image.onload = () => resolve(image)
      image.onerror = () => reject(new Error('无法载入品牌图标'))
      image.src = logoUrl
    }).catch(error => {
      logoPromise = null
      throw error
    })
  }
  return logoPromise
}

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, radius: number) {
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + size, y, x + size, y + size, radius)
  ctx.arcTo(x + size, y + size, x, y + size, radius)
  ctx.arcTo(x, y + size, x, y, radius)
  ctx.arcTo(x, y, x + size, y, radius)
  ctx.closePath()
}

/** 按 420px 预览宽度对应到 1200×1600 输出：距左上 8，整体 68×32；图标 24×24 四周留 4，间隔 4，文字 16/24。 */
function drawWatermark(ctx: CanvasRenderingContext2D, logo: HTMLImageElement, width: number) {
  const scale = width / 420
  const left = 8 * scale, top = 8 * scale
  const height = 32 * scale, pad = 4 * scale
  const icon = 24 * scale, gap = 4 * scale, fontSize = 16 * scale
  const iconX = left + pad, iconY = top + pad
  ctx.save()
  roundedRect(ctx, iconX, iconY, icon, 8 * scale)
  ctx.clip()
  ctx.drawImage(logo, iconX, iconY, icon, icon)
  ctx.restore()
  const family = getComputedStyle(document.documentElement).getPropertyValue('--font').trim() || 'sans-serif'
  ctx.save()
  ctx.font = `500 ${fontSize}px ${family}`
  ctx.fillStyle = '#fff'
  ctx.textBaseline = 'alphabetic'
  const metrics = ctx.measureText('骨点')
  const baseline = top + height / 2 + (metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2
  ctx.fillText('骨点', iconX + icon + gap, baseline)
  ctx.restore()
}

export async function capturePortrait(
  renderer: WebGLRenderer, render: (camera: PerspectiveCamera) => void, rig: CameraRig, viewport: Viewport,
  entries: Entry[], focused: boolean, format: ImageFormat, background: string,
) {
  const width = 1200, height = 1600
  const logo = await loadLogo()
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
    ctx.fillStyle = background || getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()
    ctx.fillRect(0, 0, width, height)
  }
  try {
    renderer.setDrawingBufferSize(width, height, 1)
    render(camera)
    ctx.drawImage(renderer.domElement, 0, 0, width, height)
    drawWatermark(ctx, logo, width)
  } finally {
    renderer.setDrawingBufferSize(size.width, size.height, ratio)
    render(rig.camera)
  }
  return new Promise<Blob | null>(resolve =>
    canvas.toBlob(resolve, jpeg ? 'image/jpeg' : 'image/png', jpeg ? 0.92 : undefined))
}
