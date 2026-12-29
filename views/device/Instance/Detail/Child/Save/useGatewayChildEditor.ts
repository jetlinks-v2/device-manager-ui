import { onScopeDispose, reactive, ref } from 'vue'
import type { FormInstance } from 'ant-design-vue'
import { getProductListNoPage, addDevice } from '../../../../../../api/instance'
import { useChildDeviceContext } from '../useChildDeviceContext'
import { onlyMessage } from '@jetlinks-web/utils'
import { useI18n } from 'vue-i18n'

/** 云端子设备草稿在当前网关会话提交，校验和创建共用锁，失败保留输入。 */
export function useGatewayChildEditor(close: () => void) {
  const { t: $t } = useI18n(), { detail } = useChildDeviceContext()
  const form = reactive({ name: '', productId: undefined as string | undefined, productName: '', parentId: detail.value.id })
  const formRef = ref<FormInstance>(), loading = ref(false), failed = ref(false), productList = ref<{ id: string; name: string }[]>([])
  let disposed = false
  async function loadProducts() {
    try {
      const response = await getProductListNoPage({ terms: [{ termType: 'eq', column: 'deviceType', value: 'childrenDevice' }, { termType: 'eq', column: 'state', value: 1, type: 'and' }] })
      if (!disposed && response.status === 200) productList.value = response.result || []
    } catch { if (!disposed) failed.value = true }
  }
  function selectChange(value: unknown) { form.productName = productList.value.find(product => product.id === value)?.name || '' }
  async function onSave() {
    if (loading.value) return
    const parentId = detail.value.id
    loading.value = true; failed.value = false
    try {
      try { await formRef.value?.validateFields() } catch { return }
      if (disposed || parentId !== detail.value.id) return
      const response = await addDevice({ ...form, parentId })
      if (disposed || parentId !== detail.value.id) return
      if (!response.success) throw new Error('child-create')
      onlyMessage($t('Save.index.126289-6')); close()
    } catch { if (!disposed) failed.value = true }
    finally { if (!disposed) loading.value = false }
  }
  void loadProducts()
  onScopeDispose(() => { disposed = true })
  return { $t, form, formRef, loading, failed, productList, selectChange, onSave, loadProducts }
}
