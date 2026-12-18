import { computed, ref, watch, type Ref } from 'vue'

export type DeviceOverviewPresentation = 'recommended' | 'personal'

function storage() {
  try { return typeof localStorage === 'undefined' ? undefined : localStorage } catch { return undefined }
}

/** The legacy canvas owns its coordinates; this preference merely selects which presentation reads them. */
export function useDeviceOverviewLayout(scope: Readonly<Ref<string>>, storageKey: Readonly<Ref<string>>) {
  const presentation = ref<DeviceOverviewPresentation>('recommended')
  const preferenceKey = computed(() => `device-overview-presentation-v1:${encodeURIComponent(scope.value)}`)
  const hasPersonalLayout = computed(() => {
    try { return Boolean(storageKey.value && storage()?.getItem(storageKey.value)) } catch { return false }
  })

  watch([preferenceKey, storageKey], () => {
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

  return { presentation, hasPersonalLayout, setPresentation }
}
