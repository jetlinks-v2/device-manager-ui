import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { message } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import type { MetricConfig } from '@rule-engine-manager-ui/metric'
import type { MetricAlarmConfigTarget } from './useMetricAlarmEditor'
import { matchesMetricAlarmScope } from '../metricAlarm'
import { queryMetricAlarmRules, queryMetricAlarmCapabilities, changeMetricAlarmState, deleteMetricAlarm } from '../../../../api/metricAlarm'
import type { MetricAlarmRule } from '../metricAlarm'

/** 工作区按搜索和滚动独立写入指标列表，重载或卸载使在途页失效。停用时无轮询或订阅。 */
export function useMetricAlarmRuleList(keyword: () => string, pageSize: () => number) {
  const rules = ref<MetricAlarmRule[]>([])
  const total = ref(0)
  const exhausted = ref(false)
  const loadedKeyword = ref<string>()
  const hasMore = computed(() =>
    keyword() === loadedKeyword.value && !exhausted.value && rules.value.length < total.value
  )
  let index = 0
  let version = 0

  async function load(reset: boolean) {
    const current = ++version
    // 重载保留已加载的页数；失败不清空已经成功展示的列表。
    const filter = keyword()
    const last = reset || filter !== loadedKeyword.value ? 0 : index
    const size = pageSize()
    const state: MetricAlarmRule[] = []
    let nextTotal = 0
    let received = 0
    let nextIndex = 0
    for (let page = 0; page <= last; page++) {
      const result = await queryMetricAlarmRules(page, size, filter)
      if (current !== version) return
      nextTotal = result.total
      received = result.data.length
      state.push(...result.data)
      nextIndex = page
      if (!received || state.length >= nextTotal) break
    }
    rules.value = state
    total.value = nextTotal
    loadedKeyword.value = filter
    index = nextIndex
    exhausted.value = !received
  }

  async function loadMore() {
    if (!hasMore.value) return
    const current = version
    const page = await queryMetricAlarmRules(index + 1, pageSize(), keyword())
    if (current !== version) return
    const seen = new Set(rules.value.map(rule => rule.id))
    rules.value.push(...page.data.filter(rule => !seen.has(rule.id)))
    index++
    total.value = page.total
    exhausted.value = !page.data.length
  }

  onBeforeUnmount(() => { version++ })
  return { rules, total, hasMore, load, loadMore }
}

/**
 * 配置抽屉按单一资产维护可见范围、权限和分页。打开时先探测能力，再获取规则，每次写后重查当前页。
 * 新加载、换资产、关闭或卸载均废弃旧页。抽屉关闭同时通知外层编辑会话释放草稿和目录。
 */
export function useMetricAlarmSettings(props: { ownerId: string; ownerLabel?: string }, closeEditor: () => void) {
  const { t } = useI18n()
  const scope = ref<MetricAlarmConfigTarget & { state: MetricConfig['state'] }>()
  const rows = ref<MetricAlarmRule[]>([])
  const loading = ref(false), failed = ref(false), busy = ref(false), writable = ref(false)
  const pageSize = 12, pageIndex = ref(0), total = ref(0)
  let generation = 0
  const canAdd = computed(() => writable.value && scope.value?.state === 'enabled')

  function close() {
    generation++
    scope.value = undefined
    writable.value = loading.value = false
    closeEditor()
    busy.value = false
  }
  function open(config: MetricConfig) {
    const ownerType = config.ownerType
    if (!config.id || (ownerType !== 'device' && ownerType !== 'product') || !matchesMetricAlarmScope(config, ownerType, props.ownerId)) return
    close()
    scope.value = { id: config.id, name: config.name, ownerType, ownerId: props.ownerId, ownerLabel: props.ownerLabel, state: config.state }
    writable.value = false
    rows.value = []
    total.value = 0
    void load(0)
  }
  async function load(index: number) {
    const target = scope.value
    if (!target) return
    const current = ++generation
    loading.value = true
    failed.value = false
    writable.value = false
    try {
      const capabilities = await queryMetricAlarmCapabilities()
      if (generation !== current) return
      if (!capabilities.available) throw new Error('Metric alarms unavailable')
      const result = await queryMetricAlarmRules(index, pageSize, '', target.id)
      if (generation !== current) return
      writable.value = capabilities.writable
      if (index > 0 && !result.data.length) return await load(index - 1)
      rows.value = result.data
      pageIndex.value = index
      total.value = result.total
    } catch { if (generation === current) failed.value = true }
    finally { if (generation === current) loading.value = false }
  }
  async function mutate(rule: MetricAlarmRule, action: 'toggle' | 'delete') {
    if (!scope.value || !writable.value || busy.value) return
    const target = scope.value
    busy.value = true
    try {
      if (action === 'delete') await deleteMetricAlarm(rule.id)
      else await changeMetricAlarmState(rule.id, !rule.enabled)
      if (scope.value === target) await load(pageIndex.value)
    } catch { if (scope.value === target) message.error(t('DeviceAlarm.metric.actionFailed')) }
    finally { if (scope.value === target) busy.value = false }
  }
  watch(() => props.ownerId, close, { flush: 'sync' })
  onBeforeUnmount(close)
  return { scope, rows, loading, failed, busy, writable, pageSize, pageIndex, total, canAdd, open, close, load, mutate }
}
