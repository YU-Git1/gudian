import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import test from 'node:test'

test('Windows 启动器能从其他工作目录预览中文路径中的 dist，缺文件时给出提示', {
  skip: process.platform !== 'win32',
}, t => {
  const root = resolve(tmpdir())
  const temp = mkdtempSync(join(root, 'gudian-launcher-'))
  t.after(() => {
    assert.equal(dirname(resolve(temp)), root)
    assert.match(basename(temp), /^gudian-launcher-\w{6}$/)
    rmSync(temp, { recursive: true, force: true, maxRetries: 3 })
  })
  const site = join(temp, '骨点 预览')
  const launcher = join(site, '启动骨点.cmd')
  mkdirSync(site)
  copyFileSync(new URL('../启动骨点.cmd', import.meta.url), launcher)

  function run() {
    const result = spawnSync(process.env.ComSpec, ['/d', '/s', '/c', '""' + launcher + '""'], {
      cwd: temp, windowsHide: true, windowsVerbatimArguments: true, timeout: 10000,
      encoding: 'utf8', input: '\r\n',
    })
    assert.ifError(result.error)
    assert.equal(result.stderr, '')
    return result
  }

  const missingVite = run()
  assert.equal(missingVite.status, 1)
  assert.match(missingVite.stdout, /缺少项目依赖.*npm ci/)

  // 只记录启动参数，不占用真实端口，也不在单元测试中拉起浏览器。
  const bin = join(site, 'node_modules/vite/bin')
  mkdirSync(bin, { recursive: true })
  writeFileSync(join(bin, 'vite.js'), 'console.log(process.argv.slice(2).join(" "))')
  const missingDist = run()
  assert.equal(missingDist.status, 1)
  assert.match(missingDist.stdout, /未找到完整的 dist.*npm run build/)

  mkdirSync(join(site, 'dist/assets'), { recursive: true })
  writeFileSync(join(site, 'dist/index.html'), '<!doctype html>')
  const launched = run()
  assert.equal(launched.status, 0)
  assert.match(launched.stdout, /preview --host 127\.0\.0\.1 --open/)
})
