// 指标告警候选目录按当前资产权限过滤，四个一组读取；单项失败保留配置选项，选择后可重试。
import { getMetricAlarmCatalog, getMetricAlarmConfigs } from '../../../api/metricAlarm'
import { queryAlarmTargetPage } from './service'
import type { IotAlarmTargetSelectQuery } from './components/IotAlarmTargetSelect.vue'
import { matchesMetricAlarmScope, metricOutputName, readableMetricName, type MetricAlarmCatalog, type MetricAlarmConfigOption } from './metricAlarm'

const LOOKUP_BATCH = 4
function unwrap<T>(response: { success?: boolean; status?: number; result?: T }): T {
  if (response.success === false || (response.status ?? 200) >= 400 || response.result == null) throw new Error('Metric lookup failed')
  return response.result
}

export async function queryMetricAlarmDevices(productId: string, query: IotAlarmTargetSelectQuery) {
  const page = await queryAlarmTargetPage('device', { ...query, productId })
  return { data: page.data.map(item => ({ value: item.value, label: item.label })), total: page.total }
}

export async function queryMetricAlarmConfigs(ownerType: 'device' | 'product', ownerId: string, t: (key: string) => string): Promise<MetricAlarmConfigOption[]> {
  const configs = unwrap(await getMetricAlarmConfigs(ownerType, ownerId))
  const eligible = configs.filter(item => matchesMetricAlarmScope(item, ownerType, ownerId)
    && (typeof item.state === 'object' ? item.state?.value : item.state) === 'enabled')
  const result: MetricAlarmConfigOption[] = []
  // 单项失败不影响其他配置；选中后会请求真实目录并允许重试。
  for (let start = 0; start < eligible.length; start += LOOKUP_BATCH) {
    const batch = await Promise.all(eligible.slice(start, start + LOOKUP_BATCH).map(async ({ id, name }) => {
      const catalog = await queryMetricAlarmCatalog(id, t).catch(() => undefined)
      return { id, name: readableMetricName(name, id) || readableMetricName(catalog?.name, id)
        || t('DeviceAlarm.metric.unnamedConfig'), catalog }
    }))
    result.push(...batch)
  }
  return result
}

async function queryMetricAlarmCatalog(configId: string, t: (key: string) => string): Promise<MetricAlarmCatalog> {
  const catalog = unwrap(await getMetricAlarmCatalog(configId))
  return { ...catalog, outputs: catalog.outputs.map(output => ({ ...output, name: metricOutputName(output, t) })) }
}

export async function queryMetricAlarmOutputs(config: MetricAlarmConfigOption, t: (key: string) => string) {
  config.catalog ??= await queryMetricAlarmCatalog(config.id, t)
  return config.catalog.outputs
}
