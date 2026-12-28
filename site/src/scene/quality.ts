import type { WebGLRenderer } from 'three'

export interface ResolutionCallbacks {
  /** 恢复档位或停帧后请求一次完整刷新（补齐阴影与接触深度）。 */
  requestSettle: () => void
  /** 还有由持续交互驱动的下一帧在排队时，长帧不能当成操作已经停止。 */
  hasPendingFrame?: () => boolean
}

export interface QualitySnapshot {
  scale: number
  minScale: number
  basePixelRatio: number
  pixelRatio: number
  interacting: boolean
  restoring: boolean
  avgFrameMs: number
  changes: number
}

const MIN_SCALE = 0.5
// 60Hz 显示器上的帧间隔约 16.7ms；8 帧里至少 2 帧掉帧且均值超过 18.2ms（低于约 55FPS）才降档。
const SLOW_MEAN_MS = 18.2
const WINDOW = 8
const SLOW_FRAME_MS = 24
const MIN_SLOW = 2
const FIRST_DROP = 0.82
const RESTORE_DELAY = 90
const RESTORE_STEP = 55
const MAX_RISE = 0.18
// 每次改分辨率都会重建画布缓冲（一次约 50–70ms 的停顿），所以宁可一次降到位，也不要逐步试探。
const SETTLE_COOLDOWN = 180
// 与调光 160ms 的有效窗口一致：连续输入会不断重置计时，停手且没有后续交互帧时才收尾。
const IDLE_DELAY = 160
const IDLE_RECHECK = 60
const FRAME_HISTORY = 16
const CONTEXT_HISTORY = 128

/**
 * 交互期间根据实际帧间隔调整内部渲染分辨率：
 * 连续 8 帧平均帧间隔超过阈值才降档，按帧耗时比例一次降到目标档位并进入冷却，
 * 避免反复重建缓冲造成卡顿；停止操作后 150–250ms 内分步恢复高清。
 * 每个场景组合记住上一次验证过的档位；切换组合时保存，再次进入直接沿用。
 */
export function createQuality(renderer: WebGLRenderer, callbacks: ResolutionCallbacks) {
  let base = Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, 2)
  let scale = 1
  let contextKey = ''
  let preferred = 1
  const learned = new Map<string, number>()
  let minScale = 1
  let lastFrameAt = 0
  let lastActiveAt = 0
  let lastFrameActive = false
  let intervals: number[] = []
  let frameSamples: number[] = []
  let skipNext = false
  let fresh = false
  let interacting = false
  let restoring = false
  let changes = 0
  let cooldownUntil = 0
  // 本次交互中上一档的测量值，用来拟合“固定开销 + 像素开销”，第二次降档直接算出目标档位。
  let probeScale = 0
  let probeMean = 0
  let restoreTimer: ReturnType<typeof setTimeout> | undefined
  let idleTimer: ReturnType<typeof setTimeout> | undefined

  function applyScale(next: number, now = 0) {
    const clamped = Math.round(Math.min(1, Math.max(MIN_SCALE, next)) * 1000) / 1000
    if (Math.abs(clamped - scale) < 0.001) return false
    scale = clamped
    minScale = Math.min(minScale, scale)
    changes++
    intervals = []
    skipNext = true
    cooldownUntil = now + SETTLE_COOLDOWN
    renderer.setPixelRatio(base * scale)
    return true
  }

  function cancelRestore() {
    if (restoreTimer !== undefined) {
      clearTimeout(restoreTimer)
      restoreTimer = undefined
    }
    restoring = false
  }

  function cancelIdle() {
    if (idleTimer !== undefined) {
      clearTimeout(idleTimer)
      idleTimer = undefined
    }
  }

  function stepRestore() {
    restoreTimer = undefined
    if (interacting) return
    if (scale >= 1) {
      restoring = false
      return
    }
    restoring = true
    const next = Math.min(1, scale + MAX_RISE)
    applyScale(next, performance.now())
    callbacks.requestSettle()
    if (next < 1) restoreTimer = setTimeout(stepRestore, RESTORE_STEP)
    else restoring = false
  }

  function startRestore() {
    if (restoreTimer !== undefined || scale >= 1) return
    restoreTimer = setTimeout(stepRestore, RESTORE_DELAY)
  }

  /** 交互结束：退出 interacting 并在需要时启动恢复计时；不会改动已经学习到的 preferred。 */
  function finishInteraction() {
    cancelIdle()
    interacting = false
    lastFrameActive = false
    if (scale < 1) startRestore()
    else restoring = false
  }

  function checkIdle() {
    idleTimer = undefined
    if (!interacting) return
    // 相机仍在推进时下一帧已排队，长帧只是被 GPU 拖慢，不能误判为停手并开始恢复高清。
    if (callbacks.hasPendingFrame?.()) {
      idleTimer = setTimeout(checkIdle, IDLE_RECHECK)
      return
    }
    finishInteraction()
  }

  function armIdle() {
    cancelIdle()
    idleTimer = setTimeout(checkIdle, IDLE_DELAY)
  }

  function setBase(next: number) {
    base = next
    renderer.setPixelRatio(base * scale)
  }

  /** 切换模式、图层、拆牙或透明观察时调用；每个组合独立保存并恢复学习到的档位。 */
  function setContext(key: string) {
    if (key === contextKey) return
    if (contextKey) {
      learned.delete(contextKey)
      learned.set(contextKey, preferred)
      if (learned.size > CONTEXT_HISTORY) {
        const oldest = learned.keys().next().value
        if (oldest !== undefined) learned.delete(oldest)
      }
    }
    contextKey = key
    preferred = learned.get(key) ?? 1
    if (interacting) {
      // 场景开销已经变化，下一次交互帧直接使用新组合记住的档位，不沿用旧组合的测量。
      fresh = true
      skipNext = false
      intervals = []
      probeScale = 0
      probeMean = 0
    }
  }

  /** 每帧渲染前调用。active 表示这一帧由持续的旋转、缩放、调光或张闭口驱动。 */
  function begin(now: number, active: boolean) {
    const dt = lastFrameAt ? now - lastFrameAt : 0
    lastFrameAt = now
    if (dt > 0 && dt < 1000) {
      frameSamples.push(dt)
      if (frameSamples.length > FRAME_HISTORY) frameSamples.shift()
    }
    if (active) {
      cancelIdle()
      cancelRestore()
      if (!interacting) {
        interacting = true
        fresh = true
        skipNext = false
        intervals = []
        probeScale = 0
        probeMean = 0
        lastActiveAt = now
      } else {
        const activeDt = lastFrameActive && lastActiveAt ? now - lastActiveAt : 0
        lastActiveAt = now
        if (fresh) {
          // 第二个连续交互帧才切到上次验证过的档位；单次点按调光仍保持高清。
          fresh = false
          if (preferred < scale - 0.001) applyScale(preferred, now)
          skipNext = true
        }
        if (skipNext) {
          skipNext = false
        } else if (lastFrameActive && activeDt > 0 && activeDt < 90 && now > cooldownUntil) {
          intervals.push(activeDt)
          if (intervals.length > WINDOW) intervals.shift()
          if (intervals.length === WINDOW) {
            const mean = intervals.reduce((sum, value) => sum + value, 0) / WINDOW
            const slow = intervals.filter(value => value > SLOW_FRAME_MS).length
            if (mean > SLOW_MEAN_MS && slow >= MIN_SLOW) {
              const from = scale
              let target = from * FIRST_DROP
              if (probeScale > from + 0.02) {
                // 帧耗时 ≈ 固定开销 + 像素开销 × 分辨率²；有上一档的测量就能直接反推 60FPS 档位。
                const pixel = (probeMean - mean) / (probeScale * probeScale - from * from)
                const fixed = probeMean - pixel * probeScale * probeScale
                if (Number.isFinite(pixel) && pixel > 0.5) {
                  // 留出约 8% 余量，让降档后的稳定帧率贴近 60FPS，而不是一直在掉帧边缘徘徊。
                  const need = (15.4 - fixed) / pixel
                  target = need > 0.04 ? Math.sqrt(need) : MIN_SCALE
                }
              }
              target = Math.min(target, from * 0.94)
              if (applyScale(target, now)) {
                probeScale = from
                probeMean = mean
                preferred = scale
                learned.set(contextKey, preferred)
              }
            }
          }
        }
      }
      lastFrameActive = true
    } else {
      finishInteraction()
    }
    return interacting
  }

  /** 每帧渲染完成后调用。持续交互帧只刷新收尾计时，不覆盖 preferred；停手后由 idle() 或计时器收尾。 */
  function end(_now: number, active: boolean) {
    if (!active) return
    armIdle()
  }

  /** 渲染循环发现无需绘制（相机已停稳）时调用，立即结束交互并安排恢复。 */
  function idle() {
    finishInteraction()
  }

  function onContextLost() {
    cancelIdle()
    cancelRestore()
    interacting = false
    restoring = false
    lastFrameActive = false
    lastFrameAt = 0
    intervals = []
    skipNext = false
    fresh = false
  }

  function onContextRestored() {
    cancelIdle()
    cancelRestore()
    interacting = false
    restoring = false
    lastFrameActive = false
    lastFrameAt = 0
    intervals = []
    skipNext = false
    fresh = false
    renderer.setPixelRatio(base * scale)
  }

  function dispose() {
    cancelIdle()
    cancelRestore()
    learned.clear()
  }

  function current(): QualitySnapshot {
    const average = frameSamples.length
      ? frameSamples.reduce((sum, value) => sum + value, 0) / frameSamples.length
      : 0
    return {
      scale: Number(scale.toFixed(3)),
      minScale: Number(minScale.toFixed(3)),
      basePixelRatio: base,
      pixelRatio: renderer.getPixelRatio(),
      interacting,
      restoring,
      avgFrameMs: Number(average.toFixed(2)),
      changes,
    }
  }

  function resetMin() {
    minScale = scale
  }

  return {
    begin, end, idle, setBase, setContext, current, resetMin,
    onContextLost, onContextRestored, dispose, isInteracting: () => interacting,
  }
}
