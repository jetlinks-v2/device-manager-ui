import { propertyUnitSymbols } from '../../../alarm/hooks/usePropertyUnits'
import { computed, onScopeDispose, ref, watch, type Ref } from 'vue'
import { queryDefaultAlarmLevels } from '../../../alarm/service'
import { normalizeAlarmSource, toDeviceAlarmRow } from '../../../alarm/utils'
import { queryActiveRuleCounts } from '../../../alarm/workspaceApi'
import type { AlarmLevelOption, DeviceAlarmRow } from '../../../alarm/types'
import { loadRules } from '../../../components/PropertyRules/service'
import type { IotDevice } from '../../types'

/**
 * 详情工作区写入本设备可见规则、级别与计数，首次、切换设备或刷新时读取完整生效快照。
 * 规则和计数独立计代，切对象或 scope 销毁后两类回调均失效。页签离开由宿主销毁会话。
 */
export function useDeviceAlarmDetail(device: Readonly<Ref<IotDevice>>) {
  const rows = ref<DeviceAlarmRow[]>([]), levels = ref<AlarmLevelOption[]>([])
  const keyword = ref(''), selectedId = ref<string>(), loading = ref(false), error = ref(false)
  const counts = ref<Record<string, number>>(), countsError = ref(false)
  let revision = 0, countRevision = 0
  onScopeDispose(() => { revision += 1 })
  const filtered = computed(() => {
    const word = keyword.value.trim().toLowerCase()
    return rows.value.filter(row => !word || [row.name, row.property, row.propertyName].join(' ').toLowerCase().includes(word))
  })
  async function refreshCounts() {
    const current = revision, count = ++countRevision, id = device.value.id
    countsError.value = false
    try {
      const result = await queryActiveRuleCounts(rows.value.flatMap(row => row.id ? [row.id] : []), id)
      if (current === revision && count === countRevision) counts.value = result
    } catch { if (current === revision && count === countRevision) countsError.value = true }
  }
  async function load() {
    const current = ++revision, target = device.value
    rows.value = []; counts.value = undefined; error.value = false; loading.value = true
    if (!target.id || !target.productKey) { loading.value = false; error.value = true; return }
    try {
      const [rules, options] = await Promise.all([
        loadRules({ productId: target.productKey, deviceId: target.id }),
        queryDefaultAlarmLevels().catch(() => []),
      ])
      if (current !== revision) return
      levels.value = options
      rows.value = [...rules.effective.values()].map(({ raw }) => {
        const source = normalizeAlarmSource(raw)
        const property = target.thingModelMetadata?.properties?.find(item => item.id === raw.property)
        return toDeviceAlarmRow(raw, source, source === 'product' ? target.productName : target.name, property, propertyUnitSymbols.value)
      }).filter((row): row is DeviceAlarmRow => Boolean(row))
      if (!rows.value.some(row => row.id === selectedId.value)) selectedId.value = undefined
      void refreshCounts()
    } catch { if (current === revision) error.value = true }
    finally { if (current === revision) loading.value = false }
  }
  watch(() => [device.value.id, device.value.productKey], () => {
    selectedId.value = undefined; keyword.value = ''; void load()
  }, { immediate: true })
  return { rows, levels, filtered, keyword, selectedId, loading, error, counts, countsError, load, refreshCounts }
}
