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

const { buildIotDeviceDetailPath, buildIotDeviceListPath, getIotDeviceListMenuCode, getIotRouteDeviceId, currentDeviceDocumentsTab, resolveDeviceDetailBackMenuCode, stripDeviceDetailQuery } = module.exports

test('独立业务详情识别设备ID，离开到接入页或产品页立即清空', () => {
  const route = { path: '/resources/video/devices/Detail/camera', params: { id: 'camera' },
    meta: { deviceList: { menuCode: 'video/devices', path: '/resources/video/devices', type: 'video' } } }
  assert.equal(getIotRouteDeviceId(route), 'camera')
  for (const path of ['/resources/video/devices', '/resources/video/devices/save/camera', '/device/Product/Detail/camera']) {
    assert.equal(getIotRouteDeviceId({ ...route, path }), '')
  }
  assert.equal(getIotRouteDeviceId({ params: { id: 'old-device' }, matched: [{ name: 'iot-user-device-list/Detail' }] }), 'old-device')
})

test('独立业务路由保留详情和返回上下文，查询参数不能更改菜单归属', () => {
  const route = { path: '/resources/video/devices/Detail/camera',
    meta: { deviceList: { menuCode: 'video/devices', path: '/resources/video/devices', type: 'video' } },
    query: { type: 'device', menuCode: 'iot-user-device-list', path: '//elsewhere' } }
  assert.equal(getIotDeviceListMenuCode(route), 'video/devices')
  assert.equal(buildIotDeviceListPath('project', route), '/resources/video/devices')
  assert.equal(buildIotDeviceDetailPath('project', 'camera/1', undefined, route), '/resources/video/devices/Detail/camera%2F1')
  assert.equal(getIotDeviceListMenuCode({ meta: { deviceList: { menuCode: 'x', path: '//elsewhere' } } }), 'iot-user-device-list')
})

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

test('设备接入仅复用已载入且同项目的产品详情，忽略链接参数与同名对象', () => {
  const resolve = module.exports.resolveOnboardingProductId
  const product = { id: 'p1', state: 1 }
  const from = { name: 'device/Product/Detail', params: { id: product.id, projectId: 'project' } }
  assert.equal(resolve(from, 'project', product), product.id)
  assert.equal(resolve({ ...from, name: 'iot-user/device/Product/Detail' }, 'project', product), product.id)
  assert.equal(resolve({ ...from, params: { id: product.id } }, 'doraemon', product), product.id)
  assert.equal(resolve({ ...from, query: { productId: 'other' } }, 'project', product), product.id)
  for (const route of [undefined, { ...from, name: 'device/Instance/Detail' },
    { ...from, params: { projectId: 'project' }, query: { productId: product.id } },
    { ...from, params: { id: ['p1'], projectId: 'project' } },
    { ...from, query: { projectId: 'other' } }]) {
    assert.equal(resolve(route, 'project', product), undefined)
  }
  assert.equal(resolve(from, 'other', product), undefined)
  assert.equal(resolve(from, 'project', { ...product, id: 'p2' }), undefined)
  assert.equal(resolve(from, 'project', { ...product, state: 0 }), undefined)
})
