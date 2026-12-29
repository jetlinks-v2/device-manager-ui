import { onBeforeUnmount, provide, ref, watch } from 'vue'
import { queryDefaultAlarmLevels, queryDeviceAlarmNotifyMethods } from '../../alarm/service'
import type { AlarmLevelOption, DeviceAlarmNotifyMethod } from '../../alarm/types'
import { alarmRecipientCacheKey, createAlarmRecipientCache } from '../../alarm/hooks/alarmRecipientCache'

/**
 * 面板持有级别、渠道与选中姓名缓存，卡片按需加载，失败只在显式重试时重发。
 * 作用域或授权改变立即清空并废弃在途请求。折叠和停用保留同一作用域的快照，卸载由面板 reset。
 */
export function useRuleResources(scope?: () => unknown) {
  const recipients = createAlarmRecipientCache()
  provide(alarmRecipientCacheKey, recipients)
  const levels = ref<AlarmLevelOption[]>([])
  const methods = ref<DeviceAlarmNotifyMethod[]>([])
  const loading = ref(false)
  const failed = ref(false)
  const ready = ref(false)
  const levelsLoading = ref(false)
  const levelsFailed = ref(false)
  let levelsLoaded = false
  let generation = 0
  // Keep resources across properties; only the owning device/product/auth context invalidates them.
  function reset() {
    generation++
    recipients.reset()
    levels.value = []
    methods.value = []
    loading.value = failed.value = false
    ready.value = levelsLoading.value = levelsFailed.value = levelsLoaded = false
  }
  // Compare a value snapshot: equivalent owner objects must not clear options, while nested auth changes must.
  if (scope) watch(() => JSON.stringify(scope()), () => {
    const wasRequested = ready.value || loading.value
    reset()
    if (wasRequested) void load()
  }, { flush: 'sync' })
  async function loadLevels() {
    if (levelsLoaded || levelsLoading.value) return
    const token = generation
    levelsLoading.value = true
    levelsFailed.value = false
    try {
      const result = await queryDefaultAlarmLevels()
      if (token === generation) { levels.value = result; levelsLoaded = true }
    } catch { if (token === generation) levelsFailed.value = true }
    finally { if (token === generation) levelsLoading.value = false }
  }
  async function load(force = false) {
    if (loading.value || ready.value && !force) return
    const token = generation
    loading.value = true
    failed.value = false
    methods.value = []
    try {
      const methodList = await queryDeviceAlarmNotifyMethods()
      if (token !== generation) return
      methods.value = methodList
      failed.value = methodList.some(method => method.templates?.trigger === 'unknown' || method.templates?.relieve === 'unknown')
    } catch { if (token === generation) { methods.value = []; failed.value = true } }
    finally {
      if (token === generation) {
        // Cache settled failures too; ordinary display/popover events only ensure, never retry.
        ready.value = true
        loading.value = false
      }
    }
  }
  function retry() { return load(true) }
  onBeforeUnmount(reset)
  return { levels, methods, loading, levelsLoading, levelsFailed, failed, ready, loadLevels, load, retry, reset }
}
