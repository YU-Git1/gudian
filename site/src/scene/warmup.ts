import { Mesh, Scene, type BufferGeometry, type Material, type PerspectiveCamera, type WebGLRenderer } from 'three'
import type { Model } from './model'
import type { Lights } from './lights'
import type { Contact } from './contact'

type Config = 'bone' | 'pro' | 'atlas'
interface Job { material: Material; geometry: BufferGeometry }

const BATCH = 8

function programHint(material: Material) {
  const source = material as Material & { defines?: Record<string, unknown>; clearcoat?: number; anisotropy?: number }
  // 同一类着色器放在一个桶里，再交错分到不同批次，避免所有新程序挤在同一帧编译。
  return [
    material.type, material.customProgramCacheKey?.() ?? '',
    source.defines?.ATLAS_PRO ?? 0, source.clearcoat ? 1 : 0, source.anisotropy ? 1 : 0,
  ].join('|')
}

function interleave(jobs: Job[]) {
  const buckets = new Map<string, Job[]>()
  for (const job of jobs) {
    const key = programHint(job.material)
    const bucket = buckets.get(key)
    if (bucket) bucket.push(job)
    else buckets.set(key, [job])
  }
  const lists = [...buckets.values()]
  const ordered: Job[] = []
  for (let index = 0; lists.some(list => index < list.length); index++) {
    for (const list of lists) if (index < list.length) ordered.push(list[index])
  }
  return ordered
}

/**
 * 启动后在空闲时把三种光影模式用到的着色器程序分批编译。
 * 专业模式与全模型第一次出现时不再同步编译，避免单帧停顿。
 */
export function createWarmup(
  renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, model: Model, lights: Lights, contact: Contact,
  shouldPause: () => boolean,
) {
  const status = { done: false, started: false, stopped: false, batches: 0, totalBatches: 0, materials: 0, failed: false }
  const paused = () => shouldPause()
  let sleeper: { timer: ReturnType<typeof setTimeout>; resolve: () => void } | null = null

  function later(ms: number) {
    return new Promise<void>(resolve => {
      const timer = setTimeout(() => {
        if (sleeper?.resolve === resolve) sleeper = null
        resolve()
      }, ms)
      sleeper = { timer, resolve }
    })
  }

  async function waitFrameGap() {
    // 用户正在拖动或切换时让出预热，保持交互帧优先。
    while (paused() && !status.stopped) await later(120)
    if (!status.stopped) await later(0)
  }

  function jobsFor(config: Config): Job[] {
    const visibleFirst: Job[] = []
    const rest: Job[] = []
    for (const entry of model.entries) {
      const material = config === 'atlas' ? entry.mat : config === 'pro' ? entry.proMat : entry.boneMat
      const job = { material, geometry: entry.geo }
      ;(entry.hidden ? rest : visibleFirst).push(job)
    }
    // 角膜等子材质在三种光影下共用同一实例，按配置分别记录一次。
    for (const entry of model.entries) {
      for (const material of entry.subMats) rest.push({ material, geometry: entry.geo })
    }
    return interleave([...visibleFirst, ...rest])
  }

  function batchesFor(jobs: Job[]) {
    const batches: Job[][] = []
    for (let index = 0; index < jobs.length; index += BATCH) batches.push(jobs.slice(index, index + BATCH))
    return batches
  }

  const plan: { config: Config; jobs: Job[] }[] = [
    { config: 'pro', jobs: jobsFor('pro') },
    { config: 'bone', jobs: jobsFor('bone') },
    { config: 'atlas', jobs: jobsFor('atlas') },
  ]
  status.totalBatches = plan.reduce((sum, item) => sum + Math.ceil(item.jobs.length / BATCH), 1) + 1
  status.materials = plan.reduce((sum, item) => sum + item.jobs.length, 0)

  async function withConfig<T>(config: Config, task: () => T | Promise<T>): Promise<T> {
    const shadowEnabled = renderer.shadowMap.enabled
    const rimShadow = lights.rimLight.castShadow
    const keyShadow = lights.keyLight.castShadow
    renderer.shadowMap.enabled = config !== 'atlas'
    lights.keyLight.castShadow = true
    lights.rimLight.castShadow = config === 'pro'
    try {
      return await task()
    } finally {
      renderer.shadowMap.enabled = shadowEnabled
      lights.keyLight.castShadow = keyShadow
      lights.rimLight.castShadow = rimShadow
    }
  }

  let resolveDone!: () => void
  const done = new Promise<void>(resolve => { resolveDone = resolve })

  async function start() {
    if (status.started) return
    status.started = true
    try {
      // 先让首帧稳定，再开始后台编译。
      await new Promise<void>(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)))
      for (const item of plan) {
        if (status.stopped) break
        for (const jobs of batchesFor(item.jobs)) {
          await waitFrameGap()
          if (status.stopped) break
          const batchScene = new Scene()
          for (const job of jobs) {
            const mesh = new Mesh(job.geometry, job.material)
            mesh.receiveShadow = true
            batchScene.add(mesh)
          }
          // 逐小批同步编译（每批 8 个材质）并让出主线程；避免 compileAsync 的异步轮询
          // 在 WebGL 上下文丢失/恢复后继续访问已释放的程序对象。
          withConfig(item.config, () => renderer.compile(batchScene, camera, scene))
          batchScene.clear()
          status.batches++
          if (status.stopped) break
        }
      }
      // 接触阴影的深度材质只在有软组织或专业模式时才会用到，单独渲染一次深度目标预热。
      await waitFrameGap()
      if (!status.stopped) {
        contact.warm(camera)
        status.batches++
      }
    } catch (error) {
      status.failed = true
      console.warn('着色器预热未完全完成', error)
    } finally {
      status.done = true
      resolveDone()
    }
  }

  function stop() {
    status.stopped = true
    // 立即唤醒暂停等待并清理计时器，页面销毁或 WebGL 丢失后不再保留待执行任务。
    if (sleeper) {
      const pending = sleeper
      sleeper = null
      clearTimeout(pending.timer)
      pending.resolve()
    }
  }

  return { start, stop, done, status }
}

export type Warmup = ReturnType<typeof createWarmup>
