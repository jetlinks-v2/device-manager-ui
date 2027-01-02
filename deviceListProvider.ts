import type { Component } from 'vue'
import type { RouteLocationRaw } from 'vue-router'
import type { DeviceQueryTerm } from './api/device'
import type { IotDevice } from './views/device/list/types'

export type UnifiedDevice = IotDevice & {
  category: string
  channelNumber?: number
  networkAddress?: string
  createdAt?: string
  directoryCursor?: string
  lastReportTime?: number | null
}
export type DeviceCreateEntry = {
  label: () => string
  permission?: string
} & (
  | { component: Component; route?: never }
  | { route: string; params?: Record<string, string>; component?: never }
  | { drawer: DeviceCreateDrawerOptions; component?: never; route?: never }
)

/** 通用新增设备抽屉的受限产品来源；由分类 Provider 声明，设备模块负责实际渲染。 */
export type DeviceCreateDrawerOptions = {
  /** 产品接入方式白名单，会作为产品查询的固定条件，不能被页面筛选移除。 */
  accessProviders?: string[]
  /** 不探测或展示设备库，只允许从当前环境的产品创建。 */
  productOnly?: boolean
  /** 来自当前页面的预选意图在取回候选及进入下一步时仍须有效。 */
  canPreselectProduct?: (productId: string) => boolean
}
/** 各模块提供分类及详情/编辑入口，列表、分页和范围统计统一由宿主管理。 */
export interface DeviceListProvider {
  id: string
  label: () => string
  order: number
  menuCode: string
  /** 查询后端是否支持此设备类型；确认支持前不展示入口或查询分类统计。 */
  isSupported?: () => Promise<boolean>
  /** 可选的接入通道能力；确认支持前隐藏通道列，未声明时沿用原有列规则。 */
  isChannelSupported?: () => Promise<boolean>
  terms: () => DeviceQueryTerm[]
  matches: (device: IotDevice) => boolean
  /** 弹窗遵循 open / update:open / saved；路由入口复用原新增页，返回时重载列表。 */
  create?: DeviceCreateEntry
  /** 列表引导宿主接收 active/request/projectId，发出 refresh；request 递增代表用户主动接入，忽略自动提示偏好。 */
  listGuide?: Component
  /** 详情是当前列表的子路由时，由 Provider 返回保留入口上下文的目标地址。 */
  detailPath?: (device: UnifiedDevice) => RouteLocationRaw
  detailRoute?: string
  detailParam?: string
  detailComponent?: Component
  detailProps?: (device: UnifiedDevice) => Record<string, unknown>
  /** 保留统一详情头部，按真实设备替换下方内容；内容组件接收 deviceId 并管理自身页签。 */
  detailContent?: { component: Component; props?: (device: IotDevice) => Record<string, unknown> }
  editComponent?: Component
  editRoute?: string
  batchComponent?: Component
  /** 补充查询沿宿主 signal 取消，离开可见范围后不继续发起后续请求。 */
  enrich?: (devices: UnifiedDevice[], signal?: AbortSignal) => Promise<UnifiedDevice[]>
  remove?: (device: UnifiedDevice) => Promise<unknown>
  canDelete?: (device: UnifiedDevice) => boolean
}

const edgeAccessProviders = ['agent-device-gateway', 'agent-media-device-gateway']

export const getProductDeviceListMenuCode = (accessProvider?: string) =>
  accessProvider && edgeAccessProviders.includes(accessProvider) ? 'iot-user-edge-node-list' : 'iot-user-device-list'

/** 资源中心设备列表展示全部有权限设备（含普通设备、视频设备与边缘网关），不再按接入方式排除。 */
export function getDeviceListScopeTerms(): DeviceQueryTerm[] {
  return []
}

/** 物联设备范围排除边缘及视频接入，与概览物联统计使用同一产品查询契约。 */
export function getIotDeviceScopeTerms(): DeviceQueryTerm[] {
  const excluded = [...edgeAccessProviders, 'official-edge-gateway', 'fixed-media', 'gb28181-2016', 'media-plugin', 'onvif']
  return [{ column: 'productId$product-info', value: `accessProvider nin (${excluded.join(',')})` }]
}
