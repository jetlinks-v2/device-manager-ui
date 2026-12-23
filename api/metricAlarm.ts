// 指标告警的能力探测、规则读写与目录请求。只声明传输契约，不持有组件或会话状态。
import { request, type Request } from '@jetlinks-web/core'
import { parseJsonResponseWithPrecision } from '@jetlinks-web-core/utils/json'
import type { buildMetricAlarmPayload, MetricAlarmRule, MetricAlarmOption, MetricAlarmCatalog } from '../views/device/alarm/metricAlarm'

const http: Pick<Request, 'get' | 'post' | 'put' | 'patch' | 'remove'> = request
const base = '/metric/alarms'
const options = { hiddenError: true }
const path = encodeURIComponent

function ensureSuccess(response: { success?: boolean; status?: number }) {
  if (response.success === false || (response.status ?? 200) >= 400) throw new Error('Metric alarm request failed')
}

export type MetricAlarmCapabilities = { available: boolean; writable: boolean }

export async function queryMetricAlarmCapabilities(): Promise<MetricAlarmCapabilities> {
  const response = await http.get<MetricAlarmCapabilities>(`${base}/capabilities`, undefined, options)
  ensureSuccess(response)
  return { available: response.result?.available === true, writable: response.result?.writable === true }
}

export async function queryMetricAlarmRules(pageIndex: number, pageSize: number, keyword: string, configId?: string) {
  const terms = [{ column: 'targetType', termType: 'eq', value: 'device' }]
  const name = keyword.trim()
  if (name) terms.push({ column: 'name', termType: 'like', value: `%${name}%` })
  const response = await http.post<{ data: MetricAlarmRule[]; total: number }>(`${base}${configId ? `/config/${path(configId)}` : ''}/_query`, { pageIndex, pageSize, terms }, options)
  ensureSuccess(response)
  if (!Array.isArray(response.result?.data) || !Number.isSafeInteger(response.result?.total)) throw new Error('Invalid metric alarm page')
  return response.result
}

export async function saveMetricAlarm(payload: ReturnType<typeof buildMetricAlarmPayload>, id?: string) {
  const response = id ? await http.put<string>(`${base}/${path(id)}`, payload)
    : await http.post<string>(base, payload)
  ensureSuccess(response)
  if (typeof response.result !== 'string' || !response.result) throw new Error('Missing metric alarm id')
  return response.result
}

export async function changeMetricAlarmState(id: string, enabled: boolean) {
  ensureSuccess(await http.patch(`${base}/${path(id)}/state?enabled=${enabled}`, {}))
}

export async function deleteMetricAlarm(id: string) {
  ensureSuccess(await http.remove(`${base}/${path(id)}`))
}

// 目录中的长整型标识符必须无损解析；单项目录不可读由候选列表独立降级，不影响其他配置。
interface OwnerConfig extends MetricAlarmOption {
  scope?: string; ownerType?: string; ownerId?: string; targetType?: string; targetId?: string; state?: string | { value?: string }
}
const lookupOptions = { hiddenError: true, transformResponse: [parseJsonResponseWithPrecision] }

export function getMetricAlarmConfigs(ownerType: 'product' | 'device', ownerId: string) {
  return http.get<OwnerConfig[]>(`/metric/configs/owner/${ownerType}/${path(ownerId)}`, undefined, lookupOptions)
}

export function getMetricAlarmCatalog(configId: string) {
  return http.get<MetricAlarmCatalog>(`${base}/catalog/${path(configId)}`, undefined, lookupOptions)
}
