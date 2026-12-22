import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import * as vue from 'vue'
import { createComponentLoader, flush } from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'

// 摘要字段、编辑入口、复制和跳转由 deviceDetailHost 挂载真实头部及详情 Hook 验证。
test('parent lookup discards a late previous binding and follows the parent provider route', async t => {
  const pending = new Map(), navigated = []
  const load = createComponentLoader({
    'vue-router': { useRoute: () => ({ params:{}, query:{} }), useRouter: () => ({ push: path => navigated.push(path) }) },
    '@jetlinks-web-core/store': { useMenuStore: () => ({ jumpPage() { throw Error('Unexpected fallback route') } }) },
    '@device-manager-ui/api/instance': { detail: id => new Promise(resolve => pending.set(id, resolve)) },
    '../services/adapters/iotDeviceApiAdapter': { mapApiDevice: value => value },
    './useIotDeviceRouting': { resolveIotProjectId: () => 'project', buildIotDeviceDetailPath: () => { throw Error('Unexpected generic route') } },
    './useDeviceListProvider': { useDeviceListProvider: current => vue.computed(() => current.value ? { id:'gateway', detailPath: device => `/gateways/${device.id}` } : undefined) },
  })
  const { useIotDeviceParentLink } = load('../../modules/device-manager-ui/views/device/list/hooks/useIotDeviceParentLink.ts')
  const scope = vue.effectScope(), device = vue.ref({ id:'child', deviceTypeValue:'childrenDevice', parentId:'old' })
  const link = scope.run(() => useIotDeviceParentLink(device))
  t.after(() => scope.stop())
  device.value = { ...device.value, parentId:'current' }; await flush()
  pending.get('old')({ result:{ id:'old', name:'Stale parent' } }); await flush()
  assert.equal(link.parentDeviceName.value,'current')
  pending.get('current')({ result:{ id:'current', name:'Current parent' } }); await flush()
  assert.equal(link.parentDeviceName.value,'Current parent')
  await link.openParentDevice()
  assert.deepEqual(navigated,['/gateways/current'])
  device.value = { id:'ordinary', deviceTypeValue:'device' }; await flush()
  await link.openParentDevice()
  assert.deepEqual(navigated,['/gateways/current'])
})

test('device detail displays denied header actions as permission buttons without enabling their confirmations', async () => {
  const actions = await readFile(new URL('../views/device/list/components/device-detail/DeviceDetailActions.vue', import.meta.url), 'utf8')
  for (const permission of ['update', 'action', 'delete']) {
    assert.match(actions, new RegExp(`<j-permission-button\\b[^>]*:hasPermission="permissions\\.${permission}"`))
  }
  assert.doesNotMatch(actions, /v-if="permissions\./)
  assert.match(actions, /<a-popconfirm\b[^>]*:disabled="!permissions\.action \|\| !!busyAction"/)
  assert.match(actions, /<a-popconfirm\b[^>]*:disabled="!permissions\.delete \|\| !disabled \|\| !!busyAction"/)
})
