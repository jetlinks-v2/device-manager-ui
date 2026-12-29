import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import ts from 'typescript'
import * as vue from 'vue'

function load(path, imports) {
  const source = readFileSync(new URL(path, import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const exports = {}
  new Function('require', 'exports', outputText)(id => {
    assert.ok(id in imports, `Missing fixture for ${id}`)
    return imports[id]
  }, exports)
  return exports
}

const tabRoot = '../views/device/list/hooks/'
const tabRules = load(`${tabRoot}deviceDetailTabs.ts`, {})
const settle = () => new Promise(setImmediate)

function fixture(t) {
  const lifetime = vue.effectScope(), requests = [], user = vue.reactive({ userInfo: { id: 'user-a' } })
  const api = vue.ref('/api')
  t.after(() => lifetime.stop())
  const support = load('../hooks/useMetricSupport.ts', {
    vue, 'vue-router': { useRoute: () => ({ fullPath: '/' }) },
    '@jetlinks-web-core/api/commandSupports': {
      hasCommandSupport: id => new Promise((resolve, reject) => requests.push({ id, resolve, reject })),
    },
    '@jetlinks-web-core/store/user': { useUserStore: () => user },
    '@jetlinks-web-core/utils/request-context': { getRequestBaseApi: () => api.value },
  })
  const mount = (enabled) => lifetime.run(() => support.useMetricSupport(enabled))
  return { lifetime, support, mount, user, api, requests }
}

test('device tabs and overview share the same probe and a metric deep link falls back without commands', async t => {
  const { lifetime, support, mount, requests } = fixture(t)
  const providers = Object.fromEntries(['metrics', 'channels'].map(key => [key, { key, matches: () => true }]))
  const { useDeviceDetailTabs } = load(`${tabRoot}useDeviceDetailTabs.ts`, {
    vue, '@device-manager-ui/hooks/useMetricSupport': support, './deviceDetailTabs': tabRules,
    '@jetlinks-web-core/store': { useMenuStore: () => ({ hasMenu: () => true }) },
    '@jetlinks-web-core/utils/module-registry': { moduleRegistry: {
      onChange: () => () => {}, getAllModuleIds: () => ['device'], getResource: () => providers,
    } },
  })
  const tabs = lifetime.run(() => useDeviceDetailTabs(vue.ref({ id: 'device' })))
  const overview = mount()
  assert.deepEqual(requests.map(({ id }) => id), ['ruleService:metricConfig'])
  assert.deepEqual(tabs.value.map(tab => tab.key), ['channels'])
  requests[0].resolve(false)
  await settle()
  assert.equal(overview.value, false)
  assert.equal(tabRules.normalizeDeviceDetailTab('metrics', tabs.value), 'overview')
  assert.equal(tabRules.normalizeDeviceDetailTab('channels', tabs.value), 'channels')
})

test('a failed probe is retryable and late results cannot enable another account or API', async t => {
  const { mount, user, api, requests } = fixture(t)
  const first = mount()
  requests[0].reject(new Error('offline'))
  await settle()
  assert.equal(first.value, false)
  const next = mount()
  assert.equal(requests.length, 2)
  user.userInfo.id = 'user-b'
  api.value = '/other-api'
  assert.equal(requests.length, 4)
  requests[1].resolve(true)
  requests[2].resolve(true)
  await settle()
  assert.equal(first.value, false)
  assert.equal(next.value, false)
  requests[3].resolve(true)
  await settle()
  assert.equal(first.value, true)
  assert.equal(next.value, true)
})
