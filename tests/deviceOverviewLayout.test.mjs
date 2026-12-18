import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const vue = require('vue'), { build } = require('esbuild')
const root = fileURLToPath(new URL('../', import.meta.url))

async function loadLayout() {
  const file = path.join(root, 'components/DeviceOverview/useDeviceOverviewLayout.ts')
  const result = await build({ stdin: { contents: `export * from ${JSON.stringify(file)}`, resolveDir: root, loader: 'ts' }, bundle: true, write: false, format: 'cjs', platform: 'node', packages: 'external' })
  const module = { exports: {} }
  Function('module', 'exports', 'require', result.outputFiles[0].text)(module, module.exports, require)
  return module.exports
}

test('saved personal coordinates are only read, while presentation choice stays scoped', async t => {
  const stored = new Map([['device-detail-dashboard-v1:scope:wide', '[{"i":"deviceDetailProperties"}]']])
  const original = globalThis.localStorage
  t.after(() => { if (original === undefined) delete globalThis.localStorage; else globalThis.localStorage = original })
  globalThis.localStorage = { getItem: key => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value), removeItem: key => stored.delete(key) }
  const { useDeviceOverviewLayout } = await loadLayout()
  const scope = vue.ref('scope'), storageKey = vue.ref('device-detail-dashboard-v1:scope:wide')
  let layout
  const app = vue.createRenderer({ createElement: () => ({}), createText: () => ({}), createComment: () => ({}), setText() {}, setElementText() {}, patchProp() {}, parentNode: () => null, nextSibling: () => null, remove() {}, insert() {} }).createApp({ setup() { layout = useDeviceOverviewLayout(scope, storageKey); return () => null } })
  app.mount({}); await vue.nextTick()
  assert.equal(layout.hasPersonalLayout.value, true)
  assert.equal(layout.presentation.value, 'personal', 'an existing legacy layout remains the initial view')
  layout.setPresentation('personal')
  assert.equal(stored.get(storageKey.value), '[{"i":"deviceDetailProperties"}]', 'the legacy coordinates are never rewritten')
  assert.equal(stored.get('device-overview-presentation-v1:scope'), 'personal')
  scope.value = 'other'; storageKey.value = 'device-detail-dashboard-v1:other:wide'; await vue.nextTick()
  assert.equal(layout.hasPersonalLayout.value, false)
  assert.equal(layout.presentation.value, 'recommended')
  stored.set(storageKey.value, '[]')
  layout.syncCustomLayoutFlag()
  assert.equal(layout.hasPersonalLayout.value, true)
  layout.resetLayout()
  assert.equal(layout.hasPersonalLayout.value, false)
  assert.equal(layout.layoutRevision.value, 1)
  assert.equal(stored.has('device-detail-dashboard-v1:scope:wide'), true)
  app.unmount()
})
