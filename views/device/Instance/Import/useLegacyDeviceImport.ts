import { computed, onMounted, onScopeDispose, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { queryNoPagingPost } from '../../../../api/product'
interface ImportProduct { id: string; name: string }

/** 旧导入入口保留可用产品约束，卸载后不回写异步产品列表。 */
export function useLegacyDeviceImport(emit: (event: 'close' | 'save') => void) {
  const { t } = useI18n(), productList = ref<ImportProduct[]>([]), loading = ref(false), failed = ref(false)
  const modelRef = reactive<{ product?: string; upload: unknown[]; file: { fileType: string; autoDeploy: boolean } }>({ product: undefined, upload: [], file: { fileType: 'xlsx', autoDeploy: false } })
  let disposed = false, generation = 0
  const reload = async () => {
    const version = ++generation
    loading.value = true; failed.value = false
    try {
      const response = await queryNoPagingPost({ paging: false, terms: [{ column: 'state', value: '1', type: 'and' },
        { column: 'accessProvider', termType: 'in', value: ['agent-device-gateway', 'agent-media-device-gateway', 'official-edge-gateway'] }], sorts: [{ name: 'createTime', order: 'desc' }] })
      if (disposed || version !== generation) return
      if (response.status !== 200 || response.success === false) throw new Error()
      productList.value = Array.isArray(response.result) ? response.result : []
    } catch { if (!disposed && version === generation) failed.value = true }
    finally { if (!disposed && version === generation) loading.value = false }
  }
  onMounted(reload)
  onScopeDispose(() => { disposed = true; generation++ })
  return { productList, modelRef, loading, reload, error: computed(() => failed.value ? t('DeviceDataCapability.error.loadFailed') : ''),
    handleCancel: () => emit('close'), handleSave: () => { emit('close'); emit('save') } }
}
