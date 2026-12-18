import { computed, onScopeDispose, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@jetlinks-web-core/store'
import { useSaveFeedback } from '@jetlinks-web-core/components/Editable/useSaveFeedback'
import type { InlineEditGroup, InlineEditResult } from '@jetlinks-web-core/components/InlineEditForm'
import { isProjectRuntime } from '@jetlinks-web-core/utils/project-runtime'
import { isPrivateDeployment } from '@jetlinks-web-core/utils/deployment'
import { useProductStore } from '../../../../../../store/product'
import { getStoragList, saveProductStorePolicy } from '../../../../../../api/product'

export function useProductStoragePolicy(form: { storePolicy?: string }) {
  const { t } = useI18n()
  const store = useProductStore(), permission = useAuthStore()
  const options = ref<{ id: string; name: string }[]>([])
  const loading = ref(false), failed = ref(false), saving = ref(false)
  const readonly = computed(() => !permission.hasPermission('device/Product:update') || isProjectRuntime() && !isPrivateDeployment())
  const saved = computed(() => store.current.storePolicy || undefined)
  const presentation = computed(() => saved.value === 'none'
    ? { icon: 'StopOutlined', hint: t('Product.access.help.notStored.text') }
    : saved.value ? { icon: 'DatabaseOutlined', hint: t('Product.access.policyConfiguredHint') }
      : { icon: 'LinkOutlined', hint: t('Product.access.policyInheritedHint') })
  const feedback = useSaveFeedback({ saving: () => saving.value, dirty: () => form.storePolicy !== saved.value })
  let disposed = false, loadVersion = 0
  async function load() {
    const version = ++loadVersion
    loading.value = true; failed.value = false
    try {
      const response = await getStoragList()
      if (disposed || version !== loadVersion) return
      if (!response.success) throw new Error()
      options.value = response.result || []
    } catch { if (!disposed && version === loadVersion) failed.value = true }
    finally { if (!disposed && version === loadVersion) loading.value = false }
  }
  const groups = computed<InlineEditGroup[]>(() => [{ key: 'storage', fields: [{
    key: 'storePolicy', label: t('DeviceAccess.index.594346-14'), editor: 'custom', fullWidth: true,
    value: form.storePolicy, initialValue: saved.value,
    displayValue: saved.value ? options.value.find(option => option.id === saved.value)?.name || (saved.value === 'none' ? t('Product.access.notStored') : saved.value) : t('Product.access.defaultPolicy'),
    hint: presentation.value.hint,
    readonly: readonly.value || loading.value || failed.value,
  }] }])
  async function save(key: string, value: unknown): Promise<InlineEditResult> {
    if (key !== 'storePolicy' || readonly.value || saving.value || disposed || !store.current.id || typeof value !== 'string') return { ok: false }
    if (value === saved.value) return { ok: true }
    if (!options.value.some(option => option.id === value)) return { ok: false, error: t('Product.access.invalidPolicy') }
    const productId = store.current.id
    saving.value = true
    const minimum = feedback.minimumFeedback()
    try {
      const response = await saveProductStorePolicy(productId, value)
      await minimum
      if (!response.success) return { ok: false, error: t('Product.access.saveFailed') }
      if (!disposed && store.current.id === productId) {
        store.setCurrent({ ...store.current, storePolicy: value })
        form.storePolicy = value
        feedback.markSaved()
      }
      return { ok: true }
    } catch (error: any) {
      await minimum
      return { ok: false, error: error?.response?.data?.message || error?.message || t('Product.access.saveFailed') }
    } finally { saving.value = false }
  }
  function change(_key: string, value: unknown) { feedback.resetFeedback(); form.storePolicy = typeof value === 'string' ? value : saved.value }
  watch(() => store.current.id, () => { form.storePolicy = saved.value; feedback.resetFeedback() }, { immediate: true })
  onScopeDispose(() => { disposed = true; loadVersion++ })
  void load()
  return { options, loading, failed, saving, saved, presentation, groups, save, change, reload: load, feedback: feedback.feedback, resetFeedback: feedback.resetFeedback }
}
