import { computed, ref, watch, type Ref } from 'vue'

export type DeviceOverviewPresentation = 'recommended' | 'personal'

function storage() {
  try { return typeof localStorage === 'undefined' ? undefined : localStorage } catch { return undefined }
}

/** 画布负责写入坐标，概览只记住展示偏好。仅显式重置时清除当前项目和视口的布局。 */
export function useDeviceOverviewLayout(scope: Readonly<Ref<string>>, storageKey: Readonly<Ref<string>>) {
  const presentation = ref<DeviceOverviewPresentation>('recommended')
  const preferenceKey = computed(() => `device-overview-presentation-v1:${encodeURIComponent(scope.value)}`)
  const layoutRevision = ref(0)
  const hasPersonalLayout = ref(false)
  function syncCustomLayoutFlag() {
    try { hasPersonalLayout.value = Boolean(storageKey.value && storage()?.getItem(storageKey.value)) }
    catch { hasPersonalLayout.value = false }
  }

  function resetLayout() {
    try { storage()?.removeItem(storageKey.value) } catch { /* 存储不可用时仍刷新画布。 */ }
    syncCustomLayoutFlag()
    layoutRevision.value++
  }

  watch([preferenceKey, storageKey], () => {
    syncCustomLayoutFlag()
    try {
      const saved = storage()?.getItem(preferenceKey.value)
      presentation.value = saved === 'recommended' || saved === 'personal'
        ? saved : hasPersonalLayout.value ? 'personal' : 'recommended'
    } catch { presentation.value = 'recommended' }
  }, { immediate: true })

  function setPresentation(value: DeviceOverviewPresentation) {
    presentation.value = value
    try { storage()?.setItem(preferenceKey.value, value) } catch { /* Keep the selection for this view. */ }
  }

  return { presentation, hasPersonalLayout, setPresentation, layoutRevision, syncCustomLayoutFlag, resetLayout }
}
