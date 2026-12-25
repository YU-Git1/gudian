// 由 scripts/test-browser.mjs 从本机临时端口加载。改变容器尺寸不会修改构建产物。
const frame = document.querySelector('iframe')
const win = frame.contentWindow
const find = selector => win.document.querySelector(selector)
const atlas = () => win.__atlas
const visible = () => atlas().entries.filter(entry => entry.mesh.visible)
const delay = ms => new Promise(resolve => setTimeout(resolve, ms))
const checks = []
const errors = []
const offline = new URLSearchParams(location.search).has('offline')
let frames = null

function check(condition, message) {
  if (!condition) throw new Error(message)
  checks.push(message)
}

function trackFrames() {
  const original = win.requestAnimationFrame.bind(win)
  const stats = { requested: 0, executed: 0 }
  win.requestAnimationFrame = callback => {
    stats.requested++
    return original(time => { stats.executed++; return callback(time) })
  }
  return stats
}

async function waitIdle(timeout = 6000, gap = 600) {
  const start = performance.now()
  let last = frames.requested
  while (performance.now() - start < timeout) {
    await delay(gap)
    if (frames.requested === last) return true
    last = frames.requested
  }
  return false
}

async function until(predicate, name) {
  const start = performance.now()
  while (!predicate()) {
    if (performance.now() - start > 25000) throw new Error('等待超时，' + name)
    await delay(50)
  }
}

async function viewport(width, height) {
  frame.width = width
  frame.height = height
  await until(() => win.innerWidth === width && win.innerHeight === height, '视口尺寸')
  if (atlas()) await until(() => Math.abs(atlas().camera.aspect - width / height) < 1e-6, '相机比例')
}

async function load(path, expectFailure = false) {
  const loaded = new Promise(resolve => frame.addEventListener('load', resolve, { once: true }))
  if (path) frame.src = path
  else await click('.startup-error button')
  await loaded
  win.addEventListener('error', event => errors.push(event.message))
  win.addEventListener('unhandledrejection', event => errors.push(String(event.reason)))
  await until(() => win.document.documentElement.dataset.ready === '1' || find('.startup-error'), '图谱就绪')
  if (expectFailure) {
    check(find('.startup-error [role="alert"]')?.textContent.includes('模型文件加载失败') &&
      !atlas() && find('#app').inert, '资源缺失时提示重新加载，未启动空场景')
    return
  }
  if (find('.startup-error')) throw new Error(find('.startup-error').textContent)
  const size = win.innerWidth + '×' + win.innerHeight
  check(atlas()?.entries.length === 175 && !find('#app').inert, size + ' 下 175 个分件与 WebGL 初始化')
  check(visible().length === 54 && atlas().state.renderMode === 'bone', size + ' 下仅显示原色头骨与恒牙')
  frames = trackFrames()
  const requests = () => win.performance.getEntriesByType('resource').filter(entry => /^https?:/.test(entry.name))
  const logoHref = find('#skullLogo image')?.getAttribute('href') ?? ''
  const favicon = find('link[rel="icon"]')?.getAttribute('href') ?? ''
  if (offline) {
    check(logoHref.startsWith('data:image/svg+xml,') && favicon.startsWith('data:image/svg+xml,'), '离线版品牌图标与标签页图标已内嵌')
  } else {
    check(/^\/assets\/icons\/logo-[\w-]{8}\.svg$/.test(logoHref) && logoHref === favicon,
      win.location.pathname + ' 使用独立品牌图标与标签页图标')
  }
  if (offline) {
    check(!requests().length, '离线页面未请求外部站点资源')
    return
  }
  await until(() => requests().filter(entry => entry.name.endsWith('.jpg')).length >= 2, '左右虹膜贴图')
  const models = requests().map(entry => new URL(entry.name).pathname)
    .filter(name => name.endsWith('.bin') || name.endsWith('.jpg')).sort()
  check(models.length === 5 && new Set(models).size === 5 && models.filter(name => name.endsWith('.bin')).length === 3,
    win.location.pathname + ' 独立加载模型、肌束、骨面纹理与两张贴图，各一次')
  return models
}

async function click(selector) {
  const button = find(selector)
  if (!button || !button.getClientRects().length || button.closest('[inert]') || button.disabled) {
    throw new Error('控件不可用 ' + selector)
  }
  button.click()
  await Promise.resolve()
}

async function run() {
  await viewport(1366, 850)
  const resources = await load('/')
  const version = find('meta[name="application-version"]').content
  check(['#openVersion', '.app-version', '.help-foot', '.cl-ver'].every(id => find(id).textContent.includes(version)),
    '页面元信息、目录、设置、帮助和更新日志版本一致')
  check(find('#sidebar').offsetWidth === 344 && !find('.section-fold[aria-expanded="true"]'), '桌面目录布局与初始折叠状态')
  // 空闲渲染调度：静止后停止申请帧回调，视角过渡、自动旋转等交互会唤醒并在结束后再次停止。
  check(await waitIdle(), '静止页面停止申请帧回调')
  const beforePreset = frames.requested
  await click('#btnResetView')
  await until(() => frames.requested > beforePreset, '预设视角恢复帧调度')
  check(true, '预设视角恢复帧调度')
  await delay(1500)
  check(await waitIdle(), '预设视角与延迟锚点校准结束后停止帧调度')
  const beforeRotate = frames.requested
  await click('#btnRotate')
  await until(() => atlas().state.autoRotate && frames.requested > beforeRotate, '自动旋转恢复帧调度')
  check(true, '自动旋转恢复帧调度')
  await click('#btnRotate')
  await delay(1200)
  check(await waitIdle(), '自动旋转停止后帧调度结束')
  const beforeRestore = frames.requested
  find('#gl').dispatchEvent(new win.Event('webglcontextrestored'))
  check(frames.requested > beforeRestore, 'WebGL 上下文恢复后重新调度重绘')
  check(await waitIdle(), '上下文恢复重绘结束后停止帧调度')
  await click('#btnResetView')
  await until(() => atlas().state.view === 'third', '恢复初始视角')
  await delay(1100)
  await click('#btnLight')
  await click('[data-mode="atlas"]')
  await click('[data-preset="rim"]')
  check(atlas().state.renderMode === 'atlas' && atlas().state.light.az === 155, '切换彩色模式和逆光')
  check(visible().every(e => !e.mesh.castShadow && !e.mesh.receiveShadow), '彩色模式不使用原色投影')
  await click('[data-mode="bone"]')
  await click('#lightClose')
  check(find('#gl').getBoundingClientRect().x === 0 && !find('#app').scrollLeft, '画布保持视口原点')
  await click('.section-fold')
  await click('.row[data-id="P01"]')
  await until(() => atlas().state.focusId === 'P01' && find('.tag.sel')?.style.display === 'inline-flex', '聚焦引线')
  check(find('.part-name').textContent.trim() === '额骨', '目录、选中标签和分件详情联动')
  await click('[data-act="solo"]')
  check(visible().length === 1, '独立显示')
  for (const key of ['a', 'r']) {
    win.dispatchEvent(new win.KeyboardEvent('keydown', { key }))
    await Promise.resolve()
  }
  await until(() => atlas().state.view === 'front', '显示全部后立即切到正面')
  await delay(500)
  check(visible().length === 175 && atlas().state.view === 'front', '快捷键连续取景')
  check(visible().every(e => e.mesh.castShadow && e.mesh.receiveShadow) &&
    atlas().keyLight.shadow.map && !atlas().scene.overrideMaterial && atlas().camera.layers.mask === 1 &&
    find('#gl').getContext('webgl2').getError() === 0, '原色全模型生成投影，深度采样后恢复相机和材质')
  const buffer = find('#gl')
  const originalSize = [buffer.width, buffer.height]
  await click('#btnShot')
  await until(() => find('#shareDialog')?.open && !find('#shareImage')?.hidden, '全模型截图就绪')
  check(find('#shareImage').naturalWidth === 1200 && find('#shareImage').naturalHeight === 1600 &&
    buffer.width === originalSize[0] && buffer.height === originalSize[1] &&
    buffer.getContext('webgl2').getError() === 0, '全模型截图后恢复原画布与深度采样尺寸')
  await click('#shareClose')
  await until(() => !find('#shareDialog')?.open, '关闭全模型截图')
  await click('[data-filter="teeth"]')
  await click('#dentalActions [data-dental="spread"]')
  const rows = () => new Set(visible().map(e => (e.mesh.position.y + e.center.y).toFixed(2))).size
  check(rows() === 2 && visible().length === 32, '桌面牙列排列')
  await viewport(390, 844)
  check(rows() === 4 && find('#sidebar').inert, '手机竖屏四排牙列与隐藏目录')
  await click('#menuBtn')
  await click('#openSettings')
  await until(() => find('#layerSelect').getClientRects().length, '手机打开视图层')
  const layer = find('#layerSelect')
  layer.value = '17'
  layer.dispatchEvent(new win.Event('change', { bubbles: true }))
  await until(() => visible().length === 158 && atlas().state.view === 'front', '手机切换鼻翼与颊脂肪对照')
  const shown = new Set(visible().map(entry => entry.part.id))
  check(shown.has('S02.L') && shown.has('F07.R') && shown.has('B05.L') && shown.has('F13.L') &&
    !shown.has('S01') && !shown.has('B06.L'), '对照层露出鼻软骨及左面颊肌肉')
  await viewport(844, 390)
  const shared = await load(offline ? '/' : '/share/?p=P01')
  if (!offline) {
    check(shared.join() === resources.join() && atlas().state.selected === 'P01', '分享页复用首页资源，分件链接有效')
  }
  await click('#menuBtn')
  await until(() => atlas().camera.view?.offsetX === -178, '手机目录投影偏移')
  await click('[data-section="bone-1"] .section-fold')
  await click('.row[data-id="P22"]')
  await until(() => !find('#jawDock').hidden && find('#inspector').classList.contains('open'), '下颌开合面板')
  await until(() => {
    const panel = find('#inspector')
    return win.getComputedStyle(panel).transform === 'none' && !panel.getAnimations().length
  }, '底栏滑入')
  // 下颌播放与平滑闭合期间持续调度，暂停、闭口及镜头校准结束后停止。
  const beforeJaw = frames.requested
  await click('#jawPlay')
  await until(() => atlas().state.jawPlaying && atlas().state.jawAngle > 0.5, '下颌播放')
  check(frames.requested > beforeJaw, '下颌播放恢复帧调度')
  await click('#jawPlay')
  await delay(1200)
  check(await waitIdle(), '下颌播放暂停后停止帧调度')
  atlas().state.selected = null
  await until(() => atlas().state.jawAngle === 0, '下颌平滑闭合')
  check(true, '下颌平滑闭合继续更新至闭口')
  await delay(1200)
  check(await waitIdle(), '下颌闭合与镜头校准结束后停止帧调度')
  atlas().state.selected = 'P22'
  await delay(80)
  await click('[data-act="more"]')
  const button = find('#peekMenu [data-act="xray-self"]')
  await until(() => {
    const { x, y, width, height } = button.getBoundingClientRect()
    return button.contains(win.document.elementFromPoint(x + width / 2, y + height / 2))
  }, '横屏更多菜单接收点按')
  check(find('[data-act="more"]').getAttribute('aria-expanded') === 'true', '横屏更多菜单可用')
  await click('#peekMenu [data-act="xray-self"]')
  check(atlas().state.xray === 'self', '切换当前分件透明')
  await click('[data-act="more"]')
  await click('#peekMenu [data-act="xray-others"]')
  check(atlas().state.xray === 'others', '切换其他分件透明')
  check(visible().every(e => e.mesh.castShadow === (e.part.id === 'P22') &&
    e.mesh.receiveShadow === e.mesh.castShadow), '透明分件不遮挡下颌骨光照')
  await click('#btnShot')
  await until(() => find('#shareDialog')?.open && !find('#shareImage')?.hidden, '截图分享预览')
  check(find('#shareImage').getAttribute('src')?.startsWith('blob:') &&
    find('#shareImage').naturalWidth === 1200 && !find('#shareSave').disabled, '截图分享使用当前纹理生成预览')
  await click('#shareClose')
  await until(() => !find('#shareDialog')?.open, '关闭截图分享')
  if (!offline) {
    await fetch('/fail-model', { method: 'POST' })
    await load('/share/', true)
    await fetch('/fail-texture', { method: 'POST' })
    await load('/share/', true)
    await load()
    check(!find('.startup-error') && !atlas().state.selected, '网络恢复后可从错误提示重新加载')
  }
  check(!errors.length, errors.length ? errors.join('、') : '页面无运行错误')
}

try {
  await run()
  await fetch('/result', { method: 'POST', body: 'PASS · ' + checks.length + ' 项浏览器检查通过\n' + checks.join('\n') })
} catch (error) {
  await fetch('/result', { method: 'POST', body: String(error.stack || error) + '\n' + errors.join('\n') })
}
