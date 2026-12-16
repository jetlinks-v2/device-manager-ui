import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { transformSync } from 'esbuild'

const root = resolve(import.meta.dirname, '..'), trace = 'abcdef0123456789abcdef0123456789'
function harness() {
  const calls = [], replies = []
  const request = Object.fromEntries(['get', 'post'].map(method => [method, (...args) => { calls.push({ method, args }); return Promise.resolve(replies.shift()) }]))
  const modules = new Map()
  function load(file) {
    if (modules.has(file)) return modules.get(file)
    const module = { exports: {} }, { code } = transformSync(readFileSync(resolve(root, file), 'utf8'), { loader: 'ts', format: 'cjs' })
    new Function('require', 'module', 'exports', code)(id => {
      if (id === '../instance') return load('api/instance.ts')
      if (id === '@jetlinks-web/core') return { request }
      return {}
    }, module, module.exports)
    modules.set(file, module.exports); return module.exports
  }
  return { api: load('api/link/traceHistory.ts'), calls, replies }
}
const saved = overrides => ({ type: 'data', traceId: trace, spanId: 'one', parentSpanId: 'root', operation: 'INVITE',
  startTime: 1797400000000, endTime: 1797400000015, startTimeNano: 1797400000000000000, endTimeNano: 1797400000015000000,
  detail: { attrs: { 'sip.status': 400 }, events: [{ name: 'exception', attributes: { 'exception.message': 'timeout' } }] }, ...overrides })

test('history reuses the scoped endpoint and exact query with cancellable same-node proxy transport', async () => {
  const h = harness(), controller = new AbortController()
  h.replies.push({ status: 200, result: { data: [saved()], total: 1 } })
  const result = await h.api.queryTraceHistory('device /?#', trace, 2, controller.signal, 'edge /?#')
  assert.equal(h.calls[0].method, 'post')
  assert.equal(h.calls[0].args[0], '/edge/device/edge%20%2F%3F%23/_/device/debug/log/device%20%2F%3F%23/_query')
  assert.deepEqual(h.calls[0].args[1].terms, [{ column: 'traceId', termType: 'eq', value: trace }, { column: 'type', termType: 'eq', value: 'data' }])
  assert.equal(h.calls[0].args[1].pageIndex, 2)
  assert.equal(h.calls[0].args[2].signal, controller.signal)
  assert.equal(result.spans[0].edgeSource.thingId, 'edge /?#')
  assert.equal(result.spans[0].name, 'INVITE')
  assert.equal(result.spans[0].startWithNanos, '1797400000000000000')
  assert.deepEqual(result.spans[0].events, saved().detail.events)
})

test('malformed, failed or mismatched historical responses cannot be displayed as evidence', async () => {
  for (const reply of [
    { success: false, status: 403, result: { data: [], total: 0 } },
    { status: 200, result: { data: [saved({ traceId: 'other' })], total: 1 } },
    { status: 200, result: { data: [saved({ type: 'log' })], total: 1 } },
    { status: 200, result: { data: [saved({ spanId: '' })], total: 1 } },
    { status: 200, result: { data: [], total: '1' } },
  ]) {
    const h = harness(); h.replies.push(reply)
    await assert.rejects(h.api.queryTraceHistory('device', trace, 0, new AbortController().signal))
  }
})

test('history preserves exact textual nanos and parses saved detail while config only reports current saving', async () => {
  const h = harness(), signal = new AbortController().signal
  h.replies.push({ status: 200, result: { data: [saved({ startTimeNano: '1797400000000000001', detail: JSON.stringify(saved().detail) })], total: 1 } })
  const result = await h.api.queryTraceHistory('device', trace, 0, signal)
  assert.equal(result.spans[0].startWithNanos, '1797400000000000001')
  assert.equal(result.spans[0].attributes['sip.status'], 400)
  h.replies.push({ status: 200, result: { enabled: true, deviceEnabled: false } })
  assert.equal(await h.api.traceHistorySavingEnabled('device', signal), false)
  assert.equal(h.calls.at(-1).method, 'get')
  assert.equal(h.calls.at(-1).args[0], '/device/debug/log/device/config')
})
