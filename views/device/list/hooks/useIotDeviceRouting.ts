import type { IotRiskKind } from '../types'
import { getProjectIdFromLocation } from '@jetlinks-web-core/utils/project-runtime'

const encodePathSegment = (value: string) => encodeURIComponent(value)

type IotRouteLike = {
  name?: unknown
  path?: string
  params?: Record<string, unknown>
  query?: Record<string, unknown>
  meta?: Record<string, unknown>
  matched?: Array<{ name?: unknown }>
}

/** 业务模块通过已注册路由声明列表上下文；查询参数不能覆盖菜单或返回地址。 */
export function getDeviceListRouteContext(route?: IotRouteLike) {
  const context = route?.meta?.deviceList as { menuCode?: unknown; path?: unknown; type?: unknown } | undefined
  if (!context || typeof context.menuCode !== 'string' || !context.menuCode.trim()
    || typeof context.path !== 'string' || !context.path.startsWith('/') || context.path.startsWith('//')) return undefined
  return { menuCode: context.menuCode, path: context.path, type: context.type }
}

/** 仅设备详情路由消费设备 ID，离开到同样带 :id 的产品或编辑页时清空。 */
export function getIotRouteDeviceId(route: IotRouteLike) {
  const context = getDeviceListRouteContext(route)
  const matched = context
    ? route.path?.startsWith(`${context.path}/Detail/`)
    : route.matched?.some(record => ['iot-user-device-list/Detail', 'iot-user/device/list/Detail'].includes(String(record.name || '')))
  return matched ? String(route.params?.deviceId ?? route.params?.id ?? '') : ''
}

const firstRouteValue = (value: unknown) => Array.isArray(value) ? value[0] : value

/** 物联应用的设备列表仅承载普通设备，不展示资源中心的设备类型切换。 */
export function isIotDeviceListEntry(route?: IotRouteLike) {
  return route?.path?.startsWith('/iot-center/') ?? false
}

// 设备页同时挂在运营端和项目态菜单下，跳转时必须沿用当前路由上下文。
const isProjectIotRoute = (route?: IotRouteLike) => {
  if (!route) return true

  const routeName = firstRouteValue(route.name)
  if (typeof routeName === 'string' && routeName.startsWith('project/iot')) return true
  if (typeof route.path === 'string' && route.path.startsWith('/project/')) return true

  return firstRouteValue(route.params?.projectId) != null
}

export function resolveIotProjectId(route: IotRouteLike, fallback = 'doraemon') {
  const value = firstRouteValue(route.params?.projectId ?? route.query?.projectId)
  if (value != null && value !== '') return String(value)
  return getProjectIdFromLocation() || fallback
}

/** 仅从当前产品详情继承已加载的产品，不消费链接或对话附带的产品参数。 */
export function resolveOnboardingProductId(
  from: IotRouteLike | undefined,
  projectId: string,
  product: { id: string; state: number },
) {
  if (!from || !projectId || resolveIotProjectId(from) !== projectId) return
  if (from.name !== 'device/Product/Detail' && from.name !== 'iot-user/device/Product/Detail') return
  if (![from.params?.projectId, from.query?.projectId].every(value => value === undefined || value === projectId)) return
  const id = from.params?.id
  return typeof id === 'string' && id.trim() && id === product.id && product.state === 1 ? id : undefined
}

export function buildIotDeviceListPath(projectId: string, route?: IotRouteLike) {
  const context = getDeviceListRouteContext(route)
  if (context) return context.path
  // 资源中心根列表和隐藏的设备子菜单各自拥有详情子路由，跳转必须保留当前入口。
  return route?.path?.startsWith('/iot-center/')
    ? '/iot-center/device/list'
    : route?.path?.startsWith('/resources/devices/list/device')
      ? '/resources/devices/list/device'
      : '/resources/devices/list'
}

/** 返回当前设备列表入口对应的菜单 code，供父路由和菜单型跳转共享。 */
export function getIotDeviceListMenuCode(route?: IotRouteLike) {
  const context = getDeviceListRouteContext(route)
  if (context) return context.menuCode
  if (typeof route?.name === 'string' && route.name.split('/')[0] === 'iot-user-edge-node-list') return 'iot-user-edge-node-list'
  if (/^\/resources\/devices\/edge-nodes(?:\/|$)/.test(route?.path || '')) return 'iot-user-edge-node-list'
  return route?.path?.startsWith('/iot-center/') || route?.path?.startsWith('/resources/devices/list/device')
    ? 'iot-user/device/list'
    : 'iot-user-device-list'
}

const allowedDetailBackMenus = new Set([
  'iot-user-device-list',
  'iot-user/device/list',
  'iot-user-edge-node-list',
  'video/resources',
])

/** 仅允许回到受控的已知列表菜单，防止详情链接透传任意目标。 */
export function resolveDeviceDetailBackMenuCode(route?: IotRouteLike): string | undefined {
  const raw = firstRouteValue(route?.query?.from)
  return typeof raw === 'string' && allowedDetailBackMenus.has(raw) ? raw : undefined
}

/** 清理详情页内部参数，返回来源列表时保留筛选与范围条件。 */
export function stripDeviceDetailQuery(query: Record<string, unknown> = {}): Record<string, unknown> {
  const { tab: _tab, sub: _sub, from: _from, ...rest } = query
  return rest
}

export function buildIotDeviceDetailPath(
  projectId: string,
  deviceId: string,
  query?: Record<string, string | undefined>,
  route?: IotRouteLike,
) {
  const search = new URLSearchParams()
  Object.entries(query ?? {}).forEach(([key, value]) => {
    if (value) search.set(key, value)
  })
  const searchText = search.toString()
  return `${buildIotDeviceListPath(projectId, route)}/Detail/${encodePathSegment(deviceId)}${searchText ? `?${searchText}` : ''}`
}

export function buildIotDeviceDiagnosisPath(projectId: string, deviceId: string, route?: IotRouteLike) {
  return buildIotDeviceDetailPath(projectId, deviceId, { tab: 'advanced', sub: 'health' }, route)
}

/** Switch tabs only on the detail route for this device; list and other-device entries need a fresh navigation. */
export function currentDeviceDocumentsTab(route: IotRouteLike, deviceId: string) {
  if (!deviceId) return undefined
  if (route.name === 'iot-user-edge-node-list/GatewayDetail') {
    return firstRouteValue(route.params?.gatewayId) === deviceId ? 'documents' : undefined
  }
  if (firstRouteValue(route.params?.deviceId ?? route.params?.id) !== deviceId) return undefined
  if (route.path?.toLowerCase().includes('/device/instance/detail')) return 'DeviceDocument'
  if (route.name === 'iot-user-device-list/Detail' || route.name === 'iot-user/device/list/Detail' || getIotRouteDeviceId(route)) return 'documents'
}

export function buildIotDeviceHealthPath(projectId: string, deviceId?: string, todoId?: string, route?: IotRouteLike) {
  const query = new URLSearchParams()
  if (deviceId) query.set('deviceId', deviceId)
  if (todoId) query.set('todoId', todoId)
  const searchText = query.toString()
  const basePath = isProjectIotRoute(route)
    ? `/project/${encodePathSegment(projectId)}/iot-user/health`
    : '/iot-user/device/health'

  return `${basePath}${searchText ? `?${searchText}` : ''}`
}

export function buildIotDeviceOverviewPath(projectId: string, anomalyKind: IotRiskKind | 'all' = 'all') {
  const path = buildIotDeviceListPath(projectId)
  if (anomalyKind === 'all') return path
  return `${path}?anomalyKind=${encodeURIComponent(anomalyKind)}`
}

export function parseIotAnomalyKind(value: unknown): IotRiskKind | 'all' {
  if (value === 'data-deviation' || value === 'offline-frequent' || value === 'fault-code') {
    return value
  }
  return 'all'
}

export function mapIotHealthSegmentToAnomalyKind(value: unknown): IotRiskKind | 'all' {
  switch (value) {
    case 'deviation':
      return 'data-deviation'
    case 'offlineFrequent':
      return 'offline-frequent'
    case 'fault':
      return 'fault-code'
    default:
      return 'all'
  }
}
