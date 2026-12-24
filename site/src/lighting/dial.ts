import { lightVector, rad, type Direction } from './light.ts'

const radius = 43

/** 平行光下，球面明暗交界线投影为半椭圆。经线沿屏幕投影移动，背面与光点同向。 */
export function projectDial(light: Direction) {
  const { x, y, z } = lightVector(light)
  const longitude = Math.asin(Math.sin(light.az * rad)) / rad
  const phase = ((longitude % 30) + 30) % 30
  let meridians = ''
  for (let i = -90; i < 90; i += 30) {
    const offset = radius * Math.sin((i + phase) * rad)
    meridians += `M50 7A${Math.abs(offset)} 43 0 0 ${offset > 0 ? 1 : 0} 50 93`
  }

  const side = Math.abs(x) > 0.3 ? (x > 0 ? '右' : '左') : ''
  const depth = Math.abs(z) > 0.08 ? (z > 0 ? '前' : '后') : ''
  const height = Math.abs(y) > 0.3 ? (y > 0 ? '上' : '下') : ''
  return {
    left: 50 + radius * x,
    top: 50 - radius * y,
    back: z < -1e-8,
    face: `M50 7A43 43 0 0 1 50 93A${radius * Math.abs(z)} 43 0 0 ${z > 0 ? 1 : 0} 50 7Z`,
    transform: `rotate(${Math.atan2(-y, x) / rad} 50 50)`,
    centerX: 50 + radius * Math.hypot(x, y),
    meridians,
    description: `${side}${depth}${height}方，方位 ${Math.round(light.az)}°，仰角 ${Math.round(light.el)}°`,
  }
}

interface Drag extends Direction {
  id: number
  x: number
  y: number
  cx: number
  cy: number
  radius: number
  hemisphere: number
  threshold: number
  moved: boolean
}

function wrap(angle: number) {
  return (((angle + 180) % 360 + 360) % 360) - 180
}

function pick(drag: Drag, touch: boolean): Direction | undefined {
  const dx = drag.x - drag.cx, dy = drag.y - drag.cy
  const vector = lightVector(drag)
  const distance = Math.hypot(dx - vector.x * drag.radius, dy + vector.y * drag.radius)
  if (distance <= (touch ? 11 : 6)) return
  const scale = Math.max(drag.radius, Math.hypot(dx, dy))
  const x = dx / scale, y = -dy / scale
  const z = drag.hemisphere * Math.sqrt(Math.max(0, 1 - x * x - y * y))
  return { az: Math.atan2(x, z) / rad, el: Math.asin(y) / rad }
}

export function createDialControls(
  current: () => Direction,
  update: (direction: Direction) => void,
  commit: () => void,
) {
  let drag: Drag | null = null

  function start(event: PointerEvent) {
    if (drag || !event.isPrimary || event.button !== 0) return
    const dial = event.currentTarget as HTMLElement
    const rect = dial.getBoundingClientRect()
    const { az, el } = current()
    drag = {
      az, el, id: event.pointerId, x: event.clientX, y: event.clientY,
      cx: rect.left + rect.width / 2, cy: rect.top + rect.height / 2,
      radius: rect.width * radius / 100,
      // 一次拖动中固定起始半球，避免越过球缘时方向突然翻转。
      hemisphere: Math.abs(az) > 90 ? -1 : 1,
      threshold: event.pointerType === 'touch' ? 5 : 2,
      moved: false,
    }
    dial.setPointerCapture(event.pointerId)
    dial.focus({ preventScroll: true })
    event.preventDefault()
  }

  function move(event: PointerEvent) {
    if (!drag || drag.id !== event.pointerId) return
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y
    if (!drag.moved && Math.hypot(dx, dy) < drag.threshold) return
    drag.moved = true
    const scale = 90 / drag.radius
    const pitch = wrap(drag.el - dy * scale)
    const crossed = Math.abs(pitch) > 90
    const az = wrap(drag.az + drag.hemisphere * dx * scale + (crossed ? 180 : 0))
    const el = crossed ? Math.sign(pitch) * (180 - Math.abs(pitch)) : pitch
    if (az !== current().az || el !== current().el) update({ az, el })
  }

  function end(event: PointerEvent) {
    if (!drag || drag.id !== event.pointerId) return
    const dial = event.currentTarget as HTMLElement
    if (event.type === 'pointerup') {
      move(event)
      if (!drag.moved) {
        const next = pick(drag, event.pointerType === 'touch')
        if (next) {
          update(next)
          commit()
        }
      }
    }
    const { id, moved } = drag
    drag = null
    if (dial.hasPointerCapture(id)) dial.releasePointerCapture(id)
    if (moved) commit()
  }

  function keydown(event: KeyboardEvent) {
    if (drag || event.ctrlKey || event.metaKey || event.altKey) return
    let { az, el } = current()
    const step = event.shiftKey ? 15 : 1
    switch (event.key) {
      case 'ArrowLeft': az = wrap(az - step); break
      case 'ArrowRight': az = wrap(az + step); break
      case 'ArrowUp': el = Math.min(90, el + step); break
      case 'ArrowDown': el = Math.max(-90, el - step); break
      case 'Home': az = -180; break
      case 'End': az = 180; break
      default: return
    }
    event.preventDefault()
    update({ az, el })
    commit()
  }

  return { start, move, end, keydown }
}
