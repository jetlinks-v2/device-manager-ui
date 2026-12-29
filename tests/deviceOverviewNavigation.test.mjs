import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const { build } = require('esbuild'), vue = require('vue')
const root = fileURLToPath(new URL('../', import.meta.url))
const hook = path.join(root, 'visDashboard/DeviceDetail/hooks/useOverviewConfiguration.ts')

async function load() {
  const result = await build({ stdin: { contents: `export * from ${JSON.stringify(hook)}`, resolveDir: root, loader: 'ts' }, bundle: true, write: false, format: 'cjs', platform: 'node', packages: 'external', tsconfigRaw: { compilerOptions: {} },
    plugins: [{ name: 'overview-navigation', setup(api) {
      api.onResolve({ filter: /^vue-router$/ }, () => ({ path: 'router', namespace: 'fixture' }))
      api.onResolve({ filter: /^@jetlinks-web-core\/store\/menu$/ }, () => ({ path: 'menu', namespace: 'fixture' }))
      api.onResolve({ filter: /useIotDeviceRouting$/ }, () => ({ path: 'routing', namespace: 'fixture' }))
      api.onLoad({ filter: /.*/, namespace: 'fixture' }, args => ({ loader: 'js', contents: args.path === 'router'
        ? 'export const useRoute=()=>context.route;export const useRouter=()=>context.router'
        : args.path === 'menu' ? 'export const useMenuStore=()=>context.menu'
        : `export const resolveIotProjectId=route=>route.query.projectId;export const buildIotDeviceDetailPath=(project,id,query)=>JSON.stringify({project,id,query})` }))
    }}] })
  const module = { exports: {} }
  Function('module', 'exports', 'require', 'context', result.outputFiles[0].text)(module, module.exports, require, globalThis.context)
  return module.exports
}

test('overview navigation uses the current device and stays inert in preview', async () => {
  const pushed = []
  globalThis.context = { route: { query: { projectId: 'project-a' } }, router: { push: value => pushed.push(JSON.parse(value)) }, menu: { hasMenu: () => true } }
  const { useOverviewConfiguration } = await load()
  const deviceId = vue.ref('device-a'), preview = vue.ref(false)
  const actions = useOverviewConfiguration(deviceId, preview)
  actions.openProperties()
  assert.deepEqual(pushed.pop(), { project: 'project-a', id: 'device-a', query: { tab: 'data' } })
  deviceId.value = 'device-b'
  actions.openAlarms()
  assert.deepEqual(pushed.pop(), { project: 'project-a', id: 'device-b', query: { tab: 'alarm' } })
  actions.openMetrics()
  assert.deepEqual(pushed.pop(), { project: 'project-a', id: 'device-b', query: { tab: 'metrics' } })
  preview.value = true
  actions.openProperties(); actions.openAlarms(); actions.openMetrics(); actions.configureProperties()
  assert.equal(pushed.length, 0)
})
