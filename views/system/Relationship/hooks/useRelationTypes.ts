import { computed, ref } from 'vue'
import { getObjectList_api } from '@device-manager-ui/api/system/relationship'

export interface RelationType {
  id: string
  name: string
  i18nName?: string
}

export function useRelationTypes() {
  const types = ref<RelationType[]>([])
  const loading = ref(false)
  const error = ref(false)

  async function retry() {
    if (loading.value) return
    loading.value = true
    error.value = false
    try {
      const response = await getObjectList_api()
      if (!response?.success || response.status !== 200 || !Array.isArray(response.result)) {
        error.value = true
        return
      }
      types.value = response.result
    } catch {
      error.value = true
    } finally {
      loading.value = false
    }
  }

  void retry()
  return {
    relationTypes: computed(() => types.value.filter(item => item.id === 'device')),
    beRelationTypes: computed(() => types.value.filter(item => item.id === 'user')),
    loading,
    error,
    retry,
  }
}
