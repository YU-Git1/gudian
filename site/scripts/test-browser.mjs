import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { basename, dirname, extname, join, resolve, sep } from 'node:path'

// 用本机浏览器做构建后检查，仅提供产物和测试脚本，不暴露工作区或调试端口。
const browser = [
  process.env.CHROME_PATH,
  ...[process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA]
    .filter(Boolean).flatMap(dir => [
      join(dir, 'Google/Chrome/Application/chrome.exe'), join(dir, 'Microsoft/Edge/Application/msedge.exe'),
    ]),
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome', '/usr/bin/microsoft-edge',
].find(file => file && existsSync(file))
if (!browser) throw new Error('请设置 CHROME_PATH 指向本机 Chrome、Chromium 或 Edge 可执行文件')

const offline = process.argv.includes('--offline')
const dist = join(import.meta.dirname, '..', offline ? 'dist-offline' : 'dist')
const steps = readFileSync(new URL('../tests/browser.mjs', import.meta.url))
const wrapper = '<!doctype html><meta charset="utf-8"><style>body{margin:0}iframe{display:block;border:none}</style>' +
  '<iframe title="测试页面"></iframe><script type="module" src="/steps.js"></script>'
const routes = new Map([
  ['/tests', ['text/html; charset=utf-8', wrapper]],
  ['/steps.js', ['text/javascript; charset=utf-8', steps]],
  ['/', ['text/html; charset=utf-8', readFileSync(join(dist, 'index.html'))]],
])
if (!offline) {
  routes.set('/share/', ['text/html; charset=utf-8', readFileSync(join(dist, 'share/index.html'))])
  const types = {
    '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
    '.jpg': 'image/jpeg', '.png': 'image/png', '.bin': 'application/octet-stream', '.svg': 'image/svg+xml',
  }
  for (const path of readdirSync(join(dist, 'assets'), { recursive: true })) {
    const type = types[extname(path)]
    if (type) routes.set('/assets/' + path.split(sep).join('/'), [type, readFileSync(join(dist, 'assets', path))])
  }
}
let failNextModel = false
let failNextTexture = false
const result = Promise.withResolvers()
const server = createServer((req, res) => {
  if (req.url === '/fail-model' && req.method === 'POST') {
    failNextModel = true
    return res.end('OK')
  }
  if (req.url === '/fail-texture' && req.method === 'POST') {
    failNextTexture = true
    return res.end('OK')
  }
  if (req.url === '/result' && req.method === 'POST') {
    let report = ''
    req.setEncoding('utf8')
    req.on('data', text => { report += text })
    req.on('end', () => {
      res.end('OK')
      if (report.startsWith('PASS')) result.resolve(report)
      else result.reject(new Error(report))
    })
    return
  }
  const path = req.url.split('?')[0]
  if (failNextModel && path.startsWith('/assets/models/geometry-')) {
    failNextModel = false
    return res.writeHead(404, { 'Cache-Control': 'no-store' }).end()
  }
  if (failNextTexture && path.startsWith('/assets/textures/boneTexture-')) {
    failNextTexture = false
    return res.writeHead(404, { 'Cache-Control': 'no-store' }).end()
  }
  const file = routes.get(path)
  if (!file) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': file[0], 'Cache-Control': 'no-store' }).end(file[1])
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const temp = resolve(tmpdir())
const profile = mkdtempSync(join(temp, 'gudian-browser-'))
const child = spawn(browser, [
  '--headless=new', '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
  '--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--window-size=1440,1100',
  '--user-data-dir=' + profile, 'http://127.0.0.1:' + server.address().port + '/tests' + (offline ? '?offline' : ''),
], { windowsHide: true, stdio: 'ignore' })
const timeout = setTimeout(() => result.reject(new Error('浏览器校验超时')), 150000)
child.once('error', result.reject)
child.once('exit', code => result.reject(new Error('浏览器提前退出，退出码 ' + code)))
try {
  console.log(await result.promise)
} finally {
  clearTimeout(timeout)
  server.close()
  if (child.pid && child.exitCode === null && !child.signalCode) {
    const exited = once(child, 'exit')
    child.kill()
    await exited
  }
  if (dirname(resolve(profile)) === temp && /^gudian-browser-\w{6}$/.test(basename(profile))) {
    rmSync(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 200 })
  }
}
