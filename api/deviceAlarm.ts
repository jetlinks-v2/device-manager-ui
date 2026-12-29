// 设备告警 HTTP 契约。当前项目与登录态由请求层注入，仅市场资源和能力包沿用跨项目读取。
import { request } from '@jetlinks-web/core'
import type { ThingPropertyPreprocess } from '../views/device/alarm/types'

// 列表只有明确成功且行结构完整时才具备覆盖依据，错误响应不能伪装成无配置。
const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

function unwrapPreprocessList(response: unknown): ThingPropertyPreprocess[] {
  const result = isRecord(response) ? 'result' in response ? response.result : response.data : response
  if (!Array.isArray(result)
    || isRecord(response) && (response.success === false || Number(response.status) >= 400)
    || result.some(row => !isRecord(row) || typeof row.property !== 'string' || !row.property)) {
    throw new Error('PropertyRules.loadFailed')
  }
  return result
}

export const deviceAlarmApi = {
  queryDefaultAlarmLevels: () =>
    request.get('/alarm/config/default/level'),
  getProductDetail: (productId: string) =>
    request.get(`/device-product/${encodeURIComponent(productId)}`),
  queryProducts: (data: Record<string, unknown>) =>
    request.post('/device/product/_query', data),
  queryDevices: (data: Record<string, unknown>) =>
    request.post('/device-instance/_query', data),
  queryDeviceAlarmPage: (data: Record<string, unknown>) =>
    request.post('/message/preprocessor/device-alarm/_query', data),
  queryProductAlarmList: async (productId: string, data: Record<string, unknown>) =>
    unwrapPreprocessList(
      await request.post(`/message/preprocessor/product/${encodeURIComponent(productId)}/property/_list`, data),
    ),
  queryDeviceAlarmList: async (productId: string, deviceId: string, data: Record<string, unknown>) =>
    unwrapPreprocessList(
      await request.post(`/message/preprocessor/product/${encodeURIComponent(productId)}/${encodeURIComponent(deviceId)}/property/_list`, data),
    ),
  saveProductAlarm: (productId: string, propertyId: string, data: ThingPropertyPreprocess) =>
    request.put(`/message/preprocessor/product/${encodeURIComponent(productId)}/property/${encodeURIComponent(propertyId)}`, data),
  saveDeviceAlarm: (productId: string, deviceId: string, propertyId: string, data: ThingPropertyPreprocess) =>
    request.put(`/message/preprocessor/device/${encodeURIComponent(productId)}/${encodeURIComponent(deviceId)}/property/${encodeURIComponent(propertyId)}`, data),
  deleteProductAlarm: (productId: string, propertyId: string, data?: Record<string, unknown>) =>
    request.remove(`/message/preprocessor/product/${encodeURIComponent(productId)}/property/${encodeURIComponent(propertyId)}`, data),
  deleteDeviceAlarm: (productId: string, deviceId: string, propertyId: string, data?: Record<string, unknown>) =>
    request.remove(`/message/preprocessor/device/${encodeURIComponent(productId)}/${encodeURIComponent(deviceId)}/property/${encodeURIComponent(propertyId)}`, data),
  aggregateRecords: (query: Record<string, unknown>) =>
    request.post('/alarm/record/device/_aggregation', query),
  queryOrganizations: () => request.post('/organization/_all/tree', {}),
  queryRoles: () => request.get('/role/_query/no-paging?paging=false'),
  queryNotifyChannels: () =>
    request.get('/notify/channel/all'),
  queryNotifyTypes: () =>
    request.get('/notify/channel/providers'),
  queryNotifier: (id: string) => request.get(`/notifier/config/${encodeURIComponent(id)}`),
  queryNotifyTemplates: (providerId: string) =>
    request.get(`/notify/channel/${encodeURIComponent(providerId)}/_query-with-templates`),
  queryNotifyUsers: (data: {
    pageIndex?: number
    pageSize?: number
    paging?: boolean
    userIds?: string[]
    keyword?: string
  }) => {
    const { userIds, keyword, ...params } = data
    return request.post('/user/detail/_query', {
      ...params,
      terms: userIds?.length
        ? [{ column: 'id', termType: 'in', value: userIds }]
        : keyword?.trim() ? [{ terms: [
          { column: 'name', termType: 'like', value: `%${keyword.trim()}%` },
          { column: 'username', termType: 'like', value: `%${keyword.trim()}%`, type: 'or' },
        ] }] : undefined,
      sorts: [{ name: 'name', order: 'asc' }, { name: 'id', order: 'asc' }],
    })
  },
  queryInstalledDeviceLibrary: (capabilityId: string) =>
    request.post(`/marketplace/capabilities/device-template/${encodeURIComponent(capabilityId)}/installed`, []),
  queryDeviceLibraryResources: () =>
    request.post('/marketplace/resource/detail/_query', {
      paging: false,
      sorts: [
        { name: 'sortIndex', order: 'asc' },
        { name: 'createTime', order: 'desc' },
      ],
      terms: [
        { column: 'type', termType: 'eq', value: 'device-template' },
      ],
    }, { projectContext: false }),
  queryCapabilityPackage: (capabilityId: string, version: string) =>
    request.get(
      `/marketplace/capabilities/${encodeURIComponent(capabilityId)}/versions/${encodeURIComponent(version)}/package`,
      {},
      { projectContext: false },
    ),
}
