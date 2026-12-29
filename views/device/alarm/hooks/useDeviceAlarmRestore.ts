import { onBeforeUnmount, onDeactivated, ref, watch } from 'vue'
import { message } from 'ant-design-vue'
import {
  queryDeviceAlarmLibraryDetail,
  queryInstalledDeviceAlarmLibraries,
  restoreDeviceLibraryAlarms,
} from '../service'
import type { DeviceAlarmLibraryTemplate, ThingPropertyPreprocess } from '../types'

/**
 * 还原弹窗独占库列表、选中属性与加载状态。打开读取可用库，选库才取模板，明确确认才提交。
 * 切库、关闭、停用或卸载时作废旧代，不能用过期响应覆盖配置或结束新加载。
 * 已发出的还原由 Service 完成通知回填，页面离开后不再给新弹窗发送成功反馈。
 */
export function useDeviceAlarmRestore(
  t: (key: string, params?: Record<string, unknown>) => string,
  afterRestore: () => void | Promise<void>,
) {
  const restoreOpen = ref(false)
  const restoreLoading = ref(false)
  const restoreLibraryId = ref('')
  const restoreSelectedRowKeys = ref<string[]>([])
  const restoreClearDeviceConfig = ref(false)
  const restoreLibraries = ref<DeviceAlarmLibraryTemplate[]>([])
  const restoreConfigs = ref<ThingPropertyPreprocess[]>([])

  let generation = 0
  let submitting = false
  function invalidate() {
    generation++
    restoreLoading.value = false
    restoreConfigs.value = []
    restoreSelectedRowKeys.value = []
  }
  watch(restoreOpen, open => { if (!open) invalidate() }, { flush: 'sync' })
  watch(restoreLibraryId, id => {
    invalidate()
    const library = restoreLibraries.value.find(item => item.id === id)
    if (restoreOpen.value && library) void loadRestoreConfigs(library)
  }, { flush: 'sync' })
  onDeactivated(() => { restoreOpen.value = false })
  onBeforeUnmount(invalidate)

  async function openRestore() {
    restoreLibraryId.value = ''
    invalidate()
    const token = generation
    restoreOpen.value = true
    restoreClearDeviceConfig.value = false
    restoreLibraries.value = []
    restoreLoading.value = true
    try {
      const libraries = await queryInstalledDeviceAlarmLibraries().catch(() => [])
      if (token === generation) restoreLibraries.value = libraries
    } finally {
      if (token === generation) restoreLoading.value = false
    }
  }

  async function loadRestoreConfigs(library: DeviceAlarmLibraryTemplate) {
    const token = generation
    restoreLoading.value = true
    try {
      const detail = await queryDeviceAlarmLibraryDetail(library)
      if (token !== generation) return
      restoreConfigs.value = detail?.propertyPreprocessors ?? []
      if (detail) {
        restoreLibraries.value = restoreLibraries.value.map(item => item.id === library.id ? { ...item, ...detail } : item)
      }
    } catch {
      if (token === generation) restoreConfigs.value = []
    } finally {
      if (token === generation) restoreLoading.value = false
    }
  }

  async function restoreFromLibrary() {
    if (submitting || !restoreOpen.value || restoreLoading.value) return
    const library = restoreLibraries.value.find((item) => item.id === restoreLibraryId.value)
    if (!library) {
      message.warning(t('DeviceAlarm.restore.validationLibrary'))
      return
    }
    const selected = restoreConfigs.value.filter((item) =>
      restoreSelectedRowKeys.value.includes(String(item.id ?? item.property)),
    )
    if (!selected.length) {
      message.warning(t('DeviceAlarm.restore.validationConfig'))
      return
    }
    const token = generation
    submitting = true
    try {
      await restoreDeviceLibraryAlarms(library, selected, restoreClearDeviceConfig.value)
      if (token !== generation) return
      message.success(t('DeviceAlarm.restore.success'))
      restoreOpen.value = false
      await afterRestore()
    } finally { submitting = false }
  }

  return {
    restoreOpen,
    restoreLoading,
    restoreLibraryId,
    restoreSelectedRowKeys,
    restoreClearDeviceConfig,
    restoreLibraries,
    restoreConfigs,
    openRestore,
    restoreFromLibrary,
  }
}
