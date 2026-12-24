import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { basename } from 'node:path'
import test from 'node:test'
import { loadModelBuffers } from '../src/model/buffers.ts'

test('网格与肌束并行加载，共用取消信号，按索引长度读取原始字节', async t => {
  const pending = new Map()
  const { signal } = new AbortController()
  t.mock.method(globalThis, 'fetch', (url, options) => {
    assert.equal(options.signal, signal)
    return new Promise(resolve => pending.set(basename(url.pathname), () => resolve(new Response(readFileSync(url)))))
  })
  const loading = loadModelBuffers(signal)
  assert.deepEqual([...pending.keys()].sort(), ['bundles.bin', 'geometry.bin'])
  pending.get('bundles.bin')()
  pending.get('geometry.bin')()
  const { vertices, fibers } = await loading
  assert.ok(readFileSync(new URL('../src/assets/models/geometry.bin', import.meta.url)).equals(Buffer.from(vertices)))
  assert.ok(readFileSync(new URL('../src/assets/models/bundles.bin', import.meta.url)).equals(Buffer.from(fibers)))
})

test('模型文件不存在时报告对应文件和 HTTP 状态', async t => {
  t.mock.method(globalThis, 'fetch', async url => url.pathname.endsWith('geometry.bin')
    ? new Response(null, { status: 404 }) : new Response(readFileSync(url)))
  await assert.rejects(loadModelBuffers(new AbortController().signal), /网格读取失败.*HTTP 404/)
})

test('拒绝以 200 返回的首页和截断的肌束数据', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response('<!doctype html>'))
  await assert.rejects(loadModelBuffers(new AbortController().signal), /网格长度与索引不符/)
  globalThis.fetch.mock.mockImplementation(async url => {
    const data = readFileSync(url)
    return new Response(url.pathname.endsWith('bundles.bin') ? data.subarray(0, -1) : data)
  })
  await assert.rejects(loadModelBuffers(new AbortController().signal), /肌束长度与索引不符/)
})

test('卸载时可以中止两份模型的网络请求', async t => {
  const controller = new AbortController()
  let cancelled = 0
  t.mock.method(globalThis, 'fetch', (_, { signal }) => new Promise((_, reject) => {
    signal.addEventListener('abort', () => {
      cancelled++
      reject(signal.reason)
    })
  }))
  const loading = loadModelBuffers(controller.signal)
  controller.abort()
  await assert.rejects(loading, { name: 'AbortError' })
  assert.equal(cancelled, 2)
})
