import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import vm from 'node:vm'
import { transform } from 'esbuild'

const sourcePath = new URL('../views/device/list/hooks/useIotDeviceRouting.ts', import.meta.url)
const source = (await readFile(sourcePath, 'utf8')).replace(
  "import { getProjectIdFromLocation } from '@jetlinks-web-core/utils/project-runtime'",
  "const getProjectIdFromLocation = () => ''",
)
const { code } = await transform(source, { loader: 'ts', format: 'cjs' })
const module = { exports: {} }
vm.runInNewContext(code, { module, exports: module.exports, URLSearchParams })

const {
  buildIotDeviceDetailPath,
  currentDeviceDocumentsTab,
  resolveDeviceDetailBackMenuCode,
  stripDeviceDetailQuery,
} = module.exports

test('keeps the resource-center device-list entry when opening a detail page', () => {
  assert.equal(
    buildIotDeviceDetailPath('project-1', 'device/1', undefined, { path: '/resources/devices/list' }),
    '/resources/devices/list/Detail/device%2F1',
  )
})

test('keeps the hidden device submenu when it is the active entry', () => {
  assert.equal(
    buildIotDeviceDetailPath('project-1', 'device-1', undefined, { path: '/resources/devices/list/device' }),
    '/resources/devices/list/device/Detail/device-1',
  )
})

test('switches to documents inside the same gateway or device detail, not another device', () => {
  const gateway = { name: 'iot-user-edge-node-list/GatewayDetail', params: { gatewayId: 'gateway-1' } }
  assert.equal(currentDeviceDocumentsTab(gateway, 'gateway-1'), 'documents')
  assert.equal(currentDeviceDocumentsTab(gateway, 'device-1'), undefined)
  for (const name of ['iot-user-device-list/Detail', 'iot-user/device/list/Detail']) {
    assert.equal(currentDeviceDocumentsTab({ name, params: { id: 'device-1' } }, 'device-1'), 'documents')
  }
  assert.equal(currentDeviceDocumentsTab({ path: '/device/instance/detail/device-1', params: { id: 'device-1' } }, 'device-1'), 'DeviceDocument')
  assert.equal(currentDeviceDocumentsTab({ name: 'iot-user-device-list', params: { id: 'device-1' } }, 'device-1'), undefined)
})

test('详情返回来源白名单校验并剥离详情内部 query 参数', () => {
  for (const from of ['iot-user-device-list', 'iot-user/device/list', 'iot-user-edge-node-list', 'video/resources']) {
    assert.equal(resolveDeviceDetailBackMenuCode({ query: { from } }), from)
  }
  for (const invalid of [undefined, '', 'https://evil.example', 'system/User', ['unknown']]) {
    assert.equal(resolveDeviceDetailBackMenuCode({ query: { from: invalid } }), undefined)
  }
  assert.deepEqual(
    { ...stripDeviceDetailQuery({ tab: 'channels', sub: 'connection', from: 'iot-user-device-list', q: 'cam', status: 'online', type: 'video' }) },
    { q: 'cam', status: 'online', type: 'video' },
  )
})
