import { request, type Request } from '@jetlinks-web/core'
import type { buildMetricAlarmPayload, MetricAlarmRule } from './metricAlarm'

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
