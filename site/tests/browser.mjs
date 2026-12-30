// 由 scripts/test-browser.mjs 从本机临时端口加载。改变容器尺寸不会修改构建产物。
const frame = document.querySelector('iframe')
const win = frame.contentWindow
const find = selector => win.document.querySelector(selector)
const atlas = () => win.__atlas
const visible = () => atlas().entries.filter(entry => entry.mesh.visible)
// 当前可见分件在屏幕上的投影包围盒（CSS 像素），用于检查模型是否被目录压住或居中到剩余区域。
function modelScreenBounds() {
  const { entries, camera } = atlas()
  const point = new camera.position.constructor()
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
  for (const entry of entries) {
    if (!entry.mesh.visible) continue
    const box = entry.mesh.geometry.boundingBox
    if (!box) continue
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
      entry.mesh.localToWorld(point.set(x, y, z)).project(camera)
      const sx = (point.x * 0.5 + 0.5) * win.innerWidth, sy = (-point.y * 0.5 + 0.5) * win.innerHeight
      minX = Math.min(minX, sx); maxX = Math.max(maxX, sx); minY = Math.min(minY, sy); maxY = Math.max(maxY, sy)
    }
  }
  return { minX, maxX, minY, maxY }
}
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

function watermarkMetrics() {
  const image = find('#shareImage')
  const canvas = win.document.createElement('canvas')
  canvas.width = image.naturalWidth
  canvas.height = image.naturalHeight
  const context = canvas.getContext('2d')
  context.drawImage(image, 0, 0)
  const { data } = context.getImageData(0, 0, 260, 150)
  let minX = Infinity, minY = Infinity, maxX = -1, maxY = -1
  let textMinX = Infinity, textMinY = Infinity, textMaxX = -1, textMaxY = -1, textWhite = 0
  for (let y = 0; y < 150; y++) {
    for (let x = 0; x < 260; x++) {
      const i = (y * 260 + x) * 4
      const r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3]
      if (a < 180) continue
      if (x < 118 && r >= 230 && g >= 45 && g <= 100 && b >= 100 && b <= 165) {
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
      if (x >= 108 && y < 120 && r > 235 && g > 235 && b > 235) {
        textWhite++
        if (x < textMinX) textMinX = x
        if (x > textMaxX) textMaxX = x
        if (y < textMinY) textMinY = y
        if (y > textMaxY) textMaxY = y
      }
    }
  }
  return { minX, minY, maxX, maxY, textMinX, textMinY, textMaxX, textMaxY, textWhite }
}

async function click(selector) {
  const button = find(selector)
  if (!button || !button.getClientRects().length || button.closest('[inert]') || button.disabled) {
    throw new Error('控件不可用 ' + selector)
  }
  button.click()
  await Promise.resolve()
}

const painted = () => new Promise(resolve => win.requestAnimationFrame(() => win.requestAnimationFrame(resolve)))
const background = selector => win.getComputedStyle(find(selector)).backgroundColor
const darkBg = 'rgb(20, 20, 20)'
const proBg = 'rgb(0, 0, 0)'

function checkModeBar() {
  const buttons = [...win.document.querySelectorAll('[data-mode]')]
  check(buttons.map(b => b.textContent).join() === '原色模式,彩色模式,专业模式' &&
    buttons.every(b => b.closest('#lightPanel') && b.offsetTop === buttons[0].offsetTop &&
      b.scrollWidth <= b.clientWidth && b.scrollHeight <= b.clientHeight) &&
    buttons.filter(b => b.getAttribute('aria-pressed') === 'true').length === 1,
  win.innerWidth + 'px 下三种渲染模式只在光影面板同排显示，单选且没有裁字')
}

async function checkProLight() {
  const { state, camera, controls, keyLight, rimLight } = atlas()
  checkModeBar()
  await until(() => !find('#lightPanel').getAnimations().length, '光影面板展开')
  await painted()
  const position = camera.position.clone(), target = controls.target.clone()
  const shown = visible().map(e => e.part.id).join()
  await click('[data-mode="pro"]')
  const soft = { ...state.light }
  await painted()
  check(state.renderMode === 'pro' && find('[data-mode="pro"]').getAttribute('aria-pressed') === 'true' &&
    visible().map(e => e.part.id).join() === shown && camera.position.equals(position) && controls.target.equals(target),
  '彩色切换专业保留相机与分件显隐')
  check(background('#stage') === proBg && rimLight.castShadow && rimLight.shadow.map &&
    visible().every(e => e.mesh.material === e.proMat && e.mesh.castShadow && e.mesh.receiveShadow),
  '专业骨骼、牙釉质生效，背景为纯黑，主光和轮廓光均有投影')
  await click('[data-preset="side"]')
  const key = keyLight.intensity, tint = keyLight.color.clone(), environment = atlas().scene.environmentIntensity
  for (const [selector, value] of [['#lightIntensity', '92'], ['#lightTemp', '-60'], ['#lightAmbient', '59']]) {
    const slider = find(selector)
    slider.value = value
    slider.dispatchEvent(new win.Event('input', { bubbles: true }))
  }
  check(state.light.az === 62 && keyLight.intensity < key && !keyLight.color.equals(tint) &&
    atlas().scene.environmentIntensity > environment, '专业模式响应光位、亮度、色温与环境调整')
  await painted()
  check([...win.document.querySelectorAll('.lp-row')].map(row => row.querySelector('.lp-val').textContent).join() === '4,2,6' &&
    find('#lightAmbient').getAttribute('aria-valuetext') === '6 档',
  '光影滑杆右侧常驻显示 0–10 档读数，随滑杆实时更新')
  await click('#softLight')
  check(Object.keys(soft).every(k => state.light[k] === soft[k]) && find('#softLight').ariaPressed === 'true',
    '柔光恢复专业模式默认布光')
  await click('[data-mode="bone"]')
  await painted()
  check(background('#stage') === 'rgb(20, 20, 20)' && state.light.az === 26 && !rimLight.castShadow &&
    visible().every(e => e.mesh.material === e.boneMat), '切回原色恢复材质、灯光和深色背景')
}

async function checkProCapture() {
  await click('#btnLight')
  await click('[data-mode="pro"]')
  await click('#lightClose')
  await painted()
  check(visible().length === 175 && visible().every(e => e.mesh.material === e.proMat && e.proMat.defines.ATLAS_PRO) &&
    visible().filter(e => e.part.kind === 'muscle' && e.proMat.anisotropy > 0).length === 70 &&
    !atlas().scene.overrideMaterial && atlas().camera.layers.mask === 1 && find('#gl').getContext('webgl2').getError() === 0,
  '全部 175 件共用专业风格，70 件肌肉启用定向反光，深度采样后恢复相机和材质')
  const canvas = win.document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  function corner() {
    ctx.clearRect(0, 0, 1, 1)
    ctx.drawImage(find('#shareImage'), 0, 0, 1, 1, 0, 0, 1, 1)
    return ctx.getImageData(0, 0, 1, 1).data
  }
  await click('#btnShot')
  await until(() => !find('#shareImage').hidden, '专业 PNG 就绪')
  const png = find('#shareImage').src
  check(['#shareFormat', '#shareSave', '#shareWechat'].every(selector => {
    const css = win.getComputedStyle(find(selector))
    return css.color === 'rgb(212, 212, 212)' && (selector !== '#shareFormat' || css.backgroundColor !== 'rgba(0, 0, 0, 0)')
  }), '专业截图预览的格式、分享和保存按钮沿用深色底的浅色文字')
  check(background('.share-frame') === proBg && corner()[3] === 0, '专业截图预览保持纯黑底，PNG 像素仍透明')
  await click('#shareFormat')
  await click('#shareFormatMenu [data-value="jpg"]')
  await until(() => !find('#shareImage').hidden && find('#shareImage').src !== png, '专业 JPG 就绪')
  const pixel = corner()
  check([0, 0, 0].every((v, i) => Math.abs(v - pixel[i]) <= 2) && pixel[3] === 255 &&
    find('#shareImage').naturalWidth === 1200 && find('#gl').getContext('webgl2').getError() === 0,
  '专业 JPG 使用舞台纯黑背景，导出后画布正常')
  await click('#shareClose')
  await until(() => !find('#shareDialog').open, '关闭专业截图')
}

// 在浏览器合成前读取这一帧的画布。WebGL 默认不保留提交后的颜色缓冲。
async function modelPixels() {
  const gl = find('#gl').getContext('webgl2')
  const width = gl.drawingBufferWidth, height = gl.drawingBufferHeight
  const pixels = new win.Uint8Array(width * height * 4)
  atlas().applyLight()
  await new Promise(resolve => win.requestAnimationFrame(() => {
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
    resolve()
  }))
  if (gl.getError() || !pixels.some(v => v)) throw new Error('无法读取模型像素')
  return pixels
}

async function checkProRestore() {
  const { scene, rimLight, state } = atlas()
  const gl = find('#gl').getContext('webgl2')
  const extension = gl.getExtension('WEBGL_lose_context')
  if (!extension) return
  await until(() => !find('#lightPanel').getAnimations().length, '光影面板关闭')
  if (!await waitIdle()) throw new Error('恢复测试前镜头未停稳')
  const before = await modelPixels()
  extension.loseContext()
  await until(() => gl.isContextLost() && !scene.environment, '释放旧环境光')
  extension.restoreContext()
  await until(() => !gl.isContextLost() && scene.environment && rimLight.shadow.map, '重建环境光和轮廓光投影')
  const restored = await modelPixels()
  check(state.renderMode === 'pro' && before.every((v, i) => v === restored[i]),
    '真实中断并恢复 WebGL 后，专业模式的材质、灯光和画面保持一致')
}

async function checkProJaw() {
  const { state } = atlas()
  state.selected = 'P22'
  await until(() => !find('#jawDock').hidden, '第 18 层下颌开合')
  const attributes = id => visible().find(e => e.part.id === id).geo.attributes
  const cheek = attributes('M03.R'), lip = attributes('L02')
  const snapshot = attr => attr.array.slice()
  const matches = (attr, saved) => attr.array.every((v, i) => v === saved[i])
  const closed = snapshot(cheek.position), fibers = snapshot(cheek.aBundle), tendon = snapshot(cheek.aTendon)
  async function setAngle(angle) {
    const input = find('#jawRange')
    input.valueAsNumber = angle
    input.dispatchEvent(new win.Event('input', { bubbles: true }))
    await painted()
  }
  if (!await waitIdle()) throw new Error('张口测试前镜头未停稳')
  await setAngle(25)
  check(state.jawAngle === 25 && !matches(cheek.position, closed) && !matches(lip.position, lip.aRestPos.array) &&
    matches(cheek.aBundle, fibers) && matches(cheek.aTendon, tendon), '专业模式张口时咬肌与下唇联动，肌束和肌腱坐标保持绑定')
  const open = snapshot(cheek.position)
  // 重新采集同一姿态的接触阴影，确保首帧没有沿用闭口时的面颊深度。
  const first = await modelPixels()
  state.xray = 'others'
  await Promise.resolve()
  state.xray = null
  await Promise.resolve()
  const redrawn = await modelPixels()
  check(first.every((v, i) => v === redrawn[i]), '张口后肌肉和阴影同步，重新计算画面保持一致')
  await click('#btnLight')
  for (const mode of ['bone', 'atlas', 'pro']) {
    const selector = `[data-mode="${mode}"]`
    await click(selector)
    await painted()
    check(state.renderMode === mode && state.jawAngle === 25 && state.selected === 'P22' && matches(cheek.position, open),
      `张口时切到${find(selector).textContent}保持下颌姿态`)
  }
  await click('#lightClose')
  await setAngle(0)
  check(matches(cheek.position, closed) && matches(lip.position, lip.aRestPos.array) &&
    find('#gl').getContext('webgl2').getError() === 0, '闭口后咬肌和下唇逐点复位，渲染正常')
}

// 手机横屏：工具按钮与五官/肌肉加减并排，按钮保持 44px / 36px，不被底部详情条与下颌条遮挡。
async function checkLandscapeToolbar() {
  const hit = selector => {
    const target = find(selector)
    const { x, y, width, height } = target.getBoundingClientRect()
    const top = win.document.elementFromPoint(x + width / 2, y + height / 2)
    return Boolean(top && (top === target || target.contains(top)))
  }
  for (const [width, height] of [[568, 320], [740, 360], [812, 375], [844, 390], [932, 430]]) {
    await viewport(width, height)
    await painted()
    const tools = find('.stage-tools').getBoundingClientRect()
    const stack = find('.tool-stack').getBoundingClientRect()
    const tissue = find('.tissue-tools').getBoundingClientRect()
    const inspector = find('#inspector').getBoundingClientRect()
    const dock = find('#jawDock').getBoundingClientRect()
    const tool = find('#btnLight').getBoundingClientRect()
    const muscle = find('.muscle-step').getBoundingClientRect()
    const organ = find('.organ-step').getBoundingClientRect()
    check(tools.left >= 0 && tools.right <= width - 11.5 && tools.bottom < height &&
      stack.right <= tissue.left && Math.abs(tissue.top - stack.top) < 1 &&
      tool.width === 44 && tool.height === 44 &&
      muscle.width === 44 && muscle.height === 118 && organ.width === 44 && organ.height === 118 &&
      tools.bottom <= Math.min(inspector.top, dock.top) - 4 &&
      hit('#btnMuscleUp') && hit('#btnOrgansUp') && hit('#btnShot') && hit('#btnLight'),
      `${width}×${height} 横屏工具与加减并排，不超屏且不被底栏与下颌条遮挡`)
  }
  await viewport(844, 390)
  await painted()
}

// 手机展开详情滚动到底部后，顶部折叠与关闭操作区仍吸顶可见、可点，背景与卡片一致且不溢出。
async function checkStickyDetail() {
  for (const [width, height] of [[320, 568], [360, 640], [375, 667], [390, 844], [430, 760], [844, 390]]) {
    await viewport(width, height)
    await painted()
    const body = find('#inspBody')
    const top = find('#inspBody .detail-top')
    body.scrollTop = body.scrollHeight
    await painted()
    const box = body.getBoundingClientRect()
    const head = top.getBoundingClientRect()
    const hits = ['collapse', 'close'].every(action => {
      const button = find(`#inspBody [data-act="${action}"]`)
      const rect = button.getBoundingClientRect()
      const hit = win.document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
      return rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1 &&
        rect.left >= box.left && rect.right <= box.right &&
        Boolean(hit && (hit === button || button.contains(hit)))
    })
    check(body.scrollTop > 0 && Math.abs(head.top - box.top) <= 1 && head.bottom >= box.top + 34 &&
      background('.detail-top') === 'rgb(44, 44, 44)' && hits &&
      top.scrollWidth <= top.clientWidth + 1,
      `${width}×${height} 展开详情滚动到底部后顶部操作区吸顶、按钮可点且背景与卡片一致`)
  }
  await click('#inspBody [data-act="collapse"]')
  await until(() => !atlas().state.sheetExpanded, '吸顶折叠按钮收起详情')
  check(true, '滚动到底部后吸顶折叠按钮可点击并收起详情')
}

// 目录顶部 10 个分类：桌面与平板横屏两行平铺全部可见（不横向滚动），数量准确、文字完整，切换不改变模型显隐。
async function checkCatalogTabs() {
  const track = find('.tabs-track')
  const tabs = [...track.querySelectorAll('.tab')]
  const labels = tabs.map(tab => tab.textContent.replace(/\s+/g, ''))
  check(labels.join(' ') === '骨骼(22) 牙齿(32) 肌肉(70) 眼部(10) 鼻部(8) 口部(4) 外耳(6) 脂肪(16) 筋膜与腱膜(5) 腮腺(2)',
    '目录顶部按顺序显示 10 个分类及数量，合计 175 件')
  const boxes = tabs.map(tab => tab.getBoundingClientRect())
  const box = track.getBoundingClientRect()
  const style = win.getComputedStyle(track)
  const button = win.getComputedStyle(tabs[0])
  const tops = [...new Set(boxes.map(b => Math.round(b.top)))]
  const rows = tops.map(top => boxes.filter(b => Math.round(b.top) === top))
  check(tops.length >= 2 &&
    boxes.every(b => b.left >= box.left - 0.5 && b.right <= box.right + 0.5) &&
    rows.every(row => row.every((b, i) => i === 0 || Math.abs(b.left - row[i - 1].right - 4) < 1)) &&
    tabs.every(tab => tab.scrollWidth <= tab.clientWidth + 1) &&
    boxes.every(b => b.height === 32) && button.fontSize === '13px' && button.borderTopLeftRadius === '8px',
    '桌面分类页签分多行平铺、全部可见，按钮按文字自适应，高度、字号、圆角与间距保持原样，文字无裁切')
  check(style.overflowX === 'visible' && track.scrollWidth <= track.clientWidth + 1 &&
    !track.classList.contains('fade-left') && !track.classList.contains('fade-right'),
    '桌面分类全部平铺后不再出现横向滚动与边缘渐隐')
  const hidden = [...atlas().state.hidden].sort().join()
  await click('[data-filter="mouth"]')
  await until(() => atlas().state.filter === 'mouth', '切换口部')
  check(find('[data-filter="mouth"]').classList.contains('active') && visible().length === 54 &&
    [...atlas().state.hidden].sort().join() === hidden, '口部分类可选中且不改变模型显隐')
  await click('[data-filter="parotid"]')
  await until(() => atlas().state.filter === 'parotid', '切换腮腺')
  check(find('[data-filter="parotid"]').classList.contains('active') &&
    atlas().state.filter === 'parotid' && visible().length === 54 && [...atlas().state.hidden].sort().join() === hidden,
    '切换靠后分类不改变模型显隐')
  check(find('#partList .catalog-section .section-fold').textContent.includes('腮腺'), '切换分类后下方显示对应分组')
  await click('[data-filter="bone"]')
  await until(() => atlas().state.filter === 'bone', '切回骨骼')
  check(atlas().state.filter === 'bone' && visible().length === 54 && [...atlas().state.hidden].sort().join() === hidden,
    '切换分类不改变默认显隐，回到骨骼后分类恢复选中')
}

// 桌面 1366×850 新页面：独立显示换件恢复、仅看分类的恢复/禁用、展开牙列叠加其它分类与仅看分类补显。
async function checkInteractionFixes() {
  const toastText = () => find('#toast').textContent.trim()
  const rows = () => new Set(visible().map(e => (e.mesh.position.y + e.center.y).toFixed(2))).size
  const isVisible = id => visible().some(entry => entry.part.id === id)

  await checkCatalogTabs()
  await click('[data-section="bone-0"] .section-fold')
  await click('.row[data-id="P01"]')
  await until(() => atlas().state.selected === 'P01' && atlas().state.focusId === 'P01', '选中额骨并聚焦')
  await delay(900)
  const homePosition = atlas().camera.position.clone()
  const homeTarget = atlas().controls.target.clone()
  const baseCount = visible().length
  await click('#inspBody [data-act="solo"]')
  await until(() => visible().length === 1 && find('#inspBody [data-act="solo"]').textContent.trim() === '恢复', '独立显示额骨')
  await click('#inspBody [data-act="hide"]')
  check(visible().length === 1 && toastText().includes('至少保留一个可见分件'), '独立显示时隐藏最后一件被拒绝并提示')
  await click('#inspBody [data-act="next"]')
  await until(() => atlas().state.selected !== 'P01' && visible().length === 1, '独立显示中切换到下一件')
  check(find('#inspBody [data-act="solo"]').textContent.trim() === '恢复', '独立显示切换分件后仍提供恢复')
  await click('#inspBody [data-act="solo"]')
  await until(() => visible().length === baseCount && atlas().state.selected === 'P01', '恢复首次独立显示前的显示与选中')
  await until(() => atlas().camera.position.distanceTo(homePosition) < 0.05 &&
    atlas().controls.target.distanceTo(homeTarget) < 0.05, '恢复首次独立显示前的镜头')
  check(find('#inspBody [data-act="solo"]').textContent.trim() === '独立显示', '恢复后回到进入前的显隐、选中与镜头')

  await click('[data-filter="muscle"]')
  await click('#dentalActions [data-muscle="solo"]')
  await until(() => visible().length === 70, '仅看肌肉')
  check(find('#dentalActions [data-muscle="all"]').textContent.trim() === '恢复' &&
    find('#dentalActions [data-muscle="all"]').getAttribute('aria-pressed') === 'false' &&
    !find('#dentalActions [data-muscle="all"]').disabled, '仅看肌肉时隐藏全部改为恢复')
  await click('#dentalActions [data-muscle="all"]')
  await until(() => visible().length === 54, '仅看肌肉后恢复进入前显示')
  // 恢复时选中项回到额骨，目录会自动切回「骨骼」页签；切回肌肉确认按钮文案。
  await click('[data-filter="muscle"]')
  check(find('#dentalActions [data-muscle="all"]').textContent.trim() === '显示全部', '恢复后肌肉按钮回到常态')
  await click('[data-filter="eye"]')
  check(find('#dentalActions [data-eye="solo"]').textContent.trim() === '仅看眼部' &&
    find('#dentalActions [data-eye="all"]').textContent.trim() === '显示全部', '恢复后分类按钮回到常态')

  await click('#dentalActions [data-eye="solo"]')
  await until(() => visible().length === 10, '仅看眼部')
  for (let index = 0; index < 2; index++) await click('#btnOrgansDown')
  check(find('#btnOrgansDown').disabled && visible().length === 2 &&
    find('.organ-step').title.includes('至少保留一个可见分件'), '仅看眼部逐组收回至最后一组时减号禁用并提示')
  await click('#dentalActions [data-eye="all"]')
  await until(() => visible().length === 10, '重新显示全部眼部')
  await click('#dentalActions [data-eye="all"]')
  await until(() => visible().length === 54, '仅看眼部后恢复进入前显示')

  await click('[data-filter="teeth"]')
  await click('#dentalActions [data-dental="spread"]')
  await until(() => atlas().state.spread && visible().length === 32, '展开牙列')
  check(rows() === 2, '展开牙列为两排')
  await click('#btnOrgansUp')
  await until(() => !atlas().state.spread && visible().length === 34, '展开牙列添加眼球后牙齿归位')
  check(rows() > 2 && isVisible('E01') && isVisible('E02') &&
    visible().filter(entry => entry.part.fdi).length === 32, '添加眼球后 32 颗牙归位并保留眼球')
  await click('#dentalActions [data-dental="spread"]')
  await until(() => atlas().state.spread && visible().length === 32, '再次展开牙列')
  await click('[data-filter="muscle"]')
  await click('#dentalActions [data-muscle="all"]')
  await until(() => !atlas().state.spread && visible().length === 102, '展开牙列显示全部肌肉后牙齿归位')
  check(rows() > 2 && visible().filter(entry => entry.part.fdi).length === 32 &&
    visible().filter(entry => entry.part.group === 'muscle').length === 70, '显示全部肌肉后 32 颗牙归位并保留 70 件肌肉')

  await click('#dentalActions [data-muscle="solo"]')
  await until(() => visible().length === 70 && atlas().state.selected === null, '仅看肌肉')
  await click('[data-filter="bone"]')
  await click('[data-section="bone-1"] .section-fold')
  await click('.row[data-id="P22"]')
  await until(() => visible().length === 71 && atlas().state.selected === 'P22', '仅看肌肉时选择下颌骨')
  check(visible().filter(entry => entry.part.group === 'muscle').length === 70 && isVisible('P22') &&
    atlas().state.hidden.has('P01'), '仅看肌肉时选择下颌骨显示 71 件，不显示全部 175 件')

  await click('[data-filter="eye"]')
  await click('#dentalActions [data-eye="solo"]')
  await until(() => visible().length === 10, '仅看眼部')
  await click('[data-filter="bone"]')
  await click('.row[data-id="P01"]')
  await until(() => visible().length === 11 && atlas().state.selected === 'P01', '仅看眼部时选择额骨')
  check(isVisible('P01') && atlas().state.hidden.has('P02') && atlas().state.hidden.has('H01') &&
    visible().length === 11, '仅看眼部时选择额骨显示 11 件，不显示全部 175 件')
}

// 桌面窄宽（1024–1279）：目录收窄到 288 并计入取景安全区，开关目录时模型平滑让位、不被目录压住；
// ≥1280：初始取景居中到目录右侧，开关目录时模型保持原位不动。
function viewOffsetX() {
  const view = atlas().camera.view
  return view && view.enabled ? view.offsetX : 0
}

async function checkDesktopFraming() {
  const sidebar = () => find('#sidebar').getBoundingClientRect()
  await until(() => Math.abs(viewOffsetX() + 150) < 2, '窄桌面初始投影偏移')
  check(find('#sidebar').offsetWidth === 288 && Math.abs(viewOffsetX() + 150) < 2,
    '1024×768 桌面目录收窄到 288，初始取景居中到目录右侧剩余区域')
  let bounds = modelScreenBounds()
  check(bounds.minX > sidebar().right + 40, '1024×768 初始模型完整位于目录右侧，不被目录压住')
  await click('#sidebarFold')
  await until(() => atlas().state.sideCollapsed && Math.abs(viewOffsetX()) < 0.5 && find('#sidebar').inert, '收起目录后投影回到全宽')
  await until(() => Math.abs((modelScreenBounds().minX + modelScreenBounds().maxX) / 2 - 512) < 30, '收起目录后模型回到全宽居中')
  bounds = modelScreenBounds()
  check(bounds.minX < 360, '1024×768 收起目录后模型回到全宽居中')
  await click('.lead')
  await until(() => !atlas().state.sideCollapsed && Math.abs(viewOffsetX() + 150) < 2, '展开目录后模型再次让位')
  await until(() => modelScreenBounds().minX > sidebar().right + 40, '展开目录后模型不被目录压住')
  check(modelScreenBounds().minX > sidebar().right + 40, '1024×768 重新展开目录后模型再次让位到目录右侧')

  await viewport(1440, 900)
  await load('/?frame=wide')
  await delay(700)
  const position = atlas().camera.position.clone()
  const offsetBefore = viewOffsetX()
  check(Math.abs(offsetBefore + 178) < 2, '1440×900 初始取景居中到目录右侧剩余区域')
  await click('#sidebarFold')
  await delay(700)
  check(atlas().state.sideCollapsed && Math.abs(viewOffsetX() - offsetBefore) < 0.01 &&
    atlas().camera.position.distanceTo(position) < 0.01, '1440×900 收起目录时模型保持原位不动')
}

async function run() {
  await viewport(1366, 850)
  const resources = await load('/')
  const version = find('meta[name="application-version"]').content
  check(['#openVersion', '.app-version', '.source-credit', '.cl-ver'].every(id => find(id).textContent.includes(version)),
    '页面元信息、目录、设置、数据来源和更新日志版本一致')
  check(find('#sidebar').offsetWidth === 344 && !find('.section-fold[aria-expanded="true"]'), '桌面目录布局与初始折叠状态')
  await until(() => {
    const view = atlas().camera.view
    return Math.abs(((view && view.enabled ? view.offsetX : 0)) + 178) < 2
  }, '桌面初始取景居中到目录右侧')
  check(modelScreenBounds().minX > find('#sidebar').getBoundingClientRect().right,
    '桌面初始取景把模型居中到目录右侧剩余区域，不被目录压住')
  const toolStack = find('.tool-stack').getBoundingClientRect()
  const tissueTools = find('.tissue-tools').getBoundingClientRect()
  const muscleStep = find('.muscle-step').getBoundingClientRect()
  const organStep = find('.organ-step').getBoundingClientRect()
  const stepButtons = ['#btnMuscleUp', '#btnMuscleDown', '#btnOrgansUp', '#btnOrgansDown']
    .map(selector => find(selector).getBoundingClientRect())
  check(!find('#btnResetView') && toolStack.height === 200 && tissueTools.top - toolStack.bottom === 24 &&
    muscleStep.top - organStep.bottom === 8 &&
    [muscleStep, organStep].every(box => box.width === 44 && box.height === 118) &&
    stepButtons.every(box => box.width === 36 && box.height === 36) &&
    !find('#btnMuscleUp').disabled && !find('#btnOrgansUp').disabled &&
    find('#btnMuscleDown').disabled && find('#btnOrgansDown').disabled,
    '右侧工具栏 4 个工具 44px，五官/肌肉面板 44×118，组间 24、组内 8、按钮 36px，无内容可减时禁用')
  // 加减按钮的悬停底色只在精确指针设备生效，触屏点击后不残留；按下瞬间由 :active 反馈。
  const sheetRules = [...win.document.styleSheets].flatMap(sheet => [...sheet.cssRules])
  const compact = text => text.replace(/\s+/g, '')
  const stepHover = sheetRules.find(rule => rule.cssRules?.length &&
    [...rule.cssRules].some(inner => inner.selectorText === '.step-btn:not(:disabled):hover'))
  const stepActive = sheetRules.flatMap(rule => rule.cssRules?.length ? [...rule.cssRules] : [rule])
    .find(rule => rule.selectorText === '.step-btn:not(:disabled):active')
  check(stepHover && compact(stepHover.conditionText) === '(hover:hover)and(pointer:fine)' &&
    /rgba\(255,\s*255,\s*255,\s*0?\.12\)/.test(stepActive?.style.background ?? '') &&
    background('#btnMuscleUp') === 'rgba(0, 0, 0, 0)',
    '肌肉/五官加减按钮仅悬停时显示底色，触屏点击后不保留，按下时由 active 高亮')
  // 肌肉按组添加与收回、五官按组添加与收回（左右对称一起）；达到上限后加号禁用，提示条列出具体内容。
  const toastText = () => find('#toast').textContent.trim()
  const muscleShown = () => visible().filter(entry => entry.part.group === 'muscle').length
  const organLevel = () => Number(find('.organ-step').dataset.count)
  const isVisible = id => visible().some(entry => entry.part.id === id)
  await click('#btnMuscleUp')
  await until(() => muscleShown() === 8, '添加第一组肌肉')
  check(toastText() === '已添加上直肌、下直肌、内直肌、外直肌' &&
    find('.muscle-step').dataset.level === '1' && !find('#btnMuscleDown').disabled && isVisible('O01.L') && isVisible('O01.R'),
    '点一次肌肉 + 添加整组直肌（左右成对），并在提示条列出具体肌肉')
  await click('#btnMuscleDown')
  await until(() => muscleShown() === 0, '收回第一组肌肉')
  check(toastText() === '已移除上直肌、下直肌、内直肌、外直肌' &&
    find('#btnMuscleDown').disabled, '点一次肌肉 − 整组收回并提示具体移除内容')
  await click('#btnOrgansUp')
  await until(() => visible().length === 56, '添加第一组五官（左右眼球）')
  check(toastText() === '已添加左眼球、右眼球' && organLevel() === 1 &&
    isVisible('E01') && isVisible('E02') && !find('#btnOrgansDown').disabled,
    '点一次五官 + 同时添加左右眼球，提示条列出两只眼球')
  await click('#btnOrgansDown')
  await until(() => visible().length === 54, '收回第一组五官')
  check(toastText() === '已移除左眼球、右眼球' && organLevel() === 0 &&
    find('#btnOrgansDown').disabled, '点一次五官 − 同时收回左右眼球并提示具体内容')
  for (let index = 0; index < 12; index++) await click('#btnMuscleUp')
  await until(() => muscleShown() === 70 && find('#btnMuscleUp').disabled, '12 组肌肉全部添加')
  check(!find('#btnMuscleDown').disabled && toastText() === '已添加耳前肌、耳上肌、耳后肌',
    '12 组肌肉全部添加后加号禁用')
  for (let index = 0; index < 8; index++) await click('#btnOrgansUp')
  await until(() => organLevel() === 8 && find('#btnOrgansUp').disabled, '8 组五官全部添加')
  check(!find('#btnOrgansDown').disabled && toastText() === '已添加上唇、下唇' && visible().length === 152,
    '8 组五官按组添加完成后加号禁用并提示最后一组')
  for (let index = 0; index < 8; index++) await click('#btnOrgansDown')
  await until(() => organLevel() === 0, '按组收回全部五官')
  check(find('#btnOrgansDown').disabled && !find('#btnOrgansUp').disabled &&
    visible().length === 124 && !isVisible('E01') && !isVisible('E02'), '五官全部收回后减号禁用、加号恢复，左右眼球一起收回')
  for (let index = 0; index < 12; index++) await click('#btnMuscleDown')
  await until(() => muscleShown() === 0 && visible().length === 54, '逐组收回全部肌肉')
  check(find('#btnMuscleDown').disabled && !find('#btnMuscleUp').disabled && organLevel() === 0,
    '肌肉全部收回后恢复默认 54 件且加号恢复可用')
  // 空闲渲染调度：静止后停止申请帧回调，视角过渡、自动旋转等交互会唤醒并在结束后再次停止。
  check(await waitIdle(), '静止页面停止申请帧回调')
  const beforePreset = frames.requested
  await click('#viewToggle')
  await click('[data-view="front"]')
  await until(() => frames.requested > beforePreset, '预设视角恢复帧调度')
  check(true, '预设视角恢复帧调度')
  await delay(1500)
  check(await waitIdle(), '预设视角与延迟锚点校准结束后停止帧调度')
  const beforeRotate = frames.requested
  await click('#btnRotate')
  await until(() => atlas().state.autoRotate && frames.requested > beforeRotate, '自动旋转恢复帧调度')
  const rotateStyle = win.getComputedStyle(find('#btnRotate'))
  check(rotateStyle.boxShadow.includes('inset') && !/box-shadow|all/.test(rotateStyle.transitionProperty) &&
    rotateStyle.transitionProperty.includes('transform'), '自动旋转按钮保留选中阴影和按压反馈，阴影不参与渐变')
  check(true, '自动旋转恢复帧调度')
  await click('#btnRotate')
  await delay(1200)
  check(await waitIdle(), '自动旋转停止后帧调度结束')
  const beforeRestore = frames.requested
  find('#gl').dispatchEvent(new win.Event('webglcontextrestored'))
  check(frames.requested > beforeRestore, 'WebGL 上下文恢复后重新调度重绘')
  check(await waitIdle(), '上下文恢复重绘结束后停止帧调度')
  await click('#viewToggle')
  await click('[data-view="third"]')
  await until(() => atlas().state.view === 'third', '恢复初始视角')
  await delay(1100)
  await click('#btnLight')
  await click('[data-mode="atlas"]')
  await click('[data-preset="rim"]')
  check(atlas().state.renderMode === 'atlas' && atlas().state.light.az === 155, '切换彩色模式和逆光')
  check(visible().every(e => !e.mesh.castShadow && !e.mesh.receiveShadow), '彩色模式不使用原色投影')
  await checkProLight()
  await click('#lightClose')
  check(find('#gl').getBoundingClientRect().x === 0 && !find('#app').scrollLeft, '画布保持视口原点')
  await click('.section-fold')
  await click('.row[data-id="P01"]')
  await until(() => atlas().state.focusId === 'P01' && find('.tag.sel')?.style.display === 'inline-flex', '聚焦引线')
  check(find('.part-name').textContent.trim() === '额骨', '目录、选中标签和分件详情联动')
  const actionButtons = [...win.document.querySelectorAll('#inspBody .actions [data-act]')]
  check(actionButtons.length === 5 &&
    actionButtons.every(button => button.getBoundingClientRect().top === actionButtons[0].getBoundingClientRect().top) &&
    actionButtons.map(button => button.dataset.act).join() === 'focus,xray-self,xray-others,hide,solo' &&
    actionButtons.every(button => button.scrollWidth <= button.clientWidth),
    '展开详情五个操作按钮保持一行且不溢出')
  const shownBefore = visible().length
  await click('[data-act="solo"]')
  check(visible().length === 1 && find('[data-act="solo"]').textContent.trim() === '恢复', '独立显示后按钮变为恢复')
  await click('[data-act="solo"]')
  await until(() => visible().length === shownBefore, '恢复独立显示前的分件')
  check(find('[data-act="solo"]').textContent.trim() === '独立显示' && atlas().state.selected === 'P01',
    '点恢复回到独立显示前的显示')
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
  await checkProCapture()
  await click('[data-filter="teeth"]')
  await click('#dentalActions [data-dental="spread"]')
  const rows = () => new Set(visible().map(e => (e.mesh.position.y + e.center.y).toFixed(2))).size
  check(rows() === 2 && visible().length === 32, '桌面牙列排列')
  await viewport(390, 844)
  check(rows() === 4 && find('#sidebar').inert, '手机竖屏四排牙列与隐藏目录')
  await click('#btnLight')
  checkModeBar()
  check(atlas().state.renderMode === 'pro' && visible().every(e => e.mesh.material === e.proMat),
    '展开牙列和切换手机布局不更换视觉风格')
  await click('#lightClose')
  await click('#menuBtn')
  await click('#openSettings')
  await until(() => find('#btnHelp').getClientRects().length, '手机打开设置')
  check(!atlas().state.sidebarOpen && !find('#sidebar').classList.contains('open'), '手机点侧栏设置后侧栏自动收起')
  check(!find('#layerSelect') && !find('#prefOverview') && !find('.pref-section') &&
    !find('#settingsPane').textContent.includes('视图层') &&
    [...win.document.querySelectorAll('#settingsPane .pref-row')].map(row => row.id).join() === 'btnHelp,dataSource,prefVersion',
  '设置只保留操作说明、数据来源与版本信息，不再显示视图层入口')
  // 操作说明、数据来源、更新日志各自独立成窗，互不混排，且去掉冗余小字。
  await click('#btnHelp')
  await until(() => find('#helpTitle').getClientRects().length && find('#helpTitle').textContent.trim() === '操作说明', '打开操作说明')
  const helpPage = find('#helpModal').getBoundingClientRect()
  check(find('#helpModal').matches('dialog') && find('#helpModal').open && !find('#helpModal').querySelector('.modal-card') &&
    helpPage.width <= 472 && helpPage.left > 0 && helpPage.top > 0, '操作说明以版本信息同款居中弹窗展示')
  check(!find('#helpModal .source-body') && !find('#helpModal .help-src') && !find('#helpModal').textContent.includes('BodyParts3D') &&
    !find('#helpModal').textContent.includes('模型参考对象') && !find('#helpModal .help-keys') && !find('#helpModal .help-foot'),
  '操作说明弹窗只含简洁说明，不混入数据来源与许可小字')
  check(!find('#helpModal').querySelector('.help-actions, #resetCamera, #btnFull') && find('#helpModal').querySelectorAll('.help-list li').length === 8,
  '操作说明不再保留复位视角与全屏按钮，只列 8 条说明')
  await click('#helpClose')
  await until(() => !find('#helpModal').open, '关闭操作说明')
  await click('#menuBtn')
  await until(() => atlas().state.sidebarOpen && find('#openSettings').getClientRects().length, '重新打开手机侧栏')
  await click('#openSettings')
  await until(() => find('#dataSource').getClientRects().length && !atlas().state.sidebarOpen, '重新打开设置并收起侧栏')
  await click('#dataSource')
  await until(() => find('#sourceTitle').getClientRects().length && find('#sourceTitle').textContent.trim() === '数据来源', '打开数据来源')
  check(find('#sourceModal').textContent.includes('BodyParts3D') && !find('#sourceModal').querySelector('.help-list') &&
    !find('#sourceModal').textContent.includes('操作说明') && !find('#sourceModal').querySelector('#openChangelog'),
  '数据来源弹窗独立，只保留参考对象、来源、许可与必要说明')
  check(find('#sourceModal').matches('dialog') && find('#sourceModal').open && !find('#sourceModal').querySelector('.modal-card') &&
    find('#sourceModal').getBoundingClientRect().width <= 472 && find('#sourceModal').getBoundingClientRect().left > 0,
  '数据来源为与版本信息一致的居中对话框，不再从底部弹出')
  await click('#sourceClose')
  await until(() => !find('#sourceModal').open, '关闭数据来源')
  await click('#menuBtn')
  await until(() => atlas().state.sidebarOpen, '再次打开手机侧栏')
  await click('#openVersion')
  await until(() => find('#versionLog').getClientRects().length && !atlas().state.sidebarOpen, '版本信息打开且侧栏收起')
  check(find('#preferences').open && find('#dialogTitle').textContent.trim() === '版本信息', '点侧栏版本号直接打开版本信息并隐藏侧栏')
  await click('#versionLog')
  await until(() => find('#clTitle').getClientRects().length && find('#clTitle').textContent.trim() === '更新日志', '打开更新日志')
  const page = find('#changelogModal').getBoundingClientRect()
  check(!find('#changelogModal').querySelector('.modal-card, .help-list, .source-body') &&
    page.left <= 0.5 && page.top <= 0.5 && page.right >= win.innerWidth - 0.5 && page.bottom >= win.innerHeight - 0.5,
  '更新日志以全屏页面展示，不再是弹窗卡片')
  await click('#clBack')
  await until(() => find('#preferences').open && find('#dialogTitle').textContent.trim() === '版本信息', '更新日志返回版本信息')
  await click('#versionLog')
  await until(() => find('#clTitle').getClientRects().length && !find('#preferences').open, '再次打开更新日志')
  await click('#clClose')
  await until(() => find('#changelogModal').hidden && !find('#preferences').open, '关闭更新日志')
  atlas().layer('17')
  await until(() => visible().length === 158 && atlas().state.view === 'front', '手机切换鼻翼与颊脂肪对照')
  const shown = new Set(visible().map(entry => entry.part.id))
  check(shown.has('S02.L') && shown.has('F07.R') && shown.has('B05.L') && shown.has('F13.L') &&
    !shown.has('S01') && !shown.has('B06.L'), '对照层露出鼻软骨及左面颊肌肉')
  atlas().layer('18')
  await until(() => visible().length === 124, '切换第 18 层')
  check(atlas().state.renderMode === 'pro' && visible().every(e => e.mesh.material === e.proMat),
    '视图层只改变分件组合，新增可见分件沿用当前风格')
  await checkProJaw()
  await checkProRestore()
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
  await checkLandscapeToolbar()
  // 窄屏横屏：肌肉增减提示条只占左侧空白区，不能遮住右侧工具按钮与加减面板。
  await viewport(568, 320)
  await painted()
  await click('#btnMuscleUp')
  await until(() => muscleShown() === 8, '568×320 添加一组肌肉')
  await click('#btnMuscleDown')
  await until(() => muscleShown() === 0 && visible().length === 54, '568×320 收回肌肉')
  const landscapeToast = find('#toast').getBoundingClientRect()
  const controls = [...win.document.querySelectorAll('.stage .tool-btn, .stage .step-btn, .stage .tissue-step')]
    .map(control => control.getBoundingClientRect())
  const overlaps = controls.some(box => landscapeToast.left < box.right && landscapeToast.right > box.left &&
    landscapeToast.top < box.bottom && landscapeToast.bottom > box.top)
  check(toastText() === '已移除上直肌、下直肌、内直肌、外直肌' && overlaps === false &&
    landscapeToast.left >= 0 && landscapeToast.right <= 568 && landscapeToast.top >= 0 && landscapeToast.bottom <= 320 &&
    find('#toast').scrollWidth <= find('#toast').clientWidth + 1,
    '568×320 横屏肌肉提示条完整可见，不遮挡右侧工具按钮与加减面板')
  await viewport(844, 390)
  await painted()
  await delay(500)
  check(await waitIdle(), '横屏视口切换后帧调度恢复静止')
  await click('#btnMuscleUp')
  await until(() => muscleShown() === 8, '横屏添加一组肌肉')
  const muscleMinus = find('#btnMuscleDown')
  const minusRect = muscleMinus.getBoundingClientRect()
  const minusHit = win.document.elementFromPoint(minusRect.x + minusRect.width / 2, minusRect.y + minusRect.height / 2)
  check(Boolean(minusHit && (minusHit === muscleMinus || muscleMinus.contains(minusHit))),
    '横屏选中下颌骨时肌肉减号命中目标正确，不被更多按钮或底栏遮挡')
  await click('#btnMuscleDown')
  await until(() => muscleShown() === 0 && visible().length === 54, '横屏肌肉减号收回肌肉')
  check(toastText() === '已移除上直肌、下直肌、内直肌、外直肌' && atlas().state.selected === 'P22',
    '横屏点肌肉减号直接移除整组肌肉并保留下颌选中')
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
  await click('#btnLight')
  checkModeBar()
  await click('[data-mode="pro"]')
  await painted()
  check(atlas().state.selected === 'P22' && atlas().state.xray === 'others' && visible().every(e =>
    e.mesh.material.transparent === (e.part.id !== 'P22') && e.mesh.material.depthWrite === (e.part.id === 'P22') &&
    e.mesh.castShadow === (e.part.id === 'P22')), '横屏切换专业保留下颌选中与透明关系')
  await click('#lightClose')
  await click('#btnShot')
  await until(() => find('#shareDialog')?.open && !find('#shareImage')?.hidden, '截图分享预览')
  check(find('#shareImage').getAttribute('src')?.startsWith('blob:') &&
    find('#shareImage').naturalWidth === 1200 && !find('#shareSave').disabled, '截图分享使用当前纹理生成预览')
  const mark = watermarkMetrics()
  const markScale = 1200 / 420
  const markLeft = 8 * markScale, markIconX = 12 * markScale, markIcon = 24 * markScale
  check(Math.abs(mark.minX - markIconX) <= 3 && Math.abs(mark.minY - markIconX) <= 3 &&
    Math.abs(mark.maxX - (markIconX + markIcon)) <= 4 && Math.abs(mark.maxY - (markIconX + markIcon)) <= 4 &&
    Math.abs(mark.textMinX - (markLeft + 32 * markScale)) <= 6 &&
    Math.abs(mark.textMaxX - (markLeft + 64 * markScale)) <= 8 && mark.textWhite > 400 &&
    mark.textMinY >= mark.minY && mark.textMaxY <= mark.minY + markIcon,
    '截图左上角水印距左/上各 8，整体 68×32，图标 24 四周留 4，「骨点」16/24')
  await click('#shareClose')
  await until(() => !find('#shareDialog')?.open, '关闭截图分享')
  // 手机端选中分件、放大查看局部后点底栏关闭，应退回完整全局视图而不是停在局部特写。
  await viewport(390, 844)
  await load('/')
  const gap = () => atlas().camera.position.distanceTo(atlas().controls.target)
  const fullGap = gap()
  // 手机端左上角整块品牌区（骨点文字、目录图标及胶囊空白处）点击均直接打开侧栏，不再弹出图谱总览。
  await click('#stageOverview')
  await until(() => find('#sidebar').classList.contains('open') && !atlas().state.sheetOpen, '手机点击左上角品牌区打开侧栏')
  check(!find('.ov-title') && !find('.ov-stats') && !find('.tooth-chart') && !find('.tooth-key'),
    '手机端不再显示图谱总览与牙位图内容')
  // 手机目录分类条：单行横向滑动、文字完整，点选靠右分类自动完整可见，切换分类不改变显隐。
  {
    const track = find('.tabs-track')
    const style = win.getComputedStyle(track)
    check(style.overflowX === 'auto' && style.touchAction === 'pan-x' && style.scrollbarWidth === 'none' &&
      track.scrollWidth > track.clientWidth && track.classList.contains('fade-right') &&
      [...track.querySelectorAll('.tab')].every(tab => tab.scrollWidth <= tab.clientWidth + 1),
      '手机目录分类条支持手指横向滑动，单行不裁字且隐藏滚动条')
    await click('[data-filter="ear"]')
    await until(() => {
      const box = track.getBoundingClientRect()
      const rect = find('[data-filter="ear"]').getBoundingClientRect()
      return rect.left >= box.left - 0.5 && rect.right <= box.right + 0.5 && track.scrollLeft > 0
    }, '手机点选外耳后分类自动完整可见')
    check(atlas().state.filter === 'ear' && visible().length === 54 &&
      [...win.document.querySelectorAll('.tabs .tab')].every(tab => tab.getBoundingClientRect().top === find('[data-filter="ear"]').getBoundingClientRect().top),
      '手机点选分类后完整可见、保持单行且不改变模型显隐')
    // 整个列表区域左右滑动切换分类：从分件行上起滑同样生效，且不误选该分件；纵向拖动不切分类。
    await click('[data-filter="mouth"]')
    await until(() => atlas().state.filter === 'mouth', '切到口部')
    const selectedBefore = atlas().state.selected
    const swipe = (target, dx, dy = 0, clickAfter = false) => {
      const el = typeof target === 'string' ? find(target) : target
      const rect = el.getBoundingClientRect()
      const x = Math.round(rect.left + rect.width / 2), y = Math.round(rect.top + rect.height / 2)
      const fire = (type, px, py) => el.dispatchEvent(new win.PointerEvent(type, { bubbles: true, cancelable: true, pointerType: 'touch', pointerId: 11, isPrimary: true, clientX: px, clientY: py }))
      fire('pointerdown', x, y)
      fire('pointermove', x + dx, y + dy)
      fire('pointerup', x + dx, y + dy)
      // 真实触摸在滑动结束后原位还会补发一次 click，验证它不会误选分件。
      if (clickAfter) el.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }))
    }
    swipe(find('#partList .row'), -90, 0, true)
    await until(() => atlas().state.filter === 'ear', '在分件行上左滑切到下一个分类')
    check(find('[data-filter="ear"]').classList.contains('active') && visible().length === 54 && atlas().state.selected === selectedBefore,
      '分件行上左滑切换到下一个分类，且滑动补发的点击不误选分件')
    swipe(find('#partList .row'), 90, 0, true)
    await until(() => atlas().state.filter === 'mouth', '在分件行上右滑切回上一个分类')
    check(find('[data-filter="mouth"]').classList.contains('active') && atlas().state.selected === selectedBefore,
      '分件行上右滑切回上一个分类且不误选分件')
    swipe(find('#partList .row'), 12, -80)
    await delay(150)
    check(atlas().state.filter === 'mouth', '纵向拖动不触发分类切换')
    await click('[data-filter="bone"]')
  }
  await click('#sidebarClose')
  await until(() => !find('#sidebar').classList.contains('open'), '手机收起侧栏')
  await click('.lead')
  await until(() => find('#sidebar').classList.contains('open') && !atlas().state.sheetOpen, '手机点击左上角胶囊整块区域打开侧栏')
  await click('#sidebarClose')
  await until(() => !find('#sidebar').classList.contains('open'), '手机再次收起侧栏')
  await click('#menuBtn')
  await click('[data-section="bone-0"] .section-fold')
  await click('.row[data-id="P01"]')
  await until(() => atlas().state.selected === 'P01' && atlas().state.focusId === 'P01', '手机选中额骨并聚焦')
  await click('[data-act="expand"]')
  await until(() => atlas().state.sheetExpanded, '手机展开完整详情')
  check(!find('#sheetGrip') && !find('.sheet-grip') &&
    find('#inspBody [data-act="collapse"]').getClientRects().length > 0 &&
    find('#inspBody [data-act="close"]').getClientRects().length > 0 &&
    find('#inspBody [data-act="foldinsp"]').getClientRects().length === 0 &&
    find('.detail-top').lastElementChild.getBoundingClientRect().right > win.innerWidth * 0.8,
    '手机展开详情只在右上角固定折叠与关闭，不再有顶部横条')
  // 手机端打开光影会先收起详情，关闭光影后恢复为可交互的轻量详情底栏（不恢复展开态）。
  await click('#btnLight')
  await until(() => atlas().state.lightOpen && !atlas().state.sheetOpen &&
    !find('#lightPanel').getAnimations().length, '手机打开光影收起详情底栏')
  check(find('#inspector').inert && !find('#inspector').classList.contains('open'),
    '手机光影面板打开时详情底栏收起且不可交互')
  await click('#lightClose')
  await until(() => !atlas().state.lightOpen && atlas().state.sheetOpen &&
    find('#inspector').classList.contains('open') && !find('#inspector').getAnimations().length, '手机关闭光影恢复详情底栏')
  check(atlas().state.sheetExpanded === false && !find('#inspector').inert && Boolean(find('#inspBody .peek')) &&
    atlas().state.selected === 'P01', '手机关闭光影后恢复可交互的轻量详情底栏')
  // 手机端打开目录同样会先收起详情底栏，关闭目录后恢复同一轻量底栏（不恢复展开态）。
  await click('#menuBtn')
  await until(() => atlas().state.sidebarOpen && !atlas().state.sheetOpen && Boolean(atlas().state.selected), '手机打开目录收起详情底栏')
  await click('#sidebarClose')
  await until(() => !atlas().state.sidebarOpen && atlas().state.sheetOpen && Boolean(find('#inspBody .peek')), '手机关闭目录恢复详情底栏')
  check(atlas().state.selected === 'P01' && atlas().state.sheetExpanded === false && !find('#inspector').inert,
    '手机关闭目录后恢复进入前的轻量详情底栏')
  await delay(900)
  atlas().camera.position.sub(atlas().controls.target).multiplyScalar(0.45).add(atlas().controls.target)
  await painted()
  await click('#inspector [data-act="close"]')
  await until(() => !atlas().state.selected && !atlas().state.focusId, '手机取消选中')
  const tail = atlas().controls.target
  const globalView = () => Math.hypot(tail.x, tail.y, tail.z) < 12 && Math.abs(gap() - fullGap) < fullGap * 0.08
  await until(globalView, '手机取消选中后回到完整全局视图')
  await until(() => !find('#inspector').classList.contains('open'), '手机底栏收起')
  check(globalView(), '手机取消选中后退回完整全局视图，不保留聚焦时的局部放大')
  await viewport(1366, 850)
  await load('/?fix=1')
  await checkInteractionFixes()
  await viewport(1024, 768)
  await load('/?frame=1')
  await checkDesktopFraming()
  await viewport(390, 844)
  await load('/?sticky=1')
  await click('#menuBtn')
  await click('[data-section="bone-1"] .section-fold')
  await click('.row[data-id="P22"]')
  await until(() => atlas().state.selected === 'P22' && find('#inspector').classList.contains('open'), '手机选中下颌骨')
  await until(() => {
    const panel = find('#inspector')
    return win.getComputedStyle(panel).transform === 'none' && !panel.getAnimations().length
  }, '下颌详情底栏滑入')
  await click('#inspBody [data-act="expand"]')
  await until(() => atlas().state.sheetExpanded && find('.detail-top'), '手机展开下颌详情')
  await checkStickyDetail()
  await viewport(390, 844)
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
