import { computed, onBeforeUnmount, ref } from 'vue'
import { queryMetricAlarmRules } from '../metricAlarmApi'
import type { MetricAlarmRule } from '../metricAlarm'

/** 指标规则和属性规则独立分页，共用左侧列表与搜索交互。 */
export function useMetricAlarmRuleList(keyword: () => string, pageSize: () => number) {
  const rules = ref<MetricAlarmRule[]>([])
  const total = ref(0)
  const exhausted = ref(false)
  const hasMore = computed(() => !exhausted.value && rules.value.length < total.value)
  let index = 0
  let version = 0

  async function load(reset: boolean) {
    const current = ++version
    // 重载保留已加载的页数；失败不清空已经成功展示的列表。
    const last = reset ? 0 : index
    const size = pageSize()
    const filter = keyword()
    if (reset) {
      rules.value = []
      total.value = 0
      exhausted.value = false
      index = 0
    }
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
