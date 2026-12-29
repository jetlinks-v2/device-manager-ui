import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { transformSync } from 'esbuild'

function fixture(failure) {
  const calls = [], sample = { complete: true, sampledAt: 10, connections: [] }, module = { exports: {} }
  const source = readFileSync(new URL('../api/deviceConnection.ts', import.meta.url), 'utf8')
  const imports = {
    '@jetlinks-web/core': { request: { get: async url => { calls.push(['sessions', url]); return { status: 200, result: [{ deviceId: 'a/b' }] } } } },
    '@jetlinks-web-core/object-capability/api': { objectCapabilitiesApi: () => ({ properties: async (...args) => {
      calls.push(['observation', ...args]); if (failure) throw failure
      return [{ property: '$connectionObservation', value: sample }]
    } }) },
  }
  new Function('require', 'module', 'exports', transformSync(source, { loader: 'ts', format: 'cjs' }).code)(id => imports[id], module, module.exports)
  return { ...module.exports, calls, sample }
}

test('device snapshot reads the declared platform observation while retaining session details', async () => {
  const f = fixture(), snapshot = await f.queryDeviceConnectionSnapshot_api('a/b')
  assert.equal(snapshot.observation, f.sample)
  assert.equal(snapshot.result[0].deviceId, 'a/b')
  assert.deepEqual(f.calls, [['sessions', '/device/instance/a%2Fb/sessions'],
    ['observation', { type: 'device', id: 'a/b' }, 'device-data', ['$connectionObservation']]])
})

test('unsupported observation keeps legacy details, permission and server failures remain errors', async () => {
  for (const status of [404, 501]) {
    const f = fixture({ status }), snapshot = await f.queryDeviceConnectionSnapshot_api('a')
    assert.equal(snapshot.observation, undefined)
    assert.ok(snapshot.result.length)
  }
  for (const status of [401, 403, 500]) {
    const failure = { status }, f = fixture(failure)
    await assert.rejects(f.queryDeviceConnectionSnapshot_api('a'), error => error === failure)
  }
})
