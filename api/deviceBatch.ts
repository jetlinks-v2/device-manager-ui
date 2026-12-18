import { ndJson } from '@jetlinks-web/core'
import i18n from '@jetlinks-web-core/locales'
import { from, map, type Observable } from 'rxjs'
import { batchDeleteDevice, getDeviceNumber } from './instance'
import type { DeviceQueryTerm, ApiResponse } from './device'
import { prepareDeviceQueryTerm } from './deviceQueryTerms'

export type DeviceBatchAction = 'enable' | 'disable' | 'delete' | 'sync'
export interface DeviceBatchTarget {
  action: DeviceBatchAction
  terms: DeviceQueryTerm[]
  scopeLabel: string
  ids?: string[]
  /** 旧设备页已经确认过操作，保留其流式入口。 */
  streamUrl?: string
}
export interface DeviceBatchUpdate {
  processed: number
  succeeded?: number
  failed?: number
  message?: string
}
interface DeployResult { total: number; success: boolean; message?: string }

function count(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) throw new Error(i18n.global.t('DeviceBatch.invalidResult'))
  return value
}
function deployUpdate(value: DeployResult): DeviceBatchUpdate {
  const total = count(value.total)
  if (typeof value.success !== 'boolean') throw new Error(i18n.global.t('DeviceBatch.invalidResult'))
  return { processed: total, succeeded: value.success ? total : 0, failed: value.success ? 0 : total, message: value.message }
}

export async function previewDeviceBatch(target: DeviceBatchTarget) {
  const query = { terms: target.terms.map(prepareDeviceQueryTerm) }
  if (target.action === 'delete') {
    query.terms = [{ terms: query.terms }, { column: 'state', termType: 'eq', value: 'notActive' }]
  }
  return count(((await getDeviceNumber(query)) as ApiResponse<number>)?.result)
}

/** 逐批结果走平台流式请求，正常 EOF 与连接异常分开处理，取消订阅释放请求。 */
export function runDeviceBatch(target: DeviceBatchTarget): Observable<DeviceBatchUpdate> {
  if (target.streamUrl) {
    return target.action === 'sync'
      ? ndJson.get<number>(target.streamUrl).pipe(map(value => ({ processed: count(value) })))
      : ndJson.get<DeployResult>(target.streamUrl).pipe(map(deployUpdate))
  }
  if (target.action === 'delete') {
    return from(batchDeleteDevice(target.ids ?? [])).pipe(map(response => {
      const succeeded = count((response as ApiResponse<number>)?.result)
      return { processed: succeeded, succeeded, failed: 0 }
    }))
  }
  if (target.action === 'disable') {
    return ndJson.post<DeployResult>('/device-instance/batch/_unDeploy', JSON.stringify(target.ids ?? [])).pipe(map(deployUpdate))
  }
  const query = { terms: target.terms.map(prepareDeviceQueryTerm) }
  if (target.action === 'sync') {
    return ndJson.post<number>('/device-instance/state/_sync', query).pipe(map(value => ({ processed: count(value) })))
  }
  return ndJson.post<DeployResult>('/device-instance/deploy', query).pipe(map(deployUpdate))
}
