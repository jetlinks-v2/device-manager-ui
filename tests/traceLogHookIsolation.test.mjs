import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { transformSync } from 'esbuild'

const require = createRequire(import.meta.url)
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

function harness() {
  const cache = new Map()
  const sockets = new Map()
  const disposal = []
  let randomIndex = 0
  function load(file) {
    if (cache.has(file)) return cache.get(file)
    const module = { exports: {} }
    const { code } = transformSync(readFileSync(file, 'utf8'), { loader: 'ts', format: 'cjs' })
    const localRequire = id => {
      if (id.startsWith('.')) {
        const resolved = resolve(dirname(file), id.endsWith('.ts') ? id : `${id}.ts`)
        return load(resolved)
      }
      if (id === 'vue') {
        return { ref: value => ({ value }), onScopeDispose: callback => disposal.push(callback) }
      }
      if (id === 'rxjs/operators') return { map: mapper => mapper }
      if (id === '@jetlinks-web/utils') return { randomString: () => `hook-trace-${++randomIndex}` }
      if (id === '@jetlinks-web/core') {
        return {
          wsClient: {
            getWebSocket: (idValue, topic) => {
              const socket = { id: idValue, topic, callback: undefined, unsubscribed: 0 }
              sockets.set(idValue, socket)
              return {
                pipe: mapper => ({
                  subscribe: callback => {
                    socket.callback = frame => callback(mapper(frame))
                    return { unsubscribe: () => { socket.unsubscribed++ } }
                  },
                }),
              }
            },
          },
        }
      }
      return require(id)
    }
    new Function('require', 'module', 'exports', 'requestAnimationFrame', 'cancelAnimationFrame', code)(
      localRequire,
      module,
      module.exports,
      callback => { setImmediate(callback); return 1 },
      () => {},
    )
    cache.set(file, module.exports)
    return module.exports
  }
  return { load, sockets, disposal }
}

const hookCases = [
  ['views/device/list/components/device-detail/useIotDeviceTraceLog.ts', 'useIotDeviceTraceLog', 'iot-device-debug-'],
  ['views/device/Instance/Detail/DeviceAccess/composables/useDeviceTraceLog.ts', 'useDeviceTraceLog', 'device-debug-'],
]

for (const [relative, hookName, socketPrefix] of hookCases) {
  test(`${hookName} keeps subscriptions isolated and releases its own socket`, async () => {
    const h = harness()
    const hook = h.load(resolve(root, relative))[hookName]
    const first = hook({ value: 'device-a' })
    const second = hook({ value: 'device-b' })
    first.subscribe()
    second.subscribe()
    const firstSocket = h.sockets.get(`${socketPrefix}device-a`)
    const secondSocket = h.sockets.get(`${socketPrefix}device-b`)
    assert.equal(firstSocket.topic, '/debug/device/device-a/trace')
    assert.equal(secondSocket.topic, '/debug/device/device-b/trace')

    firstSocket.callback({ payload: { traceId: 'trace-a', type: 'data', startTime: 1, detail: { attrs: { message: 'a' } } } })
    secondSocket.callback({ payload: { traceId: 'trace-b', type: 'data', startTime: 2, detail: { attrs: { message: 'b' } } } })
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(first.traceGroups.value.length, 1)
    assert.equal(first.traceGroups.value[0].traceId, 'trace-a')
    assert.equal(second.traceGroups.value.length, 1)
    assert.equal(second.traceGroups.value[0].traceId, 'trace-b')

    first.unsubscribe()
    second.unsubscribe()
    assert.equal(firstSocket.unsubscribed, 1)
    assert.equal(secondSocket.unsubscribed, 1)
  })
}

test('iot hook scope disposal releases its subscription without affecting another instance', () => {
  const h = harness()
  const hook = h.load(resolve(root, hookCases[0][0]))[hookCases[0][1]]
  const first = hook({ value: 'device-a' })
  const second = hook({ value: 'device-b' })
  first.subscribe()
  second.subscribe()
  const firstSocket = h.sockets.get('iot-device-debug-device-a')
  const secondSocket = h.sockets.get('iot-device-debug-device-b')
  assert.equal(h.disposal.length, 2)
  h.disposal[0]()
  assert.equal(firstSocket.unsubscribed, 1)
  assert.equal(secondSocket.unsubscribed, 0)
})

test('late frames after unsubscribe are ignored by the retired TraceLog session', async () => {
  const h = harness()
  const hook = h.load(resolve(root, hookCases[1][0]))[hookCases[1][1]]
  const session = hook({ value: 'device-a' })
  session.subscribe()
  const socket = h.sockets.get('device-debug-device-a')
  session.unsubscribe()
  socket.callback({ payload: { traceId: 'late', type: 'data', startTime: 1 } })
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(session.traceGroups.value.length, 0)
})
