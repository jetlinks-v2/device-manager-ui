import { computed, onScopeDispose, provide, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { onlyMessage } from '@jetlinks-web/utils'
import { importDeviceByPlugin } from '../../../../api/instance'
import { device } from '../../../../assets'
import { useInitialDeviceImportProduct } from './hooks/useInitialDeviceImportProduct'
interface ImportProduct { id?: string; accessProvider?: string; accessId?: string }
type WizardEmit = { (event: 'cancel'): void; (event: 'save'): void }

/** 导入向导拥有产品、步骤和插件提交会话，文件流通过同一 flag 反馈执行状态。 */
export function useDeviceImportWizard(props: { initialProductId: string; autoAdvanceInitialProduct: boolean }, emit: WizardEmit) {
  const { t } = useI18n(), steps = ref(0), productDetail = ref<ImportProduct>(), deviceList = ref<Record<string, unknown>[]>([])
  const importData = reactive<{ productId?: string; type?: string }>({})
  const visible = ref(true), importVisible = ref(false), count = ref(0), flag = ref(false), saving = ref(false), error = ref('')
  provide('flag', flag)
  let disposed = false, generation = 0, initialSelectionAccepted = false
  const typeOptions = computed(() => [
    { value: 'file', label: t('Import.modal.422832-8'), subLabel: t('Import.modal.422832-9'), iconUrl: device.import1 },
    ...(productDetail.value?.accessProvider === 'plugin_gateway' ? [{ value: 'plugin', label: t('Import.modal.422832-10'), subLabel: t('Import.modal.422832-11'), iconUrl: device.import2 }] : []),
  ])
  const next = () => {
    if (saving.value) return
    if (steps.value === 0) {
      if (!importData.productId) { onlyMessage(t('Import.modal.422832-12'), 'error'); return }
      if (productDetail.value?.accessProvider !== 'plugin_gateway') { importData.type = 'file'; importData.productId = productDetail.value?.id; steps.value = 2; return }
    }
    if (steps.value === 1 && !importData.type) { onlyMessage(t('Import.modal.422832-13'), 'error'); return }
    steps.value++
  }
  const productChange = (product: ImportProduct) => { if (saving.value) return; generation++; initialSelectionAccepted = false; productDetail.value = product }
  useInitialDeviceImportProduct(() => props.initialProductId, product => {
    if (importData.productId && importData.productId !== props.initialProductId) return
    initialSelectionAccepted = true; importData.productId = product.id; productDetail.value = product
  }, () => { if (props.autoAdvanceInitialProduct && initialSelectionAccepted) next() })
  const prev = () => { if (!saving.value) steps.value = productDetail.value?.accessProvider === 'plugin_gateway' ? Math.max(0, steps.value - 1) : 0 }
  const cancel = () => { generation++; emit('cancel') }
  const save = async () => {
    if (saving.value || flag.value) return
    if (importData.type === 'file') { cancel(); emit('save'); return }
    if (!deviceList.value.length || !importData.productId) { onlyMessage(t('Import.modal.422832-15'), 'error'); return }
    const version = generation
    saving.value = true; error.value = ''
    try {
      const response = await importDeviceByPlugin(importData.productId, deviceList.value)
      if (disposed || version !== generation) return
      if (!response.success) throw new Error(t('ThingModelEditor.saveFailed'))
      onlyMessage(t('Import.modal.422832-14')); visible.value = false; importVisible.value = true; count.value = response.result?.[0]?.result?.updated ?? 0
    } catch (reason) { if (!disposed && version === generation) error.value = reason instanceof Error ? reason.message : t('ThingModelEditor.saveFailed') }
    finally { if (!disposed && version === generation) saving.value = false }
  }
  onScopeDispose(() => { disposed = true; generation++; flag.value = false })
  return { $t: t, steps, importData, productDetail, visible, importVisible, count, flag, saving, error, typeOptions,
    typeChange: (type: string) => { if (!saving.value) importData.type = type }, productChange, next, prev, cancel, save,
    pluginChange: (rows: Record<string, unknown>[]) => { deviceList.value = rows },
    importCancel: () => { importVisible.value = false; emit('save'); cancel() } }
}
