import { request } from '@jetlinks-web/core'
import { parseJsonResponseWithPrecision } from '@jetlinks-web-core/utils/json'
import { withIotDeviceListDefaultTerms, type IotDeviceListQueryTerm } from '@device-manager-ui/api/deviceListDefaultTerms'
import type { DeviceAccessDetail, DeviceDetailData } from '../types/deviceDetail'

export interface DeviceDetailApiResponse<T> { status: number; success: boolean; result: T }
export interface DeviceDetailQuery { terms?: IotDeviceListQueryTerm[]; [key: string]: unknown }

/** 设备详情 HTTP 契约集中入口，保留原路径、请求上下文、参数与精度转换配置。 */
const withDefaultDeviceListQuery = (data: DeviceDetailQuery = {}) => ({
  ...data,
  terms: withIotDeviceListDefaultTerms(data.terms ?? []),
})

export const iotDeviceDetailRealApi = {
  getStoredDeviceModel: (deviceId: string): Promise<Partial<DeviceDetailApiResponse<DeviceDetailData>>> => request.get(`/device-instance/${encodeURIComponent(deviceId)}/stored-model`),
  getDeviceDetail: (deviceId: string): Promise<Partial<DeviceDetailApiResponse<DeviceDetailData>>> => request.get(`/device-instance/${deviceId}/detail`),
  getDeviceState: (deviceId: string) => request.get(`/device-instance/${encodeURIComponent(deviceId)}/state`),
  queryDashboard: (data: unknown) => request.post('/dashboard/_multi', data),
  readProperty: (deviceId: string, property: string) => request.get(`/device/standard/${deviceId}/property/${property}`),
  setProperty: (deviceId: string, data: Record<string, unknown>) => request.put(`/device-instance/${deviceId}/property`, data),
  queryPropertyData: (deviceId: string, property: string, data: Record<string, unknown>) =>
    request.post(`/device/instance/${deviceId}/property/${property}/_query`, data),
  queryPropertyNoPaging: (deviceId: string, property: string, data: Record<string, unknown>) =>
    request.post(`/device/instance/${deviceId}/property/${property}/_query/no-paging`, data),
  queryPropertyAggregation: (deviceId: string, data: Record<string, unknown>) =>
    request.post(`/device-instance/${deviceId}/agg/_query`, data),
  queryPropertyMetric: (deviceId: string, data: unknown) => request.post(`/device-instance/${deviceId}/metric/properties`, data),
  queryEvent: (deviceId: string, eventId: string, data: Record<string, unknown>) =>
    request.post(`/device-instance/${deviceId}/event/${eventId}`, data),
  queryLog: (deviceId: string, data: Record<string, unknown>, signal?: AbortSignal) =>
    request.post(`/device-instance/${deviceId}/logs`, data, { signal, transformResponse: parseJsonResponseWithPrecision }),
  queryOverviewSummary: (data: Record<string, unknown>, completedSamples = false) =>
    request.post('/device/summary/_overview', data, { params: completedSamples ? { completedSamples } : undefined }),
  queryLogsType: () => request.get('/dictionary/device-log-type/items'),
  queryAlarmByDevice: (data: Record<string, unknown>) => request.post('/alarm/record/device/_query', data),
  handleAlarmByDevice: (data: Record<string, unknown>) => request.post('/alarm/record/device/_handle', data),
  queryAlarmHandleHistory: (recordId: string, data: Record<string, unknown>) =>
    request.post(`/alarm/record/${recordId}/handle-history/_query`, data),
  queryAlarmRecordLogs: (recordId: string, data: Record<string, unknown>) =>
    request.post(`/alarm/history/alarm-record/${recordId}/_query`, data),
  countAlarmHistoryByDevice: (deviceId: string, data: Record<string, unknown>) =>
    request.post(`/alarm/history/device/_count?targetId=${encodeURIComponent(deviceId)}`, data),
  queryDeviceThresholdList: (productId: string, deviceId: string, data: Record<string, unknown>) =>
    request.post(`/message/preprocessor/product/${productId}/${deviceId}/property/_list`, data),
  queryProductThresholdList: (productId: string, data: Record<string, unknown>) =>
    request.post(`/message/preprocessor/product/${productId}/property/_list`, data),
  queryInvalidData: (data: Record<string, unknown>) => request.post('/message/preprocessor/invalid/_query', data),
  queryDeviceGeo: (data: Record<string, unknown>) => request.post('/geo/object/device/_search/_page', data),
  updateDeviceThreshold: (productId: string, deviceId: string, propertyId: string, data: unknown) =>
    request.put(`/message/preprocessor/device/${productId}/${deviceId}/property/${propertyId}`, data),
  deleteDeviceThreshold: (productId: string, deviceId: string, propertyId: string, data?: unknown) =>
    request.remove(`/message/preprocessor/device/${productId}/${deviceId}/property/${propertyId}`, data),
  saveTags: (deviceId: string, data: Record<string, unknown> | Record<string, unknown>[]) => request.patch(`/device/instance/${deviceId}/tag`, data),
  deleteTag: (deviceId: string, tagId: string) => request.remove(`/device/instance/${deviceId}/tag/${tagId}`),
  queryChildDevices: (data: DeviceDetailQuery) => request.post('/device-instance/_query', withDefaultDeviceListQuery(data)),
  queryChildDevicesNoPaging: (data: DeviceDetailQuery) => request.post('/device-instance/_query/no-paging?paging=false', withDefaultDeviceListQuery(data)),
  queryChildProductNoPaging: (data: Record<string, unknown>) => request.post('/device/product/_query/no-paging?paging=false', data),
  addDevice: (data: Record<string, unknown>) => request.post('/device-instance', data),
  bindDevice: (deviceId: string, data: Record<string, unknown>) => request.post(`/device/gateway/${deviceId}/bind`, data),
  unbindBatchDevice: (deviceId: string, data: Record<string, unknown>) => request.post(`/device/gateway/${deviceId}/unbind`, data),
  unbindDevice: (deviceId: string, childrenId: string, data: Record<string, unknown>) =>
    request.post(`/device/gateway/${deviceId}/unbind/${childrenId}`, data),
  getDevicePrincipal: (deviceId: string) => request.get(`/device/principal/${deviceId}`),
  resetDevicePrincipal: (deviceId: string) => request.post(`/device/principal/${deviceId}/_reset`),
  existsDevicePrincipalSupport: (): Promise<DeviceDetailApiResponse<boolean>> => request.get(`/command-supports/service/deviceService:principal/exists`),
  getProductDetail: (productId: string) => request.get(`/device-product/${productId}`),
  getGatewayDetail: (id: string) => request.get(`/gateway/device/${id}`),
  /** Queries the access summary through the device asset permission boundary. */
  getDeviceAccessDetail: (deviceId: string): Promise<DeviceDetailApiResponse<DeviceAccessDetail>> => request.get(
    `/device/instance/${encodeURIComponent(deviceId)}/access/detail`,
  ),
  queryDeviceConfig: (id: string) => request.get(`/device-instance/${id}/config-metadata`),
  queryProtocolDetail: (type: string, transport: string) => request.get(`/protocol/${type}/transport/${transport}`),
  sendDeviceMessage: (deviceId: string, data: Record<string, unknown>) => request.post(`/device/instance/${deviceId}/message`, data),
  getDeviceSessions: (deviceId: string) => request.get(`/device/instance/${encodeURIComponent(deviceId)}/sessions`),
  /** Queries whether persisted communication traces are enabled for one device. */
  getDeviceDebugLogConfig: (deviceId: string) => request.get(`/device/debug/log/${encodeURIComponent(deviceId)}/config`),
  /** Enables persisted communication traces for one device. */
  enableDeviceDebugLog: (deviceId: string) => request.post(`/device/debug/log/${encodeURIComponent(deviceId)}/_enable`),
  /** Disables new persisted communication traces without deleting existing history. */
  disableDeviceDebugLog: (deviceId: string) => request.post(`/device/debug/log/${encodeURIComponent(deviceId)}/_disable`),
  /** Pages persisted communication traces for one device. */
  queryDeviceDebugLogs: (deviceId: string, data: Record<string, unknown>) => request.post(`/device/debug/log/${encodeURIComponent(deviceId)}/_query`, data),
  /** Probes optional backend capabilities so unsupported private deployments keep the existing trace UI. */
  existsDeviceDebugLogSupport: (): Promise<DeviceDetailApiResponse<boolean>> => request.get('/command-supports/service/deviceService:debug-log/exists'),
  existsDeviceCodecSimulateSupport: (): Promise<DeviceDetailApiResponse<boolean>> => request.get('/command-supports/service/deviceService:codec-simulate/exists'),
  getTransparentCodecSupports: (): Promise<DeviceDetailApiResponse<Array<{ id: string; name: string }>>> => request.post('/device/transparent-codec/supports'),
  getDeviceTransparentCodec: (productId: string, deviceId: string) =>
    request.get(`/device/transparent-codec/${productId}/${deviceId}`),
  saveDeviceTransparentCodec: (productId: string, deviceId: string, data: Record<string, unknown>) =>
    request.post(`/device/transparent-codec/${productId}/${deviceId}`, data),
  deleteDeviceTransparentCodec: (productId: string, deviceId: string) =>
    request.remove(`/device/transparent-codec/${productId}/${deviceId}`),
  testTransparentDecode: (data: Record<string, unknown>) => request.post('/device/transparent-codec/decode-test', data),
  testTransparentEncode: (data: Record<string, unknown>) => request.post('/device/transparent-codec/encode-test', data),
  queryTransparentCodecTips: (productId: string, deviceId: string) =>
    request.get(`/device/transparent-codec/${productId}/${deviceId}.d.ts`),
  saveDeviceConfig: (deviceId: string, data: Record<string, unknown>) => request.put(`/device-instance/${deviceId}`, data),
  executeFunction: (deviceId: string, functionId: string, data: unknown) =>
    request.post(`/device/invoked/${deviceId}/function/${functionId}`, data),
}
