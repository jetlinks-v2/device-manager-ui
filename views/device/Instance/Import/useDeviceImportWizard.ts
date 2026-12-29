import { computed, onActivated, onDeactivated, onScopeDispose, provide, reactive, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { onlyMessage } from '@jetlinks-web/utils'
import { importDeviceByPlugin } from '../../../../api/instance'
import { device } from '../../../../assets'
import { useInitialDeviceImportProduct, type ImportProduct } from './hooks/useInitialDeviceImportProduct'

type WizardEmit = { (event: 'cancel'): void; (event: 'save'): void }
type DeviceRow = Record<string, unknown>

/**
 * 向导集中写入产品、步骤、插件勾选和结果，文件子页通过 flag 报告忙碌状态。
 * 初始详情交给引导处理，只有末步确认才提交插件行。关闭、停用和销毁废弃回执并释放本地锁；
 * active 只控制 Portal 和操作权限，停用保留步骤、勾选与成功结果，恢复不重放引导或提交。
 */
export function useDeviceImportWizard(props: { initialProductId: string; autoAdvanceInitialProduct: boolean }, emit: WizardEmit) {
  const { t } = useI18n()
  const steps = ref(0)
  const productDetail = shallowRef<ImportProduct>()
  // 从整行派生只读 ID，预选、手选、清空都只有一个写入口，不会被 v-model 绕过提交锁。
  const importData = reactive({
    get productId() { return productDetail.value?.id },
    type: undefined as string | undefined,
  })
  const visible = ref(true), importVisible = ref(false), count = ref(0)
  const flag = ref(false), saving = ref(false), error = ref('')
  provide('flag', flag)
  const active = ref(true)
  let generation = 0
  let manualSelection = false
  let deviceList: DeviceRow[] = []
  const editable = () => active.value && visible.value && !saving.value
  const isPlugin = computed(() => productDetail.value?.accessProvider === 'plugin_gateway')
  const typeOptions = computed(() => [
    { value: 'file', label: t('Import.modal.422832-8'), subLabel: t('Import.modal.422832-9'), iconUrl: device.import1 },
    ...(isPlugin.value ? [{ value: 'plugin', label: t('Import.modal.422832-10'), subLabel: t('Import.modal.422832-11'), iconUrl: device.import2 }] : []),
  ])

  // 同一产品也可能重新绑定接入配置。提交范围改变时，整行、ID 与依赖旧范围的草稿一起切换。
  function productChange(product: ImportProduct | undefined, source: 'manual' | 'initial' = 'manual') {
    if (!editable() || steps.value !== 0) return
    if (source === 'manual') {
      if (!product?.id) return
      manualSelection = true
      cancelGuide()
    }
    const previous = productDetail.value
    if (previous?.id !== product?.id || previous?.accessId !== product?.accessId || previous?.accessProvider !== product?.accessProvider) {
      generation++
      importData.type = undefined
      deviceList = []
      error.value = ''
      count.value = 0
      importVisible.value = false
    }
    productDetail.value = product
  }

  const cancelGuide = useInitialDeviceImportProduct({
    initialId: () => props.initialProductId,
    canSelect: () => editable() && steps.value === 0 && !manualSelection,
    select: product => productChange(product, 'initial'),
    canAdvance: id => props.autoAdvanceInitialProduct && importData.productId === id,
    advance: next,
  })

  function next() {
    if (!editable() || (steps.value !== 0 && steps.value !== 1)) return
    cancelGuide()
    if (steps.value === 0) {
      if (!importData.productId) return onlyMessage(t('Import.modal.422832-12'), 'error')
      if (isPlugin.value) {
        steps.value = 1
        return
      }
      importData.type = 'file'
    }
    if (!importData.type) return onlyMessage(t('Import.modal.422832-13'), 'error')
    steps.value = 2
  }

  function prev() {
    if (!editable()) return
    cancelGuide()
    // 插件页随 v-if 销毁，回到同一产品也不能提交已不可见的勾选。
    deviceList = []
    error.value = ''
    steps.value = isPlugin.value ? Math.max(0, steps.value - 1) : 0
  }

  function typeChange(type: string) {
    if (editable() && steps.value === 1) importData.type = type
  }

  function pluginChange(rows: DeviceRow[]) {
    if (editable() && steps.value === 2 && importData.type === 'plugin') deviceList = [...rows]
  }

  function release() {
    active.value = false
    generation++
    saving.value = flag.value = false
  }

  function cancel() {
    if (!active.value) return
    cancelGuide()
    release()
    visible.value = importVisible.value = false
    emit('cancel')
  }

  async function save() {
    if (!editable() || flag.value || steps.value !== 2) return
    if (importData.type === 'file') {
      cancel()
      emit('save')
      return
    }
    if (!deviceList.length || !importData.productId) {
      onlyMessage(t('Import.modal.422832-15'), 'error')
      return
    }
    const version = ++generation
    saving.value = true
    error.value = ''
    try {
      const response = await importDeviceByPlugin(importData.productId, deviceList)
      if (version !== generation) return
      if (!response.success) throw new Error(t('ThingModelEditor.saveFailed'))
      onlyMessage(t('Import.modal.422832-14'))
      visible.value = false
      importVisible.value = true
      count.value = response.result?.[0]?.result?.updated ?? 0
    } catch (reason) {
      if (version === generation) error.value = reason instanceof Error ? reason.message : t('ThingModelEditor.saveFailed')
    } finally {
      if (version === generation) saving.value = false
    }
  }

  function importCancel() {
    if (!active.value || !importVisible.value) return
    importVisible.value = false
    emit('save')
    cancel()
  }

  onDeactivated(release)
  onActivated(() => { active.value = visible.value || importVisible.value })
  onScopeDispose(release)
  return {
    $t: t, steps, importData, productDetail, active, visible, importVisible, count, flag, saving, error,
    typeOptions, typeChange, productChange, next, prev, cancel, save, pluginChange, importCancel,
  }
}
