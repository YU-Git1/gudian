import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync } from 'node:fs'
import { dirname, join, relative, sep } from 'node:path'
import pkg from '../package.json' with { type: 'json' }
import changes from '../src/dialogs/changes.json' with { type: 'json' }

const site = join(import.meta.dirname, '..')
const web = join(site, 'dist')
const offline = join(site, 'dist-offline')
const pages = ['index.html', 'share/index.html']
const resources = files(join(site, 'src/assets')).filter(file => /\.(bin|jpg|svg)$/.test(file))
const read = (dir, file) => readFileSync(join(dir, file))
const source = file => read(site, 'src/assets/' + file)

function files(dir) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile())
    .map(entry => relative(dir, join(entry.parentPath, entry.name)).split(sep).join('/')).sort()
}

function checkPage(dir) {
  const bytes = read(dir, 'index.html')
  const html = bytes.toString('utf8')
  const version = html.match(/<meta name="application-version" content="([^"]+)"/)?.[1]
  assert.equal(version, pkg.version, '页面版本与 package.json 不一致')
  assert.equal(changes[0].version, '骨点 v' + version, '请同步页面更新日志的当前版本')
  console.log(relative(site, dir) + '/index.html · v' + version + ' · ' + bytes.length + ' 字节')
  console.log('SHA-256  ' + createHash('sha256').update(bytes).digest('hex'))
  return html
}

function checkLicenses(text) {
  const normalized = text.replaceAll('\r\n', '\n')
  for (const name of ['three', 'vue']) {
    const license = read(site, 'node_modules/' + name + '/LICENSE').toString().trim()
    assert.ok(normalized.includes(license.replaceAll('\r\n', '\n')), '缺少开源许可 ' + name)
  }
}

function checkOffline() {
  assert.deepEqual(files(offline), ['index.html'], '离线交付物应只有一个文件')
  const html = checkPage(offline)
  assert.equal(html.match(/<script type="module">/g)?.length, 1, '缺少内嵌应用脚本')
  assert.equal(html.match(/<style>/g)?.length, 1, '缺少内嵌样式')
  assert.ok(!/<(?:script\b[^>]*\bsrc|link\b[^>]*\bhref)\s*=\s*["'](?!data:)/i.test(html), '离线页面含外部依赖')
  assert.ok(html.includes('href="data:image/svg+xml,'), '缺少内嵌图标')
  const inlineSvg = [...html.matchAll(/data:image\/svg\+xml,([^"`]+)/g)].map(match => decodeURIComponent(match[1])).join('\n')
  for (const file of resources) {
    if (file.endsWith('.svg')) {
      const shapes = [...source(file).toString().matchAll(/\sd="([^"]+)"/g)].map(match => match[1]).sort((a, b) => b.length - a.length)
      assert.ok(shapes[0] && inlineSvg.includes(shapes[0]), '资源未完整内嵌 ' + file)
      continue
    }
    assert.ok(html.includes(';base64,' + source(file).toString('base64')), '资源未完整内嵌 ' + file)
  }
  checkLicenses(html)
  console.log('离线单文件校验通过')
}

// 只同步构建约定的内容哈希文件与许可，其他文件不参与替换或清理。
const isAsset = file => file === 'assets/licenses.md' ||
  /^assets\/(js|css|models|textures|icons)\/[\w-]+-[\w-]{8}\.(js|css|bin|jpg|png|svg)$/.test(file)

function checkWeb() {
  const html = checkPage(web)
  assert.ok(read(web, pages[0]).equals(read(web, pages[1])), '首页与分享入口不一致')
  const assets = files(web).filter(file => !pages.includes(file))
  for (const file of assets) assert.ok(isAsset(file), '意外的发布文件 ' + file)
  const scripts = assets.filter(file => file.endsWith('.js')).map(file => read(web, file).toString()).join('\n')
  assert.match(html, /<script type="module"[^>]+src="\/assets\/js\//)
  assert.match(html, /<link rel="stylesheet"[^>]+href="\/assets\/css\//)
  assert.ok(!html.includes('<style>') && !html.includes('data:'), '在线 HTML 不应内嵌资源')
  assert.ok(!/data:[^;,]+;base64,/.test(scripts), '在线脚本中出现 Base64 资源')
  for (const [, path] of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    assert.ok(path.startsWith('/assets/') && assets.includes(path.slice(1)), '无效的入口资源 ' + path)
  }
  for (const file of resources) {
    const prefix = 'assets/' + file.slice(0, file.lastIndexOf('.')) + '-'
    const matches = assets.filter(name => name.startsWith(prefix))
    assert.equal(matches.length, 1, '资源缺失或重复 ' + file)
    const [path] = matches
    assert.ok(read(web, path).equals(source(file)), '发布资源与源文件不一致 ' + file)
    assert.ok(html.includes('/' + path) || scripts.includes('/' + path), '发布资源未被使用 ' + path)
  }
  checkLicenses(read(web, 'assets/licenses.md').toString())
  console.log('在线双入口及 ' + assets.length + ' 个独立资源校验通过')
  return assets
}

function previousAssets() {
  const output = join(site, 'assets')
  if (!existsSync(output) || !existsSync(join(site, 'index.html'))) return []
  const known = files(output).map(file => 'assets/' + file).filter(isAsset)
  const html = read(site, 'index.html').toString()
  const scripts = known.filter(file => file.endsWith('.js') && html.includes('/' + file))
    .map(file => read(site, file).toString()).join('\n')
  return known.filter(file => html.includes('/' + file) || scripts.includes('/' + file))
}

function syncRelease(assets) {
  const old = previousAssets()
  // 先准备资源，再更新入口。只清理上一版页面或脚本实际引用过的哈希文件。
  for (const file of [...assets, ...pages]) {
    const target = join(site, file)
    if (existsSync(target) && readFileSync(target).equals(read(web, file))) continue
    mkdirSync(dirname(target), { recursive: true })
    copyFileSync(join(web, file), target)
  }
  for (const path of old) {
    if (!assets.includes(path)) unlinkSync(join(site, path))
  }
}

function checkRelease(assets) {
  for (const file of [...pages, ...assets]) {
    assert.ok(read(site, file).equals(read(web, file)), '发布文件与构建产物不一致 ' + file)
  }
  console.log('两个发布入口和共享资源均与在线构建一致')
}

const mode = process.argv[2]
assert.ok(['--web', '--offline', '--sync', '--check'].includes(mode), '无效的校验选项')
if (mode === '--offline') checkOffline()
else {
  const assets = checkWeb()
  if (mode !== '--web') {
    checkOffline()
    if (mode === '--sync') syncRelease(assets)
    checkRelease(assets)
  }
}
