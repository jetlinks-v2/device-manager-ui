import { computed, onScopeDispose, ref, toValue, watch, type MaybeRefOrGetter } from 'vue'
import { useRoute } from 'vue-router'
import { useInstanceStore } from '@device-manager-ui/store/instance'
import { getMetadataConfig, getMetadataDeviceConfig } from '../../../../../../api/product'
interface StorageGroup { properties?: Array<{ property: string; type?: { elements?: Array<{ value: string | number; text: string }> } }> }

/** 历史详情中的存储策略字典读取，切换对象或卸载后不接受旧结果。 */
export function useStoreType(target?: MaybeRefOrGetter<string | undefined>) {
  const route = useRoute(), instance = useInstanceStore(), settingData = ref<Record<string, string>>({}), loading = ref(false), error = ref('')
  const type = computed(() => toValue(target))
  const identity = computed(() => type.value === 'product' ? route.params.id : instance.current.id)
  let version = 0, disposed = false
  const load = async () => {
    const generation = ++version, id = Array.isArray(identity.value) ? identity.value[0] : identity.value
    if (!id || !type.value) return
    loading.value = true
    try {
      const params = { deviceId: id, metadata: { id, type: 'property' as const, dataType: type.value } }
      const response: { success: boolean; result: StorageGroup[] } = await (type.value === 'product' ? getMetadataConfig(params) : getMetadataDeviceConfig(params))
      if (disposed || generation !== version) return
      if (response.success) {
        const field = response.result.flatMap(group => group.properties || []).find(field => field.property === 'storageType')
        settingData.value = Object.fromEntries((field?.type?.elements || []).map(item => [String(item.value), item.text]))
      }
    } catch (reason) { if (!disposed && generation === version) error.value = reason instanceof Error ? reason.message : 'ThingModelEditor.saveFailed' }
    finally { if (!disposed && generation === version) loading.value = false }
  }
  watch([identity, type], () => { void load() }, { immediate: true })
  onScopeDispose(() => { disposed = true; version++ })
  return { settingData, loading, error, load }
}
